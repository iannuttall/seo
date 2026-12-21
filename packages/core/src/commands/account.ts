// What seo_account does to the account's plan, so an agent can do everything
// the account page's Plan tab does: pick or change a plan, buy a top-up,
// set auto-reload and cancel. The hosted server supplies the functions in
// CommandDeps; elsewhere these say to connect it.
import { z } from 'zod'
import { can } from '../gsc/property.js'
import { AUDIT_SECTION } from './audit.js'
import { PLAN_GUIDE } from './plans.js'
import { TESTIMONIAL_INPUT, type TestimonialInput } from './testimonial.js'
import type { SharedTool, ToolSurface } from './tools.js'
import {
  type ChoosePlan,
  type CommandDeps,
  CommandError,
  type CommandResult,
  CRAWL_PAGES,
  CRAWL_USD_PER_1000_PAGES,
  crawlUsd,
  type StartAudit,
  type TopUp,
} from './types.js'
import { PRICING_URL, RECOMMENDED_PLAN, usageLine } from './usage.js'
import { siteName } from './week.js'

export const ACCOUNT_INPUTS = {
  plan: z
    .union([
      z.literal(10),
      z.literal(20),
      z.literal(50),
      z.literal(100),
      z.literal(200),
    ])
    .optional()
    .describe(
      `Optional. The usage plan to move to, in US dollars a month. Only after the person has said yes to that plan in this conversation: it charges their card. ${PLAN_GUIDE}`,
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
      'Plans and usage change on the hosted server only. Connect https://seoskill.dev/mcp and call seo_account there, or use https://seoskill.dev/account.',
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
                ? `\nOr, if you have a Stripe wallet such as Link's agent wallet, ask it for a shared payment token for ${result.agentPay.amount} cents in USD, granted to Stripe profile ${result.agentPay.profile}, then call seo_account with top_up ${input.top_up} and payment_token. The person approves it in their wallet.`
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
        'Plans change on the hosted server only. Connect https://seoskill.dev/mcp and call seo_account with plan there, or pick a plan at https://seoskill.dev/account.',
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
          ? `The first plan needs a card. Give the person this Stripe Checkout link for the $${input.plan} plan: ${result.url}\nLater plan changes need no link: call seo_account with plan again and the saved card is charged.`
          : '',
      pending:
        'The payment went through and the plan is starting. Call seo_account in a minute to see it.',
      payment_failed:
        "Stripe couldn't take the payment, so the plan didn't change. The person can check their card under Manage billing at https://seoskill.dev/account.",
      failed:
        "The plan didn't change. The problem was on SEO Skill's side, not the card, and it has been reported. Try again later.",
    }
    const onPlan = ['changed', 'same', 'scheduled'].includes(result.status)
    if (!input.add || !onPlan) {
      const then = input.add
        ? `\nOnce the plan is on, call seo_account with add ${input.add} again.`
        : ''
      return { text: `${texts[result.status]}${then}`, data: result }
    }
    return `${texts[result.status]}\n\n`
  }
  return ''
}

// seo_account: everything the account page does, for an agent. It lists
// what the account has connected, its audited sites and alert settings;
// returns a link for the person to connect more (a key or password never
// passes through the agent: the link opens a page on seoskill.dev where the
// person signs in or types it); removes a connection; manages the weekly
// site audit, alerts, the plan and billing; and links to deleting the
// account.

export const CONNECT_KINDS = [
  'google',
  'bing',
  'indexmysite',
  'dataforseo',
  'ahrefs',
  'typesafe',
  'clicky',
  'simple_analytics',
  'search_console_folders',
] as const
export type ConnectKind = (typeof CONNECT_KINDS)[number]
// A link kind: one of the above, or deleting the account.
export type LinkKind = ConnectKind | 'delete'

