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
import { queueAlert } from './alerts/deliver.ts'
import {
  MAX_LISTED,
  MAX_WEEK_SUBMISSIONS,
  type SubmissionResults,
  type WeekSubmissions,
} from './alerts/registry.ts'
import { autoReload } from './billing.ts'
import { reportProblem } from './feedback.ts'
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
// back, and each hour until every URL has a final result, the charge moves
// to the URLs Index My Site sent or is still checking, so skipped (such as
// a duplicate already in progress), failed and unapproved URLs are given
// back, and so is a page Google has not indexed by the final check around
// day 14 (Index My Site's refunded status, when it returns its credit).
//
// Index My Site emails results only to the owner of SEO Skill's account,
// so each read also records the job's new final results for the account
// that sent it (migrations/0041_submission_results.sql), and
// sendSubmissionResults sends them once a day in that account's
// submission-results alert, each result once.
//
// Each job is read with the key of the Index My Site account that sent
// it: INDEXMYSITE_API_KEY, or INDEXMYSITE_LEGACY_API_KEY for jobs sent
// before INDEXMYSITE_API_KEY moved to another account. Without the legacy
// key those jobs are no longer read or settled.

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
// job is recounted until none is left. not_indexed is not final: checks
// continue until day 14, when the URL becomes indexed or refunded.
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

// URL statuses that are not charged: never sent, waiting for approval, or
// not indexed by the final check (refunded).
const FREE = new Set(['skipped', 'failed', 'needs_review', 'refunded'])

// The URLs a job is charged for: sent and not refunded, or still being
// checked or sent.
const chargedUrls = (job: IndexMySiteJob) =>
  job.urls.filter((url) => !FREE.has(url.status)).length

// A job as the account sees it on a plan: only the fields SEO Skill knows,
// copied one by one, so nothing Index My Site adds that could name another
// account's job, such as a duplicate's duplicateOf or a page's
// previouslyIndexedAt from another person's job, ever reaches it. Index My
// Site's guidance names its credits and top-ups, which SEO Skill pays, so
// it is left out. A refunded URL's charge went back to the plan's usage
// too.
function onPlan(job: IndexMySiteJob): IndexMySiteJob {
  return {
    id: job.id,
    name: job.name,
    createdAt: job.createdAt,
    total: job.total,
    counts: { ...job.counts },
    backgroundPending: job.backgroundPending,
    options: {
      fast: Boolean(job.options?.fast),
      bing: Boolean(job.options?.bing),
    },
    onPlan: true,
    creditsPerUrl: 1,
    guidance: { phase: job.guidance?.phase ?? '', message: '' },
    urls: job.urls.map((url) => ({
      id: url.id,
      url: url.url,
      status: url.status,
      skipReason: url.skipReason ?? null,
      // Index My Site's free-text detail could name another job, so only
      // SEO Skill's own words for a duplicate go through.
      skipDetail:
        url.skipReason === 'duplicate_in_progress'
          ? 'Already being submitted by this account in another job.'
          : null,
      preflightWarnings: url.preflightWarnings ?? null,
      mainWordCount: url.mainWordCount ?? null,
      submittedAt: url.submittedAt ?? null,
      indexedAt: url.indexedAt ?? null,
    })),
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

// The onBehalfOf id sent with each job: an HMAC of the account's id under
// SEAL_KEY, so it is the same for the account every time but names
// nobody, and Index My Site compares a job's duplicates and earlier
// results only with the same account's jobs in the shared account.
async function onBehalfOf(env: Env, userId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.SEAL_KEY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`indexmysite-on-behalf-of\n${userId}`),
  )
  return `seo-${base64Url(new Uint8Array(mac)).slice(0, 32)}`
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
  key_id: string | null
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
  'request_key, job_id, key_id, credits, charged, settled, revision, from_credit, from_plan, from_topup, period_end'

// An Index My Site API key this server reads plan jobs with, and its
// fingerprint, which each job row keeps as key_id.
type ServerKey = { id: string; key: string }

async function serverKeys(env: Env): Promise<ServerKey[]> {
  const keys = [env.INDEXMYSITE_API_KEY, env.INDEXMYSITE_LEGACY_API_KEY]
  return Promise.all(
    keys
      .filter((key): key is string => Boolean(key))
      .map(async (key) => {
        const digest = await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(`indexmysite\n${key}`),
        )
        return { id: base64Url(new Uint8Array(digest)).slice(0, 16), key }
      }),
  )
}

