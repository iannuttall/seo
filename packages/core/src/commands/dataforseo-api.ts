import { readJson } from '../http/read-json.js'
import { researchKey, shareRecent, taskStore } from './research-cache.js'
import type { ResearchProvider } from './research-providers.js'
import { CommandError } from './types.js'

// DataForSEO's API itself, and the request every provider call goes
// through: timeouts, safe retries, and reuse of an identical recent task.
// research-providers.ts re-exports all of it.

// How long one attempt may take. DataForSEO's live tasks, AI answers among
// them, can take most of a minute; lists and Ahrefs answer in seconds.
const TASK_TIMEOUT_MS = 60_000
// DataForSEO caps a live task that follows goto links at 260 seconds.
const GOTO_TIMEOUT_MS = 270_000
const READ_TIMEOUT_MS = 30_000
const RETRY_DELAY_MS = 250

const retryStatus = (status: number) => status === 429 || status >= 500

// One provider request with a timeout, tried twice when that is safe. A
// read (GET) is retried after a timeout, a network failure, a 429 or a 5xx.
// A DataForSEO task (POST) is charged once the provider takes it, so it is
// retried only when the provider refused it with a 429 or a 5xx, never
// after a timeout that may have been charged.
export async function call(
  provider: ResearchProvider,
  request: Request,
  taskTimeoutMs = TASK_TIMEOUT_MS,
): Promise<Response> {
  const read = request.method === 'GET'
  const timeoutMs = read ? READ_TIMEOUT_MS : taskTimeoutMs
  for (let attempt = 1; ; attempt += 1) {
    const last = attempt === 2
    let response: Response
    try {
      response = await fetch(request.clone(), {
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      if (read && !last) {
        await wait(RETRY_DELAY_MS)
        continue
      }
      // Never "timed out...": the hosted server retries those as Google's.
      const timedOut = (error as { name?: string }).name === 'TimeoutError'
      const reason = timedOut
        ? `${provider} did not answer within ${timeoutMs / 1000} seconds`
        : `${provider} could not be reached`
      const message = timedOut
        ? reason
        : `${reason}: ${(error as Error).message}`
      throw new CommandError('PROVIDER_ERROR', `${message}.`, reason)
    }
    if (response.ok) return response
    if (retryStatus(response.status) && !last) {
      await response.body?.cancel()
      await wait(RETRY_DELAY_MS)
      continue
    }
    const text = (await response.text()).slice(0, 300)
    throw new CommandError(
      response.status === 401 || response.status === 403
        ? 'NO_KEY'
        : response.status === 429
          ? 'RATE_LIMITED'
          : 'PROVIDER_ERROR',
      `${provider} answered ${response.status}. ${text}`,
      `${provider} HTTP ${response.status}`,
    )
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

// A free DataForSEO list, such as an engine's locations or languages.
export async function dataForSeoList(
  [login, password]: string[],
  path: string,
  maxBytes?: number,
): Promise<Record<string, unknown>[]> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      headers: { authorization: `Basic ${btoa(`${login}:${password}`)}` },
    }),
  )
  const data = (await readJson(response, 'DataForSEO', { maxBytes })) as {
    tasks?: { status_code: number; result?: Record<string, unknown>[] | null }[]
  }
  const task = data.tasks?.[0]
  if (!task || task.status_code >= 40000) {
    const reason = `dataforseo list ${task?.status_code ?? 'missing'}`
    throw new CommandError('PROVIDER_ERROR', `${reason} at ${path}`, reason)
  }
  return task.result ?? []
}

type TaskDone = {
  cost: number
  result: Record<string, unknown> | null
  // Every result, for endpoints that answer with one per keyword.
  results?: Record<string, unknown>[]
  partial: boolean
  noResults?: boolean
}

// One DataForSEO live task: its first result and what it cost, in USD. An
// identical task answered within TASK_REUSE_SECONDS, or still running, is
// reused at no cost (shareRecent).
export async function dataForSeoTask(
  keys: string[],
  path: string,
  task: Record<string, unknown>,
): Promise<TaskDone> {
  // Per login, so one account's spend is never another's answer.
  const key = await researchKey(['dataforseo_task', keys[0], path, task])
  const { value, reused } = await shareRecent<
    { done: TaskDone; error?: undefined } | { done?: undefined; error: Error }
  >(
    taskStore(),
    key,
    () =>
      dataForSeoTaskTries(keys, path, task).then(
        (done) => ({ done }),
        (error: Error) => ({ error }),
      ),
    // An empty or partial answer is asked again next time.
    (out) => Boolean(out.done && !out.done.noResults && !out.done.partial),
  )
  if (value.done) return reused ? { ...value.done, cost: 0 } : value.done
  if (!reused) throw value.error
  // A copy without its cost: the first caller carries what it cost.
  const { code = 'PROVIDER_ERROR', reason } =
    value.error as Partial<CommandError>
  throw new CommandError(code, value.error.message, reason)
}

