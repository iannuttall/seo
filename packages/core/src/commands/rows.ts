import { z } from 'zod'
import { collapseFragmentPageRows } from '../analyze/page-fragments.js'
import { SeoError } from '../errors.js'
import type { SearchAnalyticsRequest } from '../gsc/client/types.js'
import { latestFinalGscDate, shiftIsoDate } from '../gsc/dates.js'
import { isPlatformProperty } from '../gsc/property.js'
import {
  clockHours,
  firstUnfinishedHour,
  HOURLY_NOTE,
  hourlyWindow,
  weekAfter,
  weekBefore,
} from './hourly.js'
import type { Detail } from './present.js'
import { table } from './present.js'
import {
  type DateInput,
  dateWindow,
  earlierRange,
  FACTS_ONLY,
  KEPT_DAYS,
  originOf,
} from './shared.js'
import type { CommandDeps, CommandResult } from './types.js'

type Row = Record<string, unknown>

export const PAGE_SIZE = 50

// Rows as a table, a page at a time.
export function rowsText(input: {
  title: string
  rows: Row[]
  offset: number
  limit: number
  detail: Detail
  notes?: string[]
  origin?: string | null
  more?: (offset: number) => string
}): string {
  const total = input.rows.length
  if (input.detail === 'full') {
    const page = input.rows.slice(input.offset, input.offset + input.limit)
    const end = input.offset + page.length
    // Say when the JSON is one page of more, and how to get the next.
    const cut =
      end < total
        ? `\n\nRows ${input.offset + 1} to ${end} of ${total}. More: ${input.more ? input.more(end).replace('detail "rows"', 'detail "full"').replace('--detail rows', '--detail full') : `detail "full", offset ${end}`}.`
        : ''
    return `${input.title}\n\n${JSON.stringify(page)}${cut}`
  }
  const size =
    input.detail === 'summary' ? Math.min(input.limit, 25) : input.limit
  const page = input.rows.slice(input.offset, input.offset + size)
  const columns = [...new Set(page.flatMap((row) => Object.keys(row)))]
  const end = input.offset + page.length
  return [
    input.title,
    ...(input.notes ?? []),
    total === 0
      ? 'No rows.'
      : `Rows ${input.offset + 1} to ${end} of ${total}:\n${table(page, columns, input.origin ?? null)}`,
    end < total
      ? `More: ${input.more ? input.more(end) : `detail "rows", offset ${end}`}.`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

// Queries that look like spam or tool noise rather than people searching.
// A heuristic over the query text only, so it labels and never drops.
const SPAM_TLDS = /\.(xyz|top|click|buzz|icu|cfd|sbs|monster|rest|lol)$/
export function spamHint(query: string): string | null {
  const text = query.trim().toLowerCase()
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(text) && SPAM_TLDS.test(text)) {
    return 'host name on a TLD common in referral spam'
  }
  if (/^\d+: /.test(text) || /\btest keyword\b/.test(text)) {
    return 'rank tracker test query'
  }
  if ((text.match(/[=,]/g) ?? []).length >= 6 && /"/.test(text)) {
    return 'pasted spreadsheet or tool export'
  }
  return null
}

// Where seo_data reads raw rows from.
export const DATA_SOURCES = [
  'search_console',
  'google_analytics',
  'google_analytics_site_search',
  'google_analytics_ai_referrals',
  'bing',
  'clicky',
  'simple_analytics',
] as const

export const DIMENSIONS = [
  'query',
  'page',
  'date',
  'hour',
  'country',
  'device',
  'searchAppearance',
  'brandedClassification',
] as const

export type Dimension = (typeof DIMENSIONS)[number]

// Search Console's surfaces. web is the All tab; image, video and news are
// Google Search's own tabs; discover and google_news are outside search.
export const SEARCH_TYPES = {
  web: 'web',
  image: 'image',
  video: 'video',
  news: 'news',
  discover: 'discover',
  google_news: 'googleNews',
  multimodal: 'webMultimodal',
} as const

export type SearchType = keyof typeof SEARCH_TYPES

export const SEARCH_TYPE_NAMES: Record<SearchType, string> = {
  web: 'web search',
  image: 'image search',
  video: 'video search',
  news: 'the News tab',
  discover: 'Discover',
  google_news: 'Google News',
  multimodal: 'Google Lens and Circle to Search',
}

// Discover and Google News have no queries and no average position.
export const NO_QUERIES = new Set<SearchType>(['discover', 'google_news'])

// What each surface is, beside the rows.
const SURFACE_NOTES: Partial<Record<SearchType, string>> = {
  image:
    'Image search: results shown in the Google Images tab. Web search totals do not include it.',
  video:
    'Video search: results shown in the Google Videos tab. Web search totals do not include it.',
  news: 'The News tab: results in Google Search’s News tab and news results view. Google News (the app and news.google.com) is search_type google_news.',
  discover:
    'Discover is Google’s feed: pages shown without a search, so there are no queries or positions.',
  google_news:
    'Google News is news.google.com and the Google News app, not the News tab in Google Search. It has no queries or positions.',
  multimodal:
    'Google Lens and Circle to Search: searches made with an image, from Google Lens, Circle to Search on Android and image uploads in Google Search. Web search totals do not include them.',
}

// From Google's Discover guide: the report needs a minimum of impressions.
export const DISCOVER_MINIMUM =
  'Search Console reports Discover only once a site reaches a minimum number of impressions, so a site below it shows none.'

// Google's generative AI performance data (scope generativeAi): AI
// Overviews and AI Mode in web search, the same for searches made with an
// image, and AI features in Discover. From Google's Search Analytics API
// reference.
export const AI_DATA_FROM = '2026-05-18'
export const AI_SEARCH_TYPES = new Set<SearchType>([
  'web',
  'multimodal',
  'discover',
])
// Google's Discover report has pages, countries and dates, no devices.
function aiDimensions(type: SearchType): Set<string> {
  return new Set<string>(
    type === 'discover'
      ? ['page', 'date', 'hour', 'country']
      : ['page', 'date', 'hour', 'country', 'device'],
  )
}
const AI_FEATURE_NAMES: Partial<Record<SearchType, string>> = {
  web: 'AI Overviews and AI Mode',
  multimodal: 'AI features in Google Lens and Circle to Search',
  discover: 'AI features in Discover',
}
export function aiFeatureName(type: SearchType): string {
  return AI_FEATURE_NAMES[type] ?? `AI features in ${SEARCH_TYPE_NAMES[type]}`
}
function aiDataNote(type: SearchType): string {
  const page =
    type === 'discover'
      ? 'A Discover page is the canonical page the AI feature drew on, not always the page the click opened.'
      : 'A page is the URL the AI feature linked to, after redirects, mostly its canonical.'
  return `Generative AI rows are Google's own clicks, impressions and CTR from ${aiFeatureName(type)}, the numbers in Search Console's Generative AI performance report, from ${AI_DATA_FROM}. They already count inside ${SEARCH_TYPE_NAMES[type]}, so never add the two; their share of its impressions is fair to show. Google gives no position and no queries for them, and leaves out Search Labs experiments and the Gemini app. ${page} Google returns no rows when it has no generative AI impressions to report, so no rows is not a measured zero; a site turned off in Search Console's Settings, Generative AI in Search, gets none. Google's reference: https://developers.google.com/webmaster-tools/v1/searchanalytics/query`
}

// One line for the agent on what the rows mean and what to ask first.
export const SURFACE_GUIDES: Partial<Record<SearchType, string>> = {
  image:
    'compare pages with each other, since a much lower click-through rate than web search is common in the Images tab. Ask the person whether visits from image search matter to them before suggesting work.',
  video:
    'videos inside web results count under web search, by the searchAppearance dimension. Ask the person whether video matters to them before suggesting work.',
  news: 'these matter when the person publishes news; for other sites they need no work.',
  discover:
    'there are no queries to target. Ask the person whether Discover matters to them before suggesting work.',
  google_news:
    'these matter when the person publishes news; for other sites they need no work.',
  multimodal:
    'these are pages people reached by searching with a photo or a screenshot, often of a product. Ask the person whether those visits matter to them before suggesting work.',
}

export type RowFilter = {
  dimension: Exclude<Dimension, 'date' | 'hour'>
  operator:
    | 'contains'
    | 'equals'
    | 'notContains'
    | 'notEquals'
    | 'includingRegex'
    | 'excludingRegex'
  expression: string
}

// Google's brand classification of queries (brandedClassification).
export const BRAND_CLASSES = ['branded', 'non_branded'] as const
export type BrandClass = (typeof BRAND_CLASSES)[number]

// The first day Google classifies queries as brand or not.
export const BRAND_DATA_FROM = '2026-02-21'
// Google counts fewer searches as brand from this day, after a precision
// change to its classification (Search Console's data anomalies page).
export const BRAND_RELABELLED_FROM = '2026-12-05'

export const DEVICES = ['desktop', 'mobile', 'tablet'] as const
export type Device = (typeof DEVICES)[number]

// Orders for Search Console rows. Search Console itself returns rows by
// clicks only, so every other order sorts the rows fetched.
export const SORTS = [
  'clicks',
  'impressions',
  'ctr',
  'ctr_low',
  'position',
  'clicks_gain',
  'clicks_loss',
  'impressions_gain',
  'impressions_loss',
] as const

export type Sort = (typeof SORTS)[number]

// Each order as the value that puts a row first, highest first.
const SORT_VALUE: Record<Sort, (row: Row) => number> = {
  clicks: (row) => Number(row.clicks ?? 0),
  impressions: (row) => Number(row.impressions ?? 0),
  ctr: (row) => Number(row.ctr ?? 0),
  ctr_low: (row) => -Number(row.ctr ?? 0),
  // Best (lowest) position first; rows with no position go last. Position
  // starts at 1, so 0 is no position too.
  position: (row) =>
    Number(row.position ?? 0) > 0
      ? -Number(row.position)
      : Number.NEGATIVE_INFINITY,
  // A change that could not be measured (null) goes last.
  clicks_gain: (row) => known(row.clicks_change),
  clicks_loss: (row) => known(row.clicks_change, -1),
  impressions_gain: (row) => known(row.impressions_change),
  impressions_loss: (row) => known(row.impressions_change, -1),
}

function known(value: unknown, sign = 1): number {
  return value === null || value === undefined
    ? Number.NEGATIVE_INFINITY
    : sign * Number(value)
}

// Search Console takes RE2 expressions of at most 4,096 characters.
export const REGEX_MAX_CHARS = 4096

// seo_data's Search Console inputs.
export const rowsInput = {
  page: z
    .string()
    .min(1)
    .optional()
    .describe('search_console only: URL text, such as /blog/.'),
  query: z
    .string()
    .min(1)
    .optional()
    .describe('search_console only: query text.'),
  search_type: z
    .enum(Object.keys(SEARCH_TYPES) as [SearchType, ...SearchType[]])
    .default('web')
    .describe(
      'search_console only. web (default) is the All tab; image, video and news are the Images, Videos and News tabs; discover is the Discover feed; google_news is the Google News app and site; multimodal is Google Lens, Circle to Search and image uploads. discover and google_news have pages but no queries or positions.',
    ),
  generative_ai: z
    .boolean()
    .optional()
    .describe(
      `search_console only: Google's own clicks, impressions and CTR from its generative AI features only: AI Overviews and AI Mode with search_type web (default), the same for multimodal, and Discover's AI features with discover. Dimensions page, date, hour, country and device (no device for discover); no queries, no position, no brand split; data from ${AI_DATA_FROM}.`,
    ),
  page_regex: z
    .string()
    .min(1)
    .max(REGEX_MAX_CHARS)
    .optional()
    .describe('search_console only: RE2 the page URL must match.'),
  query_regex: z
    .string()
    .min(1)
    .max(REGEX_MAX_CHARS)
    .optional()
    .describe('search_console only: RE2 the query must match.'),
  exclude_query_regex: z
    .string()
    .min(1)
    .max(REGEX_MAX_CHARS)
    .optional()
    .describe(
      'search_console only: RE2 for queries to leave out, such as the brand.',
    ),
  sort: z
    .enum(SORTS)
    .optional()
    .describe(
      'search_console only. Row order: clicks (default; date order when grouped by date), impressions, ctr (highest first), ctr_low (lowest first; pair with min_impressions), position (best first), or clicks_gain, clicks_loss, impressions_gain, impressions_loss against the previous period.',
    ),
  brand: z
    .enum(BRAND_CLASSES)
    .optional()
    .describe(
      "search_console only: Google's own brand split, branded or non_branded. Google classifies only top-level properties with enough searches, from 2026-02-21, and not with query, query_regex or exclude_query_regex.",
    ),
  country: z
    .array(z.string().regex(/^[A-Za-z]{3}$/))
    .min(1)
    .max(50)
    .optional()
    .describe(
      'search_console only: three-letter country codes, such as fra, bel and che, for rows from any of them.',
    ),
  device: z
    .array(z.enum(DEVICES))
    .min(1)
    .max(3)
    .optional()
    .describe('search_console only: desktop, mobile or tablet, one or more.'),
  min_impressions: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'search_console only: leave out rows with fewer impressions in the current period, so ctr and position sorts skip rows seen once or twice.',
    ),
}

