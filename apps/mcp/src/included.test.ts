import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { CommandError, saveClusterAlias } from '@seo/core/commands'
import { runResearch } from './included.ts'
import { researchStore } from './research-store.ts'
import type { ToolContext } from './tools/registry.ts'

// D1 on SQLite with every migration applied.
function database() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  const statement = (sql: string, args: unknown[]) => ({
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    run: async () => {
      const result = db.prepare(sql).run(...(args as never[]))
      return { meta: { changes: Number(result.changes) } }
    },
  })
  const d1 = {
    prepare: (sql: string) => ({
      ...statement(sql, []),
      bind: (...args: unknown[]) => statement(sql, args),
    }),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      for (const item of list) await item.run()
    },
  }
  return { db, d1: d1 as unknown as D1Database }
}

function account(headers: Record<string, string> = {}) {
  const { db, d1 } = database()
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run('u1', 0)
  db.prepare(
    `INSERT INTO billing (user_id, status, plan, period_end, updated_at)
     VALUES ('u1', 'active', 10, ?, 0)`,
  ).run(Date.UTC(2026, 11, 27))
  const env = {
    DB: d1,
    PUBLIC_URL: 'https://seoskill.example',
    STRIPE_PLAN_PRICES: '10:price_a,50:price_b,100:price_c,200:price_d',
    DATAFORSEO_LOGIN: 'shared-login',
    DATAFORSEO_PASSWORD: 'shared-password',
  } as unknown as Env
  const pending: Promise<unknown>[] = []
  const context = {
    env,
    userId: 'u1',
    beta: new Set(),
    directory: {},
    headers: new Headers(headers),
    waitUntil: (promise: Promise<unknown>) => pending.push(promise),
  } as unknown as ToolContext
  const used = (kind: string) =>
    (
      db
        .prepare(
          'SELECT COALESCE(SUM(amount), 0) AS n FROM usage WHERE kind = ?',
        )
        .get(kind) as { n: number }
    ).n
  const planUsed = () =>
    (
      (db
        .prepare('SELECT plan_used FROM balances WHERE user_id = ?')
        .get('u1') as { plan_used: number } | undefined) ?? { plan_used: 0 }
    ).plan_used
  return { db, context, pending, used, planUsed }
}

// A research call that reports what DataForSEO charged, and the keys it got.
const research =
  (costUsd: number, seen: Headers[]) => async (keys: Headers) => {
    seen.push(keys)
    return { text: 'Rows.', data: { costUsd } }
  }

test('research on included usage runs on the shared key and charges the plan', async () => {
  const { db, context, pending, used, planUsed } = account()
  const seen: Headers[] = []
  const input = { action: 'serp' as const, keywords: ['crm'] }
  // $2.60 of DataForSEO cost is $5.20 of the $10 plan's usage: past half.
  let { result, included } = await runResearch(
    context,
    input,
    research(2.6, seen),
  )
  assert.equal(included, true)
  assert.equal(seen[0]?.get('x-dataforseo-login'), 'shared-login')
  assert.equal(seen[0]?.get('x-dataforseo-password'), 'shared-password')
  assert.equal(seen[0]?.get('x-seo-included'), '1')
  assert.equal(planUsed(), 5_200_000)
  assert.match(result.text, /^Rows\.\n\nYou've used 50% of this month's usage/)
  await Promise.all(pending)
  // SEO Skill's own cost is recorded, not the marked-up amount.
  assert.equal(used('included_research_microusd'), 2_600_000)
  // The next call adds no second notice; a cache hit costs nothing.
  ;({ result } = await runResearch(context, input, research(0.01, seen)))
  assert.equal(result.text, 'Rows.')
  ;({ result } = await runResearch(context, input, research(0, seen)))
  assert.equal(result.text, 'Rows.')
  assert.equal(planUsed(), 5_220_000)
  // A failed call is charged what its error says was spent.
  const spent = Object.assign(new Error('failed'), { cost: 0.1 })
  await assert.rejects(
    runResearch(context, input, async () => {
      throw spent
    }),
    spent,
  )
  assert.equal(planUsed(), 5_420_000)
  // With nothing left, the call never runs.
  db.prepare('UPDATE balances SET plan_used = 10000000').run()
  const before = seen.length
  await assert.rejects(
    runResearch(context, input, research(1, seen)),
    (error: unknown) =>
      error instanceof CommandError && error.code === 'USAGE_LIMIT',
  )
  assert.equal(seen.length, before)
})

