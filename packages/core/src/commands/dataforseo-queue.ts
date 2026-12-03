import { inParallel, LIVE_PARALLEL } from './parallel.js'
import {
  DATAFORSEO_NOT_READY,
  type DataForSeoQueued,
  dataForSeoGet,
  dataForSeoPost,
  dataForSeoTask,
} from './research-providers.js'

// Every DataForSEO call that has a queue goes through here, in the mode the
// caller picks:
//   live      the answer in the same request, at the highest price
//   priority  the queue's high priority, about a minute, 60% of live
//   standard  the normal queue, about 5 minutes (target 45), 30% of live
// Labs, Backlinks, Content Analysis and LLM Mentions have no queue, so they
// stay on dataForSeoTask.
//
// Queued results come back through an inbox where the surface has one: the
// hosted server gives DataForSEO a postback URL, keeps each result it is
// sent and reads them from there. Without an inbox (the CLI on a person's
// machine, which DataForSEO cannot reach) this module reads each task from
// DataForSEO itself. Either way the caller gets results or the references
// still pending, which a later call reads back at no cost.

export type DataForSeoMode = 'live' | 'priority' | 'standard'

export const QUEUES = {
  organic: {
    live: 'v3/serp/google/organic/live/advanced',
    post: 'v3/serp/google/organic/task_post',
    get: 'v3/serp/google/organic/task_get/advanced/',
  },
  maps: {
    live: 'v3/serp/google/maps/live/advanced',
    post: 'v3/serp/google/maps/task_post',
    get: 'v3/serp/google/maps/task_get/advanced/',
  },
  ai_mode: {
    live: 'v3/serp/google/ai_mode/live/advanced',
    post: 'v3/serp/google/ai_mode/task_post',
    get: 'v3/serp/google/ai_mode/task_get/advanced/',
  },
  chatgpt: {
    live: 'v3/ai_optimization/chat_gpt/llm_scraper/live/advanced',
    post: 'v3/ai_optimization/chat_gpt/llm_scraper/task_post',
    get: 'v3/ai_optimization/chat_gpt/llm_scraper/task_get/advanced/',
  },
  gemini: {
    live: 'v3/ai_optimization/gemini/llm_scraper/live/advanced',
    post: 'v3/ai_optimization/gemini/llm_scraper/task_post',
    get: 'v3/ai_optimization/gemini/llm_scraper/task_get/advanced/',
  },
} as const

export type QueueName = keyof typeof QUEUES

// A queued task, as "<queue>:<DataForSEO task id>".
export const QUEUE_REF =
  /^(organic|maps|ai_mode|chatgpt|gemini):([0-9a-f-]{20,64})$/

export function parseRef(ref: string): { queue: QueueName; id: string } | null {
  const match = QUEUE_REF.exec(ref)
  return match ? { queue: match[1] as QueueName, id: match[2] as string } : null
}

// Where a surface receives queued results.
export interface QueueInbox {
  // Whose tasks these are, such as an account id: a run kept for reading
  // back is kept per scope.
  scope: string
  // The postback_url and tag to send with each task: DataForSEO posts the
  // finished task there, with the tag, and the surface keeps it.
  postback(queue: QueueName): Promise<{ url: string; tag: string }>
  // Notes the tasks just queued, so a result is kept only for them.
  queued(refs: string[]): Promise<void>
  // The finished tasks it has kept, by reference, and the ones still
  // waiting longer than POSTBACK_FALLBACK_MS, which are read from
  // DataForSEO instead in case their postback was lost.
  read(refs: string[]): Promise<{
    ready: Map<string, DataForSeoQueued>
    overdue: string[]
  }>
}

// DataForSEO takes up to 100 tasks per queue request.
const POST_BATCH = 100
// Tasks with no postback after this long are read from DataForSEO instead,
// in case the postback was lost; reading is free.
export const POSTBACK_FALLBACK_MS = 15 * 60_000
// Reads from DataForSEO in one round, so a large job stays within a
// Worker's subrequests; the rest wait for the next call.
const READS_PER_ROUND = 50
const FIRST_WAIT_MS = 10_000
const ROUND_WAIT_MS = 5_000
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

export type Sent = {
  // One per task, in order: its result when it is ready now, else null.
  results: (DataForSeoQueued | null)[]
  // One per task: its reference while queued, else null.
  refs: (string | null)[]
  // What DataForSEO charged for setting the tasks.
  cost: number
}

