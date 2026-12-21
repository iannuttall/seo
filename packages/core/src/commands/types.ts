import type { BingCall } from '../bing/api.js'
import { SeoError, type SeoErrorCode } from '../errors.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { propertyOf } from '../gsc/property.js'
import type { ProgressReporter } from '../progress.js'
import type { AccountAccess } from './account.js'
import type { AnalyticsAccess } from './analytics-site.js'
import type { AuditAccess } from './audit.js'
import type { ContextStore } from './context.js'
import type { FeedbackSend } from './feedback.js'
import type { HistoryStore } from './history.js'
import type { IssueStore } from './issues.js'
import type { LiveCheck } from './page-facts.js'
import type { ProgressStore } from './progress.js'
import type { SubmitAccess } from './submit.js'
import type { TestimonialWin } from './testimonial.js'
import type { UpdateLogStore } from './updates.js'
import type { Usage } from './usage.js'
import type { WeekData } from './week.js'

// The twelve public commands. Each runs the same core code in the CLI, the
// local MCP and the hosted MCP; only the functions that reach Google and the
// web differ. "local" commands need the person's machine (a crawl).

export const COMMANDS = {
  next: {
    where: 'anywhere',
    summary:
      'Where a site is in the SEO loop and the one step to do next, with its instructions and jobs.',
  },
  report: {
    where: 'anywhere',
    summary:
      'The main report: overview plus quick wins, low CTR, striking distance, second page, content decay, cannibalization and traffic drops.',
  },
  page: {
    where: 'anywhere',
    summary:
      'One URL: live page facts, Google index status and its queries against the previous period.',
  },
  compare: {
    where: 'anywhere',
    summary:
      'Equal periods before and after a date, for the site or some URLs, with Google Analytics sessions and Google updates.',
  },
  index: {
    where: 'anywhere',
    summary:
      'Google indexing reasons for known URLs, labelled from live checks, and pages that lost most of their clicks.',
  },
  research: {
    where: 'anywhere',
    summary:
      'Keyword metrics, ranked keywords, SERPs, competitors and backlinks from DataForSEO or Ahrefs, and whether AI answers cite the site.',
  },
  data: {
    where: 'anywhere',
    summary: 'Raw Search Console or analytics rows.',
  },
  crawl: {
    where: 'local',
    summary: 'Crawl a site and list technical issues and affected URLs.',
  },
  'internal-links': {
    where: 'anywhere',
    summary: 'Pages that could link to a target page.',
  },
  lint: {
    where: 'anywhere',
    summary:
      'Check copy for patterns common in AI-written text, weak copy and title and description length.',
  },
  submit: {
    where: 'anywhere',
    summary:
      'Ask search engines to crawl pages: IndexNow for free (Bing, Yandex and others), or Index My Site for Google, paid.',
  },
  feedback: {
    where: 'anywhere',
    summary:
      'Send a bug or idea about SEO Skill, with a proposed fix, to its maintainer.',
  },
} as const

export type CommandId = keyof typeof COMMANDS

// How a surface writes "run this next": `seo page <url>` in the CLI,
// `seo_page with url "<url>"` in an MCP client.
export type Caller = (
  command: CommandId,
  args?: Record<string, string | number | boolean | undefined>,
) => string

export type DateRange = { startDate: string; endDate: string }

export type PageFacts = {
  url: string
  status: number | null
  redirects_to: string | null
  // '' when the tag is there but empty; null when there is no tag or the
  // page was not read.
  title: string | null
  description: string | null
  h1: string | null
  canonical: string | null
  // The X-Robots-Tag header, then each robots meta tag. A crawler's own tag
  // is named, such as "googlebot: noindex" or "bingbot: noindex".
  robots: string | null
  // Whether the robots meta tag, the googlebot meta tag or the X-Robots-Tag
  // header (unscoped or for googlebot) says noindex. Only the header is read
  // when the status is not 200 or the body is not HTML. Null when the fetch
  // failed.
  google_noindex: boolean | null
  // True when the robots or googlebot meta tag, or the X-Robots-Tag header
  // for Google, says nosnippet or max-snippet:0, which keeps the page out of
  // Google's AI features. Left out otherwise.
  google_nosnippet?: true
  // The smallest max-snippet above 0 Google may use, which caps how much of
  // the page its AI features can quote. Left out when there is none.
  google_snippet_limit?: number
  // Bing's AI Grounding preference when it opts the page out, else its
  // noarchive (not linked in Copilot) or nocache (only the URL, title and
  // snippet in Copilot), from the robots or bingbot meta tag or the
  // X-Robots-Tag header. Left out when the page has none of them.
  bing_ai?: import('../robots-directives.js').BingAiControl
  // The WWW-Authenticate header, sent when the server asks for sign-in.
  www_authenticate?: string
  // Image facts from the HTML as served, when asked for.
  images?: ImageFacts
  // Google's Favorites button or link, when the page has either.
  favorites?: FavoritesFacts
  error?: string
}

