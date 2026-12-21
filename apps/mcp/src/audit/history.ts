import {
  HISTORY_MAX,
  HISTORY_PER_CRAWL,
  type HistoryRecord,
  searchConsoleDate,
} from '@seo/core/commands'
import { siteHistory } from '../history.ts'
import type { Meter } from './meter.ts'

// After a weekly crawl that finished: what it adds to the account's history
// for the site (../history.ts); a one-off order's crawl adds nothing. The published date each page states, and, when the
// crawl before was complete, pages and redirects this crawl found for the
// first time. At most HISTORY_PER_CRAWL a crawl, new finds first, because
// next week's crawl can no longer tell they are new. Each one is sent once:
// history_sent keeps what D1 has taken, so a failed write is sent again by
// the next crawl when the page still states its date.

export const HISTORY_TABLE = `
CREATE TABLE IF NOT EXISTS history_sent (
  key TEXT PRIMARY KEY
);
`

const keyOf = (r: Pick<HistoryRecord, 'kind' | 'url' | 'to' | 'source'>) =>
  `${r.kind}|${r.url}|${r.to ?? ''}|${r.source}`

const NOT_SENT = `NOT EXISTS (SELECT 1 FROM history_sent s WHERE s.key = ?1 || p.url || ?2)`

export async function recordCrawlHistory(
  env: Env,
  meter: Meter,
  site: { user_id: string; property: string },
  runId: string,
  status: 'done' | 'failed',
  now: number,
): Promise<void> {
  const weekly = meter.one<{ weekly: number }>('SELECT weekly FROM run')
  if (status !== 'done' || weekly?.weekly !== 1) return
  const sent =
    meter.one<{ n: number }>('SELECT count(*) AS n FROM history_sent')?.n ?? 0
  let room = Math.min(HISTORY_PER_CRAWL, HISTORY_MAX - sent)
  if (room <= 0) return
  const day = searchConsoleDate(new Date(now).toISOString())
  const recordedAt = new Date(now).toISOString()
  const records: HistoryRecord[] = []
  const take = (rows: Omit<HistoryRecord, 'recorded_at' | 'day'>[]) => {
    for (const row of rows)
      records.push({ ...row, day, recorded_at: recordedAt })
    room -= rows.length
  }
  // New since the crawl before only counts when that crawl was complete,
  // so a page it never reached is not taken for a new one.
  const before = meter.one<{ finished_at: number; summary: string }>(
    'SELECT finished_at, summary FROM runs WHERE id != ? ORDER BY started_at DESC LIMIT 1',
    runId,
  )
  const compared =
    before &&
    (JSON.parse(before.summary) as { complete?: boolean }).complete === true &&
    meter.one<{ n: number }>(
      "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'pages_prev'",
    )?.n
  if (compared) {
    const after = searchConsoleDate(new Date(before.finished_at).toISOString())
    const pages = meter.all<{ url: string }>(
      `SELECT p.url FROM pages p WHERE p.state = 'fetched' AND p.status = 200
         AND p.content_type LIKE 'text/html%'
         AND NOT EXISTS (SELECT 1 FROM pages_prev o WHERE o.url = p.url)
         AND ${NOT_SENT} ORDER BY p.url LIMIT ?3`,
      'published|',
      '||crawl',
      room,
    )
    take(
      pages.map((row) => ({
        kind: 'published',
        url: row.url,
        to: null,
        status: null,
        after,
        source: 'crawl',
      })),
    )
    if (room > 0) {
      const redirects = meter.all<{
        url: string
        location: string
        status: number
      }>(
        `SELECT p.url, p.location, p.status FROM pages p
         WHERE p.state = 'fetched' AND p.status IN (301, 302, 303, 307, 308)
           AND p.location IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pages_prev o WHERE o.url = p.url
             AND o.status = p.status AND o.location = p.location)
           AND NOT EXISTS (SELECT 1 FROM history_sent s
             WHERE s.key = 'redirect|' || p.url || '|' || p.location || '|crawl')
         ORDER BY p.url LIMIT ?`,
        room,
      )
      take(
        redirects.map((row) => ({
          kind: 'redirect',
          url: row.url,
          to: row.location,
          status: row.status,
          after,
          source: 'crawl',
        })),
      )
    }
  }
  if (room > 0) {
    const stated = meter.all<{ url: string; published: string }>(
      `SELECT p.url, p.published FROM pages p WHERE p.state = 'fetched'
         AND p.status = 200 AND p.published IS NOT NULL AND p.published <= ?3
         AND ${NOT_SENT} ORDER BY p.url LIMIT ?4`,
      'published|',
      '||page',
      day,
      room,
    )
    for (const row of stated) {
      records.push({
        kind: 'published',
        url: row.url,
        to: null,
        status: null,
        day: row.published,
        after: null,
        source: 'page',
        recorded_at: recordedAt,
      })
    }
  }
  if (!records.length) return
  try {
    await siteHistory(env, site.user_id).add(site.property, records)
  } catch (failure) {
    console.error('history: crawl records not saved', failure)
    return
  }
  const keys = records.map(keyOf)
  for (let index = 0; index < keys.length; index += 500) {
    meter.run(
      `INSERT INTO history_sent (key) SELECT value FROM json_each(?)
       WHERE true ON CONFLICT (key) DO NOTHING`,
      JSON.stringify(keys.slice(index, index + 500)),
    )
  }
}
