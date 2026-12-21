// A weekly count of where new hosted sign-ups and new paid audits came
// from, sent to Ian's Telegram chat by the cron trigger. Counts only, the
// same groupings as scripts/signups.mjs, never a row for one person. A paid
// audit is counted from the day its plan first became active (billing
// paid_at), by the person's first site visit. It ends with signed-out use
// of the site's free tools and how the win-back emails did
// (src/win-back.ts).

import { ACTIVE_SQL } from './billing.ts'
import { winBackLines } from './win-back.ts'

const DAYS = 7
const TOP = 5

type Count = { name: string; n: number }

async function counts(db: D1Database, column: string, since: number) {
  const { results } = await db
    .prepare(
      `SELECT ${column} AS name, COUNT(*) AS n FROM signup_sources
       WHERE created_at >= ? GROUP BY 1 HAVING name IS NOT NULL ORDER BY n DESC, 1 LIMIT ${TOP}`,
    )
    .bind(since)
    .all<Count>()
  return results
}

const REFERRER =
  "CASE WHEN landing_path IS NULL THEN '(no site visit)' WHEN referrer_host IS NULL THEN '(direct)' ELSE referrer_host END"

// New paid audits by a column of the person's sign-up source.
async function paidCounts(db: D1Database, column: string, since: number) {
  const { results } = await db
    .prepare(
      `SELECT COALESCE(${column}, '(unknown)') AS name, COUNT(*) AS n
       FROM billing LEFT JOIN signup_sources USING (user_id)
       WHERE billing.paid_at >= ? GROUP BY 1 ORDER BY n DESC, 1 LIMIT ${TOP}`,
    )
    .bind(since)
    .all<Count>()
  return results
}