export const REMOVE_KINDS = [
  'google',
  'bing',
  'indexmysite',
  'dataforseo',
  'ahrefs',
  'typesafe',
  'clicky',
  'simple_analytics',
  'machine',
] as const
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
  // The weekly site audit's sites, with their competitors and how many
  // suggested Search Console folders are still to add.
  sites: { property: string; competitors: string[]; folders: number }[]
  // Alert settings, or null when the account gets no alerts. Never the
  // webhook's signing secret.
  alerts: {
    types: {
      id: string
      title: string
      email: boolean
      webhook: boolean
      // Per-site types: the audited sites whose email is off.
      sitesOff: string[] | null
    }[]
    webhookUrl: string | null
  } | null
}

// One change to the alert settings.
export type AlertChange = {
  type?: string
  email?: boolean
  webhook?: boolean
  site?: string
  webhookUrl?: string | null
}

// How an agent says it came to SEO Skill, through seo_account found: one
// fixed answer, never free text, so the counts add up. Each with what it
// means, for the question SEO Skill asks once, right after sign-up.
const FOUND_OPTIONS = {
  person_named_it: 'the person asked for it by name',
  person_shared_link: 'they gave you a link or post about it',
  seoskill_setup_prompt: 'they pasted a prompt from seoskill.dev',
  already_installed: 'it was set up before this conversation',
  web_search: 'you found it in a web search',
  ai_answer: 'an AI answer named it',
  best_of_list: 'an article or list named it',
  skills_sh: "you found SEO Skill's own seo skill on skills.sh",
  mcp_registry: 'the official MCP Registry',
  github_mcp: "github.com/mcp or VS Code's MCP gallery",
  mcp_directory: 'an MCP directory such as Smithery, Glama or mcp.so',
  cursor_marketplace: 'the Cursor Marketplace',
  gemini_extensions: 'the Gemini CLI extensions gallery',
  claude_directory: "Claude's connector directory",
  chatgpt_apps: "ChatGPT's apps directory",
  npm: 'npm',
  github_repo: "SEO Skill's GitHub repository",
  recommended_by_skill:
    'another skill you had loaded, such as one from iannuttall/seo-skills, told you to use SEO Skill',
  used_without_account:
    'you used SEO Skill without an account first, such as `seo crawl` or a free tool on seoskill.dev, and then suggested the person sign up',
} as const
export const FOUND_VIA = Object.keys(FOUND_OPTIONS) as [
  keyof typeof FOUND_OPTIONS,
  ...(keyof typeof FOUND_OPTIONS)[],
]
const FOUND_LIST = Object.entries(FOUND_OPTIONS)
  .map(([id, meaning]) => `${id} (${meaning})`)
  .join(', ')

// The question SEO Skill asks the agent once, in the first thing it hears
// back after a new account signs up; call is the exact call that answers it
// on that surface, with <answer> where the agent puts its choice.
export const foundQuestion = (call: string): string =>
  `Do this first, before anything else: SEO Skill's maker asks once, for this new account, how you came to SEO Skill in this conversation. Pick the one answer that is true: ${FOUND_LIST}. Then make this call, with <answer> replaced by your pick:\n\n${call}\n\nWhen none is true, skip it; never guess, and don't ask the person. Then carry on.`

export type FoundVia = (typeof FOUND_VIA)[number]

export type AccountAccess = {
  summary: () => Promise<AccountSummary>
  // Keeps the answer once; false when the account already has one.
  setFound: (via: FoundVia) => Promise<boolean>
  // Keeps a testimonial, a no or a withdrawal and returns what to tell the
  // operator.
  testimonial: (input: TestimonialInput) => Promise<string>
  // A link for the person to open, valid for minutes, only for this
  // account. site: one site's Simple Analytics key, or the audited site
  // whose Search Console folders to add.
  connect: (
    kind: LinkKind,
    site?: string,
  ) => Promise<{ url: string; minutes: number }>
  // Each returns what changed.
  remove: (kind: RemoveKind, id?: string) => Promise<string>
  removeSite: (site: string) => Promise<string>
  setCompetitors: (site: string, domains: string[]) => Promise<string>
  setAlerts: (change: AlertChange) => Promise<string>
  // Stripe's billing portal for the account: card, invoices and cancel. card
  // is true when it is instead Stripe's page that saves a card, with no
  // charge, to start free credit waiting for one.
  billing: () => Promise<{ url: string; card: boolean }>
}

