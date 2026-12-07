import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import type { SubmissionResults } from './alerts/registry.ts'
import { addTopUp, spendable, usageOf } from './meter.ts'
import {
  includedSubmissions,
  sendSubmissionResults,
  settleSubmissions,
  weekSubmissions,
} from './submissions.ts'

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

// Index My Site: each API key is its own account, and the test sets each
// job's URL statuses. Like Index My Site before onBehalfOf, a URL already
// in progress in any job of the same account is skipped as a duplicate
// that names the other job, and every job carries fields SEO Skill does
// not know, so a test can check none of them reach another person.
function indexMySite() {
  const jobs = new Map<string, { status: string }[]>()
  const sent = new Map<
    string,
    { account: string; urls: string[]; body: Record<string, unknown> }
  >()
  const keys = new Map<string, string>()
  const approvals: string[] = []
  let created = 0
  const body = (id: string) => {
    const job = sent.get(id)
    const urls = job?.urls ?? []
    return {
      id,
      name: '',
      createdAt: 0,
      total: urls.length,
      counts: {},
      backgroundPending: 0,
      creditsPerUrl: 1,
      options: { fast: false, bing: false },
      projectId: `project-of-${id}`,
      guidance: { phase: 'checking_pages', message: '' },
      urls: urls.map((url, i) => {
        const status = jobs.get(id)?.[i]?.status ?? 'checking_page'
        const other = [...sent].find(
          ([otherId, item]) =>
            otherId < id &&
            item.account === job?.account &&
            item.urls.includes(url),
        )?.[0]
        return {
          id: `${id}-${i}`,
          url,
          status,
          previouslyIndexedAt: other ? 1 : null,
          ...(status === 'skipped' && other
            ? {
                skipReason: 'duplicate_in_progress',
                skipDetail: `Already in job ${other}`,
                duplicateOf: { jobId: other, urlId: `${other}-0` },
              }
            : {}),
        }
      }),
    }
  }
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const path = new URL(String(input)).pathname
    const headers = new Headers(init?.headers)
    const account = headers.get('authorization') as string
    if (init?.method === 'POST' && path === '/api/indexing/jobs') {
      const key = `${account}\n${headers.get('idempotency-key')}`
      let id = keys.get(key)
      if (!id) {
        created += 1
        id = `job${created}`
        keys.set(key, id)
        const request = JSON.parse(String(init.body)) as {
          urls: string[]
        }
        sent.set(id, { account, urls: request.urls, body: request })
      }
      return Response.json({ job: body(id) })
    }
    const [, id, approve] =
      /^\/api\/indexing\/jobs\/([^/]+)(\/approve)?$/.exec(path) ?? []
    if (!id || sent.get(id)?.account !== account) {
      return Response.json({ error: 'not_found' }, { status: 404 })
    }
    if (approve) {
      approvals.push(id)
      return Response.json({ approved: 0, skippedDuplicates: 0 })
    }
    return Response.json({ job: body(id) })
  }) as typeof fetch
  return { jobs, sent, approvals, created: () => created }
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
    SEAL_KEY: 'seal-key-for-tests',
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

