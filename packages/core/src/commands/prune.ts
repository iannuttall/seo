import { CTR_BASELINE } from '../analyze/shared.js'
import { bingPages } from '../bing/api.js'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { shiftIsoDate } from '../gsc/dates.js'
import { isPlatformProperty } from '../gsc/property.js'
import type { GscRow } from '../types.js'
import { landingPage, organicPages } from './analytics-site.js'
import { bingFor } from './bing.js'
import { conversionPaths, onConversionPage } from './context.js'
import { ISSUES_SECTION, type StoredIssue, SUGGESTION_KIND } from './issues.js'
import { nextCheck } from './issues-mark.js'
import { boundedText } from './page-facts.js'
import { inParallel, LIVE_PARALLEL } from './parallel.js'
import type { Detail } from './present.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import {
  dateWindow,
  escapeRegex,
  FACTS_ONLY,
  KEPT_DAYS,
  originOf,
  regexBatches,
} from './shared.js'
import { sitemapUrls } from './sitemap-urls.js'
import {
  type Caller,
  type CommandDeps,
  CommandError,
  type CommandResult,
} from './types.js'

// Pages to prune: pages in the sitemap or in Search Console with no Google
// web search clicks in the last 90 days that are at least 60 days old, each
// with a suggested action and the evidence for it. It fails closed: a page
// whose age, page views, earlier clicks or conversion role is unknown, or
// whose merge target could not be checked, is listed for review, never for
// a change. It only suggests; the person approves each URL.

export const PRUNE_SECTION = 'prune'
export const PRUNE_SECTION_TEXT =
  'Pages with no Google web search clicks in the last 90 days that are at least 60 days old, from the sitemap and Search Console. Suggestions only: change no page until the person approves that URL. Each page gets one action: merge into a page of the site that gets clicks for at least two of its top searches, combine with pages that share two of its searches and get no clicks, improve or cut when Google shows it and no page wins its searches, check index when Search Console does not list it, review when its age, page views, earlier clicks or conversion role is unknown or its merge target could not be checked, not live when it answers 404, 410 or a redirect, or keep with the reason. Pages that are conversion pages, exist for users (pricing, legal, docs, account), are hubs, had clicks in the 16 months before, get 30 or more Google Analytics page views or any key event from any channel, get Bing clicks, are less than 60 days old or show where clicks are expected are kept. Each row has its impressions, top search, earlier clicks, page views, key events, Bing clicks and age.'

const WINDOW_DAYS = 90
const MIN_AGE_DAYS = 60
// Page rows read from Search Console for each period.
const PAGE_ROWS = 25_000
// Pages whose searches are read to find where to merge them, most
// impressions first, and searches read for each.
const MAX_TARGETED = 200
const QUERIES_PER_PAGE = 3
// Top searches a merge or combine target must share with the page. One
// shared search, such as a bare date, joins pages on different topics.
const MIN_SHARED = 2
const QUERY_ROWS = 5_000
// Pages with no Search Console history whose published date is read live.
const MAX_DATED = 50
// Pages whose own history is read when the site-wide history hit the row
// limit, most impressions first.
const MAX_HISTORY = 2_000
// Search Console calls at once.
const GSC_AT_ONCE = 4
// Pages a change is suggested for that are read live first, most
// impressions first; the rest are review.
const MAX_LIVE = 50
const TIMEOUT_MS = 6000
const MAX_BYTES = 300_000
// Google Analytics page views from every channel in 90 days that keep a
// page. A heuristic.
const MIN_VIEWS = 30
// Clicks the built-in CTR curve expects from the page's impressions at its
// position, above which zero clicks is a title and snippet job.
const EXPECTED_CLICKS = 3
// Folder levels counted when finding hub pages.
const HUB_DEPTH = 3
// Pages that exist for people who already found the site, not for search,
// such as /pricing, /privacy-policy or /terms-of-service.
const USER_PATHS =
  /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:pricing|plans|prices|legal|privacy|terms|tos|cookies?|gdpr|imprint|impressum|security|accessibility|docs?|documentation|help|support|faq|about|contact|careers|jobs|team|press|login|log-in|signin|sign-in|signup|sign-up|register|account|dashboard|app|checkout|cart|basket|changelog|release-notes|roadmap|status|unsubscribe|thank-you|thanks|disclaimer|refund|returns?|shipping|acceptable-use|dpa|sla|trust|settings|billing|forgot-password|reset-password|demo)(?:[-_/.]|$)/i

type Action =
  | 'merge'
  | 'combine'
  | 'improve or cut'
  | 'check index'
  | 'review'
  | 'not live'
  | 'keep'