// SQL that is true for jobs one of the keys can read. A job sent before
// key_id was recorded may be in either account.
const readable = (keys: ServerKey[]) =>
  `(key_id IS NULL OR key_id IN (${keys.map(() => '?').join(', ')}))`

const GONE =
  'This job was sent through the Index My Site account SEO Skill used before, which this server no longer reads. Its results went out in the Google submission results alert.'

// A job read in the account that sent it, with that account's client. A
// job sent before key_id was recorded is looked for in the earlier
// account first, then the current one, and keeps the key that found it.
async function readJob(
  env: Env,
  keys: ServerKey[],
  row: { job_id: string; key_id: string | null },
): Promise<{ job: IndexMySiteJob; ims: IndexMySite }> {
  const tries = row.key_id
    ? keys.filter((key) => key.id === row.key_id).slice(0, 1)
    : [...keys].reverse()
  if (!tries.length) throw new CommandError('INVALID_INPUT', GONE)
  for (const [i, { id, key }] of tries.entries()) {
    const ims = new IndexMySite(async () => key)
    try {
      const job = await ims.job(row.job_id)
      if (!row.key_id) {
        await env.DB.prepare(
          'UPDATE included_submissions SET key_id = ? WHERE job_id = ? AND key_id IS NULL',
        )
          .bind(id, row.job_id)
          .run()
      }
      return { job, ims }
    } catch (error) {
      // Index My Site's 404: not in this account.
      const missing =
        error instanceof CommandError && error.code === 'INVALID_INPUT'
      if (!missing || i === tries.length - 1) throw error
    }
  }
  throw new CommandError('INVALID_INPUT', GONE)
}

// Index My Site's final statuses, as the result the account is told.
const RESULT: Record<string, 'indexed' | 'not_indexed'> = {
  indexed: 'indexed',
  refunded: 'not_indexed',
}

