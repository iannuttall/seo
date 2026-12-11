import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { claimTestimonialAsk } from './testimonial.ts'

// D1 on SQLite with every migration applied.
function database() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...next: unknown[]) => statement(sql, next),
    first: async () =>
      db.prepare(sql).get(...(args as (string | number | null)[])) ?? null,
    all: async () => ({
      results: db.prepare(sql).all(...(args as (string | number | null)[])),
    }),
    run: async () => ({
      meta: {
        changes: Number(
          db.prepare(sql).run(...(args as (string | number | null)[])).changes,
        ),
      },
    }),
  })
  const d1 = {
    prepare: (sql: string) => statement(sql),
    batch: async (list: ReturnType<typeof statement>[]) =>
      Promise.all(list.map((item) => item.all())),
  }
  return { db, env: { DB: d1 } as unknown as Env }
}

const NOW = Date.parse('2026-12-10T12:00:00Z')

// A progress point whose 13 weeks start on start, with these clicks.
const point = (
  week: string,
  savedAt: string,
  start: string,
  clicks: number[],
) =>
  JSON.stringify({
    week,
    saved_at: savedAt,
    end_date: week,
    definition: {},
    snapshot: {
      periods: [],
      weeks: clicks.map((n, i) => ({
        week: new Date(Date.parse(start) + i * 7 * 86_400_000)
          .toISOString()
          .slice(0, 10),
        all: { clicks: n, impressions: n * 20 },
      })),
      pages: [],
      pages_host: null,
      pages_capped: false,
      searches: [],
    },
  })

// A baseline from 3 Sep, a middle point and the latest week's.
function seed(db: DatabaseSync, user: string, latest: number[]) {
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run(user, 0)
  const add = db.prepare(
    'INSERT INTO site_progress (user_id, property, week, point) VALUES (?, ?, ?, ?)',
  )
  const site = 'sc-domain:example.com'
  add.run(
    user,
    site,
    '2026-09-07',
    point(
      '2026-09-07',
      '2026-09-03T10:00:00Z',
      '2026-06-08',
      Array(13).fill(310),
    ),
  )
  add.run(
    user,
    site,
    '2026-10-05',
    point(
      '2026-10-05',
      '2026-10-05T10:00:00Z',
      '2026-07-06',
      Array(13).fill(900),
    ),
  )
  add.run(
    user,
    site,
    '2026-12-07',
    point('2026-12-07', '2026-12-07T10:00:00Z', '2026-09-07', latest),
  )
}

test('a site up since its baseline is asked about once, a falling one never', async () => {
  const { db, env } = database()
  seed(
    db,
    'up',
    [300, 300, 310, 320, 400, 450, 500, 520, 600, 650, 700, 720, 840],
  )
  // The baseline's last 4 weeks against the latest 4, not the middle point.
  assert.deepEqual(await claimTestimonialAsk(env, 'up', 'agent', NOW), {
    site: 'sc-domain:example.com',
    kind: 'clicks',
    from: 1240,
    to: 2910,
    since: '2026-09-03',
  })
  assert.equal(await claimTestimonialAsk(env, 'up', 'email', NOW + 1000), null)
  // Far above the baseline, but the latest 4 weeks are below the 4 before.
  seed(
    db,
    'down',
    [300, 300, 310, 320, 400, 1200, 1200, 1200, 1200, 900, 900, 900, 900],
  )
  assert.equal(await claimTestimonialAsk(env, 'down', 'agent', NOW), null)
})
