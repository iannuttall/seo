import { CTR_BASELINE } from '../analyze/shared.js'
import { bingPages } from '../bing/api.js'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import { shiftIsoDate } from '../gsc/dates.js'
import { isPlatformProperty } from '../gsc/property.js'
import type { GscRow } from '../types.js'
import { landingPage, organicPages } from './analytics-site.js'
import { bingFor } from './bing.js'
import { conversionPaths, onConversionPage } from './context.js'
import {
  ISSUES_SECTION,
  nextCheck,
  type StoredIssue,
  SUGGESTION_KIND,
} from './issues.js'
import { boundedText } from './page-facts.js'
import { inParallel, LIVE_PARALLEL } from './parallel.js'
import type { Detail } from './present.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import {
  type DateInput,
  dateWindow,
  escapeRegex,
  KEPT_DAYS,
  originOf,
  regexBatches,
  sharedReader,
} from './shared.js'
import { sitemapUrls } from './sitemap-urls.js'
import {
  type Caller,
  type CommandDeps,
  CommandError,
  type CommandResult,
} from './types.js'

// Pages to prune: pages in the sitemap or in Search Console with no Google
// clicks in the last 90 days that are at least 60 days old, each with a
// suggested action (merge into the page that gets the clicks for its
// searches, combine with other pages that share them, redirect, or cut)
// and the evidence for it. Pages that convert, get visits from any channel
// or Bing, had clicks earlier, exist for users or show where clicks are
// expected are kept, with the reason. Zero clicks only builds the list; the
// agent reads each page and the person decides.

export const PRUNE_SECTION = 'prune'
export const PRUNE_SECTION_TEXT =
  'Pages with no Google clicks in the last 90 days that are at least 60 days old, from the sitemap and Search Console, each with a suggested action: merge into the page of the site that gets the clicks for its searches, combine with other pages that share its searches into one, redirect, improve or cut, cut, or check age when nothing says how old it is. Each row has its impressions and top search, its clicks in the 16 months before, Google Analytics sessions and key events from every channel, Bing clicks and its age. Pages that convert, get visits, had clicks earlier, exist for users (pricing, legal, docs, account), are hubs for other pages, first showed in Google less than 60 days ago or show on page one where clicks are expected are kept, with the reason. Zero clicks only builds the list: read each page before acting.'

const WINDOW_DAYS = 90
const MIN_AGE_DAYS = 60
// Page rows read from Search Console for each period.
const PAGE_ROWS = 25_000
// Pages whose searches are read to find where to merge them, most
// impressions first, and searches read for each.
const MAX_TARGETED = 200
const QUERIES_PER_PAGE = 3
// Top searches a merge or combine target must share with the page.
const MIN_SHARED = 2
const QUERY_ROWS = 5_000
// Pages with no Search Console history whose published date is read live.
const MAX_DATED = 50
// Pages whose own history is read when the site-wide history hit the row
// limit, most impressions first.
const MAX_HISTORY = 2_000
const TIMEOUT_MS = 6000
const MAX_BYTES = 300_000
// Sessions from every channel in 90 days that keep a page: about one every
// three days. A heuristic.
const MIN_SESSIONS = 30
// Clicks the built-in CTR curve expects from the page's impressions at its
// position, above which zero clicks is a title and snippet job.
const EXPECTED_CLICKS = 3
// Pages that exist for people who already found the site, not for search.
const USER_PATHS =
  /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:pricing|plans|prices|legal|privacy|terms|tos|cookies?|gdpr|imprint|impressum|security|accessibility|docs?|documentation|help|support|faq|about|contact|careers|jobs|team|press|login|log-in|signin|sign-in|signup|sign-up|register|account|dashboard|app|checkout|cart|basket|changelog|status|unsubscribe|thank-you|thanks)(?:\/|$|\.)/i

type Action =
  | 'merge'
  | 'combine'
  | 'redirect'
  | 'improve or cut'
  | 'cut'
  | 'check age'
  | 'not live'
  | 'keep'
const ORDER: Action[] = [
  'merge',
  'combine',
  'redirect',
  'improve or cut',
  'cut',
  'check age',
  'not live',
  'keep',
]
// Files that are not pages, such as llms.txt or a PDF.
const NOT_A_PAGE = /\.(?!html?$|php$|aspx?$)[a-z0-9]{1,5}$/i

