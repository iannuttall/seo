import {
  isBrandQuery,
  normalizeBrandText,
  registrableDomain,
} from '../brand.js'
import { brandTermsFromQueryRows } from '../brand-evidence.js'
import {
  landingPage,
  type OrganicPages,
  organicPages,
} from './analytics-site.js'
import {
  brandNames,
  type ConversionPath,
  conversionPaths,
  onConversionPage,
} from './context.js'
import { bareDomain } from './domain-rating.js'
import { table } from './present.js'
import {
  type DateInput,
  dateWindow,
  earlierRange,
  FACTS_ONLY,
  originOf,
  pct,
  sharedReader,
} from './shared.js'
import { SHARE_TEMPLATE } from './teardown-share.js'
import type {
  Caller,
  CommandDeps,
  CommandResult,
  DateRange,
  PageFacts,
} from './types.js'

// The teardown section of the report: a brief for the person's agent to
// write a teardown of a site in the shape of the How I'd grow posts on
// seoskill.dev, the research calls to make in order, and the Search Console
// and Google Analytics data SEO Skill already has for it. The agent does the
// research and the writing; nothing here spends provider credit. Any domain
// works: without a Search Console property it returns the brief alone.

export const TEARDOWN_SECTION = 'teardown'

export const TEARDOWN_SECTION_TEXT =
  'Only when the person asks to reverse-engineer a site (how it gets its search traffic, how it ranks and how AI answers cite it), or for a teardown or a full written review of one. The brief for writing it (what the site could win in Google and AI answers, where its search traffic lands today, and the changes in order of the growth they bring, each backed by numbers), the research calls to make in order, and the data SEO Skill has for it: clicks and impressions against the previous period, brand and non-brand clicks, clicks by folder and by page with Google Analytics key events, the conversion pages in the business context, and page-two searches with each page’s live title and main heading. Works for any domain, such as a competitor: without a Search Console property it returns the brief and the research calls only, with their cost, which fits in a new account’s free credit. This section spends no provider credit itself.'

const DAYS = 28
// Rows read per list, set before any call.
const ROWS = 5_000
const PAGES_SHOWN = 15
const FOLDERS_SHOWN = 10
const QUERIES_SHOWN = 10
const PAGE_TWO_SHOWN = 10

// The striking-distance section, as the report builds it.
export type StrikingBuild = (
  range: DateRange,
) => Promise<Record<string, unknown>>

type Row = {
  keys: string[]
  clicks: number
  impressions: number
  position: number
}

// The brief alone, for a domain that is not a Search Console property the
// person can read, such as a prospect or a competitor.
export function teardownBrief(
  site: string,
  reason: string,
  call: Caller,
): CommandResult {
  const domain = bareDomain(site)
  // The site is usually someone else's, so the person's own property list
  // from the error is noise here.
  const why = reason.replace(
    /\s*Search Console properties \w+ can read: .*?\.(?=\s+[A-Z]|$)/s,
    '',
  )
  return {
    text: [
      `Reverse engineer of ${domain}, with the brief alone. ${why} So every number comes from the research calls below, and those are provider estimates, so say so wherever you use one. When the site is the person's own, connect its Search Console property and ask again for its clicks, pages and page-two searches.`,
      brief({ domain, call, data: false, context: false }),
    ].join('\n\n'),
    data: { site: domain, searchConsole: null, reason },
  }
}

