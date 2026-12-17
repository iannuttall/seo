import { latestFinalGscDate, shiftIsoDate } from '../gsc/dates.js'
import {
  can,
  isPlatformProperty,
  propertyLabel,
  propertyOf,
} from '../gsc/property.js'
import { AUDIT_RULES } from './audit.js'
import { type ConversionCount, conversionLine } from './conversions.js'
import type { IssueMeasure, StoredIssue } from './issues.js'
import { isPitch, weekLinks } from './link-won.js'
import { type CommandDeps, CommandError, type CommandResult } from './types.js'

// The weekly summary of the sites in the weekly site audit beta: one
// verdict, then each site's week as facts (Google's index, the weekly crawl
// and search clicks), sites with changes first. The hosted server
// gathers the week (WeekData); this writes the one Markdown that the CLI,
// both MCP servers and the Monday email all show.

export type WeekSite = {
  property: string
  // The site's page on the account, or null.
  link: string | null
  added_at: number
  // The last finished weekly crawl, or null before the first one.
  crawl: {
    finished_at: number
    status: 'done' | 'failed'
    error: string | null
    pages: number
    // Findings first seen, or back, during the week, and the rule with
    // the most of them.
    new_issues: number
    top_rule: string | null
  } | null
  // Why the last weekly crawl could not start, if it could not.
  start_error: string | null
  // True when the site's own results could not be read for this summary,
  // so its crawl, index and clicks are missing rather than empty.
  unread?: boolean
  // Google's index during the week, or null when no check ran in it. A
  // page that dropped and came back in the same week counts as returned.
  index: {
    checked: number
    dropped: number
    returned: number
    // Up to MAX_DROPPED_PAGES drops, top pages first.
    dropped_pages: { url: string; coverage: string | null }[]
  } | null
  // Search clicks in the latest 7 days of final Search Console data and
  // the 7 days before, or null when they could not be read.
  clicks: {
    start: string
    end: string
    clicks: number
    previous: number
    // Impressions for the same 7 days and the 7 before.
    impressions?: number
    previous_impressions?: number
  } | null
  // Not-brand clicks for the same 7 days and the 7 before, by Google's
  // brand classification when it covers both weeks, else the saved brand
  // names; null without either, or when they could not be read.
  not_brand?: {
    by: 'google' | 'brand_names'
    clicks: number
    previous: number
  } | null
  // Clicks and impressions from Google's AI Overviews and AI Mode for the
  // same 7 days as clicks and the 7 before, from Search Console's
  // generative AI data. Null when it could not be read or Google returned
  // no rows for either week, so a missing read never shows as zero.
  ai_features?: {
    clicks: number
    previous: number
    impressions: number
    previous_impressions: number
  } | null
  // Competitor keywords first named this week that passed every gate, or
  // null before the first check (or when the check is off on this server).
  opportunities?: WeekOpportunities | null
  // The latest weekly AI answer check, or null before the first one (or
  // when the check is off on this server).
  ai_answers?: WeekAiAnswers | null
  // Google Analytics sessions from AI assistants (ChatGPT, Perplexity,
  // Gemini, Copilot and others) in the week and the week before, by source,
  // or null when no Google Analytics property matches the site or it could
  // not be read.
  ai_visits?: {
    sessions: number
    previous: number
    // Google Analytics key events in those sessions, such as sign-ups.
    // Absent on summaries saved before key events were read.
    key_events?: number
    previous_key_events?: number
    by_source: { source: string; sessions: number }[]
  } | null
  // Conversions, such as sign-ups, in the week and the week before, one
  // per connected analytics tool in its own terms. Absent or empty when no
  // tool is connected.
  conversions?: ConversionCount[]
  // Google ranking updates that ran during the week or whose result
  // became ready in it (Monday email only), each with the site's result
  // once final data covers it, else null.
  google_updates?: WeekGoogleUpdate[]
  // Fixed issues whose after-fix days ended in the latest 7 days of final
  // Search Console data, first MAX_MEASURED, early drops first, then oldest
  // fix first, and how many there were in all. A 7-day measure is here only
  // when it is an early drop (weekDrop).
  measured?: {
    total: number
    items: (IssueMeasure & { subject: string })[]
    // Every 28 and 56 day result in total, not only the items: how many,
    // and their clicks after the fix and for the same days before. Missing
    // from summaries saved before it was kept.
    clicks?: { results: number; before: number; after: number }
  }
  // The agent's work from the issues list: jobs marked fixed during the
  // week, and jobs marked started that wait for review now, first MAX_WORK
  // of each, oldest first, and how many there were in all.
  work?: {
    live: { total: number; items: WeekWorkItem[] }
    waiting: { total: number; items: WeekWorkItem[] }
    // Pitched pages (link-won.ts): links first seen during the week, and
    // how many pitched pages there are. Missing from summaries saved
    // before it was kept.
    links?: { pitched: number; won: { total: number; items: WeekWorkItem[] } }
  }
}

// A job and the day it was marked, with its note, such as a pull request.
export type WeekWorkItem = { subject: string; on: string; note: string | null }

export type WeekOpportunities = {
  // The latest competitor check, and the competitors whose keywords count
  // (fetched in the last 90 days), by name.
  checked_at: number | null
  competitors: string[]
  // Why nothing could be judged this week, said as a sentence, or null.
  blocked: string | null
  // True when the check stopped (data budget, or the week's limit on
  // keywords named) before every candidate was judged, so an empty list is
  // not an all-clear.
  partial: boolean
  items: WeekOpportunity[]
}

export type WeekOpportunity = {
  keyword: string
  // 'tool' when the keyword or the competitor pages look like a free tool
  // (a heuristic from the words), else 'page'.
  kind: 'page' | 'tool'
  // DataForSEO estimates.
  search_volume: number
  cpc: number
  intent: string
  // Tracked competitors in the top 10, best position first.
  competitors: { domain: string; position: number; url: string }[]
  // Ahrefs Domain Rating of the site, and of the live top 10 domains that
  // sit at or below it plus 10.
  site_dr: number
  low_dr: number
  top: number
  // For a tool: the paying keywords the best competitor tool page ranks for.
  cluster: number
  // A decision model's yes probability that the keyword fits what the site
  // does (a classification, not a fact).
  relevance: number
}

