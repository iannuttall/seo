import {
  CommandError,
  commandErrorFrom,
  IndexMySite,
  type IndexMySiteApi,
  type IndexMySiteCredits,
  type IndexMySiteJob,
  type IndexMySiteJobSummary,
  type NewIndexMySiteJob,
  SUBMISSION_USD,
  usageNextSteps,
} from '@seo/core/commands'
import { readJson } from '@seo/core/hosted'
import { autoReload } from './billing.ts'
import { accountUrl } from './google.ts'
import {
  charge,
  type Funding,
  MARKUP,
  refund,
  release,
  reserve,
  spendable,
  usageOf,
} from './meter.ts'
import { fixedReason, OUR_SIDE, recordFailedRun, recordRun } from './runs.ts'

// Google submissions on a usage plan (paid or gifted): seo submit sends them
// through SEO Skill's own Index My Site account (INDEXMYSITE_API_KEY) and
// charges the account's usage SUBMISSION_USD a URL, like other paid usage:
// the free credit, then the plan, then top-ups, with auto-reload. Standard
// Google submissions only (PLAN_EXTRAS_OFF). People who connected their own
// Index My Site keep using it (indexmysite.ts). Jobs are kept per account
// in migrations/0035_included_submissions.sql.
//
// A new job is charged for every URL it may send; each time it is read
// back, and each hour until every URL is sent or failed, the charge moves
// to the URLs Index My Site sent or is still checking, so skipped (such as
// a duplicate already in progress), failed and unapproved URLs are given
// back. The charge is for the submission, not for indexing: a page Google
// has not indexed by the final check keeps its charge, although Index My
// Site's supplier credit for it comes back to SEO Skill.

export const submissionsOn = (env: Env): boolean =>
  Boolean(env.INDEXMYSITE_API_KEY)

const MICRO = 1_000_000
const PRICE = Math.round(SUBMISSION_USD * MICRO)

// Fast and Index My Site's Bing option cost SEO Skill more and have no
// price on a plan yet, so a plan sends standard Google submissions only.
// Bing through IndexNow stays free.
export const PLAN_EXTRAS_OFF =
  "Fast and the Bing option are not available on a plan's Google submissions. Send without them: Bing is free through IndexNow (seo_submit action indexnow). They work with the person's own Index My Site account connected."

function standardOnly(options: { fast?: boolean; bing?: boolean }): void {
  if (options.fast || options.bing) {
    throw new CommandError('INVALID_INPUT', PLAN_EXTRAS_OFF)
  }
}

// URL statuses before Index My Site has sent the URL or said it failed: a
// job is recounted until none is left.
const SENDING = new Set([
  'checking_page',
  'queued',
  'awaiting_credits',
  'funded',
  'submitting',
  'submitted',
  'checking',
  'not_indexed',
])

// URL statuses that are not charged: never sent, or waiting for approval.
const FREE = new Set(['skipped', 'failed', 'needs_review'])

// The URLs a job is charged for: sent, or still being checked or sent.
const chargedUrls = (job: IndexMySiteJob) =>
  job.urls.filter((url) => !FREE.has(url.status)).length

// A job as the account sees it on a plan. Index My Site's own wording is
// about its credits, which SEO Skill pays: a URL it refunded is a page
// Google has not indexed, and its guidance names credits and top-ups.
function onPlan(job: IndexMySiteJob): IndexMySiteJob {
  const status = (value: string) =>
    value === 'refunded' ? 'not_indexed' : value
  const counts: Record<string, number> = {}
  for (const [key, count] of Object.entries(job.counts ?? {})) {
    counts[status(key)] = (counts[status(key)] ?? 0) + count
  }
  return {
    ...job,
    onPlan: true,
    creditsPerUrl: 1,
    counts,
    urls: job.urls.map((url) => ({ ...url, status: status(url.status) })),
    guidance: { phase: job.guidance?.phase ?? '', message: '' },
  }
}

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

