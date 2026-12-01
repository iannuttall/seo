// What seo_sites does to the account's plan, so an agent can do everything
// the account page's Plan tab does: pick or change a plan, buy a top-up,
// set auto-reload and cancel. The hosted server supplies the functions in
// CommandDeps; elsewhere these say to connect it.
import { z } from 'zod'
import type { SharedTool } from './tools.js'
import {
  type ChoosePlan,
  type CommandDeps,
  CommandError,
  type CommandResult,
  type TopUp,
} from './types.js'

export const ACCOUNT_INPUTS = {
  plan: z
    .union([z.literal(10), z.literal(50), z.literal(100), z.literal(200)])
    .optional()
    .describe(
      'Optional. The usage plan to move to, in US dollars a month. Only after the person has said yes to that plan in this conversation: it charges their card.',
    ),
  top_up: z
    .union([z.literal(10), z.literal(25), z.literal(50)])
    .optional()
    .describe(
      "Optional. Buys a top-up of this many US dollars of usage, which never expires and is used after the plan's. Needs a plan. Only after the person has said yes: it charges their card.",
    ),
  payment_token: z
    .string()
    .regex(/^spt_\w+$/)
    .optional()
    .describe(
      "Optional, with top_up. A Stripe shared payment token (spt_...) from your wallet, such as Link's agent wallet, granted to the Stripe profile and amount a top-up result gave you. Pays the top-up with it instead of the saved card.",
    ),
  auto_reload: z
    .object({
      amount: z
        .union([z.literal(10), z.literal(25), z.literal(50), z.null()])
        .describe('The top-up to buy when top-ups run low, or null for off.'),
      cap: z
        .number()
        .int()
        .min(10)
        .max(1000)
        .describe(
          'The most auto-reload may buy in a calendar month, in US dollars.',
        ),
    })
    .optional()
    .describe(
      'Optional. Turns auto-reload on or off. Only after the person has said yes to the amount and the monthly cap.',
    ),
  cancel: z
    .boolean()
    .optional()
    .describe(
      'Optional. true cancels the plan at the end of this period; false undoes that, so it renews. Only when the person asks.',
    ),
}

type AccountInput = {
  [K in keyof typeof ACCOUNT_INPUTS]?: z.infer<(typeof ACCOUNT_INPUTS)[K]>
} & { add?: string }

// Runs the plan action in input. Returns its result, or, when the plan is
// on and a site is to be added too, the text to put before that.
export async function runAccount(
  deps: CommandDeps,
  input: AccountInput,
): Promise<CommandResult | string> {
  const { topUp, autoReload, cancelPlan } = deps
  const hostedOnly = () =>
    new CommandError(
      'INVALID_INPUT',
      'Plans and usage change on the hosted server only. Connect https://seoskill.dev/mcp and call seo_sites there, or use https://seoskill.dev/account.',
    )
  if (input.top_up) {
    if (!topUp) throw hostedOnly()
    const result = await topUp(input.top_up, input.payment_token)
    const paidWith = input.payment_token
      ? 'your payment token'
      : 'the saved card'
    const texts: Record<TopUp['status'], string> = {
      added: `Added a $${input.top_up} top-up, paid with ${paidWith}. It never expires and is used after the plan's usage.`,
      checkout:
        result.status === 'checkout'
          ? `Stripe needs the person to pay for this one. Give them this link for the $${input.top_up} top-up: ${result.url}${
              result.agentPay
                ? `\nOr, if you have a Stripe wallet such as Link's agent wallet, ask it for a shared payment token for ${result.agentPay.amount} cents in USD, granted to Stripe profile ${result.agentPay.profile}, then call seo_sites with top_up ${input.top_up} and payment_token. The person approves it in their wallet.`
                : ''
            }`
          : '',
      token_failed:
        result.status === 'token_failed'
          ? `Stripe refused the payment token, so no top-up was added (${result.reason}). Check it was granted for ${input.top_up * 100} cents in USD and hasn't expired or been used, or give the person the top-up link instead.`
          : '',
    }
    return { text: texts[result.status], data: result }
  }
  if (input.auto_reload) {
    if (!autoReload) throw hostedOnly()
    const { amount, cap } = input.auto_reload
    if (amount !== null && cap < amount) {
      throw new CommandError(
        'INVALID_INPUT',
        `The monthly cap needs to be at least the $${amount} top-up.`,
      )
    }
    await autoReload(amount, cap)
    return {
      text:
        amount === null
          ? 'Auto-reload is off.'
          : `Auto-reload is on: a $${amount} top-up when top-ups run low, at most $${cap} a month, on the saved card.`,
      data: input.auto_reload,
    }
  }
  if (input.cancel !== undefined) {
    if (!cancelPlan) throw hostedOnly()
    const end = await cancelPlan(input.cancel)
    return {
      text: end
        ? `The plan is cancelled. It and its usage last until ${end.slice(0, 10)}, then nothing more is charged.`
        : 'The plan renews as normal.',
      data: { endsAt: end },
    }
  }
  if (input.plan) {
    const choose = deps.choosePlan
    if (!choose) {
      throw new CommandError(
        'INVALID_INPUT',
        'Plans change on the hosted server only. Connect https://seoskill.dev/mcp and call seo_sites with plan there, or pick a plan at https://seoskill.dev/account.',
      )
    }
    const result = await choose(input.plan)
    const texts: Record<ChoosePlan['status'], string> = {
      changed: `The account is on the $${input.plan} plan now. Stripe charged the saved card today, less what was left of the last plan, and this month's usage starts full.`,
      same: `The account is already on the $${input.plan} plan.`,
      scheduled:
        result.status === 'scheduled'
          ? `The account moves to the $${input.plan} plan on ${result.at.slice(0, 10)}. It keeps its current plan and usage until then.`
          : '',
      checkout:
        result.status === 'checkout'
          ? `The first plan needs a card. Give the person this Stripe Checkout link for the $${input.plan} plan: ${result.url}\nLater plan changes need no link: call seo_sites with plan again and the saved card is charged.`
          : '',
      pending:
        'The payment went through and the plan is starting. Call seo_sites in a minute to see it.',
      payment_failed:
        "Stripe couldn't take the payment, so the plan didn't change. The person can check their card under Manage billing at https://seoskill.dev/account.",
    }
    const onPlan = ['changed', 'same', 'scheduled'].includes(result.status)
    if (!input.add || !onPlan) {
      const then = input.add
        ? `\nOnce the plan is on, call seo_sites with add ${input.add} again.`
        : ''
      return { text: `${texts[result.status]}${then}`, data: result }
    }
    return `${texts[result.status]}\n\n`
  }
  return ''
}