// A task Google's side failed to read (40101) is tried up to SE_TRIES
// times; the cost of every try goes with the answer or the error.
async function dataForSeoTaskTries(
  keys: string[],
  path: string,
  task: Record<string, unknown>,
): Promise<TaskDone> {
  let spent = 0
  for (let attempt = 1; ; attempt += 1) {
    try {
      const done = await dataForSeoTaskOnce(keys, path, task)
      return { ...done, cost: done.cost + spent }
    } catch (error) {
      const failed = error as { cost?: number; status?: number }
      spent += failed.cost ?? 0
      if (!SE_ERRORS.has(failed.status ?? 0) || attempt >= SE_TRIES) {
        throw Object.assign(error as Error, {
          cost: spent,
          ...(attempt > 1 ? { tries: attempt } : {}),
        })
      }
      await wait(SE_RETRY_MS[attempt - 1] ?? 3_000)
    }
  }
}

async function dataForSeoTaskOnce(
  [login, password]: string[],
  path: string,
  task: Record<string, unknown>,
): Promise<TaskDone> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`${login}:${password}`)}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify([task]),
    }),
    task.resolve_goto_urls ? GOTO_TIMEOUT_MS : TASK_TIMEOUT_MS,
  )
  const data = (await readJson(response, 'DataForSEO')) as {
    tasks?: {
      status_code: number
      status_message: string
      cost?: number
      result?: Record<string, unknown>[] | null
    }[]
  }
  const result = data.tasks?.[0]
  // 40102 is DataForSEO's "No Search Results": an empty answer, not an
  // error. 40106 is a result with some pages missing.
  if (result?.status_code === NO_RESULTS) {
    return {
      cost: result.cost ?? 0,
      result: null,
      partial: false,
      noResults: true,
    }
  }
  if (
    !result ||
    (result.status_code >= 40000 && result.status_code !== PARTIAL)
  ) {
    // A failed task can still be charged; the cost goes with the error.
    throw Object.assign(
      new CommandError(
        'PROVIDER_ERROR',
        `dataforseo: ${result?.status_message ?? 'no task result'}`,
        `dataforseo ${result?.status_code ?? 'sent no task'} ${result?.status_message ?? ''}`.trim(),
      ),
      { cost: result?.cost ?? 0, status: result?.status_code ?? 0 },
    )
  }
  return {
    cost: result.cost ?? 0,
    result: result.result?.[0] ?? null,
    results: result.result ?? [],
    partial: result.status_code === PARTIAL,
  }
}

const NO_RESULTS = 40102
const PARTIAL = 40106
// "Internal SE Server Error": Google's page could not be read this time.
// It is not charged and usually works on the next try. 50000 is
// DataForSEO's own internal error.
const SE_ERRORS = new Set([40101, 50000])
// Tries for a task that failed with SE_ERRORS, and the wait before each
// retry. Bounded, so a search that keeps failing is reported as missed.
const SE_TRIES = 3
const SE_RETRY_MS = [1_000, 3_000]

// One DataForSEO task in the queue: what task_post or task_get said about it.
export type DataForSeoQueued = {
  id: string
  status_code: number
  status_message: string
  cost: number
  data: Record<string, unknown>
  result: Record<string, unknown> | null
}

export const queued = (task: Record<string, unknown>): DataForSeoQueued => ({
  id: String(task.id ?? ''),
  status_code: Number(task.status_code ?? 0),
  status_message: String(task.status_message ?? ''),
  cost: Number(task.cost ?? 0),
  data: (task.data ?? {}) as Record<string, unknown>,
  result: (task.result as Record<string, unknown>[] | null)?.[0] ?? null,
})

// Up to 100 tasks queued in one request (DataForSEO's Standard method).
// Each task is charged when it is queued; its result is read later with
// dataForSeoGet, for free, for 30 days.
export async function dataForSeoPost(
  [login, password]: string[],
  path: string,
  tasks: Record<string, unknown>[],
): Promise<DataForSeoQueued[]> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`${login}:${password}`)}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(tasks),
    }),
  )
  const data = (await readJson(response, 'DataForSEO')) as {
    tasks?: Record<string, unknown>[]
  }
  return (data.tasks ?? []).map(queued)
}

// Task in queue (40601 handed, 40602 in queue): not ready yet.
export const DATAFORSEO_NOT_READY = new Set([40601, 40602])
export const DATAFORSEO_NO_RESULTS = NO_RESULTS
// The engine failed after DataForSEO's own retries. DataForSEO gives the
// task's cost back, so it is not charged on.
export const DATAFORSEO_ENGINE_FAILED = SE_ERRORS

// A queued task's state and, once it is done, its first result.
export async function dataForSeoGet(
  [login, password]: string[],
  path: string,
): Promise<DataForSeoQueued> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      headers: { authorization: `Basic ${btoa(`${login}:${password}`)}` },
    }),
  )
  const data = (await readJson(response, 'DataForSEO')) as {
    tasks?: Record<string, unknown>[]
  }
  const task = data.tasks?.[0]
  if (!task) {
    const reason = 'dataforseo sent no task'
    throw new CommandError('PROVIDER_ERROR', `${reason} at ${path}`, reason)
  }
  return queued(task)
}