// Records the job's final results not recorded yet, for the account that
// sent it, and its name and URLs still being checked, for the results
// alert. One statement for any number of URLs.
async function recordResults(
  env: Env,
  userId: string,
  job: IndexMySiteJob,
): Promise<void> {
  const results = job.urls
    .filter((url) => RESULT[url.status])
    .map((url) => [url.id, url.url, RESULT[url.status]])
  const checking = job.urls.filter((url) => SENDING.has(url.status)).length
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE included_submissions SET name = ?1, checking = ?2
       WHERE user_id = ?3 AND job_id = ?4 AND (name IS NOT ?1 OR checking != ?2)`,
    ).bind(job.name || null, checking, userId, job.id),
    ...(results.length
      ? [
          env.DB.prepare(
            `INSERT OR IGNORE INTO included_results (user_id, job_id, url_id, url, result, at)
             SELECT ?, ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'),
               json_extract(value, '$[2]'), ? FROM json_each(?)`,
          ).bind(userId, job.id, Date.now(), JSON.stringify(results)),
        ]
      : []),
  ])
}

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
  await recordResults(env, userId, job)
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

class Included implements IndexMySiteApi {
  private readonly env: Env
  private readonly userId: string
  private readonly keys: ServerKey[]
  // Called with each change to what this call charged, in micro-USD.
  private readonly charged: (micro: number) => void

  constructor(
    env: Env,
    userId: string,
    keys: ServerKey[],
    charged: (micro: number) => void,
  ) {
    this.env = env
    this.userId = userId
    this.keys = keys
    this.charged = charged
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

  private async row(jobId: string): Promise<Row & { job_id: string }> {
    const row = await this.env.DB.prepare(
      `SELECT ${ROW} FROM included_submissions WHERE user_id = ? AND job_id = ?`,
    )
      .bind(this.userId, jobId)
      .first<Row & { job_id: string }>()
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
    const { job } = await readJob(this.env, this.keys, row)
    await this.settle(row, job)
    return onPlan(job)
  }

  // The account's latest ten jobs its keys can read, read one by one: SEO
  // Skill's Index My Site account lists every account's jobs together.
  async jobs(): Promise<IndexMySiteJobSummary[]> {
    const { results } = await this.env.DB.prepare(
      `SELECT job_id FROM included_submissions
       WHERE user_id = ? AND job_id IS NOT NULL AND ${readable(this.keys)}
       ORDER BY at DESC, job_id LIMIT 10`,
    )
      .bind(this.userId, ...this.keys.map((key) => key.id))
      .all<{ job_id: string }>()
    const jobs = await Promise.all(
      results.map((row) =>
        this.job(row.job_id).catch((error) => {
          // A job sent before key_id was recorded that neither account
          // has any more.
          if (error instanceof CommandError && error.code === 'INVALID_INPUT')
            return null
          throw error
        }),
      ),
    )
    return jobs
      .filter((job) => job !== null)
      .map(({ urls: _, guidance: __, ...summary }) => summary)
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
      // New jobs go to the current account (keys[0]); a retry of a send
      // that never answered goes there too.
      const [current] = this.keys as [ServerKey]
      await this.env.DB.prepare(
        `INSERT INTO included_submissions (user_id, request_key, at, urls, key_id)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET key_id = excluded.key_id`,
      )
        .bind(this.userId, key, Date.now(), job.urls.length, current.id)
        .run()
      // Index My Site returns the first job again for the same key, so a
      // send that went through but did not answer is not sent twice.
      // Only the URLs and the name reach the shared account, with the
      // account's onBehalfOf id once Index My Site lists SEO Skill's account
      // as shared (INDEXMYSITE_SHARED_ACCOUNT): before that it refuses the
      // field. Nothing else from the request does.
      const created = await new IndexMySite(async () => current.key).createJob(
        { urls: job.urls, ...(job.name ? { name: job.name } : {}) },
        key,
        this.env.INDEXMYSITE_SHARED_ACCOUNT === 'true'
          ? await onBehalfOf(this.env, this.userId)
          : undefined,
      )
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
    const { job, ims } = await readJob(this.env, this.keys, await this.row(id))
    const chosen = new Set('urlIds' in which ? which.urlIds : [])
    const waiting = job.urls.filter(
      (url) =>
        url.status === 'needs_review' && ('all' in which || chosen.has(url.id)),
    ).length
    const hold = await this.hold(waiting)
    try {
      const result = await ims.approve(id, which)
      const after = await ims.job(id).catch(() => null)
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
  return new Included(env, userId, await serverKeys(env), charged)
}

const SETTLE_PER_HOUR = 100
const SETTLE_AFTER_MS = 10 * 60_000

// Hourly: moves the charge of jobs nobody read back since Index My Site
// finished checking their pages, so skipped URLs are given back anyway.
export async function settleSubmissions(env: Env, now: number): Promise<void> {
  if (!submissionsOn(env)) return
  const keys = await serverKeys(env)
  // Jobs whose account's key is gone are left as they are.
  const { results } = await env.DB.prepare(
    `SELECT user_id, at, ${ROW} FROM included_submissions
     WHERE settled = 0 AND job_id IS NOT NULL AND at < ? AND ${readable(keys)}
     ORDER BY checked_at, at, job_id LIMIT ${SETTLE_PER_HOUR}`,
  )
    .bind(now - SETTLE_AFTER_MS, ...keys.map((key) => key.id))
    .all<Row & { user_id: string; job_id: string; at: number }>()
  for (const row of results) {
    try {
      const { job } = await readJob(env, keys, row)
      await settleJob(env, row.user_id, row, job)
    } catch (error) {
      // A job that failed goes to the back of the queue, so it cannot hold
      // up the others. One that no key can find any more (sent before
      // key_id, with the legacy key gone) is past Index My Site's last
      // check once it is 15 days old, so it is no longer read.
      const gone =
        error instanceof CommandError &&
        error.code === 'INVALID_INPUT' &&
        row.at < now - 15 * 86_400_000
      await env.DB.prepare(
        `UPDATE included_submissions SET checked_at = ?, settled = settled OR ?
         WHERE user_id = ? AND request_key = ?`,
      )
        .bind(now, Number(gone), row.user_id, row.request_key)
        .run()
      await reportProblem(env, {
        kind: 'settle submissions',
        error,
        userId: row.user_id,
      })
    }
  }
}

// The UTC hour the daily results alert goes from, 08:17 with the hourly
// cron, or the first tick after it that works.
const RESULTS_HOUR = 8
const RESULT_ACCOUNTS_PER_TICK = 50
const KEEP_RESULTS_MS = 90 * 86_400_000

// Hourly, after settleSubmissions: once a day, each account's results
// recorded since its last results alert, in one submission-results alert
// for that account alone, grouped by its jobs.
export async function sendSubmissionResults(
  env: Env,
  now: number,
): Promise<void> {
  const from = new Date(now).setUTCHours(RESULTS_HOUR, 0, 0, 0)
  if (now >= from) {
    const { results } = await env.DB.prepare(
      `SELECT DISTINCT user_id FROM included_results r WHERE reported_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM included_results x WHERE x.user_id = r.user_id AND x.reported_at >= ?)
       ORDER BY user_id LIMIT ${RESULT_ACCOUNTS_PER_TICK}`,
    )
      .bind(from)
      .all<{ user_id: string }>()
    for (const { user_id: userId } of results) {
      await reportResults(env, userId, now).catch((error) =>
        reportProblem(env, { kind: 'submission results', error, userId }),
      )
    }
  }
  await env.DB.prepare('DELETE FROM included_results WHERE reported_at < ?')
    .bind(now - KEEP_RESULTS_MS)
    .run()
}

// One account's new results. Every query names the account, so it only
// ever holds that account's jobs and pages. The results are claimed first,
// so a concurrent run cannot send them too, and given back if the alert
// could not be queued, so each goes once.
async function reportResults(
  env: Env,
  userId: string,
  now: number,
): Promise<void> {
  const claimed = await env.DB.prepare(
    'UPDATE included_results SET reported_at = ? WHERE user_id = ? AND reported_at IS NULL',
  )
    .bind(now, userId)
    .run()
  if (!claimed.meta.changes) return
  try {
    const mine = 'user_id = ?1 AND reported_at = ?2'
    const [counts, pages, jobs, open] = await Promise.all([
      env.DB.prepare(
        `SELECT job_id, result, count(*) AS n FROM included_results WHERE ${mine} GROUP BY job_id, result`,
      )
        .bind(userId, now)
        .all<{ job_id: string; result: string; n: number }>(),
      env.DB.prepare(
        `SELECT job_id, url, result FROM included_results WHERE ${mine}
         ORDER BY result, job_id, url LIMIT ${MAX_LISTED}`,
      )
        .bind(userId, now)
        .all<{ job_id: string; url: string; result: string }>(),
      env.DB.prepare(
        `SELECT job_id, name, at, urls, checking FROM included_submissions
         WHERE user_id = ?1 AND job_id IN (SELECT job_id FROM included_results WHERE ${mine})
         ORDER BY at, job_id`,
      )
        .bind(userId, now)
        .all<{
          job_id: string
          name: string | null
          at: number
          urls: number
          checking: number
        }>(),
      env.DB.prepare(
        `SELECT count(*) AS n FROM included_submissions
         WHERE user_id = ?1 AND settled = 0 AND job_id IS NOT NULL AND at > ?3
         AND job_id NOT IN (SELECT job_id FROM included_results WHERE ${mine})`,
      )
        // Index My Site's checks end around day 14, so an older job left
        // open is one this server can no longer read.
        .bind(userId, now, now - 15 * 86_400_000)
        .first<{ n: number }>(),
    ])
    const count = (jobId: string, result: string) =>
      counts.results.find(
        (row) => row.job_id === jobId && row.result === result,
      )?.n ?? 0
    const data: SubmissionResults = {
      jobs: jobs.results.map((job) => ({
        job_id: job.job_id,
        name: job.name,
        sent_at: new Date(job.at).toISOString(),
        urls: job.urls,
        indexed: count(job.job_id, 'indexed'),
        not_indexed: count(job.job_id, 'not_indexed'),
        checking: job.checking,
        pages: pages.results
          .filter((page) => page.job_id === job.job_id)
          .map((page) => ({
            url: page.url,
            result: page.result as 'indexed' | 'not_indexed',
          })),
      })),
      in_progress: open?.n ?? 0,
      usd_back_per_page: SUBMISSION_USD,
    }
    await queueAlert(
      env,
      { userId, type: 'submission-results', site: '', data },
      now,
    )
  } catch (error) {
    await env.DB.prepare(
      'UPDATE included_results SET reported_at = NULL WHERE user_id = ? AND reported_at = ?',
    )
      .bind(userId, now)
      .run()
    throw error
  }
}

// SQL LIKE patterns for the URLs in a Search Console property: a domain
// property's host and its subdomains, or a URL-prefix property's prefix.
function propertyPatterns(property: string): string[] {
  const like = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`)
  if (property.startsWith('sc-domain:')) {
    const domain = like(property.slice('sc-domain:'.length).toLowerCase())
    return ['http', 'https'].flatMap((scheme) => [
      `${scheme}://${domain}/%`,
      `${scheme}://%.${domain}/%`,
    ])
  }
  return [`${like(property)}%`]
}