export type RowTextFilters = {
  page?: string
  query?: string
  pageRegex?: string
  queryRegex?: string
  excludeQueryRegex?: string
}

// The page and query text filters shared by the CLI and the MCP tool.
export function rowTextFilters(input: RowTextFilters): RowFilter[] {
  const filters: [RowFilter['dimension'], RowFilter['operator'], string?][] = [
    ['page', 'contains', input.page],
    ['query', 'contains', input.query],
    ['page', 'includingRegex', input.pageRegex],
    ['query', 'includingRegex', input.queryRegex],
    ['query', 'excludingRegex', input.excludeQueryRegex],
  ]
  return filters.flatMap(([dimension, operator, expression]) => {
    if (!expression) return []
    if (operator !== 'contains') checkRegex(expression)
    return [{ dimension, operator, expression }]
  })
}

// Search Console answers an expression it can't read with no rows, which
// looks like a real zero, so reject what RE2 lacks before asking.
// The seo_data arguments that rebuild these filters: rowTextFilters in
// reverse.
const FILTER_ARGS: Record<string, string> = {
  'page contains': 'page',
  'query contains': 'query',
  'page includingRegex': 'page_regex',
  'query includingRegex': 'query_regex',
  'query excludingRegex': 'exclude_query_regex',
}

function filterArgs(filters: RowFilter[]): Record<string, string> {
  const args: Record<string, string> = {}
  for (const filter of filters) {
    const name = FILTER_ARGS[`${filter.dimension} ${filter.operator}`]
    if (name) args[name] = filter.expression
  }
  return args
}