// Sets the tasks in the mode asked for. Live tasks come back answered;
// queued ones come back with their references, and any that finish within
// waitMs are read too.
export async function sendTasks(
  keys: string[],
  queue: QueueName,
  tasks: Record<string, unknown>[],
  options: { mode: DataForSeoMode; inbox?: QueueInbox | null; waitMs?: number },
): Promise<Sent> {
  const endpoint = QUEUES[queue]
  if (options.mode === 'live') {
    let cost = 0
    const results = await inParallel(tasks, LIVE_PARALLEL, async (task) => {
      const done = await dataForSeoTask(keys, endpoint.live, task).catch(
        (error: { cost?: number }) => {
          cost += error.cost ?? 0
          return null
        },
      )
      if (!done) return null
      cost += done.cost
      return {
        id: '',
        status_code: done.noResults ? 40102 : 20000,
        status_message: done.noResults ? 'No Search Results.' : 'Ok.',
        cost: done.cost,
        data: task,
        result: done.result,
      } satisfies DataForSeoQueued
    })
    return { results, refs: tasks.map(() => null), cost }
  }
  const inbox = options.inbox ?? null
  const back = inbox ? await inbox.postback(queue) : null
  const priority = options.mode === 'priority' ? 2 : 1
  const refs: (string | null)[] = []
  let cost = 0
  for (let start = 0; start < tasks.length; start += POST_BATCH) {
    const batch = tasks.slice(start, start + POST_BATCH).map((task) => ({
      ...task,
      priority,
      ...(back
        ? { postback_url: back.url, postback_data: 'advanced', tag: back.tag }
        : {}),
    }))
    // A later batch that fails leaves the earlier ones, already paid for,
    // to be read back; its tasks and the rest count as failed.
    const set = await dataForSeoPost(keys, endpoint.post, batch).catch(
      (error) => {
        if (start === 0) throw error
        return null
      },
    )
    if (!set) {
      while (refs.length < tasks.length) refs.push(null)
      break
    }
    batch.forEach((_, index) => {
      const task = set[index]
      cost += task?.cost ?? 0
      refs.push(
        task?.id && task.status_code < 40000 ? `${queue}:${task.id}` : null,
      )
    })
  }
  const live = refs.filter((ref): ref is string => ref !== null)
  if (inbox && live.length) await inbox.queued(live)
  const read = await readTasks(keys, live, {
    inbox,
    waitMs: options.waitMs ?? 0,
    postedAt: Date.now(),
  })
  return {
    results: refs.map((ref) => (ref ? (read.ready.get(ref) ?? null) : null)),
    refs,
    cost,
  }
}

// Reads queued tasks back, at no cost: from the inbox where there is one,
// else from DataForSEO, in rounds until all are in or waitMs is used up.
export async function readTasks(
  keys: string[],
  refs: string[],
  options: { inbox?: QueueInbox | null; waitMs: number; postedAt?: number },
): Promise<{ ready: Map<string, DataForSeoQueued>; pending: string[] }> {
  const ready = new Map<string, DataForSeoQueued>()
  const deadline = Date.now() + options.waitMs
  let pending = [...new Set(refs)].filter((ref) => parseRef(ref))
  let round = 0
  while (pending.length) {
    if (round > 0 || options.postedAt) {
      const pause = round === 0 ? FIRST_WAIT_MS : ROUND_WAIT_MS
      if (Date.now() + pause > deadline) break
      await sleep(pause)
    }
    round += 1
    let direct = pending
    if (options.inbox) {
      const kept = await options.inbox.read(pending)
      for (const [ref, task] of kept.ready) ready.set(ref, task)
      direct = kept.overdue
    }
    // Without an inbox, or for tasks whose postback never came, read from
    // DataForSEO: a bounded number each round.
    direct = direct.filter((ref) => !ready.has(ref)).slice(0, READS_PER_ROUND)
    await inParallel(direct, LIVE_PARALLEL, async (ref) => {
      const parsed = parseRef(ref)
      if (!parsed) return
      const task = await dataForSeoGet(
        keys,
        `${QUEUES[parsed.queue].get}${parsed.id}`,
      ).catch(() => null)
      if (task && !DATAFORSEO_NOT_READY.has(task.status_code)) {
        ready.set(ref, task)
      }
    })
    pending = pending.filter((ref) => !ready.has(ref))
    if (Date.now() >= deadline) break
  }
  return { ready, pending }
}