// What AI answers said about the site for the same questions each week.
export type WeekAiAnswers = {
  // The latest check, and the one before it, or null.
  checked_at: number | null
  previous_checked_at: number | null
  // Why the check could not run this week, as a sentence, or null.
  blocked: string | null
  // The questions asked every week, so one week compares with the next:
  // the business context's pinned questions, else Search Console's, fixed
  // at the first check that found any.
  questions: string[]
  // Whether the questions are the business context's pinned ones, and
  // when this set was first asked. Missing from checks before they were
  // kept.
  pinned?: boolean
  fixed_at?: number | null
  // The site, then each business context competitor judged on the same
  // answers: answers read, and how many cite or mention it. Empty with no
  // competitors; missing from checks before it was kept.
  share_of_voice?: {
    domain: string
    read: number
    cited: number
    mentioned: number
  }[]
  // The latest check's answers by result, across every question and
  // engine (the results ai_answers gives).
  counts: Record<
    'cited' | 'mentioned' | 'neither' | 'no_answer' | 'unavailable' | 'pending',
    number
  >
  // Answers whose result changed since the check before, when both
  // results are known, citations first.
  changes: {
    question: string
    engine: string
    from: string
    to: string
    cited_url: string | null
  }[]
  // Other sites the latest answers cite most, by how many answers cite
  // each, with how many different pages they cite on it and the first of
  // them. Checks from before pages were kept have no pages.
  cited_sites: {
    host: string
    answers: number
    pages?: number
    urls?: string[]
  }[]
  // The searches ChatGPT ran before answering, across every kept check,
  // most checks first (fanOuts in progress-track.ts), and how many ChatGPT
  // answers were read and searched. Missing from checks before they were
  // kept.
  fan_outs?: {
    checks: number
    read: number
    searched: number
    searches: { query: string; answers: number; checks: number }[]
  } | null
}

export type WeekData = {
  // The week, Monday to Sunday in UTC, as YYYY-MM-DD.
  start: string
  end: string
  // The account page, for adding sites.
  account: string
  sites: WeekSite[]
  // An account's first summary, sent once its first results are in, for
  // the 7 days to then. Its crawl findings read as open, not new.
  first?: boolean
}

export const MAX_DROPPED_PAGES = 5
export const MAX_MEASURED = 5
export const MAX_WORK = 5
const MAX_FAN_OUTS_SHOWN = 5

export type WeekGoogleUpdate = {
  name: string
  start: string
  end: string | null
  // Final data covers it, so the result is ready to read.
  ready: boolean
  result: {
    verdict: 'within-normal' | 'outside-normal' | 'not-enough-data'
    clicks: number
    previous: number
    days: number
    // Not-brand clicks for the same days, by the same rule as not_brand.
    non_brand?: {
      by: 'google' | 'brand_names'
      clicks: number
      previous: number
    } | null
  } | null
}
const DAY_MS = 86_400_000

// The Monday to Sunday (UTC) before the week that holds now.
export function previousWeek(now = Date.now()): {
  start: string
  end: string
  startMs: number
  endMs: number
} {
  const today = Date.UTC(
    new Date(now).getUTCFullYear(),
    new Date(now).getUTCMonth(),
    new Date(now).getUTCDate(),
  )
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS
  const startMs = monday - 7 * DAY_MS
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  return {
    start: iso(startMs),
    end: iso(monday - DAY_MS),
    startMs,
    endMs: monday,
  }
}

// "13 to 19 Oct", or "29 Sep to 5 Oct" across a month.
export function weekLabel(start: string, end: string): string {
  const parts = (date: string) => {
    const value = new Date(`${date}T00:00:00Z`)
    return {
      day: value.getUTCDate(),
      month: value.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }),
    }
  }
  const from = parts(start)
  const to = parts(end)
  return from.month === to.month
    ? `${from.day} to ${to.day} ${to.month}`
    : `${from.day} ${from.month} to ${to.day} ${to.month}`
}

// "3 Oct".
const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

// "Your weekly SEO report for example.com", like Search Console's "Your
// October Search performance for example.com". Names the site when the
// week holds only one, as each Monday email does.
export const weekTitle = (data: Pick<WeekData, 'sites'>) =>
  `Your weekly SEO report${data.sites.length === 1 && data.sites[0] ? ` for ${siteName(data.sites[0].property)}` : ''}`

// A property as people say it: example.com, shop.example.org/blog, or
// X @example for a social profile.
export const siteName = (property: string) =>
  isPlatformProperty(property)
    ? propertyLabel(propertyOf(property))
    : property.replace(/^sc-domain:|^https?:\/\//, '').replace(/\/$/, '')

const count = (n: number) => n.toLocaleString('en-US')
const plural = (n: number, one: string, many = `${one}s`) =>
  `${count(n)} ${n === 1 ? one : many}`
const list = (items: string[]) =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

// An error message that ends as a sentence.
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)

