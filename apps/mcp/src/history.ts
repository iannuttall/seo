import {
  HISTORY_KINDS,
  HISTORY_MAX,
  HISTORY_PER_CALL,
  HISTORY_URL_MAX,
  type HistoryRecord,
  type HistoryStore,
  realIsoDate,
} from '@seo/core/commands'
import { linkOf, unlinked } from './cli.ts'

// The account's history for each site in D1 (migrations/0053_site_history.sql):
// pages published and redirects with their days, from the agent and the
// weekly crawl (audit/history.ts). Kept for every site and deleted with the
// account.

type Row = {
  kind: HistoryRecord['kind']
  url: string
  to_url: string
  source: HistoryRecord['source']
  day: string
  after: string | null
  status: number | null
  recorded_at: string
}

// Rows written in one statement, as one JSON parameter.
const CHUNK = 200

export function siteHistory(env: Env, userId: string): HistoryStore {
  return {
    read: async (property, offset, limit) => {
      const [rows, count] = await env.DB.batch([
        env.DB.prepare(
          `SELECT kind, url, to_url, source, day, after, status, recorded_at
           FROM site_history WHERE user_id = ? AND property = ?
           ORDER BY day DESC, kind, url, to_url, source LIMIT ? OFFSET ?`,
        ).bind(userId, property, limit, offset),
        env.DB.prepare(
          'SELECT count(*) AS n FROM site_history WHERE user_id = ? AND property = ?',
        ).bind(userId, property),
      ])
      return {
        records: ((rows?.results ?? []) as Row[]).map((row) => ({
          kind: row.kind,
          url: row.url,
          to: row.to_url || null,
          status: row.status,
          day: row.day,
          after: row.after,
          source: row.source,
          recorded_at: row.recorded_at,
        })),
        total: ((count?.results?.[0] ?? { n: 0 }) as { n: number }).n,
      }
    },
    add: async (property, records) => {
      const kept =
        (
          await env.DB.prepare(
            'SELECT count(*) AS n FROM site_history WHERE user_id = ? AND property = ?',
          )
            .bind(userId, property)
            .first<{ n: number }>()
        )?.n ?? 0
      const room = Math.max(0, HISTORY_MAX - kept)
      const batch = records.slice(0, room)
      for (let index = 0; index < batch.length; index += CHUNK) {
        const rows = batch.slice(index, index + CHUNK).map((r) => ({
          kind: r.kind,
          url: r.url,
          to_url: r.to ?? '',
          source: r.source,
          day: r.day,
          after: r.after,
          status: r.status,
          recorded_at: r.recorded_at,
        }))
        // The agent's own record of the same page or redirect takes its new
        // day; what the crawl saw never changes.
        await env.DB.prepare(
          `INSERT INTO site_history
             (user_id, property, kind, url, to_url, source, day, after, status, recorded_at)
           SELECT ?, ?, json_extract(value, '$.kind'), json_extract(value, '$.url'),
             json_extract(value, '$.to_url'), json_extract(value, '$.source'),
             json_extract(value, '$.day'), json_extract(value, '$.after'),
             json_extract(value, '$.status'), json_extract(value, '$.recorded_at')
           FROM json_each(?) WHERE true
           ON CONFLICT (user_id, property, kind, url, to_url, source) DO UPDATE SET
             day = excluded.day, status = excluded.status,
             recorded_at = excluded.recorded_at
           WHERE excluded.source = 'agent' AND site_history.day != excluded.day`,
        )
          .bind(userId, property, JSON.stringify(rows))
          .run()
      }
      return records.length - batch.length
    },
  }
}

// A linked CLI's history for one site, kept with the account like the
// hosted server's (seo login). GET ?property=&offset= reads 50 rows; POST
// with property and records adds the agent's own, which the CLI checked
// live first. Only agent records are taken from a machine.
const MAX_BODY = 100_000
const PAGE = 50

export async function cliHistory(
  request: Request,
  env: Env,
): Promise<Response> {
  const link = await linkOf(request, env)
  if (!link) return unlinked()
  const store = siteHistory(env, link.userId)
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
  const bad = (message: string) => json({ error: 'invalid', message }, 400)
  if (request.method === 'GET') {
    const params = new URL(request.url).searchParams
    const site = params.get('property') ?? ''
    if (!site || site.length > 300) return bad('property is required.')
    const offset = Number(params.get('offset') ?? 0)
    if (!Number.isInteger(offset) || offset < 0 || offset > HISTORY_MAX) {
      return bad('offset is a whole number.')
    }
    return json(await store.read(site, offset, PAGE))
  }
  if (request.method !== 'POST') return bad('GET or POST.')
  const text = await request.text()
  if (text.length > MAX_BODY) return bad('The body is too large.')
  let body: { property?: unknown; records?: unknown }
  try {
    body = JSON.parse(text)
  } catch {
    return bad('The body is not JSON.')
  }
  const site = typeof body.property === 'string' ? body.property : ''
  if (!site || site.length > 300) return bad('property is required.')
  const records = Array.isArray(body.records) ? body.records : []
  if (!records.length || records.length > HISTORY_PER_CALL) {
    return bad(`Send 1 to ${HISTORY_PER_CALL} records.`)
  }
  const valid = records.every((value) => {
    const r = (value ?? {}) as Record<string, unknown>
    const url = (v: unknown) =>
      typeof v === 'string' &&
      v.length <= HISTORY_URL_MAX &&
      /^https?:\/\//.test(v)
    return (
      HISTORY_KINDS.includes(r.kind as HistoryRecord['kind']) &&
      r.source === 'agent' &&
      url(r.url) &&
      (r.kind === 'redirect' ? url(r.to) : r.to === null) &&
      (r.status === null ||
        (typeof r.status === 'number' && Number.isInteger(r.status))) &&
      typeof r.day === 'string' &&
      realIsoDate(r.day) &&
      r.after === null &&
      typeof r.recorded_at === 'string' &&
      r.recorded_at.length <= 40
    )
  })
  if (!valid) return bad('A record is not in the saved shape.')
  return json({ left: await store.add(site, records as HistoryRecord[]) })
}