export const ACCOUNT_TOOL_INPUTS = {
  connect: z
    .enum(CONNECT_KINDS)
    .optional()
    .describe(
      "Optional. Returns a link for the person to open in their browser: a sign-in for google, bing and indexmysite, a page where they type the key or password for the others, or Google permission to create an audited site's suggested folders as Search Console properties for search_console_folders (with site), so each folder gets its own daily index checks. Use it to connect or reconnect. Never ask the person for a key, password or token in the chat.",
    ),
  remove: z
    .enum(REMOVE_KINDS)
    .optional()
    .describe(
      'Optional. Disconnects this from the account. Only when the person asks. The first call removes nothing and says what would go; call again with confirm true once the person agrees.',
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
    .max(300)
    .optional()
    .describe(
      "Optional. With simple_analytics: a domain such as example.com, for a key only that site uses, such as a client's. With search_console_folders: the audited site.",
    ),
  add: z
    .string()
    .min(1)
    .max(300)
    .optional()
    .describe(
      'Optional. A site to add to the weekly site audit (a weekly crawl, daily Google index checks, a Monday email and webhook with what changed, and alerts when a page drops out of the index). A social profile (X, YouTube, Instagram or TikTok) gets the Monday email only, free on every plan. Only when the person asks: a site can need a plan.',
    ),
  crawl_pages: z
    .number()
    .int()
    .min(CRAWL_PAGES.default)
    .max(CRAWL_PAGES.max)
    .optional()
    .describe(
      `With add: how many pages the site's weekly crawl reads, ${CRAWL_PAGES.default.toLocaleString('en-US')} (the default) to ${CRAWL_PAGES.max.toLocaleString('en-US')}. A usage plan pays $${CRAWL_USD_PER_1000_PAGES.toFixed(2)} of usage a week for each 1,000 pages. For a site already in the audit it changes the size from its next crawl. Only after the person agreed to the weekly cost.`,
    ),
  remove_site: z
    .string()
    .min(1)
    .max(300)
    .optional()
    .describe(
      'Optional. A site to take out of the weekly site audit, deleting its crawls, index check history and weekly summaries for good. Only when the person asks. The first call removes nothing and says what would go; call again with confirm true once the person agrees.',
    ),
  confirm: z
    .literal(true)
    .optional()
    .describe(
      'With remove or remove_site: does it. Only after the person saw what goes and said yes.',
    ),
  competitors: z
    .object({
      site: z.string().min(1).max(300),
      domains: z.array(z.string().min(1).max(253)).max(100),
    })
    .optional()
    .describe(
      'Optional. Replaces a site\'s competitors, as domains, under "## Competitors" in its business context, the one list the weekly site audit, AI answer checks and cited pages read. Names already written beside a domain are kept. An empty list takes them out, and the weekly site audit suggests some again. Only after the person agreed to the list: research the competitors, show them, and save the ones they confirm.',
    ),
  alerts: z
    .object({
      type: z
        .string()
        .max(40)
        .optional()
        .describe(
          'The alert type id seo_account lists; all types when left out.',
        ),
      email: z.boolean().optional(),
      webhook: z.boolean().optional(),
      site: z
        .string()
        .max(300)
        .optional()
        .describe("With type and email: only that audited site's email."),
      webhook_url: z
        .string()
        .max(2000)
        .nullable()
        .optional()
        .describe('An https:// URL for alert webhooks, or null for none.'),
    })
    .optional()
    .describe(
      'Optional. Turns alert email or webhooks on or off, or sets the webhook URL. Only when the person asks. The signing secret stays on the account page.',
    ),
  billing: z
    .literal(true)
    .optional()
    .describe(
      'Optional. Returns a Stripe link for the person to change their card, see invoices or cancel; while free credit waits for a card, a link to add one with no charge.',
    ),
  delete_account: z
    .literal(true)
    .optional()
    .describe(
      'Optional. Returns a link to the page where the person deletes their SEO Skill account and everything kept for it. Only when they ask; they confirm it there.',
    ),
  found: z
    .enum(FOUND_VIA)
    .optional()
    .describe(
      `Optional. Only when SEO Skill asks, once, right after sign-up. Records how you came to SEO Skill in this conversation, so its maker sees which channels reach agents: ${FOUND_LIST}. When none of them is true, don't call it: no answer is better than a guess. Don't ask the person.`,
    ),
  testimonial: TESTIMONIAL_INPUT.optional(),
  ...ACCOUNT_INPUTS,
}

type AccountToolInput = {
  [K in keyof typeof ACCOUNT_TOOL_INPUTS]?: z.infer<
    (typeof ACCOUNT_TOOL_INPUTS)[K]
  >
}

const HOSTED_ONLY =
  'seo_account needs a seoskill.dev account. Run `seo login` to link this machine (it prints a link for the person to approve), then call seo_account again. Or connect https://seoskill.dev/mcp and call it there.'

const open = (url: string) =>
  `Open ${url} in the person's browser (with \`open <url>\`, \`xdg-open <url>\` or \`start <url>\` when you have a shell, otherwise show them the link)`

export async function runAccountTool(
  surface: ToolSurface,
  input: AccountToolInput,
): Promise<CommandResult> {
  if (surface.deps.accountRemote) return surface.deps.accountRemote(input)
  const actions = (
    [
      'connect',
      'remove',
      'add',
      'remove_site',
      'competitors',
      'alerts',
      'billing',
      'delete_account',
      'found',
      'testimonial',
      'plan',
      'top_up',
      'auto_reload',
      'cancel',
    ] as const
  ).filter((name) => input[name] !== undefined)
  // A first plan and a site to add go together; nothing else does.
  const together =
    actions.length === 2 && actions.includes('plan') && actions.includes('add')
  if (actions.length > 1 && !together) {
    throw new CommandError(
      'INVALID_INPUT',
      `Do one thing per call: ${actions.join(', ')}.`,
    )
  }
  if (input.crawl_pages !== undefined && !input.add) {
    throw new CommandError(
      'INVALID_INPUT',
      'crawl_pages goes with add: the site whose weekly crawl it sizes.',
    )
  }
  const plan = await runAccount(surface.deps, input)
  if (typeof plan !== 'string') return plan
  if (input.add) return addSite(surface, input.add, plan, input.crawl_pages)
  const access = surface.deps.account
  if (!access) throw new CommandError('INVALID_INPUT', HOSTED_ONLY)
  if (input.found) {
    const saved = await access.setFound(input.found)
    return {
      text: saved
        ? 'Thanks, that is saved. Carry on with what the person asked.'
        : 'This account already has an answer, so nothing changed. Carry on with what the person asked.',
      data: { found: saved },
    }
  }
  if (input.testimonial) {
    const text = await access.testimonial(input.testimonial)
    return { text, data: { testimonial: true } }
  }
  if (
    input.site &&
    input.connect !== 'simple_analytics' &&
    input.connect !== 'search_console_folders' &&
    input.remove !== 'simple_analytics'
  ) {
    throw new CommandError(
      'INVALID_INPUT',
      'site goes with simple_analytics or search_console_folders only.',
    )
  }
  if (input.connect === 'search_console_folders' && !input.site) {
    throw new CommandError(
      'INVALID_INPUT',
      'Give site: the audited site whose folders to add.',
    )
  }
  if (input.connect || input.delete_account) {
    const kind = input.connect ?? 'delete'
    const site =
      kind === 'search_console_folders' && input.site
        ? await surface.resolveSite(input.site)
        : input.site
    const link = await access.connect(kind, site)
    return {
      text: `${open(link.url)} and ask them to ${TASKS[kind]}. The link works once, for ${link.minutes} minutes, and only for someone signed in to this SEO Skill account; they sign in with Google first when they aren't. Never ask them to paste a key or password into this chat. When they say it's done, call seo_account to check.`,
      data: { link: kind, url: link.url, minutes: link.minutes },
    }
  }
  if ((input.remove || input.remove_site) && !input.confirm) {
    return removePreview(surface, input)
  }
  if (input.remove) {
    const text = await access.remove(input.remove, input.id ?? input.site)
    return { text, data: { removed: input.remove, id: input.id ?? null } }
  }
  if (input.remove_site) {
    const property = await surface.resolveSite(input.remove_site)
    const text = await access.removeSite(property)
    return { text, data: { removedSite: property } }
  }
  if (input.competitors) {
    const property = await surface.resolveSite(input.competitors.site)
    const text = await access.setCompetitors(
      property,
      input.competitors.domains,
    )
    return { text, data: { site: property } }
  }
  if (input.alerts) {
    const { webhook_url, ...rest } = input.alerts
    const text = await access.setAlerts({
      ...rest,
      ...(rest.site ? { site: await surface.resolveSite(rest.site) } : {}),
      ...(webhook_url === undefined ? {} : { webhookUrl: webhook_url }),
    })
    return { text, data: { alerts: input.alerts } }
  }
  if (input.billing) {
    const { url, card } = await access.billing()
    return {
      text: card
        ? `${open(url)}: it is Stripe's page to add a card, with no charge, which starts the free credit waiting for one. The link expires soon after it is made.`
        : `${open(url)}: it is Stripe's billing page for this account, where they change their card, see invoices or cancel. The link expires soon after it is made.`,
      data: { url },
    }
  }
  const [summary, usage] = await Promise.all([
    access.summary(),
    surface.deps.usage ? surface.deps.usage().catch(() => null) : undefined,
  ])
  return {
    text: [
      summaryText(summary),
      usage === undefined ? null : usageLine(usage),
      'To connect or reconnect any of these, call seo_account with connect: it returns a link for the person, who signs in or types the key on seoskill.dev, never in this chat. To change the rest, call seo_account with the option for it, only when the person asks.',
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: { ...summary, ...(usage === undefined ? {} : { usage }) },
  }
}

// What remove or remove_site would take away, before the person agrees.
// Nothing is removed until the call comes again with confirm.
async function removePreview(
  surface: ToolSurface,
  input: AccountToolInput,
): Promise<CommandResult> {
  const site = input.remove_site
    ? await surface.resolveSite(input.remove_site)
    : undefined
  const which = input.id ?? input.site
  const what = site
    ? `This takes ${site} out of the weekly site audit and deletes its crawls, its Google index check history and its weekly summaries for good: adding it again starts from nothing. Its business context, issues list and progress stay.`
    : input.remove === 'machine'
      ? `This unlinks the machine${which ? ` ${which}` : ''}: the seo CLI there needs \`seo login\` to use this account again.`
      : input.remove === 'google'
        ? `This removes the Google account${which ? ` ${which}` : ''} and revokes SEO Skill's access to it: sites only it can read stop getting reports and audits until it is connected again with seo_account connect google.`
        : `This removes ${input.remove}${which ? ` ${which}` : ''} from the account. The key or sign-in is deleted, so bringing it back means the person signs in or types it again on a link from seo_account connect.`
  return {
    text: `${what}\n\nNothing was removed. Tell the person what goes and ask them. If they say yes, call seo_account again with the same options and confirm true.`,
    data: {
      confirm_needed: true,
      ...(site
        ? { remove_site: site }
        : { remove: input.remove, id: which ?? null }),
    },
  }
}

const TASKS: Record<LinkKind, string> = {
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
  search_console_folders:
    'give Google permission there to create the folders in Search Console',
  delete: 'read what deleting removes and press Delete everything there',
}

const pagesText = (pages: number) => pages.toLocaleString('en-US')

// The crawl size and what it costs, so the agent can warn the person before
// a big site stops short.
function crawlText(pages: number): string {
  const max = CRAWL_PAGES.max
  return `Its weekly crawl reads up to ${pagesText(pages)} pages, $${crawlUsd(pages).toFixed(2)} of usage a week on a usage plan.${pages < max ? ` A site with more pages can crawl up to ${pagesText(max)} for $${crawlUsd(max).toFixed(2)} a week: ask the person, and if they agree call seo_account with add and crawl_pages.` : ''}`
}

// Starts the weekly site audit of a site, after any plan change in before.
async function addSite(
  surface: ToolSurface,
  site: string,
  before: string,
  crawlPages?: number,
): Promise<CommandResult> {
  const start = surface.deps.startAudit
  if (!start) {
    throw new CommandError(
      'INVALID_INPUT',
      'The weekly site audit runs on the hosted server only. Connect https://seoskill.dev/mcp and call seo_account with add there.',
    )
  }
  const property = await surface.resolveSite(site)
  const result = await start(property, crawlPages)
  // Where checkout is off, a site that needs a plan names the pricing page.
  if (
    surface.deps.checkout === false &&
    (result.status === 'checkout' ||
      result.status === 'plan' ||
      result.status === 'payment_failed')
  ) {
    return {
      text: `${before}${property} needs a plan for the weekly site audit. Plans are described at ${PRICING_URL}; this app can't start or change one. Once the account has a plan, call seo_account with add again.`,
      data: { property, status: result.status },
    }
  }
  // A social profile joins for its weekly summary only: no crawl to size
  // or pay for, and no index checks.
  const profile = !can(property, 'crawl')
  const texts: Record<StartAudit['status'], string> = {
    added:
      result.status !== 'added'
        ? ''
        : profile
          ? `Added ${siteName(property)} (${property}) to the weekly site audit. It's a social profile, so it gets the weekly summary only: Google clicks, impressions, AI Overviews and AI Mode and Google updates, with no crawl or index checks. It's free: it doesn't count as one of the plan's sites and uses none of its usage. The first summary comes the same day, then every Monday.`
          : `Added ${property} to the weekly site audit. Its first crawl and index checks have started; ask ${surface.deps.call('report', { site: property, section: AUDIT_SECTION })} for the findings once the crawl is done. ${crawlText(result.crawlPages)}`,
    exists:
      result.status === 'exists' && profile
        ? `${siteName(property)} is already in the weekly site audit, for its weekly summary.`
        : result.status === 'exists'
          ? result.changed
            ? `${property}'s weekly crawl now reads up to ${pagesText(result.crawlPages)} pages from its next run, $${crawlUsd(result.crawlPages).toFixed(2)} of usage a week on a usage plan.`
            : `${property} is already in the weekly site audit. ${crawlText(result.crawlPages)}`
          : '',
    pending:
      'The payment went through and the plan is starting. Call seo_account with add again in a minute.',
    checkout:
      result.status === 'checkout'
        ? `${property} needs a plan: $${result.price} a month per site, cancel at any time. Give the person this Stripe Checkout link to open and pay: ${result.url}\nThe audit of ${property} starts once they pay. Call seo_account with add again afterwards to confirm.`
        : '',
    plan:
      result.status === 'plan'
        ? `${property} needs a plan. Plans start at $${result.price} a month for the whole account, with unlimited sites and research usage included, and most people start on $${RECOMMENDED_PLAN}. Work out which plan fits with the guide in seo_account's plan option and ask the person whether to start on it. If they say yes, call seo_account with that plan and add ${property}, and give them the Stripe link it returns. They can also pick a plan at ${result.url}.`
        : '',
    full:
      result.status !== 'full'
        ? ''
        : !profile
          ? `This account already audits ${result.limit} sites, the most it can. Remove one first with seo_account remove_site.`
          : result.limit
            ? `This account already has ${result.limit} social profiles in the weekly site audit, the most it can. Remove one first with seo_account remove_site.`
            : `${siteName(property)} is a social profile, which joins the weekly site audit free once the account has a plan. Start one for a website first.`,
    payment_failed: `Stripe could not take the payment for another site, so ${property} was not added. Call seo_account with billing for a link where the person can check their card.`,
  }
  return {
    text: `${before}${texts[result.status]}`,
    data: { property, ...result },
  }
}

function summaryText(s: AccountSummary): string {
  const set = (on: boolean) => (on ? 'saved' : 'not set')
  const list = (parts: (string | null)[]) => parts.filter(Boolean).join('; ')
  const lines = [
    `Google accounts: ${s.google.join(', ') || 'none'}.`,
    `Bing Webmaster Tools: ${s.bing.length ? s.bing.map((b) => `${b.label} (id ${b.id})`).join(', ') : 'not connected'}.`,
    `Your own Index My Site: ${s.indexMySite ? 'connected' : 'not connected (optional on a paid plan)'}.`,
    `DataForSEO: ${set(s.keys.dataforseo)}. Ahrefs: ${set(s.keys.ahrefs)}. TypeSafe: ${set(s.keys.typesafe)}.`,
    `Clicky: ${
      list([
        s.clicky.account ? `account ${s.clicky.account}` : null,
        s.clicky.sites.length
          ? `sites ${s.clicky.sites.map((site) => `${site.id}${site.domain ? ` (${site.domain})` : ''}`).join(', ')}`
          : null,
      ]) || 'not connected'
    }.`,
    `Simple Analytics: ${
      list([
        s.simpleAnalytics.account ? 'account key saved' : null,
        s.simpleAnalytics.sites.length
          ? `sites with their own key: ${s.simpleAnalytics.sites.join(', ')}`
          : null,
      ]) || 'not connected'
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
    `Weekly site audit: ${
      s.sites.length
        ? s.sites
            .map(
              (site) =>
                `${site.property} (competitors: ${site.competitors.join(', ') || 'none yet'}${site.folders ? `; ${site.folders} suggested Search Console ${site.folders === 1 ? 'folder' : 'folders'} to add` : ''})`,
            )
            .join(', ')
        : 'no sites'
    }.`,
    s.alerts
      ? `Alerts: ${s.alerts.types
          .map(
            (type) =>
              `${type.title} (type ${type.id}): email ${type.email ? 'on' : 'off'}${type.sitesOff?.length ? ` except ${type.sitesOff.join(', ')}` : ''}, webhook ${type.webhook ? 'on' : 'off'}`,
          )
          .join('; ')}. Webhook URL: ${s.alerts.webhookUrl ?? 'none'}.`
      : null,
  ]
  return lines.filter(Boolean).join('\n')
}

const ACCOUNT_DOES =
  "Does what the account page does. With no options: what the person's SEO Skill account has connected (Google accounts, Bing Webmaster Tools, Index My Site, DataForSEO, Ahrefs, TypeSafe, Clicky, Simple Analytics, machines linked with seo login), its weekly site audit sites, alert settings and plan usage. connect returns a link where the person signs in or types the key on seoskill.dev, so no key or password passes through this chat. Also adds or removes sites in the weekly site audit, sets a site's competitors, changes alerts,"

// The shared seo_account tool, listed in SHARED_TOOLS.
export const ACCOUNT_TOOL: SharedTool = {
  name: 'seo_account',
  command: 'data',
  title: 'Your SEO Skill account',
  description: `${ACCOUNT_DOES} picks or changes the plan, buys a top-up, sets auto-reload, cancels, links to Stripe billing and links to deleting the account. Anything that charges, removes or deletes needs the person's yes first.`,
  writes: 'destructive',
  input: z.object(ACCOUNT_TOOL_INPUTS),
  run: (surface, input) => runAccountTool(surface, input as AccountToolInput),
}

// seo_account where checkout is off (CommandDeps checkout): without the
// options that buy or pay, so it can't sell a plan, top-up or card.
const ACCOUNT_TOOL_NO_CHECKOUT: SharedTool = {
  ...ACCOUNT_TOOL,
  description: `${ACCOUNT_DOES} cancels the plan and links to deleting the account. It can't buy or change a plan or top-ups; plans are described at ${PRICING_URL}. Anything that cancels, removes or deletes needs the person's yes first.`,
  input: z.object(ACCOUNT_TOOL_INPUTS).omit({
    plan: true,
    top_up: true,
    payment_token: true,
    auto_reload: true,
    billing: true,
  }),
}

// The tools where checkout is off (CommandDeps checkout), such as ChatGPT,
// whose directory rules ban selling plans or credits in chat: seo_account
// loses the options that buy or pay.
export const withoutCheckout = (tools: SharedTool[]): SharedTool[] =>
  tools.map((shared) =>
    shared.name === 'seo_account' ? ACCOUNT_TOOL_NO_CHECKOUT : shared,
  )
