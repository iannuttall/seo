import { siteName } from '@seo/core/commands'
import { postEmail, takeEmailPlace } from './alerts/deliver.ts'
import { renderEmail } from './alerts/email.ts'
import { accountSites } from './welcome.ts'

// The one win-back email (migrations/0049_win_back.sql), three days or
// more after sign-up, to an account that shows no sign of using SEO Skill
// (usedSql), however old it is. It says where and when the person signed up, the
// site their agent can see and the one message to send it, or how to fix
// an account that sees no site. An account that qualifies for the $1 free
// credit and never had it gets it now, outside the daily cap, and the
// email says so. Sent once, from the hourly cron, inside
// the shared daily email allowance. Half the accounts get each subject.

const DAY_MS = 86_400_000
const WAIT_MS = 3 * DAY_MS
// A linked CLI asks the server for tokens during setup too, so only a use
// this long after linking shows the person came back to it.
const CLI_SETUP_MS = 2 * 3_600_000
const PER_TICK = 25

// Tools an agent calls while it sets up, which don't count as using it.
const SETUP_TOOLS = "('seo_sites', 'seo_account', 'seo_feedback')"

export const WIN_BACK_SUBJECTS = [
  'Your SEO Skill access is ready',
  'One message to send your agent',
] as const

// SQL that is true when the account in column has used SEO Skill: a hosted
// tool beyond setup, a linked CLI after its setup, or anything a report
// saved for it. Tool runs were first counted per account on 1 December 2026
// (migrations/0031_tool_runs.sql), so older accounts are told apart by
// what seo_next and seo_report kept: progress points, an issues list or a
// business context. A plan counts too.
const usedSql = (column: string) =>
  `(EXISTS (SELECT 1 FROM tool_runs t WHERE t.user_id = ${column}
     AND t.tool NOT IN ${SETUP_TOOLS})
   OR EXISTS (SELECT 1 FROM cli_links l WHERE l.user_id = ${column}
     AND l.used_at >= l.created_at + ${CLI_SETUP_MS})
   OR EXISTS (SELECT 1 FROM site_progress p WHERE p.user_id = ${column})
   OR EXISTS (SELECT 1 FROM site_issues i WHERE i.user_id = ${column})
   OR EXISTS (SELECT 1 FROM site_context c WHERE c.user_id = ${column})
   OR EXISTS (SELECT 1 FROM billing b WHERE b.user_id = ${column}))`

// Where the person signed up, as they would say it: "from Codex", "with
// the seo command" or "on seoskill.dev".
export function signedUpFrom(
  entry: string | null,
  clientName: string | null,
): string {
  const agent = clientName?.replace(/\s*\(.*\)$/, '').trim()
  if (entry === 'mcp' && agent) return `from ${agent}`
  if (entry === 'cli') return 'with the seo command'
  if (entry === 'web') return 'on seoskill.dev'
  return ''
}