export async function runTeardown(
  input: DateInput & { site: string },
  deps: CommandDeps,
  striking: StrikingBuild,
): Promise<CommandResult> {
  const domain = bareDomain(input.site)
  const call = deps.call
  const site = input.site
  const range = dateWindow(input, DAYS)
  const before = earlierRange(range)
  const read = sharedReader(deps.searchAnalytics)
  const get = (dimensions: string[], window: DateRange, maxRows = ROWS) =>
    read(site, {
      ...window,
      dimensions,
      type: 'web',
      dataState: 'final',
      maxRows,
    })
  const [total, totalBefore, pageRows, queryRows, ga, context, pageTwo] =
    await Promise.all([
      get([], range),
      get([], before),
      get(['page'], range),
      get(['query'], range),
      organicPages(deps.analytics, site, range),
      deps.context ? deps.context.read(site) : Promise.resolve(null),
      striking(range).catch((error: unknown) =>
        error instanceof Error ? error : new Error(String(error)),
      ),
    ])
  const pages = byClicks(pageRows.rows as Row[])
  const queries = byClicks(queryRows.rows as Row[])
  const now = (total.rows[0] as Row | undefined) ?? zero
  const then = (totalBefore.rows[0] as Row | undefined) ?? zero
  const analytics = ga && typeof ga !== 'string' ? ga : null
  const paths = context ? conversionPaths(context.text) : []
  const host = pages[0] ? new URL(pages[0].keys[0] ?? '').hostname : null
  const origin = host ? `https://${host}` : originOf(site)
  const days = `${range.startDate} to ${range.endDate}`

  // Brand and non-brand clicks among the queries Search Console lists. The
  // brand names the person confirmed in the business context decide, as in
  // every report section. Without them, the report's guess from the domain
  // counts, and a domain name that is one word, such as example in
  // example.com, is brand wherever it is a word of its own in the search,
  // even when the site is not the top answer for it. It is never split:
  // "exam ple" is not brand for example.com.
  const confirmed = context ? brandNames(context.text) : []
  const guess = confirmed.length
    ? null
    : brandTermsFromQueryRows({ siteUrl: site, rows: queryRows.rows })
  const stem = registrableDomain(site)?.stem
  const word = guess && stem && /^[\p{L}\p{N}]+$/u.test(stem) ? stem : null
  const isBrand = (query: string) =>
    isBrandQuery(query, guess ? guess.terms : confirmed) ||
    (word !== null && normalizeBrandText(query).split(' ').includes(word))
  const terms = guess
    ? [...new Set([...guess.terms, ...(word ? [word] : [])])]
    : confirmed
  const listed = sum(queries, 'clicks')
  const brandClicks = sum(
    queries.filter((row) => isBrand(row.keys[0] ?? '')),
    'clicks',
  )
  const nonBrand = queries.filter((row) => !isBrand(row.keys[0] ?? ''))
  const topNonBrand = nonBrand.slice(0, QUERIES_SHOWN).map((row) => ({
    query: row.keys[0],
    clicks: row.clicks,
    impressions: row.impressions,
    position: round(row.position),
  }))
  const queriesCapped = queries.length >= ROWS
  const pagesCapped = pages.length >= ROWS

  const folders = byFolder(pages, host, analytics)
  const topPages = pages.slice(0, PAGES_SHOWN).map((row) => {
    const url = row.keys[0] ?? ''
    return {
      page: url,
      clicks: row.clicks,
      impressions: row.impressions,
      position: round(row.position),
      key_events: analytics
        ? (landingPage(analytics, url)?.keyEvents ?? null)
        : null,
      conversion_page: onConversionPage(url, paths) ? 'yes' : '',
    }
  })
  const conversions = paths.map((path) =>
    conversionRow(path, pages, analytics, pagesCapped),
  )

  let pageTwoRows: Record<string, unknown>[] = []
  let pageTwoNote: string
  if (pageTwo instanceof Error) {
    pageTwoNote = `Not available: ${pageTwo.message}`
  } else {
    const items = (
      (pageTwo.items as Record<string, unknown>[] | undefined) ?? []
    )
      .filter((item) => !isBrand(String(item.query ?? '')))
      .slice(0, PAGE_TWO_SHOWN)
    const urls = [...new Set(items.map((item) => String(item.url)))]
    const live = new Map<string, PageFacts>(
      (urls.length ? await deps.checkPages(urls) : []).map((page) => [
        page.url,
        page,
      ]),
    )
    pageTwoRows = items.map((item) => ({
      query: item.query,
      page: item.url,
      impressions: item.impressions,
      position: round(Number(item.position)),
      title: live.get(String(item.url))?.title ?? '',
      h1: live.get(String(item.url))?.h1 ?? '',
    }))
    pageTwoNote = pageTwoRows.length
      ? `Searches where a page has an average position past 10 and up to 20, brand searches left out, in the striking-distance section's order, with each page's title and main heading fetched now. The full list: ${call('report', { site, section: 'striking-distance' })}.`
      : 'No page has searches at positions 11 to 20 with enough impressions in these dates.'
  }

  const gaLine = !ga
    ? 'Google Analytics is not available here, so the key events columns are blank.'
    : typeof ga === 'string'
      ? `${ga} The key events columns are blank.`
      : `Key events are Google Analytics key events from Organic Search by landing page, property ${ga.propertyName} (${ga.property}), for the same dates. They count the whole landing page, and sessions are not Search Console clicks.${ga.capped ? ' Google Analytics did not list every landing page, so a blank cell is unknown and a folder total is a floor.' : ''}`

  const data = [
    `## Search Console and Google Analytics data, ${days}`,
    `Totals: clicks ${now.clicks} (previous period ${then.clicks}, ${change(pct(now.clicks, then.clicks))}), impressions ${now.impressions} (was ${then.impressions}, ${change(pct(now.impressions, then.impressions))}), average position ${round(now.position)}.`,
    `Search Console lists queries for ${listed} of the ${now.clicks} clicks. ${brandClicks} come from searches that contain a brand term and ${listed - brandClicks} from non-brand searches. The other ${Math.max(0, now.clicks - listed)} come from queries Search Console hides for privacy${queriesCapped ? ` or that fall outside the ${ROWS.toLocaleString('en-US')} queries listed` : ''}, so neither share is complete. ${confirmed.length ? `Brand names from the business context: ${terms.join(', ')}.` : `The business context names no brand names, so these brand terms are guessed from the domain: ${terms.join(', ') || 'none found'}.${word ? ` A search is brand when it has "${word}" as a word of its own, so a search that splits the name into words is not.` : ''}`}`,
    topNonBrand.length
      ? `Top non-brand searches by clicks:\n${table(
          topNonBrand,
          ['query', 'clicks', 'impressions', 'position'],
          origin,
        )}`
      : 'Search Console lists no non-brand searches with clicks in these dates.',
    folders.length
      ? `Where the clicks land, by folder (the first folder of each address, / for the home page and top-level pages, from the ${pages.length.toLocaleString('en-US')} pages listed${pagesCapped ? ', capped' : ''}):\n${table(
          folders.slice(0, FOLDERS_SHOWN),
          ['folder', 'pages', 'clicks', 'impressions', 'key_events'],
          origin,
        )}`
      : 'Search Console lists no pages with impressions in these dates.',
    topPages.length
      ? `Top pages by clicks:\n${table(
          topPages,
          [
            'page',
            'clicks',
            'impressions',
            'position',
            'key_events',
            'conversion_page',
          ],
          origin,
        )}`
      : null,
    gaLine,
    conversions.length
      ? `Conversion pages from the business context:\n${table(
          conversions,
          [
            'conversion_page',
            'pages',
            'clicks',
            'impressions',
            'position',
            'key_events',
            'note',
          ],
          origin,
        )}`
      : context
        ? 'The business context lists no conversion pages. Add them under "## Conversion pages" so the reverse engineer can say how much search traffic reaches them.'
        : null,
    `Page-two searches: ${pageTwoNote}${
      pageTwoRows.length
        ? `\n${table(pageTwoRows, ['query', 'page', 'impressions', 'position', 'title', 'h1'], origin, 120)}`
        : ''
    }`,
    `More rows: ${call('report', { site, section: '<section>' })}, such as quick-wins, low-ctr, content-decay and ai-queries.`,
  ]

  return {
    text: [
      `Reverse engineer of ${domain}. Below are the brief and the research calls to make, then the data SEO Skill has for it. You do the research and the writing.`,
      brief({ domain, call, data: true, context: Boolean(context), origin }),
      context
        ? `## Business context (saved ${context.updated_at.slice(0, 10)})\n${context.text}`
        : null,
      data.filter(Boolean).join('\n\n'),
      FACTS_ONLY,
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: {
      site,
      range,
      comparisonRange: before,
      totals: {
        clicks: now.clicks,
        previousClicks: then.clicks,
        impressions: now.impressions,
        previousImpressions: then.impressions,
        position: round(now.position),
      },
      brand: {
        terms,
        listedClicks: listed,
        brandClicks,
        nonBrandClicks: listed - brandClicks,
        hiddenClicks: Math.max(0, now.clicks - listed),
        capped: queriesCapped,
      },
      nonBrandQueries: topNonBrand,
      folders: folders.slice(0, FOLDERS_SHOWN),
      pages: topPages,
      pagesCapped,
      analytics: analytics
        ? {
            property: analytics.property,
            propertyName: analytics.propertyName,
            capped: analytics.capped,
          }
        : ga
          ? { error: ga }
          : null,
      conversionPages: conversions,
      pageTwo:
        pageTwo instanceof Error ? { error: pageTwo.message } : pageTwoRows,
      context: context ? { updated_at: context.updated_at } : null,
    },
  }
}

const zero: Row = { keys: [], clicks: 0, impressions: 0, position: 0 }

const sum = (rows: Row[], key: 'clicks' | 'impressions') =>
  rows.reduce((total, row) => total + row[key], 0)

// Most clicks first, then impressions, then the key, so the order never
// depends on the order Search Console sent.
const byClicks = (rows: Row[]) =>
  [...rows].sort(
    (a, b) =>
      b.clicks - a.clicks ||
      b.impressions - a.impressions ||
      (a.keys[0] ?? '').localeCompare(b.keys[0] ?? ''),
  )

const round = (value: number) => Math.round(value * 10) / 10

const change = (value: number | null) =>
  value === null ? 'n/a' : `${value > 0 ? '+' : ''}${value}%`

// The first folder of a URL, with the host in front when it is not the main
// host. A top-level page joins the folder of the same name when other pages
// sit under it (/docs with /docs/cli); the rest are /.
function folderOf(url: string, host: string | null, folders: Set<string>) {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  const first = parsed.pathname.split('/').filter(Boolean)[0]
  const prefix = parsed.hostname === host ? '' : parsed.hostname
  const folder = first ? `/${first}/` : '/'
  return `${prefix}${folders.has(`${prefix}${folder}`) ? folder : '/'}`
}

// Folders with a page under them, such as /docs/ for /docs/cli.
function foldersOf(urls: string[], host: string | null): Set<string> {
  const found = new Set<string>()
  for (const url of urls) {
    try {
      const parsed = new URL(url)
      const parts = parsed.pathname.split('/').filter(Boolean)
      if (parts.length > 1 || (parts.length && parsed.pathname.endsWith('/'))) {
        found.add(
          `${parsed.hostname === host ? '' : parsed.hostname}/${parts[0]}/`,
        )
      }
    } catch {}
  }
  return found
}

// Clicks and impressions by folder, most clicks first, with the Google
// Analytics key events of the landing pages in each folder on the main host.
function byFolder(
  pages: Row[],
  host: string | null,
  ga: OrganicPages | null,
): Record<string, string | number | null>[] {
  const groups = new Map<
    string,
    { pages: number; clicks: number; impressions: number }
  >()
  const folders = foldersOf(
    pages.map((row) => row.keys[0] ?? ''),
    host,
  )
  for (const row of pages) {
    const key = folderOf(row.keys[0] ?? '', host, folders)
    const group = groups.get(key) ?? { pages: 0, clicks: 0, impressions: 0 }
    group.pages += 1
    group.clicks += row.clicks
    group.impressions += row.impressions
    groups.set(key, group)
  }
  const events = new Map<string, number>()
  if (ga && host && host.replace(/^www\./, '') === ga.host) {
    for (const [path, page] of ga.pages) {
      const key = folderOf(`https://${host}${path}`, host, folders)
      events.set(key, (events.get(key) ?? 0) + page.keyEvents)
    }
  }
  return [...groups]
    .map(([folder, group]) => ({
      folder,
      ...group,
      key_events: ga
        ? folder.startsWith('/')
          ? (events.get(folder) ?? (ga.capped ? null : 0))
          : null
        : null,
    }))
    .sort(
      (a, b) =>
        b.clicks - a.clicks ||
        b.impressions - a.impressions ||
        a.folder.localeCompare(b.folder),
    )
}

// One conversion page or folder from the business context with its Search
// Console totals and key events. A page missing from the listed rows has no
// impressions in these dates only when the list was not capped.
function conversionRow(
  path: ConversionPath,
  pages: Row[],
  ga: OrganicPages | null,
  capped: boolean,
): Record<string, string | number | null> {
  const matches = pages.filter((row) =>
    onConversionPage(row.keys[0] ?? '', [path]),
  )
  const shown = path.prefix ? `${path.path}/ (every page)` : path.path
  if (!matches.length) {
    return {
      conversion_page: shown,
      pages: 0,
      clicks: null,
      impressions: null,
      position: null,
      key_events: null,
      note: capped
        ? `not in the ${ROWS.toLocaleString('en-US')} pages listed, so unknown`
        : 'no impressions in these dates',
    }
  }
  const impressions = sum(matches, 'impressions')
  let keyEvents: number | null = null
  if (ga) {
    keyEvents = 0
    for (const row of matches) {
      const found = landingPage(ga, row.keys[0])
      if (!found) {
        keyEvents = null
        break
      }
      keyEvents += found.keyEvents
    }
  }
  return {
    conversion_page: shown,
    pages: matches.length,
    clicks: sum(matches, 'clicks'),
    impressions,
    position: impressions
      ? round(
          matches.reduce(
            (total, row) => total + row.position * row.impressions,
            0,
          ) / impressions,
        )
      : null,
    key_events: keyEvents,
    note: '',
  }
}

// What the agent follows to research and write the reverse engineer: how
// a site gets found in Google and AI answers, written for someone who wants
// to copy it. With data, the first steps point at the rows below; without,
// at provider calls.
function brief(input: {
  domain: string
  call: Caller
  data: boolean
  context: boolean
  // The home page address Search Console shows, such as https://www.example.com.
  origin?: string
}): string {
  const { domain, call, data } = input
  const home = input.origin ? `${input.origin}/` : `https://${domain}/`
  const research = (
    action: string,
    args: Record<string, string | number | boolean> = {},
  ) => call('research', { action, ...args })
  const steps = [
    input.context
      ? '1. The business. Read the business context below: what it sells, who buys it, its conversion pages and its competitors.'
      : `1. The business. Read the home page and the pricing page (${call('page', { url: '<url>' })} reads one live) and note what it sells and who buys it. Pick 2 competitors from its own comparison pages or the names buyers compare it with.`,
    `2. When search grew. Run ${research('ranked_keywords', { target: domain, history: true })} for 24 months of estimated traffic. Note the peak, the latest month and any month that rose or fell by a third or more.`,
    data
      ? '3. What it ranks for. Use the folders, pages and queries below, and the sections they fall into.'
      : `3. What it ranks for. Run ${research('ranked_keywords', { target: domain, brand: '<name>', offset: 975, detail: 'full' })} for the top 1,000 searches, with brand the name people search when it differs from the domain, such as Hevy for hevyapp.com, then ${research('ranked_keywords', { target: domain, brand: '<name>', detail: 'full' })} to read them back at no cost, and ${research('top_pages', { target: domain })}. Each row's brand column marks brand searches; the brand share is their share of the rows' estimated traffic.`,
    `4. What kind of content wins. Sort every page in the rows into one type: home and brand pages, product and feature pages, programmatic pages (one template repeated across many pages, such as one per exercise, city, integration or template), glossary and definitions, blog posts and guides, comparison and alternatives pages, free tools, docs and help, and pages off the topic. The sections in the ranked_keywords JSON group pages by folder, and a folder of many pages with the same URL pattern is usually programmatic; read two pages of each type to confirm. For each type give the pages, the estimated traffic, the traffic per page and one example. Leave brand searches out of this count and say so.`,
    `5. Where its links come from. Run ${research('backlinks', { target: domain, history: true })} for how many sites linked to it each month, and note the first month, the latest and the month it gained most. Run ${research('backlinks', { target: domain, anchors: true })} for the link text other sites use, and ${research('backlinks', { target: domain, pages: true })} for the linking pages with a guessed reason (listicle, review, directory, forum, news). Leave out anchors marked likely_spam and say how many. Name the pages and kinds of content that earn the links, such as a badge, a free tool, a data study or a listicle.`,
    `6. Where AI answers cite it. Run ${research('ranked_keywords', { target: domain, ai_overview: true })}: which content types Google's AI Overviews cite, the passage each quotes and how the cited pages open. Then write 10 questions before you run anything, 3 about the product, 4 about the category and 3 choices such as "best" or "alternatives", and ask them with ${research('ai_answers', { target: domain, brand: '<name>', keywords: '<q1>,<q2>' })}, with brand the name people say when it differs from the domain, such as Hevy for hevyapp.com, so answers that mention it count. Note which third-party pages the answers cite instead.`,
    `7. Competitors. Run ${research('ranked_keywords', { target: '<competitor>' })} and ${research('top_pages', { target: '<competitor>' })} for each of the 2. Compare the content types that win them search with ${domain}'s.`,
    `8. Check the gap. Run one ${research('serp', { keywords: '<k1>,<k2>,<k3>,<k4>,<k5>' })} call for 5 non-brand searches with volume that the content types point to, to see who ranks today.`,
    `9. Technical, briefly. Crawl the site on the person's machine with \`npx -y seo crawl --url ${home} --max-pages 300\`, which also reads robots.txt for AI crawlers and llms.txt. Report only what explains a ranking or a citation.${data ? ` Run ${call('index', { site: domain })} for Google's own reading of each page.` : ''}`,
  ]
  const sections = [
    '1. The short version: four or five lines, each with its number.',
    '2. When its search grew: the traffic by month as a table, then what moved and when.',
    '3. What kind of content wins: a table of content types with pages, estimated traffic, traffic per page and an example page, then one paragraph on the type that does most.',
    '4. Where its links come from: how many sites linked to it in the first and latest month, then the anchors and linking pages grouped by why they link, with spam left out.',
    '5. Where AI answers cite it: the content types AI Overviews cite and the passages they quote, then the 10 questions by engine and kind of question.',
    '6. Sites to target: the sites the AI answers cite most, leaving out the site itself and Google links, as a table with the number of answers and the page cited, then the list and review articles that already link to it, highest domain rank first. These are the pages a rival would want to be on.',
    '7. Plays to copy: three to six, each with its evidence, why it likely works, the effort, and a prompt the reader can give their agent to do the same on their own site with SEO Skill.',
    '8. Things to skip: what the numbers say not to copy, such as brand traffic, link spam or a content type that ranks but brings nothing.',
    '9. Every question asked and every call made, with the cost each call reported, and the total.',
  ]
  const rules = [
    'Write for someone who wants to copy what works, not as advice to the company.',
    'Give each finding the number a call showed. Word any reason you worked out from the numbers as likely, never as fact.',
    'Give each number its source and month, and call provider numbers estimates. Use one provider per table. Never mix numbers from different runs.',
    'Give each site one traffic total: the latest month of the step 2 history. Never print the ranked_keywords traffic total, which comes from another DataForSEO database and gives a second, different number for the same site. Compare competitors by their top pages and content types, not by totals. Its one count of linking sites is the latest month of the step 5 history; the referring domains of one anchor are a part of that, never a second total.',
    'A traffic change that lines up with a date is timing, not cause, unless the pages that moved show why.',
    'Report AI answers from one run, by engine, never added together, and say in one sentence that answers change from run to run.',
    'Only findings go in. When a step finds nothing to act on, leave it out. Leave out judgment words such as "impressive" and state the fact.',
    'Name pages in prose ("the exercise library"), with one example address. Use tables for parallel facts.',
    'Never promise rankings, traffic or citations.',
  ]
  return [
    '## What the reverse engineer is',
    `A reverse engineer shows how ${domain} gets found in Google and AI answers: when its search grew, what kind of content wins it, where its links and citations come from, and the plays someone could copy. Every finding carries its number and source.`,
    `Before you start, tell the person the calls and the cost below and wait for their yes, unless their request already agreed to it.`,
    `## Research, in this order\n${steps.join('\n')}`,
    `## What the research costs\n${budget(research)}`,
    `## Write it in this order\n${sections.join('\n')}`,
    `## Rules\n${rules.map((rule) => `- ${rule}`).join('\n')}`,
    `Before you send it, check the draft with ${call('lint', {})} and fix every error and warning.`,
    `## What to hand back\n${handBack(domain)}`,
  ].join('\n\n')
}

// The default calls on DataForSEO for a site that is not the person's own,
// in US dollars at DataForSEO's prices (research-ceiling.ts). On SEO Skill's
// plan usage each costs 30% more, and the total stays inside the $1 free
// credit a new account gets.
const PLAN: [string, Record<string, string | number | boolean>, number][] = [
  ['ranked_keywords', { target: '<site>', history: true }, 0.15],
  ['ranked_keywords', { target: '<site>', offset: 975 }, 0.132],
  ['top_pages', { target: '<site>' }, 0.024],
  ['backlinks', { target: '<site>', history: true }, 0.025],
  ['backlinks', { target: '<site>', anchors: true }, 0.028],
  ['backlinks', { target: '<site>', pages: true }, 0.06],
  ['ranked_keywords', { target: '<site>', ai_overview: true }, 0.024],
  ['ai_answers', { target: '<site>', keywords: '<10 questions>' }, 0.096],
  ['ranked_keywords', { target: '<each of 2 competitors>' }, 0.048],
  ['top_pages', { target: '<each of 2 competitors>' }, 0.048],
  ['serp', { keywords: '<5 searches>' }, 0.05],
]

function budget(
  research: (
    action: string,
    args?: Record<string, string | number | boolean>,
  ) => string,
): string {
  const total = PLAN.reduce((sum, [, , cost]) => sum + cost, 0)
  const rows = PLAN.map(
    ([action, args, cost]) =>
      `- ${research(action, args)}: about $${cost.toFixed(3)}`,
  )
  return [
    `On DataForSEO, the calls above cost about this much each:`,
    ...rows,
    `About $${total.toFixed(2)} in all, or about $${(total * 1.3).toFixed(2)} on SEO Skill's plan usage, which fits in a new account's $1 free credit. Reading pages and crawling cost nothing. Each call says what it cost; keep those for the last section. Ask before any call past this list.`,
  ].join('\n')
}

// The files the person gets at the end.
function handBack(domain: string): string {
  const folder = `reverse-engineer-${domain.replace(/[^a-z0-9.-]/gi, '')}`
  return [
    `When you can write files, save these in a folder named ${folder}; otherwise give the report in the chat.`,
    '- report.md: the write-up above, sections 1 to 9.',
    '- traffic-history.csv: month, etv and keywords. link-history.csv: month, referring_domains, new_referring_domains and lost_referring_domains. content-types.csv: type, pages, etv and example. keywords.csv: every ranked_keywords row read, with keyword, position, url, search_volume and etv. ai-overview-citations.csv: keyword, url, text and search_volume. anchors.csv: anchor, referring_domains and likely_spam. ai-answer-sources.csv: engine, question, result, cited_url and one source_url a row. linking-pages.csv: url, site, title, context, domain_rank and dofollow.',
    '- slide-1.png to slide-4.png, when you can render HTML to an image, such as with a headless browser: four 1440 by 1800 slides in seoskill.dev\'s look (Inter, near-white background, soft grey rounded panels, blue #1f5cff accent, a yellow highlighter mark on the one phrase that matters). 1: one large headline sentence that states the main finding with its number, such as "89% of Hevy\'s Google traffic comes from people who never searched its name", then three supporting numbers and one closing line. Never a bare number on its own. 2: the 24-month traffic line with the peak and latest month. 3: visits by content type as bars, the type that does most in blue. 4: three plays to copy, each with its number. Footer on each: "n of 4", the domain, and "Reverse-engineered with SEO Skill · seoskill.dev". No dates. Every number from this run.',
    '- post.txt: one X post of at most 280 characters, counting the link as 23, in three short paragraphs. The first is "I reverse-engineered <name>\'s SEO and AI answer playbook with @seoskilldev for $<cost>." That line promises a secret, so the second pays it off in one longer, flowing sentence that sounds like a person telling a friend, not clipped fragments: the most surprising thing in this site\'s own data, with its number, such as "It ranks 5th on Google for “add subtitles to video”, but ask ChatGPT the same thing and it sends you straight to Veed instead." Claim nothing the report does not show. The third is "Try with your top competitor: https://seoskill.dev/tools/reverse-engineer-seo". Check it with seo_lint and fix what it flags.',
    '- share.html: the page the person opens to post the slides. Fill in the template below and change nothing else: {{TITLE}} is "How <name> gets found in Google and AI answers", {{LEAD}} is "Your reverse engineer is done. The full report is report.md in this folder.", {{POST}} is post.txt with &, < and > escaped, and {{SLIDE_1}} to {{SLIDE_4}} are each slide as a data:image/png;base64 URL read from its PNG, so the copy buttons work when the page is opened from a file. Without slides, leave those four as they are and the page shows only the post.',
    'When the files are saved, end your reply with the main finding in one sentence, then "Open share.html in this folder to post your slides on X." Never post for them.',
    `\`\`\`html\n${SHARE_TEMPLATE}\n\`\`\``,
  ].join('\n')
}
