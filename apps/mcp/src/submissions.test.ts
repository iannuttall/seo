import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { addTopUp, spendable, usageOf } from './meter.ts'
import { includedSubmissions, settleSubmissions } from './submissions.ts'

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
    execute: () => ({
      meta: {
        changes: Number(db.prepare(sql).run(...(args as never[])).changes),
      },
    }),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => {
      const result = db.prepare(sql).run(...(args as never[]))
      return { meta: { changes: Number(result.changes) } }
    },
  })
  return {
    db,
    d1: {
      batch: async (statements: { execute: () => unknown }[]) => {
        db.exec('BEGIN')
        try {
          const results = statements.map((statement) => statement.execute())
          db.exec('COMMIT')
          return results
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      },
      prepare: (sql: string) => ({
        ...statement(sql, []),
        bind: (...args: unknown[]) => statement(sql, args),
      }),
    } as unknown as D1Database,
  }
}

// Index My Site with one job whose URL statuses the test sets.
function indexMySite() {
  const jobs = new Map<string, { status: string }[]>()
  const keys = new Map<string, string>()
  let created = 0
  const body = (id: string) => ({
    id,
    name: '',
    createdAt: 0,
    total: jobs.get(id)?.length ?? 0,
    counts: {},
    backgroundPending: 0,
    creditsPerUrl: 1,
    options: { fast: false, bing: false },
    guidance: { phase: 'checking_pages', message: '' },
    urls: (jobs.get(id) ?? []).map((url, i) => ({
      id: `${id}-${i}`,
      url: `https://example.com/${i}`,
      status: url.status,
    })),
  })
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const path = new URL(String(input)).pathname
    if (init?.method === 'POST' && path === '/api/indexing/jobs') {
      const key = new Headers(init.headers).get('idempotency-key') as string
      let id = keys.get(key)
      if (!id) {
        created += 1
        id = `job${created}`
        keys.set(key, id)
        const { urls } = JSON.parse(String(init.body)) as { urls: string[] }
        jobs.set(
          id,
          urls.map(() => ({ status: 'checking_page' })),
        )
      }
      return Response.json({ job: body(id) })
    }
    const id = path.split('/').pop() as string
    return Response.json({ job: body(id) })
  }) as typeof fetch
  return { jobs, created: () => created }
}

function account(plan: number | null) {
  const { db, d1 } = database()
  for (const id of ['u1', 'u2']) {
    db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run(id, 0)
  }
  if (plan) {
    db.prepare(
      `INSERT INTO billing (user_id, status, plan, period_end, updated_at)
       VALUES ('u1', 'active', ?, ?, 0)`,
    ).run(plan, Date.now() + 86_400_000 * 20)
  }
  const env = {
    DB: d1,
    PUBLIC_URL: 'https://seoskill.example',
    INDEXMYSITE_API_KEY: 'test',
  } as unknown as Env
  return { db, env }
}

const urls = (n: number) =>
  Array.from({ length: n }, (_, i) => `https://example.com/${i}`)