// Images in a page's HTML as served: script-added images are not counted,
// and a page cut off at the read limit has counts that are floors.
export type ImageFacts = {
  img: number
  // <img> with no alt attribute; alt="" marks a decorative image.
  no_alt: number
  // alt="": right for a decorative image, a gap on one that shows content.
  empty_alt: number
  // File names such as IMG_0023.jpg or a long hash, a heuristic.
  generic_names: number
  generic_examples: string[]
  // Elements with a background image set in their style attribute.
  css_backgrounds: number
  og_image: string | null
  capped: boolean
}

// Google's Favorites (formerly Preferred Sources) in a page's HTML as
// served. A button added by a script after load is not seen.
export type FavoritesFacts = {
  // Google's button: its div, or its publisher.js script.
  button: boolean
  // A link to Google's favorites tool.
  link: boolean
  // The old Preferred Sources wording or link, which Google asks sites to
  // change to "Add to favorites".
  old_wording: boolean
}

export type IndexStatus = {
  verdict: string | null
  coverage: string | null
  indexing: string | null
  last_crawl: string | null
  google_canonical: string | null
  user_canonical: string | null
  page_fetch: string | null
  robots_txt: string | null
  crawled_as: string | null
  // Pages Google saw linking here, and the sitemaps Google found it in, as
  // of its last crawl.
  referring_urls: string[]
  sitemaps: string[]
}

export type CommandErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_CONNECTED'
  | 'NO_ACCESS'
  | 'NO_KEY'
  | 'NO_DATA'
  | 'RATE_LIMITED'
  | 'GOOGLE_ERROR'
  | 'PROVIDER_ERROR'
  // Nothing paid is left on the hosted server (commands/usage.ts).
  | 'USAGE_LIMIT'

export class CommandError extends Error {
  constructor(
    readonly code: CommandErrorCode,
    message: string,
    // A short fixed reason without a site or URL (SeoError.reason).
    readonly reason?: string,
  ) {
    super(message)
  }
}

