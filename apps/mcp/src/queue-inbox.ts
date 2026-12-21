import {
  type DataForSeoQueued,
  POSTBACK_FALLBACK_MS,
  parseRef,
  type QueueInbox,
  type QueueName,
  queued,
} from '@seo/core/commands'
import { seal, unseal } from './seal.ts'

// The hosted server's inbox for DataForSEO's queue (core's
// dataforseo-queue.ts). Each task set on SEO Skill's account carries a
// postback URL on this Worker and a sealed tag naming the account, after
// the spend tag core adds (ss:research:<account>, dataforseo-api.ts), so
// DataForSEO posts the finished task here and it is kept in D1
// (migrations/0028) for that account. A later call reads it back from D1
// at no cost; the agent never polls DataForSEO.

export const POSTBACK_PATH = '/mcp/dataforseo/postback'
// A tag is accepted this long after its task was set: DataForSEO's standard
// queue targets 45 minutes and resends failed postbacks for a while.
const TAG_MS = 3 * 86_400_000
// Results are kept this long, then the hourly cleanup deletes them.
const KEEP_MS = 7 * 86_400_000
// The biggest postback body kept, gzipped. An advanced organic page of 10
// results is tens of kilobytes.
const MAX_BODY = 2 * 1024 * 1024

export function queueInbox(env: Env, userId: string): QueueInbox {
  return {
    scope: userId,
    async postback(queue: QueueName) {
      const tag = await seal(env.SEAL_KEY, {
        k: 'postback',
        userId,
        exp: Date.now() + TAG_MS,
      })
      // DataForSEO fills in $id and $tag when it posts.
      return {
        url: `${env.PUBLIC_URL}${POSTBACK_PATH}?queue=${queue}&id=$id&tag=$tag`,
        tag,
      }
    },
    async queued(refs) {
      const now = Date.now()
      await env.DB.batch(
        refs.map((ref) =>
          env.DB.prepare(
            'INSERT OR IGNORE INTO queue_tasks (ref, user_id, queued_at) VALUES (?1, ?2, ?3)',
          ).bind(ref, userId, now),
        ),
      )
    },
    async read(refs) {
      const ready = new Map<string, DataForSeoQueued>()
      const overdue: string[] = []
      if (!refs.length) return { ready, overdue }
      // The refs go as one JSON parameter: D1 takes at most 100 bound
      // parameters, and a cluster run reads up to 1,000 tasks.
      const { results } = await env.DB.prepare(
        'SELECT ref, queued_at, result FROM queue_tasks WHERE user_id = ?1 AND ref IN (SELECT value FROM json_each(?2))',
      )
        .bind(userId, JSON.stringify(refs))
        .all<{ ref: string; queued_at: number; result: number[] | null }>()
      const now = Date.now()
      // Only tasks this account queued here: a reference from anywhere else
      // is never read on SEO Skill's key.
      for (const row of results) {
        if (row.result) {
          const task = await unpack(row.result).catch(() => null)
          if (task) {
            ready.set(row.ref, task)
            continue
          }
        }
        if (now - row.queued_at > POSTBACK_FALLBACK_MS) overdue.push(row.ref)
      }
      return { ready, overdue }
    },
  }
}

// The first task of a gzipped DataForSEO postback body.
// D1 reads a BLOB back as an array of numbers, not the ArrayBuffer it was
// written as. The body is DataForSEO's gzip, or JSON when it arrived
// already decompressed.
async function unpack(
  stored: number[] | ArrayBuffer | Uint8Array,
): Promise<DataForSeoQueued | null> {
  const bytes = new Uint8Array(stored)
  const text =
    bytes[0] === 0x1f && bytes[1] === 0x8b
      ? await new Response(
          new Blob([bytes])
            .stream()
            .pipeThrough(new DecompressionStream('gzip')),
        ).text()
      : new TextDecoder().decode(bytes)
  const data = JSON.parse(text) as { tasks?: Record<string, unknown>[] }
  const task = data.tasks?.[0]
  return task ? queued(task) : null
}

// POST /mcp/dataforseo/postback: DataForSEO sends one finished task. Kept
// only when its tag is ours and names an account that queued that task.
export async function postback(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const queue = url.searchParams.get('queue') ?? ''
  const id = url.searchParams.get('id') ?? ''
  const ref = `${queue}:${id}`
  // DataForSEO sends the whole tag: the spend tag core puts first, such as
  // ss:research:<account>, then a colon and the sealed tag, which has no
  // colon. A tag from before the spend tags is the sealed tag alone.
  const tag = url.searchParams.get('tag') ?? ''
  const sealed = tag.slice(tag.lastIndexOf(':') + 1)
  const parsed = parseRef(ref)
  const owner = parsed
    ? await unseal(env.SEAL_KEY, sealed, 'postback').catch(() => null)
    : null
  if (!owner || owner.exp < Date.now()) {
    return new Response('Unknown task', { status: 404 })
  }
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_BODY) {
    return new Response('Too large', { status: 413 })
  }
  const kept = await env.DB.prepare(
    'UPDATE queue_tasks SET result = ?1, ready_at = ?2 WHERE ref = ?3 AND user_id = ?4',
  )
    .bind(body, Date.now(), ref, owner.userId)
    .run()
  // 200 either way once the tag is ours, so DataForSEO doesn't resend a task
  // this server no longer wants; a missing row means it was never queued here.
  return new Response(kept.meta.changes ? 'Kept' : 'Not queued here', {
    status: 200,
  })
}

// The hourly cleanup.
export async function deleteOldQueueTasks(env: Env, now: number) {
  await env.DB.prepare('DELETE FROM queue_tasks WHERE queued_at <= ?1')
    .bind(now - KEEP_MS)
    .run()
}