test('two people sending the same URL never see each other’s jobs, pages or results', async () => {
  const ims = indexMySite()
  const { db, env } = account(10)
  db.prepare(
    `INSERT INTO billing (user_id, status, plan, period_end, updated_at)
     VALUES ('u2', 'active', 10, ?, 0)`,
  ).run(Date.now() + 86_400_000 * 20)
  const shared = { ...env, INDEXMYSITE_SHARED_ACCOUNT: 'true' } as Env
  const a = await includedSubmissions(shared, 'u1')
  const b = await includedSubmissions(shared, 'u2')
  assert.ok(a && b)
  const jobA = await a.createJob(
    { urls: ['https://example.com/a', 'https://example.com/same'] },
    'key-00000010',
  )
  const jobB = await b.createJob(
    { urls: ['https://example.com/same'] },
    'key-00000010',
  )
  assert.notEqual(jobA.id, jobB.id)
  // Only the URLs and an opaque id per person reach the shared account.
  const bodyA = ims.sent.get(jobA.id)?.body as Record<string, unknown>
  const bodyB = ims.sent.get(jobB.id)?.body as Record<string, unknown>
  assert.deepEqual(Object.keys(bodyA).sort(), ['onBehalfOf', 'source', 'urls'])
  assert.match(String(bodyA.onBehalfOf), /^[\w-]{1,128}$/)
  assert.notEqual(bodyA.onBehalfOf, bodyB.onBehalfOf)
  assert.ok(!String(bodyA.onBehalfOf).includes('u1'))
  // Index My Site skips B's URL as a duplicate of A's job.
  ims.jobs.set(jobA.id, [{ status: 'indexed' }, { status: 'indexed' }])
  ims.jobs.set(jobB.id, [{ status: 'skipped' }])
  const readB = JSON.stringify([await b.job(jobB.id), await b.jobs()])
  assert.ok(!readB.includes(jobA.id), readB)
  assert.ok(!readB.includes('duplicateOf'))
  assert.ok(!readB.includes('previouslyIndexedAt'))
  assert.ok(!readB.includes('projectId'))
  assert.match(readB, /this account/)
  const readA = JSON.stringify([await a.job(jobA.id), await a.jobs()])
  assert.ok(!readA.includes(jobB.id))
  // Neither can read or approve the other's job.
  await assert.rejects(a.job(jobB.id), /sent no Index My Site job/)
  await assert.rejects(b.job(jobA.id), /sent no Index My Site job/)
  await assert.rejects(
    b.approve(jobA.id, { all: true }),
    /sent no Index My Site job/,
  )
  assert.deepEqual(ims.approvals, [])
  // The daily results go to the account that sent each job, once. Their
  // email is off until the person turns it on; both have.
  for (const id of ['u1', 'u2']) {
    db.prepare(
      'INSERT INTO alert_settings (user_id, prefs, updated_at) VALUES (?, ?, 0)',
    ).run(id, JSON.stringify({ 'submission-results': { email: true } }))
  }
  await settleSubmissions(env, Date.now() + 3_600_000)
  const nine = new Date().setUTCHours(9, 0, 0, 0)
  await sendSubmissionResults(env, nine)
  await sendSubmissionResults(env, nine + 3_600_000)
  const alerts = db
    .prepare(
      "SELECT user_id, data FROM alerts WHERE type = 'submission-results' ORDER BY user_id",
    )
    .all() as { user_id: string; data: string }[]
  assert.deepEqual(
    alerts.map((alert) => alert.user_id),
    ['u1'],
  )
  const data = JSON.parse(alerts[0]?.data ?? '{}') as SubmissionResults
  assert.deepEqual(
    data.jobs.map((job) => [job.job_id, job.indexed, job.not_indexed]),
    [[jobA.id, 2, 0]],
  )
  assert.ok(!(alerts[0]?.data ?? '').includes(jobB.id))
  // The Monday summary lists only the account's own results on that site.
  const week = [0, Date.now() + 86_400_000] as const
  const mineA = await weekSubmissions(
    env,
    'u1',
    'sc-domain:example.com',
    ...week,
  )
  assert.deepEqual(
    [mineA?.indexed, mineA?.pages.map((page) => page.url)],
    [2, ['https://example.com/a', 'https://example.com/same']],
  )
  assert.equal(
    await weekSubmissions(env, 'u2', 'sc-domain:example.com', ...week),
    null,
  )
  assert.equal(
    await weekSubmissions(env, 'u1', 'sc-domain:example.org', ...week),
    null,
  )
  // Without the shared-account switch nothing extra is sent.
  const plain = await includedSubmissions(env, 'u1')
  const jobC = await (plain as NonNullable<typeof plain>).createJob(
    { urls: urls(1) },
    'key-00000011',
  )
  assert.equal(ims.sent.get(jobC.id)?.body.onBehalfOf, undefined)
})

test('jobs sent before the key moved are read with the legacy key, then left alone', async () => {
  const ims = indexMySite()
  const { db, env } = account(10)
  const before = await includedSubmissions(env, 'u1')
  const old = await (before as NonNullable<typeof before>).createJob(
    { urls: urls(2) },
    'key-00000012',
  )
  // As sent before key_id was recorded.
  db.exec('UPDATE included_submissions SET key_id = NULL')
  const moved = {
    ...env,
    INDEXMYSITE_API_KEY: 'new',
    INDEXMYSITE_LEGACY_API_KEY: 'test',
  } as Env
  const after = await includedSubmissions(moved, 'u1')
  assert.ok(after)
  const fresh = await after.createJob({ urls: urls(1) }, 'key-00000013')
  assert.equal(ims.sent.get(fresh.id)?.account, 'Bearer new')
  assert.deepEqual((await after.jobs()).map((job) => job.id).sort(), [
    old.id,
    fresh.id,
  ])
  ims.jobs.set(old.id, [{ status: 'indexed' }, { status: 'refunded' }])
  await settleSubmissions(moved, Date.now() + 3_600_000)
  assert.equal(await spendable(env, 'u1'), 9_800_000)
  assert.equal(
    db.prepare('SELECT count(*) AS n FROM included_results').get()?.n,
    2,
  )
  // Without the legacy key the old job is no longer listed or read.
  const gone = { ...moved, INDEXMYSITE_LEGACY_API_KEY: '' } as Env
  const later = await includedSubmissions(gone, 'u1')
  assert.deepEqual(
    (await (later as NonNullable<typeof later>).jobs()).map((job) => job.id),
    [fresh.id],
  )
  await assert.rejects(
    (later as NonNullable<typeof later>).job(old.id),
    /no longer reads/,
  )
  await settleSubmissions(gone, Date.now() + 7_200_000)
  assert.equal(db.prepare('SELECT count(*) AS n FROM problems').get()?.n, 0)
})