const ORDER: Action[] = [
  'merge',
  'combine',
  'improve or cut',
  'check index',
  'review',
  'not live',
  'keep',
]
// Files that are not pages, such as llms.txt or a PDF.
const NOT_A_PAGE =
  /\.(?:pdf|txt|xml|json|csv|rss|atom|jpe?g|png|gif|webp|avif|svg|ico|mp[34]|webm|mov|zip|gz|docx?|xlsx?|pptx?)$/i
// Searches with operators, such as site:, come from tools, not people.
const OPERATOR = /\b(?:site|inurl|intitle|cache|related):/i

type Totals = {
  url: string
  clicks: number
  impressions: number
  position: number
}

// One page across its URL forms: http or https, www or not, a trailing
// slash, a query string or a fragment. Search Console and sitemaps can list
// any of them, and clicks on one form count for all.
export function keyOf(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.hostname.toLowerCase().replace(/^www\./, '')}${parsed.pathname.replace(/\/+$/, '')}`
  } catch {
    return url.replace(/[?#].*$/, '').replace(/\/+$/, '')
  }
}

// A Search Console filter that matches every URL form of these keys.
const keyRegex = (keys: string[]) =>
  `^https?://(?:www\\.)?(?:${keys.map(escapeRegex).join('|')})/?(?:[?#].*)?$`

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname.replace(/\/+$/, '') || '/'
  } catch {
    return ''
  }
}

// Page rows by key, with every URL form of a page added together.
function byPage(rows: GscRow[], into = new Map<string, Totals>()) {
  for (const row of rows) {
    const url = (row.keys[0] ?? '').replace(/#.*$/, '')
    const key = keyOf(url)
    const found = into.get(key)
    if (!found) {
      into.set(key, {
        url,
        clicks: row.clicks,
        impressions: row.impressions,
        position: row.position,
      })
      continue
    }
    const impressions = found.impressions + row.impressions
    if (impressions > 0) {
      found.position =
        (found.position * found.impressions + row.position * row.impressions) /
        impressions
    }
    found.clicks += row.clicks
    found.impressions = impressions
  }
  return into
}

type Live =
  | { state: 'ok'; date: string | null }
  | { state: 'gone'; status: number }
  | { state: 'moved'; status: number; to: string }
  | { state: 'unread'; reason: string }

// The page read live once, and once more after a failure that may pass,
// such as a timeout or a 503.
async function readLive(url: string): Promise<Live> {
  let reason = 'not read'
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': SEO_CRAWLER_USER_AGENT, accept: 'text/html' },
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (
        response.status === 200 &&
        !response.headers.get('content-type')?.includes('html')
      ) {
        await response.body?.cancel()
        return { state: 'ok', date: null }
      }
      if (response.status === 200) {
        return {
          state: 'ok',
          date: publishedDate(await boundedText(response, MAX_BYTES)),
        }
      }
      await response.body?.cancel()
      if (response.status === 404 || response.status === 410) {
        return { state: 'gone', status: response.status }
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location')
        let to = 'nowhere (no Location header)'
        try {
          if (location) to = new URL(location, url).href
        } catch {
          to = location ?? to
        }
        return { state: 'moved', status: response.status, to }
      }
      reason = `answered ${response.status}`
    } catch (error) {
      reason = error instanceof Error ? error.message : 'fetch failed'
    }
  }
  return { state: 'unread', reason }
}

// JSON-LD types that describe the page itself, not a review, comment or
// product it mentions.
const PAGE_TYPES =
  /^(?:\w*Article|BlogPosting|LiveBlogPosting|\w*Page|Report|HowTo|Recipe)$/