function path(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.pathname}${parsed.search}`
  } catch {
    return url
  }
}

// A large change in search clicks, by a fixed rule (heuristic): at least
// 50 clicks and 30% either way, from a week with at least 100 (a fall) or
// 50 (a rise).
function clicksChange(site: WeekSite): 'fell' | 'rose' | null {
  const clicks = site.clicks
  if (!clicks) return null
  const change = clicks.clicks - clicks.previous
  if (Math.abs(change) < 50) return null
  if (change < 0 && clicks.previous >= 100 && -change >= 0.3 * clicks.previous)
    return 'fell'
  if (change > 0 && clicks.previous >= 50 && change >= 0.3 * clicks.previous)
    return 'rose'
  return null
}

const percent = (site: WeekSite) => {
  const clicks = site.clicks as NonNullable<WeekSite['clicks']>
  return Math.round(
    (Math.abs(clicks.clicks - clicks.previous) / clicks.previous) * 100,
  )
}

type Issue = {
  // Lower is more urgent: drops, then crawl trouble, clicks, new issues.
  rank: number
  heading: string
}

// What changed on one site that is worth a look, most urgent first. Only
// facts: what to do about them is for the person or their agent.
function issues(
  site: WeekSite,
  startMs: number,
  endMs: number,
  first = false,
): Issue[] {
  const found: Issue[] = []
  if (site.index?.dropped) {
    found.push({
      rank: 0,
      heading: `${plural(site.index.dropped, 'page')} dropped out of Google`,
    })
  }
  const crawl = site.crawl
  const crawled =
    crawl !== null && crawl.finished_at >= startMs && crawl.finished_at < endMs
  const missing =
    crawled && crawl.status === 'failed'
      ? 'crawl stopped early'
      : !crawled && site.added_at < startMs
        ? 'no crawl this week'
        : !crawl && !site.unread && endMs - site.added_at > DAY_MS
          ? 'first crawl not finished'
          : null
  // A social profile has no crawl, so none is missing.
  if (missing && can(site.property, 'crawl')) {
    found.push({ rank: 1, heading: missing })
  }
  if (clicksChange(site) === 'fell') {
    found.push({ rank: 2, heading: `clicks down ${percent(site)}%` })
  }
  if (crawled && crawl.new_issues > 0) {
    found.push({
      rank: 3,
      heading: plural(crawl.new_issues, first ? 'open finding' : 'new issue'),
    })
  }
  return found
}

// One site's week as facts: Google Search, Google's index and the weekly
// crawl, each said even when nothing changed, so a quiet week reads as
// checked rather than missing.
function siteLines(
  site: WeekSite,
  startMs: number,
  endMs: number,
  first = false,
  brief = false,
): string[] {
  if (site.unread) {
    return [
      "We couldn't read this site's results for this report, so they're missing here, not zero. Next week's report tries again.",
    ]
  }
  const lines: string[] = []
  const clicks = site.clicks
  if (clicks) {
    const impressions =
      clicks.impressions === undefined
        ? ''
        : ` ${plural(clicks.impressions, 'impression')}, ${moved(clicks.impressions, clicks.previous_impressions ?? 0)}.`
    lines.push(
      `Google Search: ${plural(clicks.clicks, 'click')}, ${moved(clicks.clicks, clicks.previous)} the week before.${impressions}`,
    )
  } else {
    lines.push("Google Search: we couldn't read Search Console this week.")
  }
  const other = site.not_brand
  if (clicks && other) {
    lines.push(
      `Unbranded searches: ${plural(other.clicks, 'click')}, ${moved(other.clicks, other.previous)} (${BRAND_BY[other.by]}).`,
    )
  }
  const ai = site.ai_features
  if (clicks && ai) {
    lines.push(
      `Google AI Overviews and AI Mode: ${plural(ai.clicks, 'click')}, ${moved(ai.clicks, ai.previous)}; ${plural(ai.impressions, 'impression')}, ${moved(ai.impressions, ai.previous_impressions)}.${brief ? '' : ' These count inside Google Search above.'}`,
    )
  }
  // A social profile has no index checks and no crawl (property.ts).
  if (can(site.property, 'index-status')) {
    const index = site.index
    if (!index) {
      lines.push("Google's index: no pages checked this week yet.")
    } else if (index.dropped) {
      const paths = index.dropped_pages.map((page) => path(page.url))
      const more = index.dropped - paths.length
      const shown =
        more > 0
          ? `${paths.join(', ')} and ${plural(more, 'more', 'more')}`
          : list(paths)
      const reasons = new Set(index.dropped_pages.map((page) => page.coverage))
      const reason = reasons.size === 1 ? [...reasons][0] : null
      lines.push(
        `Google's index: ${plural(index.dropped, 'page')} dropped out${shown ? ` (${shown})` : ''}.${reason ? ` Google's reason: "${reason}".` : ''}${index.returned ? ` ${plural(index.returned, 'page')} got in.` : ''} We checked ${plural(index.checked, 'page')}.`,
      )
    } else if (!brief) {
      lines.push(
        `Google's index: we checked ${plural(index.checked, 'page')} and none dropped out.${index.returned ? ` ${plural(index.returned, 'page')} got in.` : ''}`,
      )
    } else if (index.returned) {
      // The email says only what changed: no all-clear lines.
      lines.push(`Google's index: ${plural(index.returned, 'page')} got in.`)
    }
  }
  if (can(site.property, 'crawl')) {
    const crawl = site.crawl
    const crawled =
      crawl !== null &&
      crawl.finished_at >= startMs &&
      crawl.finished_at < endMs
    if (crawled && crawl.status === 'failed') {
      lines.push(
        `Site crawl: stopped after ${plural(crawl.pages, 'page')}${crawl.error ? `: ${sentence(crawl.error)}` : '.'} You weren't charged for it, and it tries again next week.`,
      )
    } else if (crawled) {
      const rule = crawl.top_rule ? AUDIT_RULES[crawl.top_rule] : undefined
      if (crawl.new_issues || !brief)
        lines.push(
          crawl.new_issues
            ? `Site crawl: we crawled ${plural(crawl.pages, 'page')} and found ${plural(crawl.new_issues, first ? 'issue' : 'new issue')}${rule ? `, mostly ${rule.charAt(0).toLowerCase()}${rule.slice(1)}` : ''}.`
            : `Site crawl: we crawled ${plural(crawl.pages, 'page')} and found no new issues.`,
        )
    } else if (site.added_at < startMs) {
      lines.push(
        `Site crawl: none finished this week${site.start_error ? `: ${sentence(site.start_error)}` : '.'} It tries again each hour.`,
      )
    } else if (endMs - site.added_at > DAY_MS) {
      lines.push(
        `Site crawl: the first crawl still hasn't finished, ${plural(Math.floor((endMs - site.added_at) / DAY_MS), 'day')} after you added the site.`,
      )
    } else {
      lines.push('Site crawl: the first crawl is still running.')
    }
  }
  return lines
}

