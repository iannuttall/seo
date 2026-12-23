import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { type Google, runChecks, saveState } from './audit/checks.ts'
import type { Meter } from './audit/meter.ts'
import { analyse } from './audit/rules.ts'
import { DISPOSABLE, migrate } from './audit/schema.ts'
import type { Run } from './audit/site-audit.ts'

function openAuditDb() {
  const db = new DatabaseSync(':memory:')
  const sql = {
    exec: <T extends Record<string, SqlStorageValue>>(
      query: string,
      ...bindings: unknown[]
    ) => {
      if (!bindings.length && query.includes(';')) {
        db.exec(query)
        return { toArray: () => [] as T[], rowsRead: 0, rowsWritten: 0 }
      }
      const stmt = db.prepare(query)
      if (/^\s*(SELECT|EXPLAIN|PRAGMA)\b/i.test(query)) {
        const rows = stmt.all(...(bindings as never[])) as T[]
        return {
          toArray: () => rows,
          rowsRead: rows.length,
          rowsWritten: 0,
        }
      }
      const info = stmt.run(...(bindings as never[]))
      return {
        toArray: () => [] as T[],
        rowsRead: 0,
        rowsWritten: Number(info.changes ?? 0),
      }
    },
  } as unknown as SqlStorage
  migrate(sql)
  const meter = {
    rowsRead: 0,
    rowsWritten: 0,
    all<T extends Record<string, SqlStorageValue>>(
      query: string,
      ...bindings: unknown[]
    ): T[] {
      const cursor = sql.exec<T>(query, ...bindings)
      const rows = cursor.toArray()
      meter.rowsRead += cursor.rowsRead
      meter.rowsWritten += cursor.rowsWritten
      return rows
    },
    each<T extends Record<string, SqlStorageValue>>(
      query: string,
      ...bindings: unknown[]
    ): Iterable<T> {
      return meter.all<T>(query, ...bindings)
    },
    one<T extends Record<string, SqlStorageValue>>(
      query: string,
      ...bindings: unknown[]
    ): T | null {
      return meter.all<T>(query, ...bindings)[0] ?? null
    },
    run(query: string, ...bindings: unknown[]): void {
      meter.all(query, ...bindings)
    },
    sync: async () => undefined,
    transaction: <T>(fn: () => T) => fn(),
  } as unknown as Meter
  meter.run(DISPOSABLE)
  return { db, meter }
}

test('SiteAudit schema keeps pages_state_depth on the active pages table across renames and indexes checks queries', () => {
  const { db, meter } = openAuditDb()
  // Simulate a second crawl replacing pages -> pages_prev.
  meter.run('DROP TABLE IF EXISTS pages_prev')
  meter.run('DROP INDEX IF EXISTS pages_state_depth')
  meter.run('ALTER TABLE pages RENAME TO pages_prev')
  meter.run(DISPOSABLE)

  const pagesIndexes = (
    db
      .prepare(
        "SELECT name, tbl_name FROM sqlite_master WHERE type = 'index' AND name = 'pages_state_depth'",
      )
      .all() as { name: string; tbl_name: string }[]
  ).map((row) => ({ name: row.name, tbl_name: row.tbl_name }))
  assert.deepEqual(pagesIndexes, [
    { name: 'pages_state_depth', tbl_name: 'pages' },
  ])

  const plan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT url FROM pages WHERE state = 'queued' ORDER BY depth, url LIMIT 200",
    )
    .all() as { detail: string }[]
  assert.match(plan.map((r) => r.detail).join(' '), /pages_state_depth/)
})

