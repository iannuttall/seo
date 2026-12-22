import { readableSites, siteName } from '@seo/core/commands'
import { finalGscDateRange, searchAnalyticsRows } from '@seo/core/hosted'
import { postEmail, takeEmailPlace } from './alerts/deliver.ts'
import { renderEmail } from './alerts/email.ts'
import { settleCredit } from './credit.ts'
import { accountUrl, directory } from './google.ts'
import { FREE_CREDIT_USD } from './meter.ts'
import { type Answers, onboardingOf } from './onboarding.ts'
import { accountsOf } from './store.ts'

// The one welcome email (migrations/0030_welcome.sql), an hour after
// sign-up, when the agent has usually finished setting up. It says which
// Search Console site the account can see and what to send the agent
// next, or how to fix an account that sees none. When a web sign-up has no
// agent connected yet, it says how to connect one instead. Sent once, from the
// hourly cron, inside the shared daily email allowance.

type GoogleFetch = Parameters<typeof searchAnalyticsRows>[0]

const WAIT_MS = 3_600_000
// An account Google or PostShiba kept failing for gets nothing after this.
const LATEST_MS = 7 * 86_400_000
const PER_TICK = 25
// The site the email names: the most impressions over 28 days of final
// data, of at most this many properties, one query each.
const PICK_DAYS = 28
const MAX_PICK = 5

const AGENT_NAMES: Record<string, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
}

// How to connect the agent the person picked in the first run.
function connectSteps(agent: Answers['agent'], accountUrl: string): string {
  const open = `Open your [account page](${accountUrl}) and go to Connect your agent.`
  return agent === 'chatgpt'
    ? `${open} Follow the steps to add SEO Skill to ChatGPT, and sign in with the same Google account when it asks.`
    : `${open} Copy the prompt there and paste it into ${AGENT_NAMES[agent ?? ''] ?? 'your agent'}. It installs SEO Skill for you and asks you to sign in with the same Google account.`
}

export type Welcome = { subject: string; preview: string; markdown: string }

// The email for what the account can see: its readable Search Console
// properties, the one to name first, and whether all of the free credit
// is still there.
export function welcomeEmail(input: {
  email: string
  sites: string[]
  credit: boolean
  accountUrl: string
  // Set when no agent has connected yet, with the one picked, if any.
  connect?: { agent: Answers['agent'] }
}): Welcome {
  const sign = [
    'If something gets stuck, reply to this email and let me know so I can fix it.',
    '',
    'Ian',
  ]
  const first = input.sites[0]
  if (!first) {
    return {
      subject: 'One step left to set up SEO Skill',
      preview: "Your Google account can't see a Search Console site yet.",
      markdown: [
        'Hi,',
        '',
        `Your SEO Skill account is set up, but the Google account you used (${input.email}) can't see a Search Console site that SEO Skill can use yet.`,
        '',
        `To fix it, either sign in again with the Google account that owns your site, or add ${input.email} as a user on your site in Search Console.${input.connect ? '' : ' Then send your agent this:'}`,
        '',
        ...(input.connect
          ? [
              `Then connect your agent. ${connectSteps(input.connect.agent, input.accountUrl)}`,
            ]
          : [
              '```',
              'Run seo_sites and tell me which sites you can see.',
              '```',
            ]),
        '',
        'Your $1 of free research unlocks once a site on its own domain that shows up in Google search is connected.',
        '',
        ...sign,
      ].join('\n'),
    }
  }
  const site = siteName(first)
  const others = input.sites.length - 1
  const sees = `can see ${site}${others ? ` and ${others} other ${others === 1 ? 'site' : 'sites'}` : ''} in Search Console`
  const credit = input.credit
    ? ' You also have $1 of free research to use.'
    : ''
  if (input.connect) {
    return {
      subject: 'Connect your agent to SEO Skill',
      preview: `The last step before it can work on ${site}.`,
      markdown: [
        'Hi,',
        '',
        `Your SEO Skill account ${sees}, but no agent is connected to it yet. Your agent does the work, so this is the step that gets you started.${credit}`,
        '',
        connectSteps(input.connect.agent, input.accountUrl),
        '',
        'Once it is connected, send it this:',
        '',
        '```',
        `Run seo_next for ${site} and do the step it gives you.`,
        '```',
        '',
        'It picks one job from your own Search Console data and works through it with you.',
        '',
        ...sign,
      ].join('\n'),
    }
  }
  return {
    subject: 'Your first SEO Skill result',
    preview: 'One message to send your agent today.',
    markdown: [
      'Hi,',
      '',
      `Your SEO Skill account is set up and ${sees}.${credit}`,
      '',
      'The quickest way to a useful result is to send your agent this:',
      '',
      '```',
      `Run seo_next for ${site} and do the step it gives you.`,
      '```',
      '',
      'It picks one job from your own Search Console data and works through it with you. Ask for seo_next again whenever you want the next step.',
      '',
      `To see your plan and how much usage is left, ask your agent to run seo_sites or open your [account page](${input.accountUrl}).`,
      '',
      ...sign,
    ].join('\n'),
  }
}