// How the brand split was made, said plainly.
const BRAND_BY = {
  google: 'Google’s own count',
  brand_names: 'by your saved brand names',
} as const

// "up 12% from 1,000", "the same as 1,000", "up from 0" or "down 99% from
// 1,000" (a week with any left is never down 100%).
function moved(now: number, before: number): string {
  if (now === before) return `the same as ${count(before)}`
  const way = now > before ? 'up' : 'down'
  if (before <= 0) return `${way} from 0`
  const pct = Math.max(
    Math.round(((now - before) / before) * 100),
    now ? -99 : -100,
  )
  return pct
    ? `${way} ${Math.abs(pct)}% from ${count(before)}`
    : `about the same as ${count(before)}`
}

// One line per Google update: what moved on the site once the data is in,
// else that the update is still running or the data has not caught up.
function updateLines(site: WeekSite, brief: boolean): string[] {
  return (site.google_updates ?? []).map((update) => {
    const from = dayLabel(update.start.slice(0, 10))
    const dates = update.end
      ? `ran from ${from} to ${dayLabel(update.end.slice(0, 10))}`
      : `has been rolling out since ${from}`
    const result = update.result
    if (!result && update.ready) {
      return `- Google update: the ${update.name} ${dates}. Ask your agent what it changed on your site.`
    }
    if (!result) {
      return `- Google update: the ${update.name} ${dates}. What it changed on your site shows once Search Console's data catches up.`
    }
    const verdict = {
      'outside-normal': 'That’s more than your site usually moves.',
      'within-normal': 'That’s normal for your site.',
      'not-enough-data': 'There’s too little data to say if that’s unusual.',
    }[result.verdict]
    const diff = result.clicks - result.previous
    const went = diff
      ? `went ${diff > 0 ? 'up' : 'down'}${result.previous ? ` ${Math.max(Math.round((Math.abs(diff) / result.previous) * 100), 1)}%` : ''}, from ${count(result.previous)} to ${count(result.clicks)},`
      : `stayed at ${count(result.clicks)}`
    const other = result.non_brand
    const notBrand =
      other && !brief
        ? ` Unbranded searches: ${plural(other.clicks, 'click')}, ${moved(other.clicks, other.previous)} (${BRAND_BY[other.by]}).`
        : ''
    return `- Google update: the ${update.name}. In the ${result.days} days after it started, clicks ${went} against the ${result.days} days before. ${verdict}${notBrand} This shows what happened while it ran, not that it caused it.`
  })
}

// Keywords competitors rank for that passed every check this week. The
// email names them; the agent's summary gives the numbers behind each.
function opportunityLines(site: WeekSite, brief: boolean): string[] {
  const found = site.opportunities
  if (!found) return []
  const from = found.competitors.length
    ? ` (we checked ${plural(found.competitors.length, 'competitor')})`
    : ''
  if (found.blocked && !found.items.length) {
    return [`- Keyword ideas from competitors: ${sentence(found.blocked)}`]
  }
  const more = found.partial
    ? " We didn't get through every keyword yet, so more may come next week."
    : ''
  if (!found.items.length) {
    return brief
      ? []
      : [`- Keyword ideas from competitors: none new this week${from}.${more}`]
  }
  const names = list(found.items.map((item) => `"${item.keyword}"`))
  if (brief) {
    return [
      `- Keyword ideas from competitors: ${found.items.length} new this week, ${names}.`,
    ]
  }
  const money = (n: number) => `$${n.toFixed(2)}`
  return [
    `- Keyword ideas from competitors: ${plural(found.items.length, 'new keyword')} passed every check${from}.${more}`,
    ...found.items.map((item) => {
      const ranked = list(
        item.competitors.map((c) => `${c.domain} (#${c.position})`),
      )
      const tool = item.kind === 'tool'
      return `  - "${item.keyword}"${tool ? ', a free tool' : ''}: ${count(item.search_volume)} searches a month, ${money(item.cpc)} CPC, ${item.intent} intent. Top 10 for ${ranked}.${tool ? ` The best tool page ranks for ${plural(item.cluster, 'paying keyword')}.` : ''} ${item.low_dr} of the top ${item.top} have Domain Rating at or below ${item.site_dr + 10} (yours is ${item.site_dr}).`
    }),
    '  - Searches, CPC and intent are DataForSEO estimates, Domain Rating is by Ahrefs, fit with the site is a model classification and "free tool" is a guess from the words.',
  ]
}

const ENGINE_NAMES: Record<string, string> = {
  chatgpt: 'ChatGPT search',
  gemini: 'Gemini',
  google_ai_mode: 'Google AI Mode',
  google_ai_overview: 'AI Overviews',
}
export const MAX_AI_CHANGES = 10
const MAX_CITED_SHOWN = 5
const QUESTION_CHARS = 100

// A question on one line, cut short when long, such as a quiz with its
// answers pasted into Google.
const quoted = (question: string) => {
  const text = question.replace(/\s+/g, ' ').trim()
  return `"${text.length > QUESTION_CHARS ? `${text.slice(0, QUESTION_CHARS - 1).trimEnd()}…` : text}"`
}

// A cited page as a Markdown link named by its path, or its host when the
// page is the home page.
function pageLink(url: string): string {
  let name = url
  try {
    const { hostname, pathname, search } = new URL(url)
    name =
      pathname === '/' && !search
        ? hostname.replace(/^www\./, '')
        : decodeURI(pathname + search)
  } catch {}
  const short = name.length > 60 ? `${name.slice(0, 59)}…` : name
  return `[${short.replace(/[[\]]/g, '')}](${url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)})`
}

