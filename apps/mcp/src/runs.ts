import type { ErrorCode } from './tools/registry.ts'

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
// charged. Returns true when it timed out and an earlier run of the same
// tool for the account timed out within REPEAT_MS, early enough for this
// run to be its retry.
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
      Math.max(0, Math.round(input.charged)),
      now - 86_400_000,
      FAILED_PER_DAY,
    ),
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
// Console and provider errors), a robots.txt status, a timeout, or else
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
  if (/ redirects to .* outside /.test(text)) {
    return 'the start URL redirects outside the property'
  }
  const name = (error as { name?: unknown } | null)?.name
  if (name === 'TimeoutError' || /timed? ?out|timeout/i.test(text)) {
    return 'timed out'
  }
  return typeof name === 'string' && name ? name : 'unknown error'
}

type BackgroundRow = {
  user_id: string
  email: string | null
  runs: number
  charged: number | null
  kinds: string
}

type AccountRow = {
  user_id: string
  email: string | null
  failed: number
  runs: number
  charged: number | null
  tools: string
}

// The weekly message's list of hosted accounts whose runs failed on our
// side, most failures first, then the accounts whose background runs on
// usage failed, stopped partway or hit a cap, most charged first, to reach out to and
// make good.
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
  const [{ results }, totals, background, backgroundTotals] = await Promise.all(
    [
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
        .bind(from, to, Date.parse(from), Date.parse(to))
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
          `SELECT g.user_id, ${email('g.user_id')} AS email, SUM(g.n) AS runs,
           SUM(g.charged) AS charged,
           GROUP_CONCAT(g.tool || ' ' || lower(g.error) || ' x' || g.n) AS kinds
         FROM (SELECT user_id, tool, error, COUNT(*) AS n, SUM(charged) AS charged
           FROM failed_runs
           WHERE at >= ?1 AND at < ?2 AND tool IN (${BACKGROUND_SQL})
           GROUP BY user_id, tool, error) g
         GROUP BY g.user_id
         ORDER BY charged DESC, runs DESC, g.user_id
         LIMIT ${TOP}`,
        )
        .bind(Date.parse(from), Date.parse(to))
        .all<BackgroundRow>(),
      db
        .prepare(
          `SELECT COUNT(DISTINCT user_id) AS accounts, COUNT(*) AS runs,
           SUM(charged) AS charged
         FROM failed_runs
         WHERE at >= ?1 AND at < ?2 AND tool IN (${BACKGROUND_SQL})`,
        )
        .bind(Date.parse(from), Date.parse(to))
        .first<{ accounts: number; runs: number; charged: number | null }>(),
    ],
  )
  const count = (value: number | null | undefined) =>
    (value ?? 0).toLocaleString('en-GB')
  const usd = (micro: number | null | undefined) =>
    `$${((micro ?? 0) / 1_000_000).toFixed(2)}`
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
    ...(backgroundTotals?.runs
      ? [
          `Weekly crawls, checks and internal links runs on usage: ${count(backgroundTotals.runs)} failed, stopped partway or hit a cap for ${count(backgroundTotals.accounts)} accounts, ${usd(backgroundTotals.charged)} charged on them.`,
          `Most charged${backgroundTotals.accounts > TOP ? `, top ${TOP}` : ''}:`,
          ...background.results.map(
            (row) =>
              `- ${row.email ?? row.user_id}: ${(row.kinds ?? '').split(',').sort().join(', ')}, ${usd(row.charged)} charged`,
          ),
        ]
      : []),
  ]
}