test("a person's own DataForSEO key, or an Ahrefs call, is never charged", async () => {
  const own = account({
    'x-dataforseo-login': 'own-login',
    'x-dataforseo-password': 'own-password',
  })
  const seen: Headers[] = []
  const ran = await runResearch(
    own.context,
    { action: 'serp', keywords: ['crm'] },
    research(1, seen),
  )
  assert.equal(ran.included, false)
  assert.equal(seen[0]?.get('x-dataforseo-login'), 'own-login')
  assert.equal(seen[0]?.has('x-seo-included'), false)
  assert.equal(own.planUsed(), 0)
  // Without a provider, a saved Ahrefs key takes the call.
  const ahrefs = account({ 'x-ahrefs-key': 'own-ahrefs' })
  const viaAhrefs = await runResearch(
    ahrefs.context,
    { action: 'ranked_keywords', keywords: [], target: 'example.com' },
    research(0, seen),
  )
  assert.equal(viaAhrefs.included, false)
  assert.equal(seen[1]?.has('x-dataforseo-login'), false)
})

// Usage left in the $10 plan, in micro-USD of usage.
const leave = (db: DatabaseSync, micro: number) =>
  db
    .prepare(
      'INSERT INTO balances (user_id, period_end, plan_used, updated_at) VALUES (?, ?, ?, 0)',
    )
    .run('u1', Date.UTC(2026, 11, 27), 10_000_000 - micro)

test('a call that could cost more than is left runs on the keywords that fit, or not at all', async () => {
  const { db, context, planUsed } = account()
  // 5 cents of usage: 10 overlap keywords could cost $0.08 at DataForSEO,
  // $0.16 of usage; 3 of them ($0.024, $0.048 of usage) fit, 4 do not.
  leave(db, 50_000)
  const keywords = Array.from({ length: 10 }, (_, i) => `crm ${i}`)
  const ran: string[][] = []
  const { result } = await runResearch(
    context,
    { action: 'serp_overlap', keywords },
    async (_keys, input) => {
      ran.push(input.keywords)
      return { text: 'Rows.', data: { costUsd: 0.008 } }
    },
  )
  assert.deepEqual(ran, [keywords.slice(0, 3)])
  assert.match(result.text, /covered the first 3 of the 10 keywords/)
  assert.equal(planUsed(), 10_000_000 - 50_000 + 16_000)
  // A call with no keywords to drop stops before it runs.
  await assert.rejects(
    runResearch(
      context,
      { action: 'competitors', keywords: [], target: 'example.com' },
      async () => {
        ran.push([])
        return { text: 'Rows.', data: { costUsd: 0 } }
      },
    ),
    (error: unknown) =>
      error instanceof CommandError &&
      error.code === 'USAGE_LIMIT' &&
      /could use more than the usage left/.test(error.message),
  )
  assert.equal(ran.length, 1)
})

test('calls running at once never hold more than is left', async () => {
  const { db, context } = account()
  // Room for one 5-keyword overlap at its worst case ($0.08 of usage),
  // not two.
  leave(db, 100_000)
  const keywords = Array.from({ length: 5 }, (_, i) => `crm ${i}`)
  let finish = () => {}
  const first = runResearch(
    context,
    { action: 'serp_overlap', keywords },
    () =>
      new Promise((done) => {
        finish = () => done({ text: 'First.', data: { costUsd: 0.01 } })
      }),
  )
  // Let the first call take its hold.
  await new Promise((done) => setImmediate(done))
  let second = 0
  const run = runResearch(
    context,
    { action: 'serp_overlap', keywords },
    async (_keys, input) => {
      second = input.keywords.length
      return { text: 'Second.', data: { costUsd: 0 } }
    },
  )
  // The second runs only on what the first's hold leaves: 1 keyword is
  // below the 2 an overlap needs, so it stops.
  await assert.rejects(
    run,
    (error: unknown) =>
      error instanceof CommandError && error.code === 'USAGE_LIMIT',
  )
  assert.equal(second, 0)
  finish()
  await first
  // The first's hold is released once it is charged.
  const held = db.prepare('SELECT COUNT(*) AS n FROM holds').get() as {
    n: number
  }
  assert.equal(held.n, 0)
})