// What a changed answer now does for the site, in plain words: "cited"
// is a link to the site, "mentioned" mentions it without one.
const AI_CHANGE: Record<string, Record<string, string>> = {
  cited: {
    mentioned: 'Still mentions you but stopped linking to you',
    neither: 'Stopped linking to you',
    no_answer: 'No AI answer now (it linked to you before)',
  },
  mentioned: {
    cited: 'Now links to you',
    neither: 'Stopped mentioning you',
    no_answer: 'No AI answer now (it mentioned you before)',
  },
  neither: {
    cited: 'Now links to you',
    mentioned: 'Now mentions you',
    no_answer: 'No AI answer now',
  },
  no_answer: {
    cited: 'New AI answer that links to you',
    mentioned: 'New AI answer that mentions you',
    neither: 'New AI answer that doesn’t mention you',
  },
}

// The AI answer lines: how often the answers link to or name the site,
// the answers that changed since the check before and the sites linked
// instead. Each answer is one sample, so a change is reported as what the
// answer said, never as a trend.
function aiAnswerLines(site: WeekSite, brief: boolean): string[] {
  const found = site.ai_answers
  if (!found) return []
  if (found.blocked) return [`- AI answers: ${sentence(found.blocked)}`]
  if (!found.checked_at) return []
  const day = (ms: number) => dayLabel(new Date(ms).toISOString().slice(0, 10))
  const { counts } = found
  const answers = Object.values(counts).reduce((sum, n) => sum + n, 0)
  const engines = list(Object.values(ENGINE_NAMES))
  const source = found.pinned
    ? 'from your business context'
    : 'people search Google with'
  const results = [
    `${count(counts.cited)} linked to your site`,
    counts.mentioned
      ? `${count(counts.mentioned)} mentioned it without a link`
      : '',
    `${count(counts.neither)} didn’t mention it`,
    counts.no_answer ? `${count(counts.no_answer)} showed no AI answer` : '',
    counts.unavailable ? `${count(counts.unavailable)} couldn’t be read` : '',
    counts.pending ? `${count(counts.pending)} aren’t ready yet` : '',
  ].filter(Boolean)
  const lines = [
    `- AI answers: on ${day(found.checked_at)} we asked ${engines} ${plural(found.questions.length, 'question')} ${source}. Of the ${plural(answers, 'answer')}, ${list(results)}.`,
  ]
  if (brief) {
    // Whether each changed answer now links to or names the site more
    // (better) or less (worse) than it did.
    const rank = (result: string) =>
      result === 'cited' ? 2 : result === 'mentioned' ? 1 : 0
    const better = found.changes.filter((c) => rank(c.to) > rank(c.from))
    const worse = found.changes.filter((c) => rank(c.to) < rank(c.from))
    if (found.previous_checked_at && (better.length || worse.length)) {
      lines.push(
        `  - Since ${day(found.previous_checked_at)}, ${list(
          [
            better.length
              ? `${plural(better.length, 'answer')} started linking to or mentioning you`
              : '',
            worse.length ? `${count(worse.length)} stopped` : '',
          ].filter(Boolean),
        )}.`,
      )
    }
    return lines
  }
  if (found.previous_checked_at) {
    const shown = found.changes.slice(0, MAX_AI_CHANGES)
    lines.push(
      shown.length
        ? `  - Answers that changed since ${day(found.previous_checked_at)}:`
        : `  - No answer changed since ${day(found.previous_checked_at)}${counts.unavailable || counts.pending ? ' among the ones we could read both weeks' : ''}.`,
      ...shown.map(
        (change) =>
          `    - ${AI_CHANGE[change.from]?.[change.to] ?? `${change.from.replace('_', ' ')}, now ${change.to.replace('_', ' ')}`}: ${quoted(change.question)} in ${ENGINE_NAMES[change.engine] ?? change.engine}${change.cited_url ? ` (${change.cited_url})` : ''}.`,
      ),
      ...(found.changes.length > shown.length
        ? [
            `    - And ${plural(found.changes.length - shown.length, 'more', 'more')}.`,
          ]
        : []),
    )
  } else {
    lines.push(
      '  - This is the first time we asked these questions, so there’s nothing to compare yet.',
    )
  }
  if (found.share_of_voice?.length) {
    lines.push(
      `  - How often each site comes up in the same answers, linked or named: ${found.share_of_voice
        .map(
          (v) =>
            `${v.domain} in ${count(v.cited + v.mentioned)} of ${count(v.read)} (${count(v.cited)} with a link)`,
        )
        .join(', ')}.`,
    )
  }
  if (found.cited_sites.length) {
    const shown = found.cited_sites.slice(0, MAX_CITED_SHOWN)
    lines.push(
      '  - Sites the answers link to instead, with how many answers link to each:',
      ...shown.map((item) => {
        const urls = item.urls ?? []
        const more = (item.pages ?? urls.length) - urls.length
        return `    - ${item.host} (${item.answers})${urls.length ? `: ${list([...urls.map(pageLink), ...(more > 0 ? [plural(more, 'more page')] : [])])}` : ''}.`
      }),
      ...(found.cited_sites.length > shown.length
        ? [
            `    - And ${plural(found.cited_sites.length - shown.length, 'more site')}.`,
          ]
        : []),
    )
  }
  const fan = found.fan_outs
  if (fan?.read) {
    const shown = fan.searches.slice(0, MAX_FAN_OUTS_SHOWN)
    lines.push(
      fan.searched
        ? `  - What ChatGPT searched the web for before it answered (${fan.searched} of its ${plural(fan.read, 'answer')}${fan.checks > 1 ? ` over ${count(fan.checks)} weeks` : ''}), most repeated first:`
        : `  - ChatGPT answered all ${plural(fan.read, 'question')} without searching the web.`,
      ...shown.map(
        (s) =>
          `    - ${quoted(s.query)}: ${plural(s.answers, 'answer')}${fan.checks > 1 ? ` in ${plural(s.checks, 'week')}` : ''}.`,
      ),
      ...(fan.searches.length > shown.length
        ? [
            `    - And ${plural(fan.searches.length - shown.length, 'more', 'more')}.`,
          ]
        : []),
    )
  }
  lines.push(
    '  - AI answers can change each time you ask, so one week’s change isn’t a trend yet.',
  )
  return lines
}

