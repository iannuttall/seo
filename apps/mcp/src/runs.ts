import { ACTIVE_SQL } from './billing.ts'
import { planSql } from './gift.ts'
import { topUpAfterReceipt } from './meter.ts'
import type { ErrorCode } from './tools/registry.ts'

// What the account pays, for knowing who to credit: its usage plan (paid
// or gifted), the old per-site plan, or free.
export const payingSql = (column: string) =>
  `CASE WHEN ${planSql(column)} IS NOT NULL
     THEN '$' || ${planSql(column)} || ' usage plan'
   WHEN EXISTS (SELECT 1 FROM billing b WHERE b.user_id = ${column} AND b.status IN ${ACTIVE_SQL})
     THEN 'per-site plan'
   ELSE 'free' END`

// Each account's tool runs by day and outcome (migrations/0031_tool_runs.sql),
// so a failure can be traced to the accounts it hit. Only the tool name, its
// usage-stats report id and the fixed error code: never a site, URL, input
// or result.

const KEEP_DAYS = 400

export type RunFailure = ErrorCode | 'INTERNAL' | null

// Adds one run. Returns true when this was the account's first finished
// audit, so the anonymous stats count it once, as they do per install.
export async function recordRun(
  env: Env,
  input: {
    userId: string
    tool: string
    report: string | null
    failure: RunFailure
    now?: Date
  },
): Promise<boolean> {
  const now = input.now ?? new Date()
  const run = env.DB.prepare(
    `INSERT INTO tool_runs (user_id, day, tool, report, error, runs)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT (user_id, day, tool, report, error)
     DO UPDATE SET runs = runs + 1`,
  ).bind(
    input.userId,
    now.toISOString().slice(0, 10),
    input.tool,
    input.report ?? '',
    input.failure ?? '',
  )
  if (input.failure !== null || input.report === null) {
    await run.run()
    return false
  }
  const [, first] = await env.DB.batch([
    run,
    env.DB.prepare(
      'UPDATE users SET first_audit_at = ? WHERE id = ? AND first_audit_at IS NULL',
    ).bind(now.getTime(), input.userId),
  ])
  return Boolean(first?.meta.changes)
}

export async function deleteOldRuns(env: Env, now: number): Promise<void> {
  const day = new Date(now - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tool_runs WHERE day < ?1').bind(day),
    env.DB.prepare('DELETE FROM failed_runs WHERE at < ?1').bind(
      now - KEEP_DAYS * 86_400_000,
    ),
    env.DB.prepare('DELETE FROM problems WHERE day < ?1').bind(day),
  ])
}

// Inputs that are a choice from a fixed list, a date or a number, kept as
// they are. Every other string (a site, URL, keyword, query or regex) is
// left out, and other lists keep only their length.
const PLAIN = new Set([
  'source',
  'action',
  'section',
  'provider',
  'search_type',
  'sort',
  'brand',
  'detail',
  'device',
  'start_date',
  'end_date',
])
const LISTED = new Set(['dimensions', 'device', 'country'])

// What a run asked for without naming a site or anything typed in.
export function inputShape(input: unknown): string {
  const parts: string[] = []
  const entries = Object.entries((input ?? {}) as Record<string, unknown>)
  for (const [key, value] of entries.sort(([a], [b]) => a.localeCompare(b))) {
    if (typeof value === 'number' || typeof value === 'boolean') {
      parts.push(`${key}=${value}`)
    } else if (typeof value === 'string' && PLAIN.has(key)) {
      parts.push(`${key}=${value.slice(0, 40)}`)
    } else if (Array.isArray(value)) {
      parts.push(
        LISTED.has(key)
          ? `${key}=${value.map((item) => String(item).slice(0, 20)).join(',')}`
          : `${key}=${value.length} items`,
      )
    } else if (value !== undefined && value !== null) {
      parts.push(`${key} given`)
    }
  }
  return parts.join(' ').slice(0, 500)
}

const FAILED_PER_DAY = 50
// A second timeout of the same tool for the same account within this long
// is a repeat, not Google being slow once.
const REPEAT_MS = 15 * 60_000
// A retry starts after the first timeout and waits at least 30 seconds
// (GOOGLE_TIMEOUT_MS) for its own, so a timeout sooner after the first
// came from a call that ran beside it, not a retry.
const RETRY_GAP_MS = 25_000
export const isTimeout = (reason: string | undefined): boolean =>
  Boolean(reason?.startsWith('timed out'))