test('reading back a queued clustering run costs nothing, even with no usage left, and the whole list reads the trimmed run', async () => {
  const { db, context, planUsed } = account()
  leave(db, 0)
  const keywords = Array.from({ length: 30 }, (_, i) => `crm ${i}`)
  // An earlier call had usage for the first 20 only.
  await saveClusterAlias(
    researchStore(context.env),
    'shared-login',
    'u1',
    'us',
    keywords,
    20,
  )
  const ran: string[][] = []
  const { included } = await runResearch(
    context,
    { action: 'serp_overlap', keywords },
    async (keys, input) => {
      assert.equal(keys.get('x-dataforseo-login'), 'shared-login')
      ran.push(input.keywords)
      return { text: 'Clusters.', data: { costUsd: 0 } }
    },
  )
  assert.equal(included, true)
  assert.deepEqual(ran, [keywords.slice(0, 20)])
  assert.equal(planUsed(), 10_000_000)
  // Another list was never queued, so with nothing left it stops.
  await assert.rejects(
    runResearch(
      context,
      { action: 'serp_overlap', keywords: keywords.map((k) => `${k} x`) },
      async () => ({ text: 'Clusters.', data: { costUsd: 0 } }),
    ),
    (error: unknown) =>
      error instanceof CommandError && error.code === 'USAGE_LIMIT',
  )
})

test('a tracked-search check with too little usage only reads back what an earlier check paid for', async () => {
  const { db, context, planUsed } = account()
  leave(db, 1_000)
  const seen: Headers[] = []
  const input = { action: 'serp' as const, keywords: [], target: 'example.com' }
  // The check reads queued searches back: marked read-back-only, no charge.
  const { included } = await runResearch(context, input, research(0, seen))
  assert.equal(included, true)
  assert.equal(seen[0]?.get('x-seo-readback'), '1')
  assert.equal(planUsed(), 10_000_000 - 1_000)
  // Nothing queued: the check refuses a new run with the usage message.
  await assert.rejects(
    runResearch(context, input, async () => {
      throw new CommandError('USAGE_LIMIT', 'nothing to read back')
    }),
    (error: unknown) =>
      error instanceof CommandError &&
      error.code === 'USAGE_LIMIT' &&
      !/nothing to read back/.test(error.message),
  )
  // With enough usage for a new check, it runs as usual.
  db.prepare('UPDATE balances SET plan_used = 0').run()
  await runResearch(context, input, research(0.07, seen))
  assert.equal(seen[1]?.has('x-seo-readback'), false)
  assert.equal(planUsed(), 140_000)
})

// ai_answers charged for answers the engine failed on after the call that
// queued them, though DataForSEO does not charge SEO Skill for those.
test('an AI answer the engine fails on gives its charge back once, to its own account', async () => {
  const { db, context, planUsed } = account()
  const topup = (user = 'u1') =>
    (
      (db.prepare('SELECT topup FROM balances WHERE user_id = ?').get(user) as
        | { topup: number }
        | undefined) ?? { topup: 0 }
    ).topup
  const answers = (data: Record<string, unknown>) => async () => ({
    text: 'Answers.',
    data: { costUsd: 0, ...data },
  })
  await runResearch(
    context,
    {
      action: 'ai_answers',
      keywords: ['which crm is best'],
      target: 'example.com',
    },
    answers({
      costUsd: 0.0048,
      taskCosts: { 'gemini:a1': 0.0024, 'google_ai_overview:b2': 0.0024 },
    }),
  )
  assert.equal(planUsed(), 9_600)
  const readBack = {
    action: 'ai_answers' as const,
    keywords: [],
    tasks: ['gemini:a1', 'google_ai_overview:b2'],
    target: 'example.com',
  }
  // Another account naming the same task gets nothing back.
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run('u2', 0)
  db.prepare(
    'INSERT INTO balances (user_id, topup, updated_at) VALUES (?, 1000000, 0)',
  ).run('u2')
  await runResearch(
    { ...context, userId: 'u2' },
    readBack,
    answers({ failedTasks: ['gemini:a1'] }),
  )
  assert.equal(topup('u2'), 1_000_000)
  // The read-back that finds the failure gives the $0.0048 charge back;
  // reading it again gives nothing more.
  for (let read = 0; read < 2; read += 1) {
    await runResearch(
      context,
      readBack,
      answers({ failedTasks: ['gemini:a1'] }),
    )
    assert.equal(topup(), 4_800)
  }
  assert.equal(planUsed(), 9_600)
})
