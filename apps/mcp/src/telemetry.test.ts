import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { countRun, events } from './telemetry.ts'

test('events carry no site, URL or input values', () => {
  const sent = events({
    tool: 'seo_page',
    args: { url: 'https://example.com/secret' },
    userAgent: 'claude-code/2.0',
    failure: 'NO_ACCESS',
    now: new Date('2026-10-14T00:00:00Z'),
  })
  assert.deepEqual(
    sent.map((event) => event.event),
    ['audit_start', 'audit_failed'],
  )
  assert.equal(sent[1]?.failureReason, 'property_not_found')
  assert.equal(sent[1]?.agent, 'claude-code')
  assert.equal(sent[1]?.cohort, '2026-W42')
  assert.ok(!JSON.stringify(sent).includes('example.com'))
})

// D1 on SQLite with every migration applied.
function database() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  db.exec('PRAGMA foreign_keys = ON')
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...next: unknown[]) => statement(sql, next),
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
    batch: async (list: ReturnType<typeof statement>[]) => {
      const out = []
      for (const item of list) out.push(await item.run())
      return out
    },
  }
  return { db, env: { DB: d1 } as unknown as Env }
}

test('hosted runs count per account, and a first audit once', async () => {
  const { db, env } = database()
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run('a', 1)
  const sent: Array<Record<string, unknown>> = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)))
    return new Response(null, { status: 204 })
  }) as typeof fetch
  try {
    const run = (
      tool: string,
      args: Record<string, unknown>,
      failure: null | 'INTERNAL',
    ) =>
      countRun(env, {
        userId: 'a',
        tool,
        args: { site: 'example.com', ...args },
        userAgent: 'claude-code/2.0',
        failure,
      })
    await run('seo_sites', {}, null)
    await run('seo_report', { section: 'quick-wins' }, 'INTERNAL')
    await run('seo_next', {}, null)
    await run('seo_next', {}, null)
  } finally {
    globalThis.fetch = realFetch
  }
  assert.deepEqual(
    sent.filter((event) => event.event === 'first_audit_complete').length,
    1,
  )
  assert.deepEqual(
    db
      .prepare('SELECT tool, report, error, runs FROM tool_runs ORDER BY tool')
      .all()
      .map((row) => ({ ...row })),
    [
      { tool: 'seo_next', report: 'next-step', error: '', runs: 2 },
      { tool: 'seo_report', report: 'quick-wins', error: 'INTERNAL', runs: 1 },
      { tool: 'seo_sites', report: '', error: '', runs: 1 },
    ],
  )
  assert.ok(!JSON.stringify(sent).includes('example.com'))
  assert.ok(!JSON.stringify(sent).includes('"a"'))
})