// seo_account: what the person's seoskill.dev account has connected, a
// link for the person to connect more, and removing a connection. A key or
// password never passes through the agent: the link opens a page on
// seoskill.dev where the person signs in with Google or types it.

export const CONNECT_KINDS = [
  'google',
  'bing',
  'indexmysite',
  'dataforseo',
  'ahrefs',
  'typesafe',
  'clicky',
  'simple_analytics',
] as const
export type ConnectKind = (typeof CONNECT_KINDS)[number]

export const REMOVE_KINDS = [...CONNECT_KINDS, 'machine'] as const
export type RemoveKind = (typeof REMOVE_KINDS)[number]

// What the account has connected. Never a key: only whether one is saved.
export type AccountSummary = {
  google: string[]
  bing: { id: string; label: string }[]
  indexMySite: boolean
  keys: { dataforseo: boolean; ahrefs: boolean; typesafe: boolean }
  clicky: {
    // The Clicky account's username, when the whole account is saved.
    account: string | null
    sites: { id: string; domain: string | null }[]
  }
  simpleAnalytics: { account: boolean; sites: string[] }
  machines: { id: string; label: string; usedAt: string | null }[]
}

export type AccountAccess = {
  summary: () => Promise<AccountSummary>
  // A link for the person to open, valid for minutes, only for this
  // account. site: one site's Simple Analytics key.
  connect: (
    kind: ConnectKind,
    site?: string,
  ) => Promise<{ url: string; minutes: number }>
  // Removes the connection and returns what changed.
  remove: (kind: RemoveKind, id?: string) => Promise<string>
}

export const ACCOUNT_TOOL_INPUTS = {
  connect: z
    .enum(CONNECT_KINDS)
    .optional()
    .describe(
      'Optional. Returns a link for the person to open in their browser to connect this: a sign-in for google, bing and indexmysite, or a page where they type the key or password for the others. Use it to connect or reconnect. Never ask the person for a key, password or token in the chat.',
    ),
  remove: z
    .enum(REMOVE_KINDS)
    .optional()
    .describe(
      'Optional. Disconnects this from the account. Only when the person asks.',
    ),
  id: z
    .string()
    .min(1)
    .max(300)
    .optional()
    .describe(
      'With remove: which one, as seo_account lists it: a Google email, a Bing id, a Clicky site id or "account", a machine id.',
    ),
  site: z
    .string()
    .min(1)
    .max(253)
    .optional()
    .describe(
      "Optional, simple_analytics only: a domain such as example.com, for a key that only that site uses, such as a client's. With remove, that site's key.",
    ),
}

type AccountToolInput = {
  [K in keyof typeof ACCOUNT_TOOL_INPUTS]?: z.infer<
    (typeof ACCOUNT_TOOL_INPUTS)[K]
  >
}

const HOSTED_ONLY =
  'seo_account runs on the hosted server. Connect https://seoskill.dev/mcp and call it there, or give the person https://seoskill.dev/account to connect it themselves.'