// Visits from AI assistants in Google Analytics. Nothing when the site has
// no matching property, so a missing read never reads as zero.
function aiVisitLines(site: WeekSite, brief: boolean): string[] {
  const visits = site.ai_visits
  if (!visits) return []
  const sources = visits.by_source
    .filter((row) => row.sessions)
    .slice(0, brief ? 3 : 5)
    .map((row) => `${row.source} ${count(row.sessions)}`)
  const keyEvents =
    visits.key_events === undefined
      ? ''
      : ` Key events from those visits, such as sign-ups: ${count(visits.key_events)}, ${moved(visits.key_events, visits.previous_key_events ?? 0)} the week before.`
  return [
    `- Visits from AI chat apps: ${plural(visits.sessions, 'session')} in Google Analytics, ${moved(visits.sessions, visits.previous)} the week before${sources.length ? ` (${sources.join(', ')})` : ''}.${keyEvents}${brief ? '' : ' A visit only counts here when the app passes its name along, so the real number can be higher.'}`,
  ]
}

// An early drop, by a fixed rule (heuristic), as the 7 days after a fix
// can show: clicks or impressions down by WEEK_DROP or more, from at least
// 10 clicks or 100 impressions in the 7 days before.
const WEEK_DROP = 0.25
export function weekDrop(measure: IssueMeasure): boolean {
  const fell = (before: number, after: number, least: number) =>
    before >= least && after <= before * (1 - WEEK_DROP)
  return (
    measure.days === 7 &&
    (fell(measure.before.clicks, measure.after.clicks, 10) ||
      fell(measure.before.impressions, measure.after.impressions, 100))
  )
}

// A site's measures whose days after the fix ended in the latest 7 days
// of final Search Console data, so each one is in exactly one weekly
// summary. A 7-day measure counts only as an early drop.
export function weekMeasured(
  issues: StoredIssue[],
  now = Date.now(),
): NonNullable<WeekSite['measured']> {
  const latest = latestFinalGscDate(new Date(now))
  const from = shiftIsoDate(latest, -6)
  const all = issues
    .filter((issue) => issue.mark === 'fixed')
    .flatMap((issue) =>
      (issue.measures ?? [])
        .filter((m) => m.after.end >= from && m.after.end <= latest)
        .filter((m) => m.days !== 7 || weekDrop(m))
        .map((m) => ({ ...m, subject: issue.subject })),
    )
    .sort(
      (a, b) =>
        Number(b.days === 7) - Number(a.days === 7) ||
        a.fixed_on.localeCompare(b.fixed_on) ||
        a.subject.localeCompare(b.subject) ||
        a.days - b.days,
    )
  const results = all.filter((m) => m.days !== 7)
  return {
    total: all.length,
    items: all.slice(0, MAX_MEASURED),
    clicks: {
      results: results.length,
      before: results.reduce((sum, m) => sum + m.before.clicks, 0),
      after: results.reduce((sum, m) => sum + m.after.clicks, 0),
    },
  }
}

// A site's jobs marked fixed in the week, from startMs to before endMs, and
// its jobs marked started, which wait for review now.
export function weekWork(
  issues: StoredIssue[],
  startMs: number,
  endMs: number,
): NonNullable<WeekSite['work']> {
  const items = (
    mark: 'fixed' | 'started',
    within: (at: number) => boolean,
  ) => {
    const all = issues
      .filter((issue) => !isPitch(issue))
      .filter((issue) => issue.mark === mark && issue.marked_at)
      .filter((issue) => within(Date.parse(issue.marked_at as string)))
      .map((issue) => ({
        subject: issue.subject,
        on: (issue.marked_at as string).slice(0, 10),
        note: issue.note,
      }))
      .sort(
        (a, b) =>
          a.on.localeCompare(b.on) || a.subject.localeCompare(b.subject),
      )
    return { total: all.length, items: all.slice(0, MAX_WORK) }
  }
  return {
    live: items('fixed', (at) => at >= startMs && at < endMs),
    waiting: items('started', () => true),
    links: weekLinks(issues, startMs, endMs, MAX_WORK),
  }
}

// What the agent changed: fixes that went live this week, and changes that
// wait for the person's review, each with its pull request when noted.
function workLines(site: WeekSite, brief: boolean): string[] {
  const work = site.work
  if (!work) return []
  const won = work.links?.won ?? { total: 0, items: [] }
  if (!work.live.total && !work.waiting.total && !won.total) return []
  const item = (entry: WeekWorkItem, when: string) => {
    const subject = entry.subject.replace(/https?:\/\/[^\s/]+/g, '') || '/'
    const note = entry.note
      ? /^https?:\/\/\S+$/.test(entry.note)
        ? `, ${pageLink(entry.note)}`
        : ` (${entry.note})`
      : ''
    return `${subject}, ${when} ${dayLabel(entry.on)}${note}`
  }
  const group = (
    found: { total: number; items: WeekWorkItem[] },
    heading: string,
    when: string,
  ) =>
    found.total
      ? [
          `  - ${heading}:`,
          ...found.items.map((entry) => `    - ${item(entry, when)}.`),
          ...(found.total > found.items.length
            ? [
                `    - And ${plural(found.total - found.items.length, 'more', 'more')} in the issues list.`,
              ]
            : []),
        ]
      : []
  const head = `- Your agent's work: ${list(
    [
      work.live.total
        ? `${plural(work.live.total, 'fix', 'fixes')} went live this week`
        : '',
      work.waiting.total
        ? `${plural(work.waiting.total, 'change')} ${work.waiting.total === 1 ? 'waits' : 'wait'} for your review`
        : '',
      won.total
        ? `${plural(won.total, 'page')} you pitched ${won.total === 1 ? 'now links' : 'now link'} to you`
        : '',
    ].filter(Boolean),
  )}.`
  if (brief) return [head]
  const pitched = work.links?.pitched ?? 0
  return [
    head,
    ...group(work.live, 'Went live', 'live'),
    ...group(work.waiting, 'Waiting for review', 'since'),
    ...(won.total
      ? [
          `  - Links won from outreach (${won.total} of ${plural(pitched, 'pitched page')}, read from each page's HTML):`,
          ...won.items.map(
            (entry) =>
              `    - ${pageLink(entry.subject)}, first seen ${dayLabel(entry.on)}${entry.note ? `: ${entry.note}` : ''}.`,
          ),
          ...(won.total > won.items.length
            ? [
                `    - And ${won.total - won.items.length} more in the issues list.`,
              ]
            : []),
        ]
      : []),
  ]
}