test('SiteAudit analyse detects all five link rules in a single pass with exact targets', async () => {
  const { meter } = openAuditDb()
  const now = Date.UTC(2026, 11, 10, 12, 0, 0)
  meter.run(
    `INSERT INTO run (id, status, started_at, concurrency, max_pages, render)
     VALUES ('run-1', 'running', ?, 4, 500, 'off')`,
    now - 60_000,
  )
  const insertPage = (row: {
    url: string
    state?: string
    status?: number | null
    location?: string | null
    error?: string | null
    inSitemap?: boolean
    links?: (string | { u: string; m?: number })[]
  }) => {
    meter.run(
      `INSERT INTO pages (
        url, state, depth, in_sitemap, status, location, error, content_type,
        title, description, h1, words, links
      ) VALUES (?, ?, 0, ?, ?, ?, ?, 'text/html', 'Page title here', 'A good meta description for this page.', 'Heading', 400, ?)`,
      row.url,
      row.state ?? 'fetched',
      row.inSitemap ? 1 : 0,
      row.status ?? 200,
      row.location ?? null,
      row.error ?? null,
      row.links
        ? JSON.stringify(
            row.links.map((entry) =>
              typeof entry === 'string' ? { u: entry, a: 'link' } : entry,
            ),
          )
        : null,
    )
  }

  // Homepage links to an OK page, a 404, a 301 redirect, a failed fetch, and a broken markdown copy.
  insertPage({
    url: 'https://example.com/',
    inSitemap: true,
    links: [
      'https://example.com/ok',
      'https://example.com/missing',
      'https://example.com/old',
      'https://example.com/broken',
      { u: 'https://example.com/guide.md', m: 1 },
    ],
  })
  insertPage({
    url: 'https://example.com/ok',
    inSitemap: true,
    links: ['https://example.com/'],
  })
  insertPage({ url: 'https://example.com/missing', status: 404 })
  insertPage({
    url: 'https://example.com/old',
    status: 301,
    location: 'https://example.com/ok',
  })
  insertPage({
    url: 'https://example.com/broken',
    state: 'failed',
    status: null,
    error: 'timed out',
  })
  // Sitemap page nobody links to.
  insertPage({ url: 'https://example.com/orphan', inSitemap: true })
  insertPage({ url: 'https://example.com/guide.md', status: 404 })

  const env = {
    DB: {
      prepare: () => ({
        bind: () => ({ first: async () => null }),
      }),
    },
  } as unknown as Env
  const run = meter.one<Run>('SELECT * FROM run')
  assert.ok(run)
  await analyse(meter, run, 'done', now, env, {
    user_id: 'u1',
    property: 'sc-domain:example.com',
  })

  const open = meter.all<{ rule: string; subject: string }>(
    "SELECT rule, subject FROM findings WHERE state = 'open' ORDER BY rule, subject",
  )
  const byRule = (rule: string) =>
    open.filter((row) => row.rule === rule).map((row) => row.subject)
  assert.deepEqual(byRule('link_to_error'), ['https://example.com/missing'])
  assert.deepEqual(byRule('link_to_redirect'), ['https://example.com/old'])
  assert.deepEqual(byRule('link_failed'), ['https://example.com/broken'])
  assert.deepEqual(byRule('markdown_copy_broken'), [
    'https://example.com/guide.md',
  ])
  assert.deepEqual(byRule('sitemap_page_unlinked'), [
    'https://example.com/orphan',
  ])
})

test('SiteAudit runChecks picks due URLs through indexed UNION and clears live_changed_at', async (t) => {
  const { meter } = openAuditDb()
  const now = Date.UTC(2026, 11, 10, 18, 0, 0)
  // runChecks ends a wake a minute after it starts by the real clock.
  t.mock.timers.enable({ apis: ['Date'], now })
  // Set today's Pacific date so refreshDay does not hit Search Console.
  saveState(meter, { day: '2026-12-10', next_at: now - 1_000 })
  meter.run(
    `INSERT INTO checks (url, in_sitemap, clicks, impressions, prev_clicks, lost, top, checked_at, due_at, live_changed_at)
     VALUES ('https://example.com/changed', 1, 50, 500, 50, 0, 1, ?, ?, ?)`,
    now - 10_000,
    now + 86_400_000,
    now - 5_000,
  )
  meter.run(
    `INSERT INTO checks (url, in_sitemap, clicks, impressions, prev_clicks, lost, top, checked_at, due_at)
     VALUES ('https://example.com/fresh', 1, 10, 100, 10, 0, 0, ?, ?)`,
    now - 10_000,
    now + 86_400_000,
  )

  const inspected: string[] = []
  const google = {
    properties: async () => ['sc-domain:example.com'],
    inspect: async (_property: string, url: string) => {
      inspected.push(url)
      return {
        inspectionResult: {
          indexStatusResult: {
            verdict: 'PASS',
            coverageState: 'Submitted and indexed',
          },
        },
      }
    },
    searchAnalytics: () => {
      throw new Error('unexpected searchAnalytics call')
    },
  } as unknown as Google

  const outcome = await runChecks(
    meter,
    {
      property: 'sc-domain:example.com',
      origin: 'https://example.com',
      scope: '/',
    },
    google,
    now,
  )

  assert.equal(outcome.changed, true)
  assert.deepEqual(inspected, ['https://example.com/changed'])
  const row = meter.one<{ live_changed_at: number | null }>(
    "SELECT live_changed_at FROM checks WHERE url = 'https://example.com/changed'",
  )
  assert.equal(row?.live_changed_at, null)
  assert.ok(outcome.next !== null && outcome.next > now)
})