// The page's own published date: article:published_time, or datePublished
// on the JSON-LD entity for the page itself. Null when it states none or
// its dates fall on different days.
export function publishedDate(html: string): string | null {
  const days = new Set<string>()
  const add = (value: unknown) => {
    if (typeof value !== 'string') return
    const time = Date.parse(value)
    if (Number.isFinite(time)) {
      days.add(new Date(time).toISOString().slice(0, 10))
    }
  }
  for (const match of html.matchAll(
    /<meta[^>]+(?:property|name)=["']article:published_time["'][^>]*>/gi,
  )) {
    add(/content=["']([^"']+)/i.exec(match[0])?.[1])
  }
  for (const match of html.matchAll(
    /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let data: unknown
    try {
      data = JSON.parse(match[1] ?? '')
    } catch {
      continue
    }
    const top = Array.isArray(data) ? data : [data]
    const items = top.flatMap((item) => {
      const graph = (item as { '@graph'?: unknown } | null)?.['@graph']
      return Array.isArray(graph) ? graph : [item]
    })
    for (const item of items) {
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      const types = ([] as unknown[]).concat(record['@type'])
      if (
        types.some((type) => typeof type === 'string' && PAGE_TYPES.test(type))
      ) {
        add(record.datePublished)
      }
    }
  }
  return days.size === 1 ? ([...days][0] as string) : null
}

type Row = {
  url: string
  key: string
  impressions: number
  position: number | null
  earlier: number | null
  views: number | null
  keyEvents: number | null
  bing: number | null
  age: string
  action: Action | null
  target: string
  query: string
  why: string
}

export async function runPrune(
  input: { site: string; detail?: Detail; offset?: number },
  deps: CommandDeps,
): Promise<CommandResult> {
  const { site } = input
  if (isPlatformProperty(site)) {
    throw new CommandError(
      'INVALID_INPUT',
      `The ${PRUNE_SECTION} section is for a website, not a social profile.`,
    )
  }
  // Always the last 90 days of final data, so the rows mean what they say.
  const range = dateWindow({}, WINDOW_DAYS)
  const cutoff = shiftIsoDate(range.endDate, -MIN_AGE_DAYS)
  // Search Console keeps 16 months; a little is left off its far end.
  const historyFrom = shiftIsoDate(range.endDate, 10 - KEPT_DAYS)
  const read = deps.searchAnalytics
  const pages = (startDate: string, endDate: string) =>
    read(site, {
      startDate,
      endDate,
      dimensions: ['page'],
      type: 'web',
      dataState: 'final',
      maxRows: PAGE_ROWS,
    })
  const [recent, history, sitemap, ga, bing, context] = await Promise.all([
    pages(range.startDate, range.endDate),
    pages(historyFrom, cutoff),
    sitemapUrls(site).catch((error: unknown) => ({
      urls: [] as string[],
      files: 0,
      partial: true,
      notes: [error instanceof Error ? error.message : String(error)],
    })),
    organicPages(deps.analytics, site, range, 'every-page'),
    bingClicks(deps, site, range),
    // null: the saved context could not be read.
    deps.context
      ? deps.context.read(site).then(
          (found) => ({ text: found?.text ?? null }),
          () => null,
        )
      : Promise.resolve({ text: null }),
  ])
  const now = byPage(recent.rows)
  const before = byPage(history.rows)
  const recentCapped = recent.rows.length >= PAGE_ROWS
  const historyCapped = history.rows.length >= PAGE_ROWS
  const paths = context?.text ? conversionPaths(context.text) : null
  const visits = ga && typeof ga !== 'string' ? ga : null

  // Pages with no clicks: Search Console pages with impressions and none,
  // and sitemap pages it does not list. Search Console lists top rows only,
  // so a page it does not list is not shown to have had no impressions, and
  // when its rows hit the limit such a page may even have had clicks: then
  // it is left out.
  const candidates = new Map<string, Totals>()
  for (const [key, page] of now) {
    if (page.clicks === 0) candidates.set(key, page)
  }
  const unlisted = new Set<string>()
  let unjudged = 0
  for (const url of sitemap.urls) {
    const key = keyOf(url)
    if (now.has(key) || candidates.has(key)) continue
    if (recentCapped) {
      unjudged++
      continue
    }
    candidates.set(key, { url, clicks: 0, impressions: 0, position: 0 })
    unlisted.add(key)
  }
  // Paths with other sitemap pages under them, such as /guides.
  const hubs = new Map<string, number>()
  const listed = new Set([
    ...sitemap.urls.map(keyOf),
    ...now.keys(),
    ...before.keys(),
  ])
  for (const url of [...listed].map((key) => `https://${key}`)) {
    const parts = pathOf(url).split('/').filter(Boolean)
    for (let i = 1; i < Math.min(parts.length, HUB_DEPTH + 1); i++) {
      const hub = `/${parts.slice(0, i).join('/')}`
      hubs.set(hub, (hubs.get(hub) ?? 0) + 1)
    }
  }

  // When the site-wide history hit the row limit, read the history of the
  // candidates it left out, a batch of pages at a time, so their age and
  // earlier clicks are known. A page read this way and still missing had
  // none in Search Console's rows for it.
  let notRead = 0
  const lookedUp = new Set<string>()
  if (historyCapped) {
    const missing = [...candidates]
      .filter(
        ([key, page]) => !before.has(key) && !NOT_A_PAGE.test(pathOf(page.url)),
      )
      .sort(
        (a, b) =>
          b[1].impressions - a[1].impressions || a[0].localeCompare(b[0]),
      )
      .map(([key]) => key)
    notRead = Math.max(0, missing.length - MAX_HISTORY)
    await inParallel(
      regexBatches(missing.slice(0, MAX_HISTORY)),
      GSC_AT_ONCE,
      async (batch) => {
        const found = await read(site, {
          startDate: historyFrom,
          endDate: cutoff,
          dimensions: ['page'],
          type: 'web',
          dataState: 'final',
          maxRows: QUERY_ROWS,
          dimensionFilterGroups: [
            {
              filters: [
                {
                  dimension: 'page',
                  operator: 'includingRegex',
                  expression: keyRegex(batch),
                },
              ],
            },
          ],
        })
        byPage(found.rows, before)
        // A batch that hit the row limit may have left pages out.
        if (found.rows.length < QUERY_ROWS) {
          for (const key of batch) lookedUp.add(key)
        }
      },
    )
  }
  // A page Search Console first shows after the cutoff has had less than
  // 60 days in Google.
  const known = (key: string) =>
    (!historyCapped && history.rows.length > 0) ||
    lookedUp.has(key) ||
    before.has(key)

  const rows: Row[] = []
  for (const [key, page] of candidates) {
    const path = pathOf(page.url)
    if (NOT_A_PAGE.test(path)) continue
    const earlier = before.get(key)
    const seen = visits ? landingPage(visits, page.url) : undefined
    const position = page.impressions ? page.position : null
    const expected =
      position !== null && position <= 10.5
        ? page.impressions *
          (CTR_BASELINE[Math.max(1, Math.round(position))] ?? 0)
        : 0
    const row: Row = {
      url: page.url,
      key,
      impressions: page.impressions,
      position: position === null ? null : Math.round(position * 10) / 10,
      earlier: earlier ? earlier.clicks : known(key) ? 0 : null,
      views: seen?.sessions ?? null,
      keyEvents: seen?.keyEvents ?? null,
      bing: bing.clicks.get(key) ?? null,
      age: earlier?.impressions
        ? `over ${MIN_AGE_DAYS} days`
        : page.impressions && known(key)
          ? `first in Google after ${cutoff}`
          : 'unknown',
      action: null,
      target: '',
      query: '',
      why: '',
    }
    const keep = [
      path === '/' && 'the home page',
      hubs.get(path) &&
        `a hub page with ${hubs.get(path)} sitemap pages under it`,
      paths &&
        onConversionPage(page.url, paths) &&
        'a conversion page in the business context',
      USER_PATHS.test(path) &&
        'exists for people who use the site (pricing, legal, docs, account and similar)',
      row.earlier &&
        `had ${row.earlier} clicks in the 16 months before: refresh it, don't prune it`,
      row.keyEvents &&
        `${row.keyEvents} key events on the page, from every channel`,
      (row.views ?? 0) >= MIN_VIEWS &&
        `${row.views} page views from every channel`,
      row.bing && `${row.bing} clicks from Bing`,
      row.age.startsWith('first in Google') &&
        `first showed in Google less than ${MIN_AGE_DAYS} days ago, too new to judge`,
      expected >= EXPECTED_CLICKS &&
        `about ${Math.round(expected)} clicks expected at this position: a title and description job`,
    ].find((reason): reason is string => typeof reason === 'string')
    if (keep) {
      row.action = 'keep'
      row.why = keep
    }
    rows.push(row)
  }

  // The age of pages Search Console has no history for, from their own
  // published date, read live, most impressions first.
  const undated = rows
    .filter((row) => !row.action && row.age === 'unknown')
    .sort((a, b) => b.impressions - a.impressions || a.key.localeCompare(b.key))
  const live = await inParallel(
    undated.slice(0, MAX_DATED),
    LIVE_PARALLEL,
    (row) => readLive(row.url),
  )
  undated.forEach((row, index) => {
    const found = live[index]
    if (!found) {
      row.age = 'unknown: not read'
    } else if (found.state === 'gone') {
      row.action = 'not live'
      row.why = `answers ${found.status}: if it is meant to be gone, take it out of the sitemap and internal links; nothing to prune`
    } else if (found.state === 'moved') {
      row.action = 'not live'
      row.why = `answers ${found.status} to ${found.to}: list that URL in the sitemap instead; nothing to prune`
    } else if (found.state === 'unread') {
      row.age = `unknown: could not be read (${found.reason})`
    } else if (found.date && found.date > cutoff) {
      row.action = 'keep'
      row.age = `published ${found.date}`
      row.why = `published less than ${MIN_AGE_DAYS} days ago`
    } else if (found.date) {
      row.age = `published ${found.date}`
    } else {
      row.age = 'unknown: the page states no single published date'
    }
  })

  // What is unknown about a page. Any of it makes the page one to review,
  // never one to change.
  const unknown = (row: Row) =>
    [
      row.views === null && 'page views',
      !paths && 'conversion pages',
      row.earlier === null && 'earlier clicks',
      row.age.startsWith('unknown') && 'age',
    ].filter((item): item is string => typeof item === 'string')
  for (const row of rows) {
    if (row.action) continue
    if (unlisted.has(row.key)) {
      row.action = 'check index'
      row.why =
        "not in Search Console's page rows for these dates, which list top rows only: check with the page check whether Google indexes it before deciding anything"
      continue
    }
    const gaps = unknown(row)
    if (gaps.length) {
      row.action = 'review'
      row.why = `unknown: ${gaps.join(', ')}. Find them out before suggesting anything`
    }
  }

  // Where each page left could go: a page of the site that gets the clicks
  // for at least MIN_SHARED of its top searches, else other pages here
  // that share them and get no clicks.
  const open = rows.filter((row) => !row.action)
  const openKeys = new Set(open.map((row) => row.key))
  const targeted = [...open]
    .sort((a, b) => b.impressions - a.impressions || a.key.localeCompare(b.key))
    .slice(0, MAX_TARGETED)
  const own = await searchesOf(
    read,
    site,
    range,
    targeted.map((row) => row.key),
  )
  const queries = [...new Set([...own.searches.values()].flat())].sort()
  const ranking = await pagesFor(read, site, range, queries)
  const checked = new Set(targeted.map((row) => row.key))
  for (const row of open) {
    if (!checked.has(row.key)) {
      row.action = 'review'
      row.why = `merge target not checked: only the ${MAX_TARGETED} pages with the most impressions are`
      continue
    }
    const mine = own.searches.get(row.key) ?? []
    row.query = mine[0] ?? ''
    if (
      own.capped.has(row.key) ||
      mine.some((query) => ranking.capped.has(query))
    ) {
      row.action = 'review'
      row.why =
        "merge target not fully checked: Search Console's row limit cut the searches read"
      continue
    }
    if (!mine.length) {
      row.action = 'review'
      row.why =
        'Search Console hides its searches (rare searches are anonymized), so no merge target could be checked'
      continue
    }
    const winners = new Map<
      string,
      { url: string; clicks: number; shared: number }
    >()
    const sharing = new Map<string, { url: string; shared: number }>()
    for (const query of mine) {
      for (const other of ranking.pages.get(query) ?? []) {
        const key = keyOf(other.url)
        if (key === row.key) continue
        // A redirect to an unrelated page, such as the home page, may be
        // treated as a soft 404, so the home page is never a target.
        if (pathOf(other.url) === '/') continue
        if (NOT_A_PAGE.test(pathOf(other.url))) continue
        if (other.clicks > 0) {
          const found = winners.get(key) ?? {
            url: other.url,
            clicks: 0,
            shared: 0,
          }
          found.clicks += other.clicks
          found.shared += 1
          winners.set(key, found)
        } else if (openKeys.has(key)) {
          const found = sharing.get(key) ?? { url: other.url, shared: 0 }
          found.shared += 1
          sharing.set(key, found)
        }
      }
    }
    const ranked = [...winners.values()].sort(
      (a, b) =>
        b.shared - a.shared ||
        b.clicks - a.clicks ||
        a.url.localeCompare(b.url),
    )
    const best = ranked.find((found) => found.shared >= MIN_SHARED)
    const combined = [...sharing.values()]
      .filter((found) => found.shared >= MIN_SHARED)
      .sort((a, b) => b.shared - a.shared || a.url.localeCompare(b.url))
    if (best) {
      row.action = 'merge'
      row.target = best.url
      row.why = `${best.url} gets ${best.clicks} clicks from ${best.shared} of its top ${mine.length} searches`
    } else if (combined.length) {
      row.action = 'combine'
      row.target = combined
        .slice(0, 3)
        .map((found) => found.url)
        .join(' ; ')
      row.why = `shares ${combined.map((found) => found.shared).join(', ')} of its top ${mine.length} searches with these pages, none of which gets clicks`
    } else {
      row.action = 'improve or cut'
      const near = ranked[0]
      row.why = near
        ? `${near.url} gets ${near.clicks} clicks for ${near.shared} of its top ${mine.length} searches, too little overlap to merge. Improve this page if it can answer its searches, else cut it`
        : `no other page of the site gets clicks for its top ${mine.length} searches. Improve it if it can answer them, else cut it`
    }
  }

  // A page with Search Console history was not read above, and may already
  // redirect or be gone: read the ones a change is suggested for.
  const readNow = new Set(undated.slice(0, MAX_DATED).map((row) => row.key))
  const suggested = rows
    .filter(
      (row) =>
        ['merge', 'combine', 'improve or cut'].includes(row.action ?? '') &&
        !readNow.has(row.key),
    )
    .sort((a, b) => b.impressions - a.impressions || a.key.localeCompare(b.key))
  const checks = await inParallel(
    suggested.slice(0, MAX_LIVE),
    LIVE_PARALLEL,
    (row) => readLive(row.url),
  )
  suggested.forEach((row, index) => {
    const found = checks[index]
    if (!found) {
      row.action = 'review'
      row.why = `not read live: only the ${MAX_LIVE} with the most impressions are. ${row.why}`
    } else if (found.state === 'gone') {
      row.action = 'not live'
      row.target = ''
      row.why = `answers ${found.status} already; nothing to prune`
    } else if (found.state === 'moved') {
      row.action = 'not live'
      row.target = ''
      row.why = `already answers ${found.status} to ${found.to}; nothing to prune`
    } else if (found.state === 'unread') {
      row.action = 'review'
      row.why = `could not be read live (${found.reason}). ${row.why}`
    }
  })

  rows.sort(
    (a, b) =>
      ORDER.indexOf(a.action ?? 'review') -
        ORDER.indexOf(b.action ?? 'review') ||
      b.impressions - a.impressions ||
      a.key.localeCompare(b.key),
  )
  const shown = rows.map((row) => ({
    page: row.url,
    action: row.action ?? 'review',
    target: row.target,
    impressions: row.impressions,
    position: row.position,
    top_search: row.query,
    earlier_clicks: row.earlier,
    views: row.views,
    key_events: row.keyEvents,
    bing_clicks: row.bing,
    age: row.age,
    why: row.why,
  }))
  const counts = Object.fromEntries(
    ORDER.map((action) => [
      action,
      shown.filter((row) => row.action === action).length,
    ]),
  )
  const offset = input.offset ?? 0
  const detail = input.detail ?? 'summary'
  const notes = [
    `Counts: ${ORDER.map((action) => `${action} ${counts[action]}`).join(', ')}. Pages that get Google clicks are not listed.`,
    `No clicks means none from Google web search in Search Console for ${range.startDate} to ${range.endDate}; Discover, Google News and image search are not counted, so check them for a page that might get traffic there. Every URL form of a page (http or https, www or not, a trailing slash, query strings) counts as that page. earlier_clicks are its clicks from ${historyFrom} to ${cutoff}. A page in Search Console before ${cutoff} is over ${MIN_AGE_DAYS} days old; for up to ${MAX_DATED} others the page's own published date was read live.`,
    recentCapped
      ? `Search Console returned its ${PAGE_ROWS.toLocaleString('en')}-row limit for these dates, so ${unjudged} sitemap ${unjudged === 1 ? 'page it did not list is' : 'pages it did not list are'} left out: they may have had clicks.`
      : `Sitemap: ${sitemap.urls.length} pages from ${sitemap.files} ${sitemap.files === 1 ? 'file' : 'files'}${sitemap.partial ? `, partial (${sitemap.notes.join(' ')}), so pages missing from it are not listed` : ''}.`,
    historyCapped
      ? `The earlier period hit the row limit too, so the history of ${lookedUp.size} pages it left out was read in batches${notRead ? `; for the other ${notRead} earlier_clicks are unknown` : ''}.`
      : '',
    visits
      ? `views and key_events are Google Analytics page views and key events on the page from every channel, ${range.startDate} to ${range.endDate} (property ${visits.propertyName}, ${visits.property})${visits.capped ? '; it did not list every page, so a blank is unknown' : ''}. ${MIN_VIEWS} or more views keep a page (a heuristic). A sign-up that finishes on another page is not counted here, so check what the page links to before suggesting anything.`
      : `views and key_events are unknown: ${typeof ga === 'string' ? ga.replace(/\.+$/, '') : 'Google Analytics is not connected here'}. Every page left is review until its visits are checked in the site's own analytics.`,
    !paths
      ? context === null
        ? 'The business context could not be read, so conversion pages are unknown and every page left is review.'
        : 'The site has no business context, so conversion pages are unknown and every page left is review. Write it with seo next first.'
      : '',
    bing.note,
    FACTS_ONLY,
    `What each suggests, once the person approves that page: merge moves what the page has that the target lacks into the target, then redirects it there with a 301. combine: check with research serp_overlap on their top searches whether one page should cover them, write it from the best of them and redirect the rest to it. improve or cut: read it beside the pages that rank for its searches; improve it when it can answer them, else remove it with a 404 or 410 and take it out of internal links and the sitemap. check index and review: find out what the why names first. Before suggesting any change, open the page with the page check: look at its canonical and at the other URL forms that may carry its traffic, and keep a page with unique value even with no clicks. research pages_by_backlinks lists only the site's most linked pages, so check a page it leaves out with research backlinks before removing it, or treat its links as unknown. Redirect only to a live page that covers the same thing: Google may treat a redirect to an unrelated page, such as the home page, as a soft 404. With no such page, improve or remove it instead.`,
  ].filter(Boolean)
  const title = `Pages on ${site} with no Google web search clicks from ${range.startDate} to ${range.endDate}, candidates to review first. Suggestions only: read each page, check its links, and change, redirect or remove no page until the person approves that URL.`
  return {
    text: rowsText({
      // Full detail is JSON with no notes, so they go in its title.
      title: detail === 'full' ? [title, ...notes].join('\n\n') : title,
      rows: shown,
      offset,
      limit: PAGE_SIZE,
      detail,
      notes,
      origin: originOf(site),
      more: (next) =>
        deps.call('report', {
          site,
          section: PRUNE_SECTION,
          detail: 'rows',
          offset: next,
        }),
    }),
    data: {
      site,
      range,
      cutoff,
      counts,
      total: shown.length,
      offset,
      rows: shown.slice(offset, offset + PAGE_SIZE),
    },
  }
}

// Each page's top searches in the window, most impressions first, and the
// pages whose batch hit the row limit.
async function searchesOf(
  read: SearchAnalyticsQuery,
  site: string,
  range: { startDate: string; endDate: string },
  keys: string[],
): Promise<{ searches: Map<string, string[]>; capped: Set<string> }> {
  const found = new Map<string, GscRow[]>()
  const capped = new Set<string>()
  for (const batch of regexBatches(keys)) {
    const result = await read(site, {
      ...range,
      dimensions: ['page', 'query'],
      type: 'web',
      dataState: 'final',
      maxRows: QUERY_ROWS,
      dimensionFilterGroups: [
        {
          filters: [
            {
              dimension: 'page',
              operator: 'includingRegex',
              expression: keyRegex(batch),
            },
          ],
        },
      ],
    })
    if (result.rows.length >= QUERY_ROWS)
      for (const key of batch) capped.add(key)
    for (const row of result.rows) {
      if (OPERATOR.test(row.keys[1] ?? '')) continue
      const key = keyOf(row.keys[0] ?? '')
      const list = found.get(key) ?? []
      list.push(row)
      found.set(key, list)
    }
  }
  const searches = new Map<string, string[]>()
  for (const [key, list] of found) {
    // Every URL form of the page, added together by search.
    const totals = new Map<string, number>()
    for (const row of list) {
      const query = row.keys[1] ?? ''
      totals.set(query, (totals.get(query) ?? 0) + row.impressions)
    }
    searches.set(
      key,
      [...totals]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, QUERIES_PER_PAGE)
        .map(([query]) => query),
    )
  }
  return { searches, capped }
}

// The pages of the site that show for each search, with their clicks, and
// the searches whose batch hit the row limit.
async function pagesFor(
  read: SearchAnalyticsQuery,
  site: string,
  range: { startDate: string; endDate: string },
  queries: string[],
): Promise<{
  pages: Map<string, { url: string; clicks: number }[]>
  capped: Set<string>
}> {
  const pages = new Map<string, { url: string; clicks: number }[]>()
  const capped = new Set<string>()
  for (const batch of regexBatches(queries)) {
    const result = await read(site, {
      ...range,
      dimensions: ['query', 'page'],
      type: 'web',
      dataState: 'final',
      maxRows: QUERY_ROWS,
      dimensionFilterGroups: [
        {
          filters: [
            {
              dimension: 'query',
              operator: 'includingRegex',
              expression: `^(?:${batch.map(escapeRegex).join('|')})$`,
            },
          ],
        },
      ],
    })
    if (result.rows.length >= QUERY_ROWS)
      for (const query of batch) capped.add(query)
    for (const row of result.rows) {
      const query = row.keys[0] ?? ''
      const list = pages.get(query) ?? []
      list.push({ url: row.keys[1] ?? '', clicks: row.clicks })
      pages.set(query, list)
    }
  }
  return { pages, capped }
}

// Bing clicks by page in the window, from Bing's weekly top pages. A page
// missing from them is unknown, so only clicks count.
async function bingClicks(
  deps: CommandDeps,
  site: string,
  range: { startDate: string; endDate: string },
): Promise<{ clicks: Map<string, number>; note: string }> {
  const clicks = new Map<string, number>()
  try {
    const source = await bingFor(deps, site)
    if (!source.call) {
      return {
        clicks,
        note: 'bing_clicks are blank: Bing is not connected here.',
      }
    }
    const pages = await bingPages(source.call, source.site)
    for (const row of pages.rows) {
      if (row.date < range.startDate || row.date > range.endDate) continue
      if (row.clicks <= 0) continue
      const key = keyOf(row.key)
      clicks.set(key, (clicks.get(key) ?? 0) + row.clicks)
    }
    return {
      clicks,
      note: "bing_clicks come from Bing's weekly top pages; a blank is unknown, not zero.",
    }
  } catch (error) {
    return {
      clicks,
      note: `bing_clicks are blank: Bing could not be read. ${error instanceof Error ? error.message : String(error)}`,
    }
  }
}

// The seo next check, every PRUNE_DAYS beside the improve and new pages
// steps. Each page the person approves is kept as a started suggestion,
// "Prune: <page> -> <action> <target>"; a finished check marks PRUNE_DONE,
// so one row records it.
export const PRUNE_PREFIX = 'Prune: '
const PRUNE_DONE = `${PRUNE_PREFIX}checked`
const PRUNE_DAYS = 90

// When the next check is due, and the approved pages not live yet.
export function pruneState(issues: StoredIssue[], now: Date) {
  return {
    // Only a finished check moves the next one, not a page marked fixed.
    ...nextCheck(issues, PRUNE_DONE, PRUNE_DAYS, now),
    waiting: issues.filter(
      (issue) =>
        issue.kind === SUGGESTION_KIND &&
        issue.subject.startsWith(PRUNE_PREFIX) &&
        issue.mark === 'started',
    ).length,
  }
}

export function pruneSection(
  site: string,
  prune: { due: boolean; waiting: number },
  call: Caller,
  included: boolean,
): string | null {
  const waiting = prune.waiting
    ? `${prune.waiting} approved ${prune.waiting === 1 ? 'page waits' : 'pages wait'} to go live; ${call('report', { site, section: ISSUES_SECTION })} lists ${prune.waiting === 1 ? 'it' : 'them'}. When one is live, run ${call('report', { site, mark: 'fixed', suggestion: `${PRUNE_PREFIX}<page URL> -> <action> <target URL, or none>`, live_on: '<the day it went live>' })}. For a merge or redirect, also record the redirect with ${call('report', { site, redirects: '<page URL> -> <target URL>', live_on: '<the day it went live>' })}, so the old page's clicks before can be compared with the target's after.`
    : null
  if (!prune.due) return waiting && `## Prune\n${waiting}`
  return [
    '## Prune',
    waiting,
    `A check is due. Run ${call('report', { site, section: PRUNE_SECTION })}: pages with no Google web search clicks in the last 90 days that are at least 60 days old, each with a suggested action and its evidence. It only suggests. Zero clicks only makes the list: Google says age or few visits alone are no reason to delete a page, and a page with unique value is worth keeping even when few people read it. Look for pages that repeat another page or help nobody. For each merge, combine or improve or cut row, read the page and its target with ${call('page', { url: '<url>' })}: check its canonical, the other URL forms that may carry its traffic, and what it links to, since a page that leads people to sign up is worth keeping. Rows marked review or check index are not ready: find out what their why names, or leave them. Before you suggest removing a page, check its links: ${call('research', { action: 'pages_by_backlinks', target: originOf(site).replace(/^https?:\/\//, '') })} lists only the most linked pages, so check a page it leaves out with ${call('research', { action: 'backlinks', target: '<page URL>' })}. ${included ? "Both use the account's research usage" : 'Both spend provider credit'}, so ask before running them. A page other sites link to is merged or redirected, never removed. Redirect only to a live page that covers the same thing; Google may treat a redirect to an unrelated page, such as the home page, as a soft 404. Show the person a table of page, action, target and why, and change only the URLs they approve, one by one: approval of the list is not approval of every row. Work one folder or group of pages at a time, so each batch's result can be told apart. Only for a page the person approved and that has a pull request open, run ${call('report', { site, mark: 'started', suggestion: `${PRUNE_PREFIX}<page URL> -> <action> <target URL, or none>`, note: '<pull request URL>' })}; never for a page only proposed. A merge moves what the page has that the target lacks into the target before the redirect. A removed page answers 404 or 410. Either way, update internal links to point at the page that stays and take the old URL out of the sitemap. 28 days after a batch goes live, compare the whole site with ${call('compare', { site, date: '<the day it went live>' })}, then the folders of the pages that took the merged content. Once the person has seen the list, run ${call('report', { site, mark: 'dismissed', suggestion: PRUNE_DONE, note: '<n> pages approved, <n> kept' })}, so the next check is in ${PRUNE_DAYS} days.`,
  ]
    .filter(Boolean)
    .join('\n')
}