// One site's Google submission results from the week, for its Monday
// summary: only the account's own jobs, only URLs in the site's property,
// counted in full and listed up to MAX_WEEK_SUBMISSIONS.
export async function weekSubmissions(
  env: Env,
  userId: string,
  property: string,
  startMs: number,
  endMs: number,
): Promise<WeekSubmissions | null> {
  const patterns = propertyPatterns(property)
  const where = `user_id = ? AND at >= ? AND at < ? AND (${patterns.map(() => "url LIKE ? ESCAPE '\\'").join(' OR ')})`
  const args = [userId, startMs, endMs, ...patterns]
  const [counts, pages] = await Promise.all([
    env.DB.prepare(
      `SELECT result, count(*) AS n FROM included_results WHERE ${where} GROUP BY result`,
    )
      .bind(...args)
      .all<{ result: string; n: number }>(),
    env.DB.prepare(
      `SELECT url, result FROM included_results WHERE ${where}
       ORDER BY result, url LIMIT ${MAX_WEEK_SUBMISSIONS}`,
    )
      .bind(...args)
      .all<{ url: string; result: 'indexed' | 'not_indexed' }>(),
  ])
  const count = (result: string) =>
    counts.results.find((row) => row.result === result)?.n ?? 0
  if (!counts.results.length) return null
  return {
    indexed: count('indexed'),
    not_indexed: count('not_indexed'),
    pages: pages.results.map((page) => ({
      url: page.url,
      result: page.result,
    })),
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
      await reportProblem(env, { kind: 'seo_submit', error, userId, charged })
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