export async function runAccountTool(
  access: AccountAccess | undefined,
  input: AccountToolInput,
): Promise<CommandResult> {
  if (!access) throw new CommandError('INVALID_INPUT', HOSTED_ONLY)
  if (input.connect && input.remove) {
    throw new CommandError('INVALID_INPUT', 'Give connect or remove, not both.')
  }
  if (input.site && (input.connect ?? input.remove) !== 'simple_analytics') {
    throw new CommandError(
      'INVALID_INPUT',
      'site goes with simple_analytics only.',
    )
  }
  if (input.connect) {
    const link = await access.connect(input.connect, input.site)
    const task = TASKS[input.connect]
    return {
      text: `Open ${link.url} in the person's browser (with \`open <url>\`, \`xdg-open <url>\` or \`start <url>\` when you have a shell, otherwise show them the link) and ask them to ${task}. The link works once, for ${link.minutes} minutes, and only for someone signed in to this SEO Skill account; they sign in with Google first when they aren't. Never ask them to paste a key or password into this chat. When they say it's done, call seo_account to check.`,
      data: { connect: input.connect, url: link.url, minutes: link.minutes },
    }
  }
  if (input.remove) {
    const text = await access.remove(input.remove, input.id ?? input.site)
    return { text, data: { removed: input.remove, id: input.id ?? null } }
  }
  const summary = await access.summary()
  return { text: summaryText(summary), data: summary }
}

const TASKS: Record<ConnectKind, string> = {
  google:
    'pick the Google account that can read the site in Search Console or Google Analytics',
  bing: 'sign in to Bing Webmaster Tools',
  indexmysite: 'sign in to Index My Site and approve SEO Skill',
  dataforseo: 'type their DataForSEO API login and API password there',
  ahrefs: 'type their Ahrefs API key there',
  typesafe: 'type their TypeSafe API key there',
  clicky:
    'type their Clicky username and password there, or a site ID and sitekey',
  simple_analytics: 'type their Simple Analytics API key there',
}

function summaryText(s: AccountSummary): string {
  const set = (on: boolean) => (on ? 'saved' : 'not set')
  const lines = [
    `Google accounts: ${s.google.join(', ') || 'none'}.`,
    `Bing Webmaster Tools: ${s.bing.length ? s.bing.map((b) => `${b.label} (id ${b.id})`).join(', ') : 'not connected'}.`,
    `Index My Site: ${s.indexMySite ? 'connected' : 'not connected'}.`,
    `DataForSEO: ${set(s.keys.dataforseo)}. Ahrefs: ${set(s.keys.ahrefs)}. TypeSafe: ${set(s.keys.typesafe)}.`,
    `Clicky: ${
      s.clicky.account || s.clicky.sites.length
        ? [
            s.clicky.account ? `account ${s.clicky.account}` : null,
            s.clicky.sites.length
              ? `sites ${s.clicky.sites.map((site) => `${site.id}${site.domain ? ` (${site.domain})` : ''}`).join(', ')}`
              : null,
          ]
            .filter(Boolean)
            .join('; ')
        : 'not connected'
    }.`,
    `Simple Analytics: ${
      s.simpleAnalytics.account || s.simpleAnalytics.sites.length
        ? [
            s.simpleAnalytics.account ? 'account key saved' : null,
            s.simpleAnalytics.sites.length
              ? `sites with their own key: ${s.simpleAnalytics.sites.join(', ')}`
              : null,
          ]
            .filter(Boolean)
            .join('; ')
        : 'not connected'
    }.`,
    `Machines linked with seo login: ${
      s.machines.length
        ? s.machines
            .map(
              (m) =>
                `${m.label} (id ${m.id}${m.usedAt ? `, last used ${m.usedAt.slice(0, 10)}` : ''})`,
            )
            .join(', ')
        : 'none'
    }.`,
    `To connect or reconnect any of these, call seo_account with connect: it returns a link for the person, who signs in or types the key on seoskill.dev, never in this chat. To disconnect one, call seo_account with remove, only when the person asks. Sites, plans and usage: seo_sites.`,
  ]
  return lines.join('\n')
}

// The shared seo_account tool, listed in SHARED_TOOLS.
export const ACCOUNT_TOOL: SharedTool = {
  name: 'seo_account',
  command: 'data',
  title: 'Account connections',
  description:
    "The person's SEO Skill account: which Google accounts, Bing Webmaster Tools, Index My Site, DataForSEO, Ahrefs, TypeSafe, Clicky and Simple Analytics are connected, and the machines linked with seo login. With connect: returns a link for the person to open, where they sign in or type the key on seoskill.dev, so no key or password passes through this chat. Use it whenever something needs connecting or reconnecting. With remove: disconnects one, only when the person asks.",
  writes: 'destructive',
  input: z.object(ACCOUNT_TOOL_INPUTS),
  run: (surface, input) =>
    runAccountTool(surface.deps.account, input as AccountToolInput),
}