test('a plan pays 10 cents a sent URL and gets skipped and failed URLs back', async () => {
  const ims = indexMySite()
  const { db, env } = account(10)
  let charged = 0
  const plan = await includedSubmissions(env, 'u1', (micro) => {
    charged += micro
  })
  assert.ok(plan)
  db.exec(`CREATE TRIGGER debit_failure BEFORE INSERT ON balances
    BEGIN SELECT RAISE(ABORT, 'simulated balance failure'); END`)
  await assert.rejects(
    plan.createJob({ urls: urls(5) }, 'key-00000001'),
    /simulated balance failure/,
  )
  // The receipt rolls back with the failed debit; a retry can recover the
  // already-created provider job and charge it exactly once.
  assert.equal(
    db.prepare('SELECT charged FROM included_submissions').get()?.charged,
    0,
  )
  assert.equal(await spendable(env, 'u1'), 10_000_000)
  db.exec('DROP TRIGGER debit_failure')
  const job = await plan.createJob({ urls: urls(5) }, 'key-00000001')
  // Charged for all five while the pages are checked: $0.50 of $10.
  assert.equal(charged, 500_000)
  assert.equal(await spendable(env, 'u1'), 9_500_000)
  // A retried send returns the same job and charges nothing more.
  await plan.createJob({ urls: urls(5) }, 'key-00000001')
  assert.equal(ims.created(), 1)
  assert.equal(await spendable(env, 'u1'), 9_500_000)
  // Index My Site sent three, skipped a duplicate and one failed.
  ims.jobs.set(job.id, [
    { status: 'submitted' },
    { status: 'submitted' },
    { status: 'indexed' },
    { status: 'skipped' },
    { status: 'failed' },
  ])
  await Promise.all([plan.job(job.id), plan.job(job.id)])
  assert.equal(charged, 300_000)
  assert.equal(await spendable(env, 'u1'), 9_700_000)
  // Reading it again charges nothing more.
  await plan.job(job.id)
  assert.equal(await spendable(env, 'u1'), 9_700_000)
  assert.equal((await usageOf(env, 'u1', false)).percentLeft, 97)
  assert.equal(
    db
      .prepare(
        "SELECT SUM(amount) AS n FROM usage WHERE kind = 'included_indexmysite_credits'",
      )
      .get()?.n,
    3,
  )
})

test('another account cannot read the job, and no plan means no submissions', async () => {
  indexMySite()
  const { env } = account(50)
  const plan = await includedSubmissions(env, 'u1')
  const job = await (plan as NonNullable<typeof plan>).createJob(
    { urls: urls(1) },
    'key-00000002',
  )
  assert.equal(await includedSubmissions(env, 'u2'), null)
  await addTopUp(env, 'u2', 10)
  assert.equal(await includedSubmissions(env, 'u2'), null)
  // A gifted plan sends too, but the job is still u1's.
  await env.DB.prepare(
    'INSERT INTO gifts (user_id, plan, starts_at) VALUES (?, ?, ?)',
  )
    .bind('u2', 10, Date.now() - 1000)
    .run()
  const gifted = await includedSubmissions(env, 'u2')
  assert.ok(gifted)
  await assert.rejects(gifted.job(job.id), /sent no Index My Site job/)
})

test('a plan charges per URL, refuses Fast and Bing, and refunds pages Google did not index', async () => {
  const ims = indexMySite()
  const { env } = account(10)
  const plan = await includedSubmissions(env, 'u1')
  assert.ok(plan)
  for (const extra of [{ fast: true }, { bing: true }]) {
    await assert.rejects(
      plan.createJob({ urls: urls(2), ...extra }, 'key-00000005'),
      /not available on a plan/,
    )
  }
  assert.equal(ims.created(), 0)
  assert.equal(await spendable(env, 'u1'), 10_000_000)
  const job = await plan.createJob({ urls: urls(2) }, 'key-00000006')
  assert.equal(await spendable(env, 'u1'), 9_800_000)
  // not_indexed is not final, so it keeps its charge until the last check.
  ims.jobs.set(job.id, [{ status: 'indexed' }, { status: 'not_indexed' }])
  await plan.job(job.id)
  assert.equal(await spendable(env, 'u1'), 9_800_000)
  // Index My Site refunded its credit after the final check: so do we, once.
  ims.jobs.set(job.id, [{ status: 'indexed' }, { status: 'refunded' }])
  const read = await plan.job(job.id)
  assert.equal(await spendable(env, 'u1'), 9_900_000)
  await plan.job(job.id)
  await settleSubmissions(env, Date.now() + 3_600_000)
  assert.equal(await spendable(env, 'u1'), 9_900_000)
  assert.deepEqual(
    read.urls.map((url) => url.status),
    ['indexed', 'refunded'],
  )
  assert.equal(read.onPlan, true)
})