function checkRegex(expression: string) {
  if (expression.length > REGEX_MAX_CHARS) {
    throw new SeoError(
      'INVALID_INPUT',
      `Search Console takes regular expressions of at most ${REGEX_MAX_CHARS} characters.`,
    )
  }
  if (/\(\?<?[=!]|\\[1-9]/.test(expression)) {
    throw new SeoError(
      'INVALID_INPUT',
      `Search Console uses RE2, which has no lookarounds such as (?=...) or (?!...) and no backreferences such as \\1. Use an exclude filter instead of a negative lookahead: ${expression}`,
    )
  }
}

export type RowsInput = DateInput & {
  site: string
  dimensions?: Dimension[]
  filters?: RowFilter[]
  searchType?: SearchType
  generativeAi?: boolean
  detail?: Detail
  offset?: number
  sort?: Sort
  minImpressions?: number
  brand?: BrandClass
  countries?: string[]
  devices?: Device[]
}

// Most Search Console rows read per period.
const ROWS = 25_000

// Google classifies brand searches only for top-level properties, so a
// property for one folder, such as https://example.com/blog/, gets none. A
// platform profile is a property of its own, not a folder.
export function isFolderProperty(site: string): boolean {
  if (site.startsWith('sc-domain:') || isPlatformProperty(site)) return false
  try {
    return new URL(site).pathname.replace(/\/+$/, '') !== ''
  } catch {
    return false
  }
}

// What a brand split needs to be read right, beside the rows.
export const BRAND_SPLIT_NOTE = `Google classifies brand searches only for top-level properties with enough searches, and only from ${BRAND_DATA_FROM}. A property it does not classify gets no rows, which means unclassified, not zero brand searches.`

// Search Console rows for any dimensions and filters, each beside the same
// rows from the previous period.
export async function runRows(
  input: RowsInput,
  deps: CommandDeps,
): Promise<CommandResult> {
  const searchType = input.searchType ?? 'web'
  const ai = input.generativeAi === true
  const surface = ai ? aiFeatureName(searchType) : SEARCH_TYPE_NAMES[searchType]
  // Discover, Google News and generative AI rows have no queries and no
  // position.
  const noQueries = NO_QUERIES.has(searchType) || ai
  const dimensions = input.dimensions?.length
    ? input.dimensions
    : [noQueries ? 'page' : 'query']
  const filters = input.filters ?? []
  const hourAt = dimensions.indexOf('hour')
  // Google answers hour with date with no rows and refuses it with search
  // appearance.
  if (
    hourAt >= 0 &&
    dimensions.some((d) => d === 'date' || d === 'searchAppearance')
  ) {
    throw new SeoError(
      'INVALID_INPUT',
      'Google does not split hours by date or search appearance. Each hour already carries its date, so leave out the other dimension.',
    )
  }
  const brandSplit =
    input.brand !== undefined || dimensions.includes('brandedClassification')
  if (ai) {
    if (!AI_SEARCH_TYPES.has(searchType)) {
      throw new SeoError(
        'INVALID_INPUT',
        `Google has generative AI data only for search_type web, multimodal and discover, not ${searchType}.`,
      )
    }
    const allowed = aiDimensions(searchType)
    const other = dimensions.find((d) => !allowed.has(d))
    if (other || brandSplit || filters.some((f) => !allowed.has(f.dimension))) {
      throw new SeoError(
        'INVALID_INPUT',
        `Google's generative AI data for ${SEARCH_TYPE_NAMES[searchType]} splits only by ${[...allowed].join(', ')}: no queries, search appearance or brand split. Leave out ${other ?? 'the query filters and brand'}.`,
      )
    }
    if (searchType === 'discover' && input.devices?.length) {
      throw new SeoError(
        'INVALID_INPUT',
        "Google's generative AI data for Discover has no device split.",
      )
    }
  }
  // A query cut of Discover can only come back empty, which would look like
  // a real zero.
  if (
    NO_QUERIES.has(searchType) &&
    (dimensions.includes('query') ||
      brandSplit ||
      filters.some((filter) => filter.dimension === 'query'))
  ) {
    throw new SeoError(
      'INVALID_INPUT',
      `${surface} has no queries in Search Console, only pages. Ask for dimensions page, date, country, device or searchAppearance, without query filters or a brand split.`,
    )
  }
  if (brandSplit && filters.some((filter) => filter.dimension === 'query')) {
    throw new SeoError(
      'INVALID_INPUT',
      'Google does not split brand searches in a request that also filters queries. Leave out query, query_regex and exclude_query_regex, or drop brand and leave out the brand names with exclude_query_regex.',
    )
  }
  if (brandSplit && isFolderProperty(input.site)) {
    throw new SeoError(
      'INVALID_INPUT',
      `Google classifies brand searches only for top-level properties, not a folder such as ${input.site}. Leave out the brand names with exclude_query_regex instead, or ask for the top-level property.`,
    )
  }
  const lists = [
    ...(input.countries?.length
      ? [
          {
            dimension: 'country' as const,
            expressions: [
              ...new Set(input.countries.map((code) => code.toUpperCase())),
            ],
          },
        ]
      : []),
    ...(input.devices?.length
      ? [
          {
            dimension: 'device' as const,
            expressions: [
              ...new Set(input.devices.map((device) => device.toUpperCase())),
            ],
          },
        ]
      : []),
  ]
  const allFilters: RowFilter[] = [
    ...filters,
    ...(input.brand
      ? [
          {
            dimension: 'brandedClassification' as const,
            operator: 'equals' as const,
            expression: input.brand.toUpperCase(),
          },
        ]
      : []),
  ]
  if (noQueries && input.sort === 'position') {
    throw new SeoError(
      'INVALID_INPUT',
      `${surface} has no positions in Search Console. Sort by clicks, impressions, ctr or a gain or loss instead.`,
    )
  }
  // Hours compare with the same hours a week earlier.
  const hourly = hourAt >= 0 ? hourlyWindow(input, deps.now?.()) : null
  const range = hourly?.range ?? dateWindow(input, 28)
  const previous = hourly?.previous ?? earlierRange(range)
  // Search Console keeps 16 months, so days before keptFrom are missing,
  // not zero. An earlier period wholly before it is not read.
  const keptFrom =
    hourly?.keptFrom ??
    shiftIsoDate(latestFinalGscDate(deps.now?.()), 1 - KEPT_DAYS)
  const beforeGone = previous.endDate < keptFrom
  const query: Omit<SearchAnalyticsRequest, 'startDate' | 'endDate'> = {
    dimensions,
    type: SEARCH_TYPES[searchType],
    ...(ai ? { scope: 'generativeAi' as const } : {}),
    ...(hourly ? { dataState: 'hourly_all' as const } : {}),
    maxRows: ROWS,
    ...(allFilters.length || lists.length
      ? {
          dimensionFilterGroups: [
            {
              groupType: 'and' as const,
              filters: allFilters,
              ...(lists.length ? { filterLists: lists } : {}),
            },
          ],
        }
      : {}),
  }
  const [current, before] = await Promise.all([
    deps.searchAnalytics(input.site, { ...query, ...range }),
    beforeGone
      ? null
      : deps.searchAnalytics(input.site, { ...query, ...previous }),
  ])
  const pageAt = dimensions.indexOf('page')
  // Page URLs with #fragments are one page; their rows merge.
  const merge = (all: typeof current.rows) => {
    const rows = hourly ? clockHours(all, hourAt) : all
    return pageAt < 0
      ? rows
      : collapseFragmentPageRows(rows, { pageKeyIndex: pageAt }).rows
  }
  const now = merge(current.rows)
  const then = merge(before?.rows ?? [])
  // A row missing from a period is a zero only when that period's read
  // was whole: no row limit hit and no days before keptFrom. Otherwise its
  // values are unknown, so null.
  const nowCapped = current.rowsFetched >= ROWS
  const thenCapped = (before?.rowsFetched ?? 0) >= ROWS
  const nowPartial = range.startDate < keptFrom
  const thenPartial = previous.startDate < keptFrom
  // Google answers a brand split it does not make, and Discover, Google News
  // and generative AI data it does not report, with no rows at all. That is
  // unknown, not zero.
  const mayBeUnreported = brandSplit || noQueries
  const nowUnreported = mayBeUnreported && now.length === 0
  const thenUnreported = mayBeUnreported && then.length === 0
  const hourOf = (keys: string[]) => keys[hourAt] ?? ''
  const unfinishedFrom = hourly
    ? firstUnfinishedHour(
        current,
        now.map((row) => hourOf(row.keys)),
        range,
        deps.now?.(),
      )
    : null
  const unfinished = (keys: string[]) =>
    unfinishedFrom !== null && hourOf(keys) >= unfinishedFrom
  // Google drops the oldest hours through the day, so a missing hour on the
  // first day it keeps is unknown too.
  const dropped = (hour: string) => hour.slice(0, 10) <= keptFrom
  const name = (keys: string[]) => keys.join('\u0000')
  // Dates never match across periods, so a date row pairs with the date the
  // same number of days into the earlier period.
  const dateAt = dimensions.indexOf('date')
  const keyOf = (keys: string[], start: string) =>
    name(
      keys.map((key, index) =>
        index === dateAt
          ? String(
              Math.round((Date.parse(key) - Date.parse(start)) / 86_400_000),
            )
          : index === hourAt && start === range.startDate
            ? weekBefore(key)
            : key,
      ),
    )
  const earlier = new Map(
    then.map((row) => [keyOf(row.keys, previous.startDate), row]),
  )
  const seen = new Set<string>()
  // Discover and Google News report no position, so the column is left out.
  const at = (position: number | null) => (noQueries ? {} : { position })
  const before_ = (position: number | null) =>
    noQueries ? {} : { previous_position: position }
  // The earlier day a date row pairs with.
  const pairedDate = (date: string) =>
    shiftIsoDate(
      previous.startDate,
      Math.round((Date.parse(date) - Date.parse(range.startDate)) / 86_400_000),
    )
  const rows: Row[] = now.map((row) => {
    const key = keyOf(row.keys, range.startDate)
    seen.add(key)
    const old = earlier.get(key)
    // A date row's earlier value rests on its paired day alone.
    const unknown =
      !old &&
      (thenCapped ||
        thenUnreported ||
        (dateAt >= 0
          ? pairedDate(row.keys[dateAt] ?? '') < keptFrom
          : hourly
            ? dropped(weekBefore(hourOf(row.keys)))
            : thenPartial))
    // An hour still being counted is not compared with a finished one.
    const open = unfinished(row.keys)
    const was = (value: number | undefined) => (unknown ? null : (value ?? 0))
    const clicksBefore = was(old?.clicks)
    const impressionsBefore = was(old?.impressions)
    return {
      ...Object.fromEntries(dimensions.map((d, i) => [d, row.keys[i]])),
      ...(hourly ? { counted: open ? 'unfinished' : 'finished' } : {}),
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr,
      ...at(row.position),
      ...(dateAt >= 0 ? { previous_date: old?.keys[dateAt] ?? null } : {}),
      previous_clicks: clicksBefore,
      clicks_change:
        clicksBefore === null || open ? null : row.clicks - clicksBefore,
      previous_impressions: impressionsBefore,
      impressions_change:
        impressionsBefore === null || open
          ? null
          : row.impressions - impressionsBefore,
      ...before_(old?.position ?? null),
    }
  })
  // Rare queries come and go by the hour, so one missing from an hour says
  // nothing and is left out.
  if (dateAt < 0 && !(hourly && dimensions.includes('query'))) {
    for (const old of then) {
      if (seen.has(keyOf(old.keys, previous.startDate))) continue
      const keys = hourly
        ? old.keys.map((key, i) => (i === hourAt ? weekAfter(key) : key))
        : old.keys
      if (unfinished(keys)) continue
      const unknown =
        nowCapped ||
        nowPartial ||
        nowUnreported ||
        (hourly !== null && dropped(hourOf(keys)))
      rows.push({
        ...Object.fromEntries(dimensions.map((d, i) => [d, keys[i]])),
        ...(hourly ? { counted: 'finished' } : {}),
        clicks: unknown ? null : 0,
        impressions: unknown ? null : 0,
        ctr: unknown ? null : 0,
        ...at(null),
        previous_clicks: old.clicks,
        clicks_change: unknown ? null : -old.clicks,
        previous_impressions: old.impressions,
        impressions_change: unknown ? null : -old.impressions,
        ...before_(old.position),
      })
    }
  }
  const minImpressions = input.minImpressions
  const kept = minImpressions
    ? rows.filter((row) => Number(row.impressions ?? 0) >= minImpressions)
    : rows
  // The asked order, then most clicks, then most impressions, so surfaces
  // with few clicks such as image search still sort by size; keys break
  // the last ties. Grouped by date with no order asked, rows stay in date
  // order.
  const sort = input.sort
  const keysOf = (row: Row) => dimensions.map((d) => String(row[d])).join(' ')
  kept.sort((a, b) =>
    dateAt >= 0 && !sort
      ? String(a.date).localeCompare(String(b.date))
      : (hourly && !sort ? String(b.hour).localeCompare(String(a.hour)) : 0) ||
        (sort ? SORT_VALUE[sort](b) - SORT_VALUE[sort](a) : 0) ||
        Number(b.clicks ?? 0) - Number(a.clicks ?? 0) ||
        Number(b.impressions ?? 0) - Number(a.impressions ?? 0) ||
        keysOf(a).localeCompare(keysOf(b)),
  )
  const notes: string[] = []
  if (minImpressions) {
    notes.push(
      `${rows.length - kept.length} of ${rows.length} rows had fewer than ${minImpressions} impressions and are left out.`,
    )
  }
  // Spam-looking queries keep their numbers and get a label, so totals stay
  // Search Console's own.
  const queryAt = dimensions.indexOf('query')
  if (queryAt >= 0) {
    const flagged = rows.filter((row) => spamHint(String(row.query ?? '')))
    if (flagged.length) {
      for (const row of rows) row.spam_hint = spamHint(String(row.query ?? ''))
      const impressions = flagged.reduce(
        (sum, row) => sum + Number(row.impressions ?? 0),
        0,
      )
      notes.push(
        `${flagged.length} of ${rows.length} queries look like spam or tool noise (spam_hint, a heuristic over the query text: host names on spam-heavy TLDs, rank tracker test queries, pasted exports), with ${impressions} impressions. They stay in the rows and the totals; Google may or may not count them as real searches.`,
      )
    }
  }
  // Rows split only by date, device, country or appearance add up to the
  // property totals; query and page rows do not.
  if (
    !dimensions.includes('query') &&
    !dimensions.includes('page') &&
    !(nowUnreported && thenUnreported)
  ) {
    // Hours count only once finished, and only beside the same hour a week
    // earlier.
    const paired = hourly
      ? rows.filter(
          (row) =>
            row.counted === 'finished' &&
            row.clicks !== null &&
            row.previous_clicks !== null,
        )
      : rows
    const sum = (key: string) =>
      paired.reduce((total, row) => total + Number(row[key] ?? 0), 0)
    const whole = (key: string) => paired.every((row) => row[key] !== null)
    const hours = new Set(paired.map((row) => row.hour)).size
    notes.push(
      hourly
        ? hours
          ? `Totals for the ${hours} finished hours Google also has a week earlier: clicks ${sum('clicks')}, impressions ${sum('impressions')}; a week earlier clicks ${sum('previous_clicks')}, impressions ${sum('previous_impressions')}.`
          : 'No totals: Google has no finished hour here with the same hour a week earlier.'
        : `Totals: ${nowUnreported ? 'none for these dates, since Google returned no rows for them' : `clicks ${sum('clicks')}, impressions ${sum('impressions')}`}; ${whole('previous_clicks') ? `previous period clicks ${sum('previous_clicks')}, impressions ${sum('previous_impressions')}` : thenUnreported ? 'no previous period total, since Google returned no rows for it' : 'no previous period total, since some of its days are missing'}.`,
    )
  }
  const kept16 = `Search Console keeps only 16 months, from ${keptFrom}`
  if (hourly) {
    notes.push(
      `${HOURLY_NOTE}${hourly.cut ? ` These rows start at ${keptFrom}.` : ''} Each hour is beside the same hour a week earlier; it is empty, not zero, when Google no longer keeps that hour. ${rows.some((row) => row.counted === 'unfinished') ? `Google is still counting from ${unfinishedFrom?.replace('T', ' ')}, so those hours are unfinished: low numbers there are not a drop, and they show no change.` : now.length ? 'Every hour here is finished.' : 'Google returned no hours for these dates, which is not a measured zero: the newest hours arrive a few hours late.'}`,
    )
  } else {
    notes.push(
      beforeGone
        ? `No comparison: the previous period, ${previous.startDate} to ${previous.endDate}, is before ${keptFrom}. ${kept16}, so previous values and changes are empty, not zero.`
        : `Compared with ${previous.startDate} to ${previous.endDate}${thenPartial ? `. ${kept16}, so the previous numbers cover only ${keptFrom} to ${previous.endDate}; ${dateAt >= 0 ? 'days paired with earlier dates' : 'rows missing from those days'} have empty previous values and changes, not zero` : ''}${thenCapped ? '. The earlier period hit the row limit, so rows missing from it have empty previous values and changes, not zero' : ''}. ${nowUnreported ? 'Google returned no rows for the current period, so its values are empty, not zero.' : `${noQueries ? '0 clicks and 0 impressions' : '0 clicks with no position'} means the row had no impressions in the current period.`}`,
    )
  }
  if (nowPartial) {
    notes.push(
      `${kept16}, so this period's numbers cover only ${keptFrom} to ${range.endDate}.${dateAt < 0 ? ' Rows seen only in the previous period have empty current values, not zero.' : ''}`,
    )
  }
  const surfaceNote = SURFACE_NOTES[searchType]
  if (surfaceNote) notes.push(surfaceNote)
  if (brandSplit) {
    notes.push(
      previous.startDate < BRAND_DATA_FROM
        ? `${BRAND_SPLIT_NOTE} These dates reach back before ${BRAND_DATA_FROM}, so those days are missing, not zero.`
        : BRAND_SPLIT_NOTE,
    )
  }
  if (ai) {
    notes.push(aiDataNote(searchType))
    if (previous.startDate < AI_DATA_FROM) {
      notes.push(
        `These dates reach back before ${AI_DATA_FROM}, when Google's generative AI data starts, so those days are missing, not zero.`,
      )
    }
  }
  // Seen live: a Discover total of 1 impression with no page rows.
  if (NO_QUERIES.has(searchType)) {
    notes.push(
      `Search Console can count ${surface} impressions in the site total and leave them out of these rows, so few or no rows is not proof of none. The report overview gives the total.${searchType === 'discover' ? ` ${DISCOVER_MINIMUM}` : ''}`,
    )
  }
  if (pageAt >= 0) {
    notes.push('Page URLs with #fragments are merged into their page.')
  }
  if (current.rowsFetched >= ROWS) {
    notes.push(
      `Search Console has more than ${ROWS} rows; add a filter to narrow it.${sort && sort !== 'clicks' ? ` It returns rows by clicks, so the rows left out are those with the fewest clicks, often ones with impressions but no clicks; this ${sort} order covers only the ${ROWS} rows read, not the whole site.` : ''}${dateAt < 0 ? ' Rows seen only in the previous period have empty current values, not zero.' : ''}`,
    )
  }
  if (!noQueries) {
    notes.push(
      'Search Console hides some rare queries for privacy, so query rows do not add up to the site totals.',
    )
  }
  const guide = ai ? null : SURFACE_GUIDES[searchType]
  if (guide && rows.length) notes.push(`How to use these rows: ${guide}`)
  const detail = input.detail ?? 'summary'
  return {
    text: `${rowsText({
      title: `Search Console ${input.site}, ${range.startDate} to ${range.endDate}, ${surface}, by ${dimensions.join(' and ')}${sort ? `, sorted by ${sort}` : ''}.`,
      rows: kept,
      offset: input.offset ?? 0,
      limit: PAGE_SIZE,
      detail,
      notes,
      origin: originOf(input.site),
      // The next page keeps this call's filters and dates, so it continues
      // the same list instead of starting an unfiltered one.
      more: (offset) =>
        deps.call('data', {
          site: input.site,
          dimensions: dimensions.join(','),
          ...(searchType === 'web' ? {} : { search_type: searchType }),
          ...(ai ? { generative_ai: true } : {}),
          ...filterArgs(filters),
          brand: input.brand,
          country: input.countries?.join(','),
          device: input.devices?.join(','),
          sort,
          min_impressions: minImpressions,
          start_date: range.startDate,
          end_date: range.endDate,
          detail: 'rows',
          offset,
        }),
    })}\n\n${FACTS_ONLY}`,
    data: {
      range,
      comparisonRange: previous,
      // The first day Search Console still keeps, when these dates reach
      // back before it.
      ...(nowPartial || thenPartial ? { keptFrom } : {}),
      ...(unfinishedFrom ? { unfinishedFrom } : {}),
      searchType,
      ...(ai ? { generativeAi: true } : {}),
      ...(input.brand ? { brand: input.brand } : {}),
      ...(input.countries?.length ? { countries: input.countries } : {}),
      ...(input.devices?.length ? { devices: input.devices } : {}),
      total: kept.length,
      offset: input.offset ?? 0,
      rows: kept.slice(input.offset ?? 0, (input.offset ?? 0) + PAGE_SIZE),
    },
  }
}