// The Idempotency-Key sent to Index My Site: the caller's key made unique
// to the account, since every account shares SEO Skill's.
async function accountKey(userId: string, key: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${userId}\n${key}`),
  )
  return `seo-${base64Url(new Uint8Array(digest)).slice(0, 40)}`
}

// What seo submit says to an account without a plan, where this is on.
export const includedOffer = (env: Env) =>
  `Paid seoskill.dev plans send pages to Google with nothing more to sign up for, at $${SUBMISSION_USD.toFixed(2)} a URL from the plan's usage: call seo_account with the plan the person picks, or see ${accountUrl(env)}#plan.`

const notIncluded = (env: Env) =>
  new CommandError(
    'NOT_CONNECTED',
    `Index My Site is not connected and this account has no plan. ${includedOffer(env)} Or connect the person's own Index My Site account with seo_account connect "indexmysite".`,
  )

type Row = {
  request_key: string
  job_id: string | null
  credits: number
  charged: number
  settled: number
  revision: number
  from_credit: number
  from_plan: number
  from_topup: number
  period_end: number | null
}

const ROW =
  'request_key, job_id, credits, charged, settled, revision, from_credit, from_plan, from_topup, period_end'

// Moves a job's charge to what it uses now. Its versioned receipt and the
// balance move in the same D1 transaction, so failures roll both back and
// concurrent readers cannot charge or refund the same amount twice.
// Returns the change in micro-USD.
async function settleJob(
  env: Env,
  userId: string,
  row: Row,
  job: IndexMySiteJob,
): Promise<number> {
  const credits = chargedUrls(job)
  const target = credits * PRICE
  const settled = Number(!job.urls.some((url) => SENDING.has(url.status)))
  const delta = target - row.charged
  const receipt = (funding: Funding) => [
    env.DB.prepare(
      `UPDATE included_submissions SET credits = ?1, charged = ?2, settled = ?3,
       from_credit = ?7, from_plan = ?8, from_topup = ?9, period_end = ?10,
       revision = revision + 1, checked_at = ?11
     WHERE user_id = ?4 AND request_key = ?5 AND revision = ?6`,
    ).bind(
      credits,
      target,
      settled,
      userId,
      row.request_key,
      row.revision,
      funding.credit,
      funding.plan,
      funding.topup,
      funding.periodEnd,
      Date.now(),
    ),
    // Net URLs and the account's charge change together, including a
    // negative adjustment when a later check finds skipped/failed URLs.
    env.DB.prepare(
      `INSERT INTO usage (user_id, day, kind, amount)
       SELECT ?, ?, 'included_indexmysite_credits', ? WHERE changes() = 1
       ON CONFLICT (user_id, day, kind) DO UPDATE SET amount = amount + excluded.amount`,
    ).bind(
      userId,
      new Date().toISOString().slice(0, 10),
      credits - row.credits,
    ),
  ]
  let applied: boolean
  if (delta > 0) {
    const result = await charge(
      env,
      userId,
      delta / MICRO / MARKUP,
      false,
      (funding) =>
        receipt({
          credit: row.from_credit + funding.credit,
          plan:
            (row.period_end === funding.periodEnd ? row.from_plan : 0) +
            funding.plan,
          topup:
            row.from_topup +
            funding.topup +
            (row.period_end === funding.periodEnd ? 0 : row.from_plan),
          periodEnd: funding.periodEnd,
        }),
    )
    applied = result.applied
    if (result.reload) await autoReload(env, userId).catch(() => undefined)
  } else {
    // Reverse the original funding order: top-ups, then the plan, then
    // free credit. A free-credit refund must never become spendable cash.
    let remaining = -delta
    const topup = Math.min(remaining, row.from_topup)
    remaining -= topup
    const plan = Math.min(remaining, row.from_plan)
    remaining -= plan
    const credit = remaining
    applied = await refund(
      env,
      userId,
      { credit, plan, topup, periodEnd: row.period_end },
      receipt({
        credit: row.from_credit - credit,
        plan: row.from_plan - plan,
        topup: row.from_topup - topup,
        periodEnd: row.period_end,
      }),
    )
  }
  if (!applied) return 0
  return delta
}

const shared = (env: Env) =>
  new IndexMySite(async () => env.INDEXMYSITE_API_KEY)

class Included implements IndexMySiteApi {
  private readonly ims: IndexMySite
  private readonly env: Env
  private readonly userId: string
  // Called with each change to what this call charged, in micro-USD.
  private readonly charged: (micro: number) => void

  constructor(env: Env, userId: string, charged: (micro: number) => void) {
    this.env = env
    this.userId = userId
    this.charged = charged
    this.ims = shared(env)
  }

  async credits(): Promise<IndexMySiteCredits> {
    const [usage, left] = await Promise.all([
      usageOf(this.env, this.userId, false),
      spendable(this.env, this.userId),
    ])
    return {
      // URLs the usage left can pay for.
      balance: Math.floor(left / PRICE),
      hasPurchased: false,
      hasPaymentMethod: false,
      autoReloadEnabled: false,
      included: { usdPerUrl: SUBMISSION_USD, usage },
    }
  }

  private async row(jobId: string): Promise<Row> {
    const row = await this.env.DB.prepare(
      `SELECT ${ROW} FROM included_submissions WHERE user_id = ? AND job_id = ?`,
    )
      .bind(this.userId, jobId)
      .first<Row>()
    if (!row) {
      throw new CommandError(
        'INVALID_INPUT',
        'This account sent no Index My Site job with that id.',
      )
    }
    return row
  }

  private async settle(row: Row, job: IndexMySiteJob): Promise<void> {
    this.charged(await settleJob(this.env, this.userId, row, job))
  }

  async job(id: string): Promise<IndexMySiteJob> {
    const row = await this.row(id)
    const job = await this.ims.job(id)
    await this.settle(row, job)
    return onPlan(job)
  }

  // The account's latest ten jobs, read one by one: SEO Skill's Index My
  // Site account lists every account's jobs together.
  async jobs(): Promise<IndexMySiteJobSummary[]> {
    const { results } = await this.env.DB.prepare(
      'SELECT job_id FROM included_submissions WHERE user_id = ? AND job_id IS NOT NULL ORDER BY at DESC, job_id LIMIT 10',
    )
      .bind(this.userId)
      .all<{ job_id: string }>()
    const jobs = await Promise.all(results.map((row) => this.job(row.job_id)))
    return jobs.map(({ urls: _, guidance: __, ...summary }) => summary)
  }

  // Holds the most a send of this many URLs can charge, or says why not.
  private async hold(urls: number): Promise<string> {
    const id = await reserve(
      this.env,
      this.userId,
      (urls * PRICE) / MICRO / MARKUP,
    )
    if (id) return id
    const [usage, left] = await Promise.all([
      usageOf(this.env, this.userId, false),
      spendable(this.env, this.userId),
    ])
    throw new CommandError(
      'USAGE_LIMIT',
      `Nothing was sent. This takes up to $${((urls * PRICE) / MICRO).toFixed(2)} of usage ($${SUBMISSION_USD.toFixed(2)} a URL) and the usage left covers ${Math.floor(left / PRICE).toLocaleString('en-US')} URLs. Send fewer URLs. ${usageNextSteps(usage, false)}`,
    )
  }

  async createJob(
    job: NewIndexMySiteJob,
    idempotencyKey: string,
  ): Promise<IndexMySiteJob> {
    const key = await accountKey(this.userId, idempotencyKey)
    const earlier = await this.env.DB.prepare(
      `SELECT ${ROW} FROM included_submissions WHERE user_id = ? AND request_key = ?`,
    )
      .bind(this.userId, key)
      .first<Row>()
    // A retry of a send that went through returns its job, charged once.
    if (earlier?.job_id) return this.job(earlier.job_id)
    standardOnly(job)
    const hold = await this.hold(job.urls.length)
    try {
      await this.env.DB.prepare(
        `INSERT INTO included_submissions (user_id, request_key, at, urls)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      )
        .bind(this.userId, key, Date.now(), job.urls.length)
        .run()
      // Index My Site returns the first job again for the same key, so a
      // send that went through but did not answer is not sent twice.
      const created = await this.ims.createJob(job, key)
      await this.env.DB.prepare(
        'UPDATE included_submissions SET job_id = ? WHERE user_id = ? AND request_key = ?',
      )
        .bind(created.id, this.userId, key)
        .run()
      await this.settle(await this.row(created.id), created)
      return onPlan(created)
    } finally {
      await release(this.env, hold).catch(() => undefined)
    }
  }

  async approve(
    id: string,
    which: { urlIds: string[] } | { all: true },
  ): Promise<{ approved: number; skippedDuplicates: number }> {
    // Only the account that sent the job may approve it.
    await this.row(id)
    const job = await this.ims.job(id)
    const chosen = new Set('urlIds' in which ? which.urlIds : [])
    const waiting = job.urls.filter(
      (url) =>
        url.status === 'needs_review' && ('all' in which || chosen.has(url.id)),
    ).length
    const hold = await this.hold(waiting)
    try {
      const result = await this.ims.approve(id, which)
      const after = await this.ims.job(id).catch(() => null)
      if (after) {
        const fresh = await this.row(id)
        await this.settle(fresh, after)
      }
      return result
    } finally {
      await release(this.env, hold).catch(() => undefined)
    }
  }
}

// Google submissions on the account's plan, or null when the server has
// them off or the account has no plan, paid or gifted.
export async function includedSubmissions(
  env: Env,
  userId: string,
  charged: (micro: number) => void = () => undefined,
): Promise<IndexMySiteApi | null> {
  if (!submissionsOn(env)) return null
  if ((await usageOf(env, userId, false)).plan === null) return null
  return new Included(env, userId, charged)
}

const SETTLE_PER_HOUR = 100
const SETTLE_AFTER_MS = 10 * 60_000

// Hourly: moves the charge of jobs nobody read back since Index My Site
// finished checking their pages, so skipped URLs are given back anyway.
export async function settleSubmissions(env: Env, now: number): Promise<void> {
  if (!submissionsOn(env)) return
  const { results } = await env.DB.prepare(
    `SELECT user_id, ${ROW} FROM included_submissions
     WHERE settled = 0 AND job_id IS NOT NULL AND at < ?
     ORDER BY checked_at, at, job_id LIMIT ${SETTLE_PER_HOUR}`,
  )
    .bind(now - SETTLE_AFTER_MS)
    .all<Row & { user_id: string }>()
  const ims = shared(env)
  for (const row of results) {
    try {
      const job = await ims.job(row.job_id as string)
      await settleJob(env, row.user_id, row, job)
    } catch (error) {
      console.error('settle submission', error)
    }
  }
}

const ERROR_STATUS: Record<string, number> = {
  INVALID_INPUT: 400,
  NOT_CONNECTED: 403,
  USAGE_LIMIT: 402,
  RATE_LIMITED: 429,
}

// /account/cli/indexmysite/api/...: a linked CLI or local MCP's Google
// submissions on the account's plan, as the same REST paths Index My Site
// has, so the machine uses its one Index My Site client against it.
export async function cliSubmissions(
  request: Request,
  env: Env,
  userId: string,
  path: string,
): Promise<Response> {
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
  let charged = 0
  const ims = await includedSubmissions(env, userId, (micro) => {
    charged += micro
  })
  if (!ims) {
    return json(
      {
        error: 'not_included',
        message: submissionsOn(env)
          ? notIncluded(env).message
          : "Google submissions on a plan are not available on this server yet. Connect the person's own Index My Site account.",
      },
      403,
    )
  }
  const post = request.method === 'POST'
  const job = /^\/api\/indexing\/jobs\/([^/]+)(\/approve)?$/.exec(path)
  const action = post
    ? job?.[2]
      ? 'indexmysite_approve'
      : 'indexmysite'
    : 'indexmysite_status'
  let shape = `action=${action}`
  try {
    if (!post && path === '/api/credits') return json(await ims.credits())
    if (!post && path === '/api/indexing/jobs') {
      return json({ jobs: await ims.jobs() })
    }
    if (post && path === '/api/indexing/jobs') {
      const key = request.headers.get('idempotency-key') ?? ''
      const body = (await readJson(new Response(request.body), 'Submission', {
        maxBytes: 2_000_000,
      }).catch(() => null)) as {
        urls?: unknown
        name?: unknown
        fast?: unknown
        bing?: unknown
      } | null
      const urls = Array.isArray(body?.urls)
        ? body.urls.filter((url): url is string => typeof url === 'string')
        : []
      shape += ` urls=${urls.length} items`
      if (!/^[\w-]{8,128}$/.test(key) || !urls.length || urls.length > 2_000) {
        return json(
          {
            error: 'invalid_input',
            message: 'Give 1 to 2,000 URLs and an Idempotency-Key.',
          },
          400,
        )
      }
      return json({
        job: await ims.createJob(
          {
            urls,
            ...(typeof body?.name === 'string' ? { name: body.name } : {}),
            fast: body?.fast === true,
            bing: body?.bing === true,
          },
          key,
        ),
      })
    }
    if (job && !post && !job[2]) {
      return json({ job: await ims.job(decodeURIComponent(job[1] ?? '')) })
    }
    if (job && post && job[2]) {
      const body = (await readJson(new Response(request.body), 'Approval', {
        maxBytes: 200_000,
      }).catch(() => null)) as {
        urlIds?: unknown
        all?: unknown
      } | null
      const which: { all: true } | { urlIds: string[] } =
        body?.all === true
          ? ({ all: true } as const)
          : {
              urlIds: Array.isArray(body?.urlIds)
                ? body.urlIds.filter(
                    (id): id is string => typeof id === 'string',
                  )
                : [],
            }
      if (
        'urlIds' in which &&
        (!which.urlIds.length || which.urlIds.length > 2_000)
      ) {
        throw new CommandError(
          'INVALID_INPUT',
          'Choose 1 to 2,000 URL ids, or all waiting pages.',
        )
      }
      return json(await ims.approve(decodeURIComponent(job[1] ?? ''), which))
    }
    return json({ error: 'not_found', message: 'No such route.' }, 404)
  } catch (thrown) {
    const error = commandErrorFrom(thrown)
    const code = error instanceof CommandError ? error.code : 'INTERNAL'
    if (OUR_SIDE.includes(code)) {
      await recordRun(env, {
        userId,
        tool: 'seo_submit',
        report: null,
        failure: code,
      }).catch(() => undefined)
      await recordFailedRun(env, {
        userId,
        tool: 'seo_submit',
        error: code,
        reason: fixedReason(error),
        shape,
        charged,
      }).catch(() => undefined)
    }
    if (thrown instanceof CommandError) {
      return json(
        {
          error:
            thrown.code === 'NOT_CONNECTED'
              ? 'not_included'
              : thrown.code.toLowerCase(),
          message: thrown.message,
        },
        ERROR_STATUS[thrown.code] ?? 502,
      )
    }
    console.error('cli submissions', thrown)
    return json({ error: 'internal', message: 'Try again in a minute.' }, 500)
  }
}