type Totals = {
  url: string
  clicks: number
  impressions: number
  position: number
}

// One URL with or without its trailing slash and fragment.
const keyOf = (url: string) => url.replace(/#.*$/, '').replace(/\/+$/, '')

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname
  } catch {
    return ''
  }
}

// Page rows by URL, with slash variants added together.
function byPage(rows: GscRow[]): Map<string, Totals> {
  const pages = new Map<string, Totals>()
  for (const row of rows) {
    const url = row.keys[0] ?? ''
    const found = pages.get(keyOf(url))
    if (!found) {
      pages.set(keyOf(url), {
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
  return pages
}

// The page's published date from its head and structured data, read live,
// or its status when it is not a page that answers 200.
async function published(
  url: string,
): Promise<{ status: number | string; date: string | null }> {
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': SEO_CRAWLER_USER_AGENT, accept: 'text/html' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      return { status: response.status, date: null }
    }
    return {
      status: 200,
      date: publishedDate(await boundedText(response, MAX_BYTES)),
    }
  } catch (error) {
    return {
      status: error instanceof Error ? error.message : 'fetch failed',
      date: null,
    }
  }
}

// The earliest published date a page states: article:published_time,
// datePublished in JSON-LD or microdata. Null when it states none.
export function publishedDate(html: string): string | null {
  const found = [
    ...html.matchAll(
      /<meta[^>]+(?:property|name)=["']article:published_time["'][^>]*>/gi,
    ),
  ]
    .map((match) => /content=["']([^"']+)/i.exec(match[0])?.[1])
    .concat(
      [...html.matchAll(/"datePublished"\s*:\s*"([^"]+)"/g)].map((m) => m[1]),
      [
        ...html.matchAll(
          /itemprop=["']datePublished["'][^>]*(?:content|datetime)=["']([^"']+)/gi,
        ),
      ].map((m) => m[1]),
    )
    .map((value) => (value ? Date.parse(value) : Number.NaN))
    .filter((time) => Number.isFinite(time))
    .sort((a, b) => a - b)
  return found.length
    ? new Date(found[0] as number).toISOString().slice(0, 10)
    : null
}

export async function runPrune(
  input: DateInput & { site: string; detail?: Detail; offset?: number },
  deps: CommandDeps,
): Promise<CommandResult> {
  const { site } = input
  if (isPlatformProperty(site)) {
    throw new CommandError(
      'INVALID_INPUT',
      `The ${PRUNE_SECTION} section is for a website, not a social profile.`,
    )
  }
  const range = dateWindow(input, WINDOW_DAYS)
  const cutoff = shiftIsoDate(range.endDate, -MIN_AGE_DAYS)
  const read = sharedReader(deps.searchAnalytics)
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
    // Search Console keeps 16 months; a little is left off its far end.
    pages(shiftIsoDate(range.endDate, 10 - KEPT_DAYS), cutoff),
    sitemapUrls(site).catch((error: unknown) => ({
      urls: [] as string[],
      files: 0,
      partial: true,
      notes: [error instanceof Error ? error.message : String(error)],
    })),
    organicPages(deps.analytics, site, range, true),
    bingClicks(deps, site, range.startDate),
    deps.context?.read(site).catch(() => null) ?? Promise.resolve(null),
  ])
  const now = byPage(recent.rows)
  const before = byPage(history.rows)
  const recentCapped = recent.rows.length >= PAGE_ROWS
  const historyCapped = history.rows.length >= PAGE_ROWS
  const paths = context ? conversionPaths(context.text) : []

  // Pages with no clicks: Search Console pages with impressions and none,
  // and sitemap pages it does not list. When the page rows were capped, a
  // page it does not list is unknown, not zero, and is left out.
  const candidates = new Map<string, Totals>()
  for (const [key, page] of now) {
    if (page.clicks === 0) candidates.set(key, page)
  }
  // Paths with other sitemap pages under them, such as /guides.
  const hubs = new Map<string, number>()
  for (const url of sitemap.urls) {
    const parts = pathOf(url).split('/').filter(Boolean)
    for (let i = 1; i < parts.length; i++) {
      const hub = `/${parts.slice(0, i).join('/')}`
      hubs.set(hub, (hubs.get(hub) ?? 0) + 1)
    }
  }
  let unjudged = 0
  for (const url of sitemap.urls) {
    const key = keyOf(url)
    if (now.has(key) || candidates.has(key)) continue
    if (recentCapped) unjudged++
    else candidates.set(key, { url, clicks: 0, impressions: 0, position: 0 })
  }

  type Row = {
    url: string
    impressions: number
    position: number | null
    earlier: number | null
    sessions: number | null
    keyEvents: number | null
    bing: number | null
    age: string
    action: Action
    target: string
    query: string
    why: string
  }
  const rows: Row[] = []
  // When the site-wide history hit the row limit, read the history of the
  // candidates it left out, page by page, so their age and earlier clicks
  // are known. A page read this way and still missing had none.
  let notRead = 0
  const lookedUp = new Set<string>()
  if (historyCapped) {
    const all = [...candidates]
      .filter(
        ([key, page]) => !before.has(key) && !NOT_A_PAGE.test(pathOf(page.url)),
      )
      .sort(
        (a, b) =>
          b[1].impressions - a[1].impressions || a[0].localeCompare(b[0]),
      )

    notRead = Math.max(0, all.length - MAX_HISTORY)
    const missing = all.slice(0, MAX_HISTORY)
    for (const batch of regexBatches(missing.map(([, page]) => page.url))) {
      const found = await read(site, {
        startDate: shiftIsoDate(range.endDate, 10 - KEPT_DAYS),
        endDate: cutoff,
        dimensions: ['page'],
        type: 'web',
        dataState: 'final',
        maxRows: batch.length * 2,
        dimensionFilterGroups: [
          {
            filters: [
              {
                dimension: 'page',
                operator: 'includingRegex',
                expression: `^(?:${batch.map(escapeRegex).join('|')})/?$`,
              },
            ],
          },
        ],
      })
      for (const [key, page] of byPage(found.rows)) before.set(key, page)
      for (const url of batch) lookedUp.add(keyOf(url))
    }
  }
  // Search Console has the site before the cutoff, so a page it first
  // shows after the cutoff has had less than 60 days in Google.
  const known = (key: string) =>
    (!historyCapped && history.rows.length > 0) || lookedUp.has(key)
  for (const [key, page] of candidates) {
    if (NOT_A_PAGE.test(pathOf(page.url))) continue
    const earlier = before.get(key)
    const visits =
      ga && typeof ga !== 'string' ? landingPage(ga, page.url) : undefined
    const position = page.impressions ? page.position : null
    const expected =
      position !== null && position <= 10.5
        ? page.impressions *
          (CTR_BASELINE[Math.max(1, Math.round(position))] ?? 0)
        : 0
    const path = pathOf(page.url).replace(/\/+$/, '') || '/'
    const row: Row = {
      url: page.url,
      impressions: page.impressions,
      position: position === null ? null : Math.round(position * 10) / 10,
      earlier: earlier ? earlier.clicks : known(key) ? 0 : null,
      sessions: visits?.sessions ?? null,
      keyEvents: visits?.keyEvents ?? null,
      bing: bing.clicks.get(key) ?? null,
      // In Search Console before the cutoff, so at least 60 days old.
      age: earlier?.impressions
        ? `over ${MIN_AGE_DAYS} days`
        : page.impressions && known(key)
          ? `first in Google after ${cutoff}`
          : 'unknown',
      action: 'cut',
      target: '',
      query: '',
      why: '',
    }
    const keep = [
      path === '/' && 'the home page',
      hubs.get(path) &&
        `a hub page with ${hubs.get(path)} sitemap pages under it`,
      onConversionPage(page.url, paths) &&
        'a conversion page in the business context',
      USER_PATHS.test(path) &&
        'exists for people who use the site (pricing, legal, docs, account and similar)',
      row.earlier &&
        `had ${row.earlier} clicks in the 16 months before: refresh it, don't prune it`,
      row.keyEvents && `${row.keyEvents} key events from every channel`,
      (row.sessions ?? 0) >= MIN_SESSIONS &&
        `${row.sessions} sessions from every channel`,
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
  // published date, read live for the first MAX_DATED.
  const undated = rows.filter(
    (row) => row.action !== 'keep' && row.age === 'unknown',
  )
  const dated = await inParallel(
    undated.slice(0, MAX_DATED),
    LIVE_PARALLEL,
    (row) => published(row.url),
  )
  undated.slice(0, MAX_DATED).forEach((row, index) => {
    const found = dated[index]
    if (!found) return
    if (found.status !== 200) {
      row.action = 'not live'
      row.why = `answers ${found.status} now: take it out of the sitemap; nothing to prune`
    } else if (found.date && found.date > cutoff) {
      row.action = 'keep'
      row.age = `published ${found.date}`
      row.why = `published less than ${MIN_AGE_DAYS} days ago`
    } else if (found.date) {
      row.age = `published ${found.date}`
    } else {
      row.age = 'unknown: the page states no published date'
    }
  })
  for (const row of undated.slice(MAX_DATED)) row.age = 'unknown: not read'

  // Where each page with impressions could go: the page of the site that
  // gets the clicks for its top searches, else other pages with no clicks
  // that share them.
  const targeted = rows
    .filter((row) => row.action === 'cut' && row.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions || a.url.localeCompare(b.url))
    .slice(0, MAX_TARGETED)
  const own = await searchesOf(
    read,
    site,
    range,
    targeted.map((row) => row.url),
  )
  const queries = [...new Set([...own.values()].flat())]
  const ranking = await pagesFor(read, site, range, queries)
  const zero = new Set(
    rows
      .filter((row) => row.action !== 'keep' && row.action !== 'not live')
      .map((row) => keyOf(row.url)),
  )
  for (const row of targeted) {
    const mine = own.get(row.url) ?? []
    row.query = mine[0] ?? ''
    // Per other page: clicks from the shared searches, and how many of
    // this page's top searches it shows for.
    const winners = new Map<string, { clicks: number; shared: number }>()
    const sharing = new Map<string, number>()
    for (const query of mine) {
      for (const other of ranking.get(query) ?? []) {
        if (keyOf(other.url) === keyOf(row.url)) continue
        // A redirect to the home page is a soft 404, so never a target.
        if ((pathOf(other.url).replace(/\/+$/, '') || '/') === '/') continue
        if (other.clicks > 0) {
          const found = winners.get(other.url) ?? { clicks: 0, shared: 0 }
          winners.set(other.url, {
            clicks: found.clicks + other.clicks,
            shared: found.shared + 1,
          })
        } else if (zero.has(keyOf(other.url))) {
          sharing.set(other.url, (sharing.get(other.url) ?? 0) + 1)
        }
      }
    }
    // One shared search, such as a bare date, can join pages on different
    // topics, even in one folder, so a target shares at least MIN_SHARED of
    // the page's top searches.
    const best = [...winners]
      .filter(([, found]) => found.shared >= MIN_SHARED)
      .sort((a, b) => b[1].clicks - a[1].clicks || a[0].localeCompare(b[0]))[0]
    const combined = [...sharing]
      .filter(([, shared]) => shared >= MIN_SHARED)
      .map(([url]) => url)
      .sort()
    if (best) {
      row.action = 'merge'
      row.target = best[0]
      row.why = `${best[0]} gets ${best[1].clicks} clicks from its top searches`
    } else if (combined.length) {
      row.action = 'combine'
      row.target = combined.slice(0, 3).join(' ; ')
      row.why = 'shares its searches with other pages that get no clicks'
    }
  }
  for (const row of rows) {
    if (row.action !== 'cut') continue
    if ((row.sessions ?? 0) > 0) {
      row.action = 'redirect'
      row.why = `${row.sessions} sessions from every channel: redirect to the closest page on the same topic`
    } else if (row.impressions) {
      row.action = 'improve or cut'
      row.why ||=
        'Google shows it and no page of the site gets clicks for its searches: improve it if it answers them well, else cut it'
    } else {
      row.why ||= `no Google impressions in ${WINDOW_DAYS} days`
    }
  }
  // A page of unknown age is never suggested for pruning on its own.
  for (const row of rows) {
    if (
      !row.age.startsWith('unknown') ||
      ['keep', 'not live'].includes(row.action)
    )
      continue
    row.why = `${row.action}${row.target ? ` into ${row.target}` : ''} once you confirm it is over ${MIN_AGE_DAYS} days old: ${row.why}`
    row.action = 'check age'
  }

  rows.sort(
    (a, b) =>
      ORDER.indexOf(a.action) - ORDER.indexOf(b.action) ||
      b.impressions - a.impressions ||
      a.url.localeCompare(b.url),
  )
  const shown = rows.map((row) => ({
    page: row.url,
    action: row.action,
    target: row.target,
    impressions: row.impressions,
    position: row.position,
    top_search: row.query,
    earlier_clicks: row.earlier,
    sessions: row.sessions,
    key_events: row.keyEvents,
    bing_clicks: row.bing,
    age: row.age,
    why: row.why,
  }))
  const count = (action: Action) =>
    rows.filter((row) => row.action === action).length
  const notes = [
    `Counts: ${ORDER.map((action) => `${action} ${count(action)}`).join(', ')}. Pages that get Google clicks are not listed.`,
    `No clicks means none in Search Console for ${range.startDate} to ${range.endDate}. earlier_clicks are its clicks from about 16 months back to ${cutoff}. A page in Search Console before ${cutoff} is over ${MIN_AGE_DAYS} days old; for the others, up to ${MAX_DATED} were read live for a published date. Check an unknown age in the CMS or the site's git history before acting on it.`,
    recentCapped
      ? `Search Console returned its ${PAGE_ROWS.toLocaleString('en')}-row limit for these dates, so ${unjudged} sitemap ${unjudged === 1 ? 'page it did not list is' : 'pages it did not list are'} unknown, not zero, and left out.`
      : `Sitemap: ${sitemap.urls.length} pages from ${sitemap.files} ${sitemap.files === 1 ? 'file' : 'files'}${sitemap.partial ? `, partial (${sitemap.notes.join(' ')}), so pages missing from it are not listed` : ''}. A sitemap page Search Console does not list had no impressions.`,
    historyCapped
      ? `The earlier period also hit the row limit, so the history of the ${lookedUp.size} pages it left out with the most impressions was read page by page${notRead ? `; for the other ${notRead} a blank earlier_clicks is unknown, not zero` : ''}.`
      : '',
    ga && typeof ga !== 'string'
      ? `sessions and key_events are Google Analytics landing page counts from every channel, ${range.startDate} to ${range.endDate} (property ${ga.propertyName}, ${ga.property})${ga.capped ? '; it did not list every landing page, so a blank is unknown, not zero' : ''}. ${MIN_SESSIONS} or more sessions keep a page (a heuristic).`
      : `sessions and key_events are blank: ${typeof ga === 'string' ? ga.replace(/\.+$/, '') : 'Google Analytics is not connected here'}. Check the site's own analytics before cutting a page.`,
    bing.note,
    targeted.length === MAX_TARGETED
      ? `Merge targets were looked up for the ${MAX_TARGETED} pages with the most impressions; the rest have none.`
      : '',
    `merge: move what the page has that the target lacks into the target, then redirect it there with a 301. combine: the pages share searches and none gets clicks; check with research serp_overlap on their top searches whether one page should cover them, write it from the best of them and redirect the rest to it. redirect: send it with a 301 to the closest page on the same topic, never the home page, which Google treats as a soft 404. improve or cut: Google shows the page but no page of the site wins its searches; read it and the pages that rank, then improve it when it can answer them, else cut it. cut: remove it with a 404 or 410 and take it out of internal links and the sitemap. check age: neither Search Console nor the page says it is over ${MIN_AGE_DAYS} days old; check the CMS or git history first, and the why says what to do once it is. Before any of these, read the page: keep a page with unique value even with no clicks, and redirect instead of cutting a page other sites link to.`,
  ]
  return {
    text: rowsText({
      title: `Pages on ${site} with no Google clicks in the last ${WINDOW_DAYS} days, pages to act on first, most impressions first.`,
      rows: shown,
      offset: input.offset ?? 0,
      limit: PAGE_SIZE,
      detail: input.detail ?? 'summary',
      notes: notes.filter(Boolean),
      origin: originOf(site),
      more: (offset) =>
        deps.call('report', {
          site,
          section: PRUNE_SECTION,
          detail: 'rows',
          offset,
        }),
    }),
    data: { site, range, cutoff, rows: shown },
  }
}

// Each page's top searches in the window, most impressions first.
async function searchesOf(
  read: ReturnType<typeof sharedReader>,
  site: string,
  range: { startDate: string; endDate: string },
  urls: string[],
): Promise<Map<string, string[]>> {
  const found = new Map<string, GscRow[]>()
  for (const batch of regexBatches(urls)) {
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
              expression: `^(?:${batch.map(escapeRegex).join('|')})$`,
            },
          ],
        },
      ],
    })
    for (const row of result.rows) {
      const url = row.keys[0] ?? ''
      // Searches with operators, such as site:, are tools, not people.
      if (/\b(?:site|inurl|intitle|cache|related):/i.test(row.keys[1] ?? ''))
        continue
      found.set(url, [...(found.get(url) ?? []), row])
    }
  }
  return new Map(
    [...found].map(([url, list]) => [
      url,
      list
        .sort(
          (a, b) =>
            b.impressions - a.impressions ||
            (a.keys[1] ?? '').localeCompare(b.keys[1] ?? ''),
        )
        .slice(0, QUERIES_PER_PAGE)
        .map((row) => row.keys[1] ?? ''),
    ]),
  )
}

// The pages of the site that show for each search, with their clicks.
async function pagesFor(
  read: ReturnType<typeof sharedReader>,
  site: string,
  range: { startDate: string; endDate: string },
  queries: string[],
): Promise<Map<string, { url: string; clicks: number }[]>> {
  const found = new Map<string, { url: string; clicks: number }[]>()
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
    for (const row of result.rows) {
      const query = row.keys[0] ?? ''
      found.set(query, [
        ...(found.get(query) ?? []),
        { url: row.keys[1] ?? '', clicks: row.clicks },
      ])
    }
  }
  return found
}