// Accounts an hour old that have not had it, oldest first.
export async function sendWelcomeEmails(env: Env, now = Date.now()) {
  if (!env.POSTSHIBA_API_KEY) return
  const due = await env.DB.prepare(
    `SELECT id FROM users WHERE welcomed_at IS NULL AND created_at <= ? AND created_at > ?
     ORDER BY created_at, id LIMIT ?`,
  )
    .bind(now - WAIT_MS, now - LATEST_MS, PER_TICK)
    .all<{ id: string }>()
  for (const row of due.results) {
    await welcome(env, row.id, now).catch((error) =>
      console.error('welcome', String(error)),
    )
  }
}

// What an email to the account can say now: the first Google address, the
// Search Console sites it can see with the busiest first, and whether all
// of the free credit is still there. null when Google answered for none of
// its accounts, so the caller tries again later; to is null when the
// account has no email address. signedUpAt grants the credit outside the
// daily cap (settleCredit).
export async function accountSites(
  env: Env,
  userId: string,
  now: number,
  signedUpAt?: number,
): Promise<{ to: string | null; sites: string[]; credit: boolean } | null> {
  const accounts = await accountsOf(env, userId)
  const to = accounts.find((account) => account.provider === 'google')?.label
  if (!to?.includes('@')) return { to: null, sites: [], credit: false }
  const linked = directory(env, accounts)
  // Decides a credit still pending, so the email says what is true now.
  await settleCredit(env, userId, linked, signedUpAt)
  const lists = await Promise.all(
    linked
      .accounts()
      .map((account) => readableSites(account.google, '').catch(() => null)),
  )
  if (!lists.some((list) => list)) return null
  // Each property with the first linked Google account that reads it.
  const found = new Map<string, GoogleFetch>()
  linked.accounts().forEach((account, index) => {
    for (const site of lists[index] ?? []) {
      if (!found.has(site.siteUrl)) found.set(site.siteUrl, account.google)
    }
  })
  const sites = await busiestFirst(
    [...found].sort(([a], [b]) => a.localeCompare(b)),
    now,
  )
  const credit = await env.DB.prepare(
    `SELECT c.state, b.credit FROM credits c
     LEFT JOIN balances b ON b.user_id = c.user_id WHERE c.user_id = ?`,
  )
    .bind(userId)
    .first<{ state: string; credit: number | null }>()
  return {
    to,
    sites,
    credit:
      credit?.state === 'granted' &&
      (credit.credit ?? 0) >= FREE_CREDIT_USD * 1_000_000,
  }
}

async function welcome(env: Env, userId: string, now: number) {
  const claim = () =>
    env.DB.prepare(
      'UPDATE users SET welcomed_at = ? WHERE id = ? AND welcomed_at IS NULL',
    )
      .bind(now, userId)
      .run()
  const release = () =>
    env.DB.prepare('UPDATE users SET welcomed_at = NULL WHERE id = ?')
      .bind(userId)
      .run()
  const found = await accountSites(env, userId, now)
  // Google answered for none of its accounts: try again next hour.
  if (!found) return
  const { to, sites, credit } = found
  if (!to) {
    await claim()
    return
  }
  // Only web sign-ups have a first run; the rest came from an agent.
  const firstRun = await onboardingOf(env, userId, false)
  const message = welcomeEmail({
    email: to,
    sites,
    credit,
    accountUrl: accountUrl(env),
    ...(firstRun && !firstRun.agentConnected
      ? { connect: { agent: firstRun.answers.agent } }
      : {}),
  })
  if (!(await claim()).meta.changes) return
  if (!(await takeEmailPlace(env, now))) {
    await release()
    return
  }
  const { html, text } = renderEmail({
    ...message,
    footer: {
      why: "You got this once because you created an SEO Skill account. We won't send another like it.",
    },
  })
  const sent = await postEmail(env, {
    key: `welcome-${userId}`,
    to,
    subject: message.subject,
    text,
    html,
    args: { category: 'welcome' },
  })
  if (sent.state === 'retry') await release()
  if (sent.state === 'failed') console.error('welcome', sent.error)
}

// The properties with the busiest first: the most impressions in the last
// PICK_DAYS days, of the first MAX_PICK; ties and the rest keep their order.
async function busiestFirst(
  sites: [string, GoogleFetch][],
  now: number,
): Promise<string[]> {
  const range = finalGscDateRange(PICK_DAYS, new Date(now))
  const counts = await Promise.all(
    sites.slice(0, MAX_PICK).map(async ([property, google]) => {
      const result = await searchAnalyticsRows(
        google,
        property,
        { ...range, dimensions: [], rowLimit: 1, maxRows: 1 },
        { signIn: '' },
      ).catch(() => null)
      return result?.rows[0]?.impressions ?? 0
    }),
  )
  const order = sites.map(([property], index) => ({
    property,
    index,
    impressions: counts[index] ?? 0,
  }))
  return order
    .sort((a, b) => b.impressions - a.impressions || a.index - b.index)
    .map((site) => site.property)
}
