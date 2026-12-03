import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { type CommandDeps, runNext } from '@seo/core/commands'
import { siteContext } from './context.ts'

// D1 on SQLite with every migration applied.
function database() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, 0)').run('u1')
  const statement = (sql: string, args: unknown[]) => ({
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => {
      db.prepare(sql).run(...(args as never[]))
      return { meta: {} }
    },
  })
  return {
    prepare: (sql: string) => ({
      ...statement(sql, []),
      bind: (...args: unknown[]) => statement(sql, args),
    }),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      for (const item of list) await item.run()
    },
  } as unknown as D1Database
}

const site = 'sc-domain:example.com'
const saved = [
  '## What it sells',
  'Invoice software for freelancers, with a free plan and a Pro plan.',
  '## Goals',
  'More Pro trials from search.',
  '## AI questions',
  'What is the best invoice app for freelancers?',
  'Which invoice app works with Stripe?',
].join('\n')

// The bug that hit a user: an agent passed context "read" to read the
// business context, and it replaced the whole context with that word.
test('a business context save that looks like a mistake is refused, and every replaced one can be put back', async () => {
  const store = siteContext({ DB: database() } as Env, 'u1')
  let day = 0
  const deps = {
    now: () => new Date(Date.UTC(2026, 11, 1 + day++)),
    call: (command: string, args?: Record<string, unknown>) =>
      `${command} ${JSON.stringify(args ?? {})}`,
    searchAnalytics: async () => ({ rows: [] }),
    context: store,
    issues: { read: async () => [], write: async () => undefined },
  } as unknown as CommandDeps

  await runNext({ site, context: saved }, deps)
  await assert.rejects(
    runNext({ site, context: 'read' }, deps),
    /"read" is not a business context.*history/,
  )
  // A rewrite that drops the approved AI questions.
  const rewrite = saved.split('\n## AI questions')[0] ?? ''
  await assert.rejects(
    runNext({ site, context: rewrite }, deps),
    /leaves out what the saved one has under "## AI questions".*confirm true/,
  )
  assert.equal((await store.read(site))?.text, saved)
  assert.deepEqual(await store.versions(site), [])

  const replaced = await runNext(
    { site, context: rewrite, confirm: true },
    deps,
  )
  const [kept] = await store.versions(site)
  assert.equal(kept?.text, saved)
  assert.match(replaced.text, new RegExp(`kept as version ${kept?.id}`))

  const history = await runNext({ site, history: true }, deps)
  assert.match(history.text, /sections: What it sells, Goals\)/)
  assert.match(history.text, /sections: What it sells, Goals, AI questions/)

  await runNext({ site, restore: kept?.id }, deps)
  assert.equal((await store.read(site))?.text, saved)
  // Restoring kept the rewrite, so it can be undone too.
  assert.equal((await store.versions(site))[0]?.text, rewrite)

  // Saving the same text keeps no version; only the newest 20 stay.
  await runNext({ site, context: saved }, deps)
  assert.equal((await store.versions(site)).length, 2)
  for (let n = 0; n < 25; n++) {
    await runNext({ site, context: `${saved}\n## Notes\nEdit ${n}` }, deps)
  }
  const versions = await store.versions(site)
  assert.equal(versions.length, 20)
  assert.match(versions[0]?.text ?? '', /Edit 23$/)
  assert.match(versions[19]?.text ?? '', /Edit 4$/)
})