// Records a run that failed on our side or a provider's
// (migrations/0033_failed_runs.sql), with what it asked for and what it
// charged. A background run that FAILED gets its charge back as a top-up
// in the same batch, once, only when its row was kept. Returns true when
// it timed out and an earlier run of the same tool for the account timed
// out within REPEAT_MS, early enough for this run to be its retry.
export async function recordFailedRun(
  env: Env,
  input: {
    userId: string
    tool: string
    error: string
    reason: string | undefined
    shape: string
    charged: number
    now?: number
  },
): Promise<boolean> {
  const now = input.now ?? Date.now()
  const timeout = isTimeout(input.reason)
  const charged = Math.max(0, Math.round(input.charged))
  const refund = input.error === 'FAILED' && charged > 0
  const [earlier] = await env.DB.batch<{ n: number }>([
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM failed_runs
       WHERE user_id = ?1 AND tool = ?2 AND reason LIKE 'timed out%'
         AND at > ?3 AND at <= ?4`,
    ).bind(input.userId, input.tool, now - REPEAT_MS, now - RETRY_GAP_MS),
    env.DB.prepare(
      `INSERT INTO failed_runs (user_id, at, tool, error, reason, shape, charged)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
       WHERE (SELECT COUNT(*) FROM failed_runs WHERE user_id = ?1 AND at > ?8) < ?9`,
    ).bind(
      input.userId,
      now,
      input.tool,
      input.error,
      input.reason?.slice(0, 300) ?? null,
      input.shape,
      charged,
      now - 86_400_000,
      FAILED_PER_DAY,
    ),
    ...(refund ? [topUpAfterReceipt(env, input.userId, charged)] : []),
  ])
  return timeout && (earlier?.results[0]?.n ?? 0) > 0
}

// Errors on our side or a provider's, not the person's setup. Expected
// states such as no key or no access are left out.
export const OUR_SIDE: string[] = ['INTERNAL', 'GOOGLE_ERROR', 'PROVIDER_ERROR']
const TOP = 10

// Runs billed to an account's usage outside a tool call. One that fails
// (error FAILED), stops partway (PARTIAL) or stops at a page, list, budget
// or usage cap (CAPPED) is kept in failed_runs under these names with what
// it charged, the same way and with the same caps as a failed tool run, so
// the account can be credited.
export const BACKGROUND = {
  crawl: 'weekly crawl',
  competitors: 'competitor check',
  aiAnswers: 'AI answer check',
  internalLinks: 'internal links run',
} as const
const BACKGROUND_SQL = Object.values(BACKGROUND)
  .map((name) => `'${name}'`)
  .join(', ')

// A background run's error, or its saved message, as a fixed reason that
// names no site or URL: the error's own reason when it has one (Search
// Console and provider errors), a robots.txt status, a timeout with its
// type and throwing function, a crawl whose findings step kept dying, or else
// only the kind of error. The message itself is never kept.
export function fixedReason(error: unknown): string {
  const known = (error as { reason?: unknown } | null)?.reason
  if (typeof known === 'string' && known) return known
  const text =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : ''
  const robots = /^robots\.txt (?:returned|answered with HTTP) (\d{3})/.exec(
    text,
  )
  if (robots) return `robots.txt HTTP ${robots[1]}`
  // "Stripe answered 402: ...", from a provider call.
  const answered = /^(\w+) answered (\d{3})/.exec(text)
  if (answered) return `${answered[1]} HTTP ${answered[2]}`
  if (/ redirects to .* outside /.test(text)) {
    return 'the start URL redirects outside the property'
  }
  // The weekly crawl's saved error when its findings step kept dying
  // (audit/rules.ts analyse).
  const tries = /^Its findings could not be worked out after (\d+) tries/.exec(
    text,
  )
  if (tries) return `findings failed after ${tries[1]} tries`
  const name = (error as { name?: unknown } | null)?.name
  if (name === 'TimeoutError' || /timed? ?out|timeout/i.test(text)) {
    // A thrown timeout with no reason of its own names its type and where
    // it was thrown, so a report shows which call it was.
    return error instanceof Error
      ? `timed out (${internalReason(error)})`
      : 'timed out'
  }
  return typeof name === 'string' && name ? name : 'unknown error'
}

// A tool's unexpected error (INTERNAL) as a fixed reason: its type, any
// D1 or SQLite code in it, and the function and bundle line it was thrown
// from, such as "TypeError at reserve (index.js:4120)". The message itself
// is never kept, so no site, URL or keyword gets in.
export function internalReason(error: unknown): string {
  const name = (error as { name?: unknown } | null)?.name
  const text = error instanceof Error ? error.message : ''
  const codes = [...new Set(text.match(/\b(?:D1|SQLITE)_[A-Z_]+\b/g))]
  // The frames only: the stack starts with the message.
  const stack =
    error instanceof Error
      ? (error.stack ?? '').slice(String(error).length)
      : ''
  const frame =
    /\n\s*at (?:async )?([\w$.<>]+) \((?:[^()]*\/)?([\w.-]+):(\d+):\d+\)/.exec(
      stack,
    )
  return [
    typeof name === 'string' && name ? name : 'unknown error',
    ...codes,
    ...(frame ? [`at ${frame[1]} (${frame[2]}:${frame[3]})`] : []),
  ]
    .join(' ')
    .slice(0, 160)
}

type AccountRow = {
  user_id: string
  email: string | null
  failed: number
  runs: number
  charged: number | null
  tools: string
}

type ChargedRow = {
  user_id: string
  email: string | null
  paying: string
  runs: number
  charged: number
  kinds: string
}

type ProblemRow = { kind: string; code: string; n: number }

// Accounts named one by one in the charged list, and failure kinds in the
// problems list; the rest are added up in one line, so none is missed.
const CHARGED_TOP = 50
const PROBLEMS_TOP = 30

// The weekly message's hosted part: the accounts whose runs failed on our
// side, most failures first; every account charged for a failed run (a
// tool run, or a background run that stopped partway or hit a cap; one that
// failed was refunded when it was kept), most charged first, with what it
// pays, to make good; and each failure
// outside a tool call (reportProblem in feedback.ts) with how often it
// happened.
export async function failedAccountLines(
  db: D1Database,
  from: string,
  to: string,
): Promise<string[]> {
  const codes = OUR_SIDE.map((code) => `'${code}'`).join(', ')
  const email = (column: string) =>
    `(SELECT label FROM accounts a
      WHERE a.user_id = ${column} AND a.provider = 'google'
      ORDER BY a.created_at, a.subject LIMIT 1)`
  const start = Date.parse(from)
  const end = Date.parse(to)
  const [
    { results },
    totals,
    charged,
    chargedTotals,
    problems,
    problemTotals,
    background,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT r.user_id, ${email('r.user_id')} AS email,
           SUM(CASE WHEN r.error IN (${codes}) THEN r.runs ELSE 0 END) AS failed,
           SUM(r.runs) AS runs,
           (SELECT SUM(f.charged) FROM failed_runs f
            WHERE f.user_id = r.user_id AND f.at >= ?3 AND f.at < ?4
              AND f.tool NOT IN (${BACKGROUND_SQL})) AS charged,
           GROUP_CONCAT(DISTINCT CASE WHEN r.error IN (${codes})
             THEN r.tool || ' ' || r.error END) AS tools
         FROM tool_runs r
         WHERE r.day >= ?1 AND r.day < ?2
         GROUP BY r.user_id
         HAVING failed > 0
         ORDER BY failed DESC, r.user_id
         LIMIT ${TOP}`,
      )
      .bind(from, to, start, end)
      .all<AccountRow>(),
    db
      .prepare(
        `SELECT COUNT(DISTINCT user_id) AS active,
           COUNT(DISTINCT CASE WHEN error IN (${codes}) THEN user_id END)
             AS hit,
           SUM(runs) AS runs,
           SUM(CASE WHEN error IN (${codes}) THEN runs ELSE 0 END) AS failed
         FROM tool_runs WHERE day >= ?1 AND day < ?2`,
      )
      .bind(from, to)
      .first<{ active: number; hit: number; runs: number; failed: number }>(),
    db
      .prepare(
        `SELECT g.user_id, ${email('g.user_id')} AS email,
           ${payingSql('g.user_id')} AS paying, SUM(g.n) AS runs,
           SUM(g.charged) AS charged,
           GROUP_CONCAT(g.tool || ' ' || lower(g.error) || ' x' || g.n) AS kinds
         FROM (SELECT user_id, tool, error, COUNT(*) AS n, SUM(charged) AS charged
           FROM failed_runs
           WHERE at >= ?1 AND at < ?2 AND charged > 0 AND error <> 'FAILED'
           GROUP BY user_id, tool, error) g
         GROUP BY g.user_id
         ORDER BY charged DESC, runs DESC, g.user_id
         LIMIT ${CHARGED_TOP}`,
      )
      .bind(start, end)
      .all<ChargedRow>(),
    db
      .prepare(
        `SELECT COUNT(DISTINCT user_id) AS accounts, SUM(charged) AS charged
         FROM failed_runs
         WHERE at >= ?1 AND at < ?2 AND charged > 0 AND error <> 'FAILED'`,
      )
      .bind(start, end)
      .first<{ accounts: number; charged: number | null }>(),
    db
      .prepare(
        `SELECT kind, code, SUM(n) AS n FROM problems
         WHERE day >= ?1 AND day < ?2
         GROUP BY kind, code ORDER BY n DESC, kind, code
         LIMIT ${PROBLEMS_TOP}`,
      )
      .bind(from, to)
      .all<ProblemRow>(),
    db
      .prepare(
        `SELECT COUNT(*) AS kinds, SUM(n) AS n FROM (SELECT SUM(n) AS n
           FROM problems WHERE day >= ?1 AND day < ?2 GROUP BY kind, code)`,
      )
      .bind(from, to)
      .first<{ kinds: number; n: number | null }>(),
    db
      .prepare(
        `SELECT COUNT(DISTINCT user_id) AS accounts, COUNT(*) AS runs,
           SUM(CASE WHEN error = 'FAILED' THEN charged ELSE 0 END) AS refunded
         FROM failed_runs
         WHERE at >= ?1 AND at < ?2 AND tool IN (${BACKGROUND_SQL})`,
      )
      .bind(start, end)
      .first<{ accounts: number; runs: number; refunded: number | null }>(),
  ])
  const count = (value: number | null | undefined) =>
    (value ?? 0).toLocaleString('en-GB')
  const usd = (micro: number | null | undefined) =>
    `$${((micro ?? 0) / 1_000_000).toFixed(2)}`
  const shownCharged = charged.results.reduce(
    (sum, row) => sum + row.charged,
    0,
  )
  const moreAccounts = (chargedTotals?.accounts ?? 0) - charged.results.length
  const moreKinds = (problemTotals?.kinds ?? 0) - problems.results.length
  const moreFailures =
    (problemTotals?.n ?? 0) -
    problems.results.reduce((sum, row) => sum + row.n, 0)
  return [
    `Hosted accounts: ${count(totals?.active)} ran tools (${count(totals?.runs)} runs); ${count(totals?.hit)} hit errors on our side or a provider's (${count(totals?.failed)} runs).`,
    ...(results.length
      ? [
          `Most hit${totals && totals.hit > TOP ? `, top ${TOP}` : ''}:`,
          ...results.map(
            (row) =>
              `- ${row.email ?? row.user_id}: ${count(row.failed)} of ${count(row.runs)} runs failed (${(row.tools ?? '').split(',').sort().join(', ')})${row.charged ? `, $${(row.charged / 1_000_000).toFixed(2)} charged on failed runs` : ''}`,
          ),
        ]
      : []),
    ...(background?.runs
      ? [
          `Weekly crawls, checks and internal links runs on usage: ${count(background.runs)} failed, stopped partway or hit a cap for ${count(background.accounts)} accounts.${background.refunded ? ` ${usd(background.refunded)} charged on the failed ones went back to their top-ups automatically.` : ''}`,
        ]
      : []),
    ...(charged.results.length
      ? [
          `Charged on failed runs, to credit: ${usd(chargedTotals?.charged)} across ${count(chargedTotals?.accounts)} accounts, most charged first. An account keeps at most ${FAILED_PER_DAY} failed runs a day, so charges past that are not counted.`,
          ...charged.results.map(
            (row) =>
              `- ${row.email ?? row.user_id} (${row.paying}): ${usd(row.charged)} on ${(row.kinds ?? '').split(',').sort().join(', ')}`,
          ),
          ...(moreAccounts > 0
            ? [
                `- and ${count(moreAccounts)} more accounts, ${usd((chargedTotals?.charged ?? 0) - shownCharged)}`,
              ]
            : []),
        ]
      : []),
    ...(problems.results.length
      ? [
          'Failures outside tool calls (the first of each a day was sent on its own):',
          ...problems.results.map(
            (row) => `- ${row.kind}: ${row.code} x${count(row.n)}`,
          ),
          ...(moreKinds > 0
            ? [
                `- and ${count(moreKinds)} more kinds, ${count(moreFailures)} failures`,
              ]
            : []),
        ]
      : []),
  ]
}