// What a command needs from its surface.
export type CommandDeps = {
  // Search Console rows for a property.
  searchAnalytics: SearchAnalyticsQuery
  // The live and index services below are left out for a property that
  // cannot use them, such as a platform profile (depsFor), so every caller
  // handles their absence.
  // Live facts for up to 20 URLs, one request each, no redirects followed.
  checkPages?: (
    urls: string[],
    options?: { images?: boolean },
  ) => Promise<PageFacts[]>
  // One URL live, following up to 5 redirects one request at a time.
  liveCheck?: (url: string) => Promise<LiveCheck>
  // Google's index status for one URL. Throws when it cannot be read; a
  // RATE_LIMITED error means the URL Inspection quota stopped it. The
  // signal, where a surface uses it, stops a request nobody waits for.
  inspect?: (
    site: string,
    url: string,
    signal?: AbortSignal,
  ) => Promise<IndexStatus>
  // URL Inspections used today for a property and the daily limit, where
  // this surface counts them (the CLI and the local MCP).
  inspectionQuota?: (site: string) => Promise<{ used: number; limit: number }>
  // URL Inspection results saved on this machine (the CLI and the local
  // MCP), so a repeat call reuses a fresh one instead of inspecting again.
  // Best-effort: read returns what it can, save never throws.
  savedInspections?: {
    read: (
      site: string,
      urls: string[],
    ) => Map<string, { status: IndexStatus; inspectedAt: string }>
    save: (site: string, url: string, status: IndexStatus) => void
  }
  // One page's main content as Markdown, read live, cut to limit
  // characters (20,000 by default). Only where the extraction packages run
  // (the CLI and the local MCP server).
  pageMarkdown?: (url: string, limit?: number) => Promise<PageMarkdown>
  examples?: import('./page-example.js').ExampleStore
  // A Chrome UX Report API key, for seo page's Core Web Vitals.
  cruxKey?: string
  call: Caller
  // Bing Webmaster calls, or null when Bing is not connected here. Each
  // surface returns the same call each time.
  bing?: () => Promise<BingCall | null>
  // How to connect Bing on this surface, for "not connected" notes.
  bingConnect?: string
  // The Google sign-ins that can read Google Analytics. The report and
  // compare show the matching property's sessions beside Search Console.
  analytics?: AnalyticsAccess
  // The person's saved provider keys (Clicky and Simple Analytics among
  // them), for the conversions progress and the weekly summary count.
  analyticsKeys?: () => Promise<Headers>
  // The weekly site audit and daily indexing checks of a property. Only the
  // hosted server sets it, and only for accounts in that beta.
  audit?: AuditAccess
  // The last full week of the weekly site audit, for seo report with no
  // site: from the hosted server, or through it on a linked machine. null
  // when the account is not in that beta.
  week?: () => Promise<WeekData | null>
  // Starts the weekly site audit of a property, paid where it needs a
  // plan. Only the hosted server sets it.
  startAudit?: (site: string, crawlPages?: number) => Promise<StartAudit>
  // false in a client whose directory rules ban selling plans or credits in
  // chat, such as ChatGPT: what needs a plan names the pricing page instead
  // of a checkout link. Unset means checkout links are fine.
  checkout?: false
  // Each site's list of issues and what the person marked them: a file on
  // this machine, or the hosted account.
  issues?: IssueStore
  // Each site's published pages and redirects with their dates: the hosted
  // account, or through it on a linked machine (history.ts).
  history?: HistoryStore
  // Each site's business context: a file on this machine, or the hosted
  // account.
  context?: ContextStore
  // Each site's weekly progress points and tracking runs: a file on this
  // machine, or the hosted account.
  siteProgress?: ProgressStore
  // Each site's kept results for past Google updates. Only the hosted
  // server sets it.
  updateLog?: UpdateLogStore
  // IndexNow keys and the person's Index My Site connection, for seo
  // submit.
  submit?: SubmitAccess
  // Short lines while a command waits on slow calls. The CLI prints them to
  // stderr; MCP surfaces leave it unset.
  progress?: ProgressReporter
  // Sends seo feedback to the maintainer: the hosted server forwards it,
  // the CLI and the local MCP post it to the hosted server.
  feedback?: FeedbackSend
  // The account's paid usage (commands/usage.ts): the hosted server reads
  // its own, the CLI and the local MCP read it through a linked account.
  // Unset where there is no account; undefined when the account's server
  // has no usage plans; null when it could not be read.
  usage?: () => Promise<Usage | null | undefined>
  // Moves the account to a usage plan, on the hosted server only. With a
  // plan and a saved card it changes at once (a lower plan from the next
  // period); without one it returns a Stripe Checkout link to pay once.
  choosePlan?: (plan: number) => Promise<ChoosePlan>
  // The rest of what the account page's Plan tab does, on the hosted
  // server only: buy a top-up (on the saved card, else a Checkout link),
  // set auto-reload, and cancel the plan at the period end or undo that.
  // With token, a shared payment token from the agent's wallet pays.
  topUp?: (usd: number, token?: string) => Promise<TopUp>
  autoReload?: (amount: number | null, cap: number) => Promise<void>
  cancelPlan?: (cancel: boolean) => Promise<string | null>
  // What the seoskill.dev account has connected, links for the person to
  // connect more, and removal, for seo_account. Only the hosted server sets
  // it.
  account?: AccountAccess
  // On a machine linked with seo login: runs seo_account on the hosted
  // server for the linked account and returns its answer.
  accountRemote?: (input: Record<string, unknown>) => Promise<CommandResult>
  // The account's win to ask a testimonial about, claimed once: the
  // hosted server checks its own, a linked machine asks it. null when there
  // is none or the account was asked.
  testimonialWin?: () => Promise<TestimonialWin | null>
  now?: () => Date
}