export function winBackEmail(input: {
  email: string
  sites: string[]
  credit: boolean
  // signedUpFrom's words, or '' when unknown.
  from: string
  // When the account was created, in ms.
  createdAt: number
  subject: 0 | 1
}): { subject: string; preview: string; markdown: string } {
  const day = new Date(input.createdAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
  const when = `You signed up for SEO Skill${input.from ? ` ${input.from}` : ''} on ${day}`
  const setup =
    "If your agent doesn't have the SEO Skill tools yet, give it the setup prompt on [Get started](https://seoskill.dev/docs/getting-started) first. It takes a few minutes."
  const sign = [
    'If something got in the way, reply to this email and tell me what happened so I can fix it.',
    '',
    'Ian',
  ]
  const subject = WIN_BACK_SUBJECTS[input.subject]
  const first = input.sites[0]
  if (!first) {
    return {
      subject,
      preview: "Your Google account can't see a Search Console site yet.",
      markdown: [
        'Hi,',
        '',
        `${when}, but the Google account you used (${input.email}) can't see a Search Console site yet, so your agent has nothing to work on.`,
        '',
        `To fix it, sign in again with the Google account that owns your site, or add ${input.email} as a user on your site in Search Console. Then send your agent this:`,
        '',
        '```',
        'Run seo_sites and tell me which sites you can see.',
        '```',
        '',
        setup,
        '',
        ...sign,
      ].join('\n'),
    }
  }
  const site = siteName(first)
  return {
    subject,
    preview: `One message gets your agent working on ${site}.`,
    markdown: [
      'Hi,',
      '',
      `${when}, and it can see ${site} in Search Console.${input.credit ? " I've added $1 of free research to your account too." : ''}`,
      '',
      "If you haven't asked your agent anything yet, this is the one message to send it:",
      '',
      '```',
      `Run seo_next for ${site} and do the step it gives you.`,
      '```',
      '',
      `It picks one job for ${site} from your own Search Console data and works through it with you.`,
      '',
      setup,
      '',
      ...sign,
    ].join('\n'),
  }
}

// The subject an account gets, the same on every run.
export function winBackSubject(userId: string): 0 | 1 {
  let sum = 0
  for (const char of userId) sum += char.charCodeAt(0)
  return (sum % 2) as 0 | 1
}

type Due = {
  id: string
  created_at: number
  entry: string | null
  client_name: string | null
}

// Accounts at least three days old that have not used SEO Skill or had
// it, oldest first.
export async function sendWinBackEmails(env: Env, now = Date.now()) {
  if (!env.POSTSHIBA_API_KEY) return
  const due = await env.DB.prepare(
    `SELECT u.id, u.created_at, s.entry, s.client_name FROM users u
     LEFT JOIN signup_sources s ON s.user_id = u.id
     WHERE u.win_back_at IS NULL AND u.created_at <= ?1
       AND NOT ${usedSql('u.id')}
     ORDER BY u.created_at, u.id LIMIT ?2`,
  )
    .bind(now - WAIT_MS, PER_TICK)
    .all<Due>()
  for (const row of due.results) {
    await winBack(env, row, now).catch((error) =>
      console.error('win-back', String(error)),
    )
  }
}

async function winBack(env: Env, row: Due, now: number) {
  const subject = winBackSubject(row.id)
  const claim = (sent: 0 | 1 | null) =>
    env.DB.prepare(
      `UPDATE users SET win_back_at = ?1, win_back_subject = ?2
       WHERE id = ?3 AND win_back_at IS NULL`,
    )
      .bind(now, sent, row.id)
      .run()
  const release = () =>
    env.DB.prepare(
      'UPDATE users SET win_back_at = NULL, win_back_subject = NULL WHERE id = ?',
    )
      .bind(row.id)
      .run()
  const found = await accountSites(env, row.id, now, row.created_at)
  // Google answered for none of its accounts, such as a sign-in revoked
  // long ago: skip it, so it never holds up the accounts behind it.
  if (!found?.to) {
    await claim(null)
    return
  }
  const message = winBackEmail({
    email: found.to,
    sites: found.sites,
    credit: found.credit,
    from: signedUpFrom(row.entry, row.client_name),
    createdAt: row.created_at,
    subject,
  })
  if (!(await claim(subject)).meta.changes) return
  if (!(await takeEmailPlace(env, now))) {
    await release()
    return
  }
  const { html, text } = renderEmail({
    ...message,
    footer: {
      why: "You got this once because you created an SEO Skill account and we couldn't see it in use. We won't send another like it.",
    },
  })
  const sent = await postEmail(env, {
    key: `win-back-${row.id}`,
    to: found.to,
    subject: message.subject,
    text,
    html,
    args: { category: 'win-back' },
  })
  if (sent.state === 'retry') await release()
  if (sent.state === 'failed') console.error('win-back', sent.error)
}

// For the weekly sign-up report: win-back emails sent in the last 7 days,
// and for each subject, of those sent 7 to 14 days ago, how many accounts
// used SEO Skill within 7 days of the email. Counts only.
export async function winBackLines(
  db: D1Database,
  now: number,
): Promise<string> {
  const week = now - 7 * DAY_MS
  const { results } = await db
    .prepare(
      `SELECT win_back_subject AS subject,
         SUM(win_back_at >= ?1) AS recent,
         SUM(win_back_at < ?1) AS measured,
         SUM(win_back_at < ?1 AND (
           EXISTS (SELECT 1 FROM tool_runs t WHERE t.user_id = u.id
             AND t.tool NOT IN ${SETUP_TOOLS}
             AND t.day >= date(u.win_back_at / 1000, 'unixepoch')
             AND t.day <= date(u.win_back_at / 1000 + 7 * 86400, 'unixepoch'))
           OR EXISTS (SELECT 1 FROM cli_links l WHERE l.user_id = u.id
             AND l.used_at > u.win_back_at
             AND l.used_at <= u.win_back_at + 7 * 86400000))) AS back
       FROM users u
       WHERE win_back_subject IS NOT NULL AND win_back_at >= ?2
       GROUP BY 1 ORDER BY 1`,
    )
    .bind(week, now - 14 * DAY_MS)
    .all<{ subject: number; recent: number; measured: number; back: number }>()
  const recent = results.reduce((sum, row) => sum + row.recent, 0)
  const measured = results.filter((row) => row.measured)
  return [
    `Win-back emails sent: ${recent}.`,
    ...measured.map(
      (row) =>
        `"${WIN_BACK_SUBJECTS[row.subject as 0 | 1]}": ${row.back} of ${row.measured} sent the week before used SEO Skill within 7 days.`,
    ),
  ].join(' ')
}