// Bing clicks by page since the window's start, from Bing's weekly top
// pages. A page missing from them is unknown, so only clicks count.
async function bingClicks(
  deps: CommandDeps,
  site: string,
  from: string,
): Promise<{ clicks: Map<string, number>; note: string }> {
  const clicks = new Map<string, number>()
  try {
    const source = await bingFor(deps, site)
    if (!source.call)
      return {
        clicks,
        note: 'bing_clicks are blank: Bing is not connected here.',
      }
    const pages = await bingPages(source.call, source.site)
    for (const row of pages.rows) {
      if (row.date < from || row.clicks <= 0) continue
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
const PRUNE_PREFIX = 'Prune: '
const PRUNE_DONE = `${PRUNE_PREFIX}checked`
const PRUNE_DAYS = 90

// When the next check is due, and the approved pages not live yet.
export function pruneState(issues: StoredIssue[], now: Date) {
  return {
    ...nextCheck(issues, PRUNE_PREFIX, PRUNE_DAYS, now),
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
    ? `${prune.waiting} approved ${prune.waiting === 1 ? 'page waits' : 'pages wait'} to go live; ${call('report', { site, section: ISSUES_SECTION })} lists ${prune.waiting === 1 ? 'it' : 'them'}. When one is live, run ${call('report', { site, mark: 'fixed', suggestion: `${PRUNE_PREFIX}<page URL> -> <action> <target URL>`, fixed_on: '<the day it went live>' })}.`
    : null
  if (!prune.due) return waiting && `## Prune\n${waiting}`
  return [
    '## Prune',
    waiting,
    `A check is due. Run ${call('report', { site, section: PRUNE_SECTION })}: pages with no Google clicks in the last 90 days that are at least 60 days old, each with a suggested action and the evidence for it. Zero clicks only makes the list: Google says age or few visits alone are no reason to delete a page, and a page with unique value is worth keeping even when few people read it. Look for pages that repeat another page or help nobody, and read each page before you suggest anything. Then run ${call('research', { action: 'pages_by_backlinks', target: '<domain>' })} once (${included ? "it uses the account's research usage" : 'it spends provider credit'}, so say so first): a page other sites link to gets a redirect, never a cut. Check an unknown age in the CMS or the site's git history first. Show the person a table of page, action, target and why, and change only the pages they approve, one folder or group of pages at a time, so each batch's result can be told apart. For each approved page, run ${call('report', { site, mark: 'started', suggestion: `${PRUNE_PREFIX}<page URL> -> <action> <target URL>`, note: '<pull request URL>' })}. A merge moves what the page has that the target lacks into the target before the redirect. Every redirect is a 301 to the closest page on the same topic, never the home page. A cut answers 404 or 410. Either way, update internal links to point at the page that stays and take the old URL out of the sitemap. Ask before you delete or redirect any page. Compare the batch with ${call('compare', { site, date: '<the day it went live>', pages: '<the folder>' })} 28 days after it goes live. Once the person has seen the list, run ${call('report', { site, mark: 'dismissed', suggestion: PRUNE_DONE, note: '<n> pages approved, <n> kept' })}, so the next check is in ${PRUNE_DAYS} days.`,
  ]
    .filter(Boolean)
    .join('\n')
}
