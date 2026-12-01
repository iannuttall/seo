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
  await env.DB.prepare('DELETE FROM tool_runs WHERE day < ?1').bind(day).run()
}

// Errors on our side or a provider's, not the person's setup. Expected
// states such as no key or no access are left out.
export const OUR_SIDE: string[] = ['INTERNAL', 'GOOGLE_ERROR', 'PROVIDER_ERROR']
const TOP = 10

type AccountRow = {
  user_id: string
  email: string | null
  failed: number
  runs: number
  tools: string
}

// The weekly message's list of hosted accounts whose runs failed on our
// side, most failures first, to reach out to and make good.
export async function failedAccountLines(
  db: D1Database,
  from: string,
  to: string,
): Promise<string[]> {
  const codes = OUR_SIDE.map((code) => `'${code}'`).join(', ')
  const [{ results }, totals] = await Promise.all([
    db
      .prepare(
        `SELECT r.user_id,
           (SELECT label FROM accounts a
            WHERE a.user_id = r.user_id AND a.provider = 'google'
            ORDER BY a.created_at, a.subject LIMIT 1) AS email,
           SUM(CASE WHEN r.error IN (${codes}) THEN r.runs ELSE 0 END) AS failed,
           SUM(r.runs) AS runs,
           GROUP_CONCAT(DISTINCT CASE WHEN r.error IN (${codes})
             THEN r.tool || ' ' || r.error END) AS tools
         FROM tool_runs r
         WHERE r.day >= ?1 AND r.day < ?2
         GROUP BY r.user_id
         HAVING failed > 0
         ORDER BY failed DESC, r.user_id
         LIMIT ${TOP}`,
      )
      .bind(from, to)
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
  ])
  const count = (value: number | null | undefined) =>
    (value ?? 0).toLocaleString('en-GB')
  return [
    `Hosted accounts: ${count(totals?.active)} ran tools (${count(totals?.runs)} runs); ${count(totals?.hit)} hit errors on our side or a provider's (${count(totals?.failed)} runs).`,
    ...(results.length
      ? [
          `Most hit${totals && totals.hit > TOP ? `, top ${TOP}` : ''}:`,
          ...results.map(
            (row) =>
              `- ${row.email ?? row.user_id}: ${count(row.failed)} of ${count(row.runs)} runs failed (${(row.tools ?? '').split(',').sort().join(', ')})`,
          ),
        ]
      : []),
  ]
}