// What buying a top-up did: added, a Checkout link for the person (with
// what an agent's wallet needs to pay instead, when the server takes
// shared payment tokens), or a token Stripe refused.
export type TopUp =
  | { status: 'added' }
  | {
      status: 'checkout'
      url: string
      // The Stripe profile to grant a token to, and the amount in cents.
      agentPay?: { profile: string; amount: number }
    }
  | { status: 'token_failed'; reason: string }

// What choosing a usage plan did.
export type ChoosePlan =
  | { status: 'changed' | 'same'; plan: number }
  | { status: 'scheduled'; plan: number; at: string }
  | { status: 'checkout'; plan: number; url: string }
  | { status: 'pending' | 'payment_failed' | 'failed' }

// The hosted weekly crawl: pages it reads by default and at most, and what
// a usage plan pays a week for each 1,000 pages of the size the person
// chose (seo_account add with crawl_pages).
export const CRAWL_PAGES = { default: 5000, max: 20_000 } as const
export const CRAWL_USD_PER_1000_PAGES = 0.02
export const crawlUsd = (pages: number) =>
  (pages / 1000) * CRAWL_USD_PER_1000_PAGES

// What starting the audit of a site did: started now, already running, a
// Stripe Checkout link for the person to pay for the site, paid and about to
// start, or refused.
export type StartAudit =
  | { status: 'added' | 'exists'; crawlPages: number; changed?: boolean }
  | { status: 'pending' }
  | { status: 'checkout'; url: string; price: number }
  // No usage plan yet: pick one on the account page, from price a month.
  | { status: 'plan'; url: string; price: number }
  | { status: 'full'; limit: number }
  | { status: 'payment_failed' }

export type CommandResult = { text: string; data: unknown }

export type PageMarkdown =
  | { markdown: string; characters: number; truncated: boolean }
  | { error: string }

const FROM_SEO: Partial<Record<SeoErrorCode, CommandErrorCode>> = {
  AUTH_EXPIRED: 'NOT_CONNECTED',
  AUTH_REQUIRED: 'NOT_CONNECTED',
  ACCESS_DENIED: 'NO_ACCESS',
  PROPERTY_NOT_FOUND: 'NO_ACCESS',
  AUTH_CONFIG_REQUIRED: 'NO_KEY',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_INPUT: 'INVALID_INPUT',
  INSUFFICIENT_DATA: 'NO_DATA',
  PROVIDER_UNAVAILABLE: 'GOOGLE_ERROR',
  OPTIONAL_PROVIDER_UNAVAILABLE: 'PROVIDER_ERROR',
}

// A core error as a command error, so MCP surfaces report both the same way.
// Other errors pass through unchanged.
export function commandErrorFrom(error: unknown): unknown {
  if (error instanceof CommandError || !(error instanceof SeoError)) {
    return error
  }
  const code = FROM_SEO[error.code]
  return code ? new CommandError(code, error.message, error.reason) : error
}

// The services a property can use: a platform profile, such as an X
// account, gets no live page checks, URL Inspection, analytics or Bing.
// Each command that takes a site calls this once, so the gate is in one
// place for the CLI and both MCP servers.
export function depsFor(site: string, deps: CommandDeps): CommandDeps {
  const { can } = propertyOf(site)
  if (
    can.has('live-pages') &&
    can.has('index-status') &&
    can.has('analytics')
  ) {
    return deps
  }
  return {
    ...deps,
    ...(can.has('live-pages')
      ? {}
      : {
          checkPages: undefined,
          liveCheck: undefined,
          pageMarkdown: undefined,
        }),
    ...(can.has('index-status')
      ? {}
      : {
          inspect: undefined,
          inspectionQuota: undefined,
          savedInspections: undefined,
        }),
    ...(can.has('analytics') ? {} : { analytics: undefined }),
    ...(can.has('bing') ? {} : { bing: undefined }),
  }
}