// The fixes whose 28 or 56 days after ended this week, as facts, after
// any whose first 7 days show an early drop.
function measuredLines(site: WeekSite, brief: boolean): string[] {
  const found = site.measured
  if (!found?.total) return []
  const drops = found.items.filter((item) => item.days === 7)
  const results = found.items.filter((item) => item.days !== 7)
  const more = found.total - found.items.length
  const path = (subject: string) =>
    subject.replace(/https?:\/\/[^\s/]+/g, '') || '/'
  const dropLines = drops.length
    ? brief
      ? [
          `- Early drop: ${drops.length === 1 ? '1 fixed page lost' : `${count(drops.length)} fixed pages lost`} a quarter or more of ${drops.length === 1 ? 'its' : 'their'} Search Console clicks or impressions in the first 7 days. Ask your agent to check ${drops.length === 1 ? 'it' : 'them'}.`,
        ]
      : [
          `- Early drop: fixed pages that lost a quarter or more of their Search Console clicks or impressions in the 7 days after the fix, against the 7 days before. It can be noise, and the 28-day result decides, but check the live page still works.`,
          ...drops.map(
            (item) =>
              `  - ${path(item.subject)}, 7 days from ${dayLabel(item.fixed_on)}: ${plural(item.after.clicks, 'click')} (from ${count(item.before.clicks)}), ${plural(item.after.impressions, 'impression')} (from ${count(item.before.impressions)}).`,
          ),
        ]
    : []
  if (!results.length && more <= 0) return dropLines
  const total = found.total - drops.length
  if (brief) {
    const clicks = found.clicks
    return [
      ...dropLines,
      clicks?.results
        ? `- Results of earlier fixes: Search Console clicks for the ${clicks.results === 1 ? 'fix measured this week' : `${count(clicks.results)} fixes measured this week`} went from ${count(clicks.before)} to ${count(clicks.after)}, in the days after each fix against the same number of days before. This shows timing, not proof the ${clicks.results === 1 ? 'fix' : 'fixes'} caused it. Ask your agent how each one did.`
        : `- Results of earlier fixes: ${total === 1 ? '1 fix has its numbers in' : `${count(total)} fixes have their numbers in`}. Ask your agent how they did.`,
    ]
  }
  return [
    ...dropLines,
    `- Results of earlier fixes: Search Console numbers for the days since each fix went live, against the same number of days before. This shows timing, not proof the fix caused it.`,
    ...results.map((item) => {
      const subject = path(item.subject)
      const change = item.after.clicks - item.before.clicks
      return `  - ${subject}, ${item.days} days from ${dayLabel(item.fixed_on)}: ${plural(item.after.clicks, 'click')} (${change > 0 ? 'up' : change < 0 ? 'down' : 'level'}${change ? ` ${count(Math.abs(change))}` : ''} on ${count(item.before.clicks)}), ${plural(item.after.impressions, 'impression')} (from ${count(item.before.impressions)}).${item.updates?.length ? ` Google updates in these dates: ${list(item.updates)}.` : ''}`
    }),
    ...(more > 0
      ? [`  - And ${plural(more, 'more', 'more')} in the issues list.`]
      : []),
  ]
}

// The week as Markdown. brief is the email's version, one line per
// part at a glance; the agent's summary gives the detail behind each.
export function weekMarkdown(data: WeekData, brief = false): string {
  const startMs = Date.parse(`${data.start}T00:00:00Z`)
  const endMs = Date.parse(`${data.end}T00:00:00Z`) + DAY_MS
  const title = `# ${weekTitle(data)}`
  if (!data.sites.length) {
    return `${title}\n\nNo site is in your weekly audit yet. Add one on the Sites tab: ${data.account}#sites`
  }
  const byName = (a: WeekSite, b: WeekSite) =>
    siteName(a.property).localeCompare(siteName(b.property)) ||
    a.property.localeCompare(b.property)
  const rows = data.sites.map((site) => ({
    site,
    found: issues(site, startMs, endMs, data.first),
    waiting:
      (can(site.property, 'crawl') && !site.crawl) ||
      (can(site.property, 'index-status') && !site.index),
  }))
  const attention = rows.filter((row) => row.found.length)
  const quiet = rows.filter((row) => !row.found.length && !row.waiting)
  const unread = rows.filter((row) => row.site.unread)
  // Sites with changes first, the most urgent first; the rest by name.
  rows.sort(
    (a, b) =>
      (a.found[0]?.rank ?? Number.POSITIVE_INFINITY) -
        (b.found[0]?.rank ?? Number.POSITIVE_INFINITY) ||
      byName(a.site, b.site),
  )
  const total = rows.length
  const verdict = attention.length
    ? total === 1
      ? 'Your site had changes worth a look this week.'
      : `${attention.length} of your ${total} sites had changes worth a look this week.`
    : quiet.length
      ? total === 1
        ? 'Your site had a quiet week.'
        : quiet.length === total
          ? `All ${total} of your sites had a quiet week.`
          : `${quiet.length} of your ${total} sites had a quiet week.`
      : unread.length
        ? total === 1
          ? "Your site's results could not be read this week."
          : `${unread.length} of your ${total} sites could not be read this week.`
        : 'Your sites are still on their first checks.'
  // The email leaves out a quiet-week verdict: it says only what changed.
  const out =
    brief && !attention.length && quiet.length ? [title] : [title, '', verdict]
  for (const { site, found } of rows) {
    out.push(
      '',
      `## ${siteName(site.property)}${found.length ? `: ${list(found.map((item) => item.heading))}` : ''}`,
      '',
      ...siteLines(site, startMs, endMs, data.first, brief).map(
        (line) => `- ${line}`,
      ),
      ...opportunityLines(site, brief),
      ...aiAnswerLines(site, brief),
      ...(site.conversions ?? []).map(
        (count) => `- Conversions: ${conversionLine(count)}`,
      ),
      ...aiVisitLines(site, brief),
      ...workLines(site, brief),
      ...measuredLines(site, brief),
      ...updateLines(site, brief),
      ...(site.link
        ? [`- [Open this site on your account](${site.link})`]
        : []),
    )
  }
  return out.join('\n')
}