test('the hourly settle refunds a page that ends not indexed', async () => {
  const ims = indexMySite()
  const { env } = account(10)
  const plan = await includedSubmissions(env, 'u1')
  const job = await (plan as NonNullable<typeof plan>).createJob(
    { urls: urls(3) },
    'key-00000009',
  )
  ims.jobs.set(job.id, [
    { status: 'indexed' },
    { status: 'not_indexed' },
    { status: 'not_indexed' },
  ])
  await settleSubmissions(env, Date.now() + 3_600_000)
  assert.equal(await spendable(env, 'u1'), 9_700_000)
  ims.jobs.set(job.id, [
    { status: 'indexed' },
    { status: 'refunded' },
    { status: 'refunded' },
  ])
  await settleSubmissions(env, Date.now() + 7_200_000)
  await settleSubmissions(env, Date.now() + 10_800_000)
  assert.equal(await spendable(env, 'u1'), 9_900_000)
})

test('a send larger than the usage left sends nothing', async () => {
  const ims = indexMySite()
  const { env } = account(10)
  const plan = await includedSubmissions(env, 'u1')
  await assert.rejects(
    (plan as NonNullable<typeof plan>).createJob(
      { urls: urls(101) },
      'key-00000003',
    ),
    (error: Error & { code?: string }) => error.code === 'USAGE_LIMIT',
  )
  assert.equal(ims.created(), 0)
  assert.equal(await spendable(env, 'u1'), 10_000_000)
})

test('the hourly settle gives back skipped URLs nobody read back', async () => {
  const ims = indexMySite()
  const { db, env } = account(10)
  const plan = await includedSubmissions(env, 'u1')
  const job = await (plan as NonNullable<typeof plan>).createJob(
    { urls: urls(2) },
    'key-00000004',
  )
  ims.jobs.set(job.id, [{ status: 'submitted' }, { status: 'skipped' }])
  await settleSubmissions(env, Date.now() + 3_600_000)
  assert.equal(await spendable(env, 'u1'), 9_900_000)
  const row = db
    .prepare('SELECT settled, charged FROM included_submissions')
    .get() as { settled: number; charged: number }
  assert.deepEqual({ ...row }, { settled: 0, charged: 100_000 })
  // A provider failure after submission is also refunded by the cron.
  ims.jobs.set(job.id, [{ status: 'failed' }, { status: 'skipped' }])
  await settleSubmissions(env, Date.now() + 7_200_000)
  assert.equal(await spendable(env, 'u1'), 10_000_000)
})

test('submission refunds restore free credit and preserve top-ups across a plan reset', async () => {
  const ims = indexMySite()
  const { db, env } = account(10)
  db.exec(`INSERT INTO credits (user_id, state, updated_at) VALUES ('u1', 'granted', 0);
    INSERT INTO balances (user_id, credit, updated_at) VALUES ('u1', 1000000, 0);`)
  await addTopUp(env, 'u1', 2)
  const plan = await includedSubmissions(env, 'u1')
  assert.ok(plan)
  const job = await plan.createJob({ urls: urls(115) }, 'key-00000007')
  let usage = await usageOf(env, 'u1', false)
  assert.equal(usage.creditPercentLeft, 0)
  assert.equal(usage.percentLeft, 0)
  assert.equal(usage.topUpUsd, 1.5)
  ims.jobs.set(
    job.id,
    urls(115).map(() => ({ status: 'skipped' })),
  )
  await plan.job(job.id)
  usage = await usageOf(env, 'u1', false)
  assert.equal(usage.creditPercentLeft, 100)
  assert.equal(usage.percentLeft, 100)
  assert.equal(usage.topUpUsd, 2)

  const second = await plan.createJob({ urls: urls(20) }, 'key-00000008')
  db.exec(
    'UPDATE billing SET period_end = period_end + 86400000; UPDATE balances SET period_end = (SELECT period_end FROM billing), plan_used = 2000000',
  )
  ims.jobs.set(
    second.id,
    urls(20).map(() => ({ status: 'failed' })),
  )
  await plan.job(second.id)
  usage = await usageOf(env, 'u1', false)
  assert.equal(usage.creditPercentLeft, 100)
  assert.equal(usage.percentLeft, 80)
  assert.equal(usage.topUpUsd, 3)
})