// One name per agent, whichever way it signed up: "Claude Code (seoskill)"
// and the CLI's "claude-code_2-1-332_agent" both count as claude-code.
export function agentLabel(
  entry: string,
  client: string | null,
  clientName: string | null,
): string {
  const name = (clientName ?? client)
    ?.replace(/\s*\(.*\)$/, '')
    .replace(/(_[\d-]+)?(_app)?_agent$/, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
  if (name && name !== 'unknown') return name
  return entry === 'web'
    ? '(website, no agent)'
    : entry === 'cli'
      ? '(cli, agent not found)'
      : '(unknown)'
}

type AgentRow = {
  entry: string
  client: string | null
  client_name: string | null
  n: number
}

// Counts by agent from grouped rows, top first with a stable order.
function byAgent(rows: AgentRow[]): Count[] {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const name = agentLabel(row.entry, row.client, row.client_name)
    totals.set(name, (totals.get(name) ?? 0) + row.n)
  }
  return [...totals]
    .map(([name, n]) => ({ name, n }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, TOP)
}

async function agentCounts(db: D1Database, since: number, paid: boolean) {
  const { results } = await db
    .prepare(
      paid
        ? `SELECT COALESCE(entry, '(unknown)') AS entry, client, client_name, COUNT(*) AS n
           FROM billing LEFT JOIN signup_sources USING (user_id)
           WHERE billing.paid_at >= ? GROUP BY 1, 2, 3 LIMIT 500`
        : `SELECT entry, client, client_name, COUNT(*) AS n FROM signup_sources
           WHERE created_at >= ? GROUP BY 1, 2, 3 LIMIT 500`,
    )
    .bind(since)
    .all<AgentRow>()
  return byAgent(results)
}

const line = (title: string, rows: Count[]) =>
  rows.length
    ? `${title}: ${rows.map((row) => `${row.name} ${row.n}`).join(', ')}`
    : ''

// Signed-out requests to the site's free tools over the week, from the
// site's daily counts (apps/web/migrations/0008_free_tool_runs.sql):
// "direct" is any caller other than the tool's own page, such as an agent.
async function freeToolLines(
  telemetry: D1Database,
  now: Date,
): Promise<string> {
  const from = new Date(now.getTime() - DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10)
  const { results } = await telemetry
    .prepare(
      `SELECT outcome, caller, SUM(count) AS n FROM free_tool_runs
       WHERE day >= ?1 GROUP BY 1, 2`,
    )
    .bind(from)
    .all<{ outcome: string; caller: string; n: number }>()
    .catch(() => ({ results: null }))
  if (!results) return 'Free tools signed out: unavailable.'
  const n = (outcome: string, caller: string) =>
    results.find((row) => row.outcome === outcome && row.caller === caller)
      ?.n ?? 0
  const { results: tools } = await telemetry
    .prepare(
      `SELECT tool AS name, SUM(count) AS n FROM free_tool_runs
       WHERE day >= ?1 AND caller = 'direct' GROUP BY 1
       ORDER BY n DESC, 1 LIMIT ${TOP}`,
    )
    .bind(from)
    .all<Count>()
    .catch(() => ({ results: [] as Count[] }))
  return [
    `Free tools signed out, requests allowed: ${n('allowed', 'page')} from the tool pages, ${n('allowed', 'direct')} direct (agents and scripts). Refused for sign-in: ${n('refused', 'page')} from the pages, ${n('refused', 'direct')} direct.`,
    line('Direct by tool', tools),
  ]
    .filter(Boolean)
    .join('\n')
}

export async function signupReport(
  db: D1Database,
  now: Date,
  telemetry?: D1Database,
): Promise<string> {
  const since = now.getTime() - DAYS * 86_400_000
  const total = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM signup_sources WHERE created_at >= ?1) AS week,
         (SELECT COUNT(*) FROM users) AS people,
         (SELECT COUNT(*) FROM billing WHERE paid_at >= ?1) AS paid,
         (SELECT COUNT(*) FROM billing WHERE status IN ${ACTIVE_SQL}) AS paying,
         (SELECT COALESCE(SUM(sites), 0) FROM billing WHERE status IN ${ACTIVE_SQL}) AS sites,
         (SELECT COUNT(*) FROM billing WHERE status IN ${ACTIVE_SQL} AND plan IS NOT NULL) AS plans`,
    )
    .bind(since)
    .first<{
      week: number
      people: number
      paid: number
      paying: number
      sites: number
      plans: number
    }>()
  const from = new Date(since).toISOString().slice(0, 10)
  const to = now.toISOString().slice(0, 10)
  const head = `SEO Skill sign-ups, ${from} to ${to} (UTC): ${total?.week ?? 0}. People in total: ${total?.people ?? 0}.`
  const paidHead = `New paid audits: ${total?.paid ?? 0}. Paying now: ${total?.paying ?? 0} ${total?.paying === 1 ? 'person' : 'people'}, ${total?.sites ?? 0} ${total?.sites === 1 ? 'site' : 'sites'} on the per-site plan${total?.plans ? `, ${total.plans} on a usage plan` : ''}.`
  const [
    entry,
    agent,
    found,
    referrer,
    landing,
    utm,
    paidEntry,
    paidAgent,
    paidReferrer,
    paidLanding,
    winBack,
  ] = await Promise.all([
    total?.week ? counts(db, 'entry', since) : [],
    total?.week ? agentCounts(db, since, false) : [],
    total?.week ? counts(db, 'found_via', since) : [],
    total?.week ? counts(db, REFERRER, since) : [],
    total?.week ? counts(db, 'landing_path', since) : [],
    total?.week
      ? counts(
          db,
          "utm_source || COALESCE('/' || utm_medium, '') || COALESCE('/' || utm_campaign, '')",
          since,
        )
      : [],
    total?.paid ? paidCounts(db, "COALESCE(entry, '(unknown)')", since) : [],
    total?.paid ? agentCounts(db, since, true) : [],
    total?.paid ? paidCounts(db, REFERRER, since) : [],
    total?.paid
      ? paidCounts(db, "COALESCE(landing_path, '(no site visit)')", since)
      : [],
    winBackLines(db, now.getTime()),
  ])
  const freeTools = telemetry ? await freeToolLines(telemetry, now) : ''
  return [
    head,
    line('By entry', entry),
    line('By agent', agent),
    line('How the agent says it found SEO Skill', found),
    line('By referrer', referrer),
    line('By landing page', landing),
    line('By utm', utm),
    paidHead,
    line('Paid by entry', paidEntry),
    line('Paid by agent', paidAgent),
    line('Paid by referrer', paidReferrer),
    line('Paid by landing page', paidLanding),
    freeTools,
    winBack,
  ]
    .filter(Boolean)
    .join('\n')
}

// Sends text to Ian's Telegram chat when both Telegram secrets are set;
// otherwise does nothing.
export async function sendTelegram(
  env: Env,
  text: () => Promise<string>,
): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: await text(),
        disable_web_page_preview: true,
      }),
    },
  )
  if (!response.ok) {
    throw new Error(`Telegram answered ${response.status}`)
  }
}

export function sendSignupReport(env: Env, now: Date): Promise<void> {
  return sendTelegram(env, () => signupReport(env.DB, now, env.TELEMETRY_DB))
}