// The inbox preview of one site's week: its Google numbers first, as
// Search Console's own emails do, then what changed, most urgent first.
// Whole sentences only, up to PREVIEW_LIMIT characters. Null for a week
// of several sites or none, which keeps the summary's verdict.
const PREVIEW_LIMIT = 150
export function weekPreview(data: WeekData): string | null {
  const site = data.sites.length === 1 ? data.sites[0] : undefined
  if (!site) return null
  if (site.unread) {
    return "This week's results could not be read. They are missing, not zero."
  }
  const startMs = Date.parse(`${data.start}T00:00:00Z`)
  const endMs = Date.parse(`${data.end}T00:00:00Z`) + DAY_MS
  // 29.3K and 1.09M, as Search Console writes them.
  const short = (n: number) =>
    n.toLocaleString('en-US', {
      notation: 'compact',
      maximumSignificantDigits: 3,
    })
  const out: string[] = []
  const clicks = site.clicks
  if (!clicks) {
    out.push('Search Console could not be read this week.')
  } else {
    const word = clicks.clicks === 1 ? 'click' : 'clicks'
    out.push(
      clicks.impressions === undefined
        ? `${short(clicks.clicks)} ${word} on Google.`
        : `${short(clicks.clicks)} ${word} and ${short(clicks.impressions)} ${clicks.impressions === 1 ? 'impression' : 'impressions'} on Google.`,
    )
    // Under 100 clicks the week before, a percentage overstates a small
    // move, so the preview gives that week's clicks instead.
    const diff = clicks.clicks - clicks.previous
    // A week with any clicks left is never down 100%.
    const pct = Math.max(
      Math.round((diff / clicks.previous) * 100),
      clicks.clicks ? -99 : -100,
    )
    const way = diff > 0 ? 'up' : 'down'
    if (diff && clicks.previous < 100) {
      out.push(
        `Clicks are ${way} from ${count(clicks.previous)} the week before.`,
      )
    } else if (diff && pct) {
      out.push(`Clicks are ${way} ${Math.abs(pct)}% on the week before.`)
    } else if (clicks.clicks) {
      out.push('Clicks are level with the week before.')
    }
  }
  const index = site.index
  if (index?.dropped) {
    out.push(`${plural(index.dropped, 'page')} dropped out of Google's index.`)
  }
  const crawl = site.crawl
  const crawled =
    crawl !== null && crawl.finished_at >= startMs && crawl.finished_at < endMs
  if (crawled && crawl.status === 'failed') {
    out.push('The weekly crawl stopped early.')
  } else if (
    !crawled &&
    site.added_at < startMs &&
    can(site.property, 'crawl')
  ) {
    out.push('No weekly crawl finished.')
  }
  const answers = site.ai_answers
  if (answers?.checked_at && !answers.blocked && answers.counts.cited) {
    const total = Object.values(answers.counts).reduce((sum, n) => sum + n, 0)
    out.push(
      `AI answers cited your site in ${count(answers.counts.cited)} of ${count(total)}.`,
    )
  }
  if (crawled && crawl.new_issues) {
    out.push(
      `The weekly crawl found ${plural(crawl.new_issues, data.first ? 'open finding' : 'new issue')}.`,
    )
  }
  if (index?.returned) {
    out.push(`${plural(index.returned, 'page')} now indexed by Google.`)
  }
  let preview = ''
  for (const line of out) {
    const next = preview ? `${preview} ${line}` : line
    if (next.length > PREVIEW_LIMIT) break
    preview = next
  }
  return preview || out[0] || null
}

// seo report with no site: the all-sites summary, the same Markdown as the
// Monday email, then one line naming the parameter for one site's report.
// Only an account in the weekly site audit beta has it. Any other caller
// gets its site list from sites, when given, to pick one from; else the
// "name a site" error.
export async function runAllSites(
  deps: CommandDeps,
  sites?: () => Promise<CommandResult>,
): Promise<CommandResult> {
  const data = deps.week ? await deps.week() : null
  if (!data && sites) {
    const list = await sites()
    return {
      text: `No site given. Pick one below and send it: ${deps.call('report', { site: '<site>' })}. The summary of every site is for accounts with the weekly site audit.\n\n${list.text}`,
      data: list.data,
    }
  }
  if (!data) {
    throw new CommandError(
      'INVALID_INPUT',
      `No site given. Name one: ${deps.call('report', { site: '<site>' })}. The summary of every site is for accounts with the weekly site audit.`,
    )
  }
  // The site to name next: the most urgent one, else the first by name.
  const startMs = Date.parse(`${data.start}T00:00:00Z`)
  const endMs = Date.parse(`${data.end}T00:00:00Z`) + DAY_MS
  const urgency = (site: WeekSite) =>
    issues(site, startMs, endMs)[0]?.rank ?? Number.POSITIVE_INFINITY
  const first = [...data.sites].sort(
    (a, b) =>
      urgency(a) - urgency(b) ||
      siteName(a.property).localeCompare(siteName(b.property)),
  )[0]
  // A profile's name, such as X @example, is not a property to call with.
  const example = first
    ? isPlatformProperty(first.property)
      ? first.property
      : siteName(first.property)
    : '<site>'
  return {
    text: `${weekMarkdown(data)}\n\nFull report on one site: ${deps.call('report', { site: example })}`,
    data,
  }
}
