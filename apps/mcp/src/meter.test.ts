import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { addTopUp, charge, spendable, usageOf } from './meter.ts'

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
  return {
    db,
    d1: {
      prepare: (sql: string) => ({
        ...statement(sql, []),
        bind: (...args: unknown[]) => statement(sql, args),
      }),
    } as unknown as D1Database,
  }
}

const PERIOD_END = Date.UTC(2026, 11, 27)

function account(plan: number | null) {
  const { db, d1 } = database()
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run('u1', 0)
  if (plan) {
    db.prepare(
      `INSERT INTO billing (user_id, status, plan, period_end, updated_at)
       VALUES ('u1', 'active', ?, ?, 0)`,
    ).run(plan, PERIOD_END)
  }
  const env = {
    DB: d1,
    PUBLIC_URL: 'https://seoskill.example',
  } as unknown as Env
  return { db, env }
}

test('a $10 plan charges its usage, shows each notice once, then top-ups', async () => {
  const { env } = account(10)
  // $10 of usage on the $10 plan. $2.00 of DataForSEO cost is $4.00 of
  // usage: 60% left, so no notice yet.
  let result = await charge(env, 'u1', 2)
  assert.equal(result.usage.percentLeft, 60)
  assert.equal(result.notice, null)
  // $0.60 more is $1.20: $5.20 used, past half.
  result = await charge(env, 'u1', 0.6)
  assert.equal(result.usage.percentLeft, 48)
  assert.match(
    result.notice ?? '',
    /used 50% of this month's usage \(resets 27 Dec\)/,
  )
  // A small call after it adds no second 50% notice.
  result = await charge(env, 'u1', 0.01)
  assert.equal(result.notice, null)
  // $1.70 more ($3.40) passes 80%.
  result = await charge(env, 'u1', 1.7)
  assert.match(result.notice ?? '', /used 80%/)
  // A $10 top-up is used only once the plan's usage is gone.
  await addTopUp(env, 'u1', 10)
  result = await charge(env, 'u1', 0.6)
  assert.equal(result.usage.topUpUsd, 10)
  assert.equal(result.usage.percentLeft, 1)
  // $1.00 more ($2.00) finishes the plan's $0.18 left and takes $1.82 of
  // the top-up. Top-ups extend the plan, so no 100% notice.
  result = await charge(env, 'u1', 1)
  assert.equal(result.usage.percentLeft, 0)
  assert.equal(result.usage.topUpUsd, 8.18)
  assert.equal(result.notice, null)
  assert.equal(result.usage.empty, false)
  // The rest of the top-up and more: the call that ran past what was left
  // still costs it all, and nothing is left.
  result = await charge(env, 'u1', 10)
  assert.equal(result.usage.empty, true)
  assert.match(result.notice ?? '', /used all of this month's usage/)
  assert.equal(await spendable(env, 'u1'), 0)
})

test('a new period resets the plan usage and its notices', async () => {
  const { db, env } = account(50)
  // The $50 plan includes $50. $20.50 of cost is $41: 18% left.
  let result = await charge(env, 'u1', 20.5)
  assert.equal(result.usage.percentLeft, 18)
  assert.match(result.notice ?? '', /used 80%/)
  // Stripe starts the next period.
  db.prepare('UPDATE billing SET period_end = ? WHERE user_id = ?').run(
    PERIOD_END + 31 * 86_400_000,
    'u1',
  )
  const usage = await usageOf(env, 'u1', false)
  assert.equal(usage.percentLeft, 100)
  assert.equal(
    usage.resetsAt,
    new Date(PERIOD_END + 31 * 86_400_000).toISOString(),
  )
  // The first charge of the new period counts from zero, and the 80%
  // notice can show again later in it.
  result = await charge(env, 'u1', 1)
  assert.equal(result.usage.percentLeft, 96)
  result = await charge(env, 'u1', 19)
  assert.match(result.notice ?? '', /used 80%/)
})

test('the free credit is spent before the plan and an account without either has nothing', async () => {
  const { db, env } = account(null)
  assert.equal(await spendable(env, 'u1'), 0)
  assert.equal((await usageOf(env, 'u1', false)).empty, true)
  db.prepare(
    "INSERT INTO credits (user_id, state, updated_at) VALUES ('u1', 'granted', 0)",
  ).run()
  db.prepare(
    "INSERT INTO balances (user_id, credit, updated_at) VALUES ('u1', 1000000, 0)",
  ).run()
  // $0.30 of cost is $0.60 of the $1 credit.
  const result = await charge(env, 'u1', 0.3)
  assert.equal(result.usage.creditPercentLeft, 40)
  assert.equal(result.usage.plan, null)
  assert.match(result.notice ?? '', /used 50% of free credit/)
})

test('concurrent charges overflow cleanly from credit into topup without negative credit', async () => {
  const { db, env } = account(null)
  db.prepare(
    "INSERT INTO credits (user_id, state, updated_at) VALUES ('u1', 'granted', 0)",
  ).run()
  db.prepare(
    `INSERT INTO balances (user_id, period_end, plan_used, topup, credit, notified, updated_at)
     VALUES ('u1', NULL, 0, 5000000, 1000000, 0, 0)`,
  ).run()
  await Promise.all([charge(env, 'u1', 0.5), charge(env, 'u1', 0.5)])
  const row = db
    .prepare('SELECT credit, topup FROM balances WHERE user_id = ?')
    .get('u1') as { credit: number; topup: number }
  assert.equal(row.credit, 0)
  assert.equal(row.topup, 4_000_000)
})
