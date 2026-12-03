import { z } from 'zod'
import { brandTerms, isBrandQuery } from '../brand.js'
import { bareDomain } from './domain-rating.js'
import { dataForSeoMarket } from './research-location.js'
import {
  dataForSeoKeys,
  dataForSeoTask,
  type ResearchProvider,
  type SiteTotal,
} from './research-providers.js'
import { rowsText } from './rows.js'
import { CommandError, type CommandResult } from './types.js'

// ranked_keywords with ai_overview: the searches whose Google AI Overview
// cites the target, from DataForSEO's ai_overview_reference rows, instead
// of the target's organic rankings. Same endpoint, same price.

// ranked_keywords with history: months of DataForSEO's monthly record.
export const HISTORY_MONTHS = 24

// ranked_keywords from DataForSEO: which kind of result each row is, the
// order to read rows in, and filters that DataForSEO applies before it
// returns rows, so every row paid for fits them. Its totals follow the
// filters too.
export const RANKED_RESULTS = [
  'organic',
  'featured_snippet',
  'local_pack',
  'ai_overview',
] as const
export type RankedResult = (typeof RANKED_RESULTS)[number]
export const RANKED_SORTS = ['traffic', 'volume', 'position'] as const
export type RankedSort = (typeof RANKED_SORTS)[number]
export type RankedOptions = {
  result: RankedResult
  sort?: RankedSort
  maxPosition?: number
  minVolume?: number
  // Brand terms to leave out.
  without?: string[]
}

export const RANKED_INPUTS = {
  result: z
    .enum(RANKED_RESULTS)
    .optional()
    .describe(
      'ranked_keywords only, DataForSEO: the rows to read, organic (default), featured_snippet, local_pack or ai_overview (the same as ai_overview true). Same price.',
    ),
  sort: z
    .enum(RANKED_SORTS)
    .optional()
    .describe(
      'ranked_keywords only, DataForSEO: traffic (default), volume or position, the order DataForSEO picks the rows in.',
    ),
  max_position: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe(
      'ranked_keywords only, DataForSEO, organic rows: only searches where the target ranks at this position or better, such as 10 for page one.',
    ),
  min_volume: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'ranked_keywords only, DataForSEO: only searches with at least this monthly search volume.',
    ),
  non_brand: z
    .boolean()
    .optional()
    .describe(
      "ranked_keywords only, DataForSEO: leave out searches that contain the target's brand, so every row read is a non-brand search and the totals are non-brand totals. The brand is brand, else the brand names in the target's business context, else its domain name. Without it, every ranked_keywords row has brand true or false.",
    ),
  ai_overview: z
    .boolean()
    .optional()
    .describe(
      'ranked_keywords only, DataForSEO: the searches whose Google AI Overview cites the target, with the cited page and passage, instead of organic rankings.',
    ),
  history: z
    .boolean()
    .optional()
    .describe(
      `DataForSEO, for each of the last ${HISTORY_MONTHS} months instead of today's rows. ranked_keywords: the target's estimated organic traffic and ranking searches, about $0.14. backlinks: a domain's referring domains and backlinks, with those gained and lost, about $0.025.`,
    ),
}

type RankedChoice = {
  action: string
  ai_overview?: boolean
  history?: boolean
  result?: RankedResult
  sort?: RankedSort
  max_position?: number
  min_volume?: number
  non_brand?: boolean
}

// The result type asked for: ai_overview true is the same as result
// ai_overview.
export const rankedResult = (input: RankedChoice): RankedResult =>
  input.ai_overview ? 'ai_overview' : (input.result ?? 'organic')

export function checkAiOverview(input: RankedChoice, provider: string): void {
  const picked = (
    ['result', 'sort', 'max_position', 'min_volume', 'non_brand'] as const
  ).filter((name) => input[name] !== undefined && input[name] !== false)
  if (input.result && !RANKED_RESULTS.includes(input.result)) {
    throw new CommandError(
      'INVALID_INPUT',
      `result is ${RANKED_RESULTS.join(', ')}, not "${input.result}".`,
    )
  }
  if (input.sort && !RANKED_SORTS.includes(input.sort)) {
    throw new CommandError(
      'INVALID_INPUT',
      `sort is ${RANKED_SORTS.join(', ')}, not "${input.sort}".`,
    )
  }
  if (picked.length) {
    if (input.action !== 'ranked_keywords' || input.history) {
      throw new CommandError(
        'INVALID_INPUT',
        `${picked.join(', ')} ${picked.length === 1 ? 'works' : 'work'} with ranked_keywords only, not with history.`,
      )
    }
    if (provider !== 'dataforseo') {
      throw new CommandError(
        'INVALID_INPUT',
        `${picked.join(', ')} ${picked.length === 1 ? 'uses' : 'use'} dataforseo.`,
      )
    }
    if (input.ai_overview && input.result && input.result !== 'ai_overview') {
      throw new CommandError(
        'INVALID_INPUT',
        `ai_overview true and result ${input.result} ask for different rows.`,
      )
    }
    if (input.max_position && rankedResult(input) !== 'organic') {
      throw new CommandError(
        'INVALID_INPUT',
        'max_position works with organic rows only.',
      )
    }
  }
  if (input.history && input.ai_overview) {
    throw new CommandError(
      'INVALID_INPUT',
      'history and ai_overview are separate calls.',
    )
  }
  if (input.history && input.action !== 'ranked_keywords') {
    throw new CommandError(
      'INVALID_INPUT',
      'history works with ranked_keywords only.',
    )
  }
  if (!input.ai_overview) return
  if (input.action !== 'ranked_keywords') {
    throw new CommandError(
      'INVALID_INPUT',
      'ai_overview works with ranked_keywords only.',
    )
  }
  if (provider !== 'dataforseo') {
    throw new CommandError('INVALID_INPUT', 'ai_overview uses dataforseo.')
  }
}

// DataForSEO's fields for each citation row.
export const AI_OVERVIEW_FIELDS = {
  keyword: 'keyword_data.keyword',
  // The target's place among the AI Overview's sources.
  source_position: 'ranked_serp_element.serp_item.rank_absolute',
  url: 'ranked_serp_element.serp_item.url',
  title: 'ranked_serp_element.serp_item.title',
  // The passage Google shows beside the source, cut short.
  text: 'ranked_serp_element.serp_item.text',
  search_volume: 'keyword_data.keyword_info.search_volume',
  etv: 'ranked_serp_element.serp_item.etv',
  keyword_difficulty: 'keyword_data.keyword_properties.keyword_difficulty',
  main_intent: 'keyword_data.search_intent_info.main_intent',
}

// DataForSEO's fields for each organic ranking row.
export const RANKED_FIELDS = {
  keyword: 'keyword_data.keyword',
  // Organic links only; rank_absolute also counts AI Overviews, People
  // Also Ask, videos and other blocks above the link.
  position: 'ranked_serp_element.serp_item.rank_group',
  rank_absolute: 'ranked_serp_element.serp_item.rank_absolute',
  type: 'ranked_serp_element.serp_item.type',
  url: 'ranked_serp_element.serp_item.url',
  search_volume: 'keyword_data.keyword_info.search_volume',
  etv: 'ranked_serp_element.serp_item.etv',
  keyword_difficulty: 'keyword_data.keyword_properties.keyword_difficulty',
  main_intent: 'keyword_data.search_intent_info.main_intent',
}

// What position means in serp and ranked_keywords rows, or what a citation
// row is with ai_overview.
export function positionNote(
  provider: string,
  result: RankedResult = 'organic',
): string {
  if (result === 'featured_snippet') {
    return "Each row is a search where the target holds Google's featured snippet, from DataForSEO's last record of that results page; etv is DataForSEO's traffic estimate, not measured clicks."
  }
  if (result === 'local_pack') {
    return "Each row is a search where the target is in Google's local pack, the map results; position is its place in the pack, and url is the page the listing links to."
  }
  if (result === 'ai_overview') {
    return "Each row is a search whose Google AI Overview cites the target, from DataForSEO's last record of that results page. source_position is the target's place among the Overview's sources; text is the passage Google shows beside it, cut short; etv is DataForSEO's traffic estimate for the citation, not measured clicks."
  }
  if (provider !== 'dataforseo' && provider !== 'ahrefs') {
    return `position is the organic position the ${provider} package reports (its rankGroup); rank_absolute is its rank among every block on the page, and type is featured_snippet for a featured snippet, which has no organic position.`
  }
  return provider === 'dataforseo'
    ? 'position is the organic position: the nth organic link (DataForSEO rank_group). rank_absolute counts every block on the page from the top, AI Overviews, People Also Ask, videos and images included, so it is higher. A featured snippet has type featured_snippet and no organic position.'
    : "position is the organic position: the nth row Ahrefs marks organic. ahrefs_position is Ahrefs' own position field, and type lists what each row is."
}

// The site's organic traffic by month, newest first, from DataForSEO's
// historical rank overview, with each month's change.
export async function runHistory(
  input: { target: string; country: string; provider?: string },
  headers: Headers,
): Promise<CommandResult> {
  if (input.provider && input.provider !== 'dataforseo') {
    throw new CommandError('INVALID_INPUT', 'history uses dataforseo.')
  }
  const target = input.target
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
  if (!target?.includes('.')) {
    throw new CommandError('INVALID_INPUT', 'history needs a domain.')
  }
  const now = new Date()
  const from = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - HISTORY_MONTHS + 1, 1),
  )
  const keys = dataForSeoKeys(headers)
  const done = await dataForSeoTask(
    keys,
    'v3/dataforseo_labs/google/historical_rank_overview/live',
    {
      target,
      ...(await dataForSeoMarket(keys, input.country, null)),
      date_from: from.toISOString().slice(0, 10),
    },
  )
  const items = (done.result?.items as Record<string, unknown>[]) ?? []
  const months = items
    .map((item) => {
      const o = ((item.metrics as Record<string, unknown>)?.organic ??
        {}) as Record<string, number | null>
      const p = ((item.metrics as Record<string, unknown>)?.paid ??
        {}) as Record<string, number | null>
      return {
        month: `${item.year}-${String(item.month).padStart(2, '0')}`,
        etv: Math.round(o.etv ?? 0),
        keywords: o.count ?? 0,
        top_3: (o.pos_1 ?? 0) + (o.pos_2_3 ?? 0),
        new: o.is_new ?? 0,
        lost: o.is_lost ?? 0,
        paid_etv: Math.round(p?.etv ?? 0),
      }
    })
    .sort((a, b) => b.month.localeCompare(a.month))
  const rows = months.map((row, index) => {
    const before = months[index + 1]?.etv
    return {
      ...row,
      change_pct: before
        ? Math.round(((row.etv - before) / before) * 100)
        : null,
    }
  })
  const peak = [...rows].sort(
    (a, b) => b.etv - a.etv || a.month.localeCompare(b.month),
  )[0]
  const cost = Math.round(done.cost * 10_000) / 10_000
  const notes = [
    `DataForSEO etv by month: each month's ranking searches times their volume and DataForSEO's click-through rate, for ${input.country}. An estimate of the trend, not measured visits. keywords is how many searches ranked that month; new and lost are searches that started or stopped ranking.`,
    ...(peak && rows[0]
      ? [
          `Peak: ${peak.month} at ${peak.etv.toLocaleString('en-US')}. Latest: ${rows[0].month} at ${rows[0].etv.toLocaleString('en-US')}. A change that lines up with a date is timing, not cause, until the pages that moved show why.`,
        ]
      : []),
    `DataForSEO cost: $${cost}.`,
  ]
  return {
    text: rowsText({
      title: `dataforseo ranked_keywords history for ${target}, ${input.country}, ${rows.length} months.`,
      rows,
      offset: 0,
      limit: rows.length,
      detail: 'rows',
      notes,
    }),
    data: {
      provider: 'dataforseo',
      action: 'ranked_keywords',
      history: true,
      target,
      country: input.country,
      costUsd: cost,
      total: rows.length,
      rows,
    },
  }
}

// ranked_keywords rows grouped by section: the subdomain, or the first
// folder of the path, with how many pages, searches and how much estimated
// traffic each holds among the rows read, most traffic first.
export function sections(
  rows: Record<string, unknown>[],
  target: string,
): {
  section: string
  pages: number
  keywords: number
  etv: number
  example: string
}[] {
  const host = target.replace(/^www\./, '').split('/')[0] ?? ''
  const groups = new Map<
    string,
    {
      pages: Set<string>
      keywords: number
      etv: number
      best: [string, number]
    }
  >()
  for (const row of rows) {
    const url = String(row.url ?? '')
    const match = url.match(/^https?:\/\/(?:www\.)?([^/?#]+)(\/[^?#]*)?/)
    if (!match) continue
    // A folder when the path goes deeper than its first part; pages that
    // sit straight under the root share one group.
    const parts = (match[2] ?? '/').split('/').filter(Boolean)
    const section =
      match[1] !== host
        ? (match[1] ?? '')
        : !parts.length
          ? 'home page'
          : parts.length > 1
            ? `/${parts[0]}/`
            : 'pages at the root'
    const etv = Number(row.etv ?? 0)
    const group = groups.get(section) ?? {
      pages: new Set<string>(),
      keywords: 0,
      etv: 0,
      best: ['', -1] as [string, number],
    }
    group.pages.add(url)
    group.keywords += 1
    group.etv += etv
    if (etv > group.best[1]) group.best = [url, etv]
    groups.set(section, group)
  }
  return [...groups.entries()]
    .map(([section, g]) => ({
      section,
      pages: g.pages.size,
      keywords: g.keywords,
      etv: Math.round(g.etv),
      example: g.best[0],
    }))
    .sort((a, b) => b.etv - a.etv || a.section.localeCompare(b.section))
}

// How each provider estimates organic traffic, so totals from two providers
// are never read as the same measure.
export const TRAFFIC_MODEL: Record<ResearchProvider, string> = {
  dataforseo:
    "DataForSEO etv (estimated traffic volume): each keyword's monthly search volume times DataForSEO's click-through rate for the ranking position, summed over the keywords in DataForSEO's database for this country",
  ahrefs:
    "Ahrefs organic traffic (sum_traffic, org_traffic): Ahrefs' estimate of monthly organic visits from its own keyword database, volumes and click-through model, for this country",
}

const PROVIDERS_DIFFER =
  'Providers track different keywords and use different click models, so their traffic for the same site or page can differ tenfold or more. Compare a site with itself in one provider, not across providers.'

// The provider's traffic total for the whole target, named in its own
// metric and model, beside the rows.
export function siteTotalNote(
  provider: ResearchProvider,
  total: SiteTotal,
  shown: number,
  // ranked_keywords with a result type or filters: the total covers only
  // the searches that fit them.
  filtered = false,
): string {
  const keywords =
    total.keywords !== null
      ? ` from ${total.keywords.toLocaleString('en-US')} keywords`
      : ''
  return `Total for ${filtered ? 'the searches of the whole target that fit the result type and filters' : 'the whole target'}: ${total.metric} ${total.traffic.toLocaleString('en-US')} a month${keywords} (the rows below are ${shown.toLocaleString('en-US')} of them). Model: ${TRAFFIC_MODEL[provider]}. ${PROVIDERS_DIFFER}`
}

// DataForSEO's body for ranked_keywords: the result type, the order and
// the filters, joined with the folder filter when there is one. DataForSEO
// takes up to 8 filters, so at most 5 brand terms.
const BLOCKS: Record<RankedResult, string> = {
  organic: 'organic',
  featured_snippet: 'featured_snippet',
  local_pack: 'local_pack',
  ai_overview: 'ai_overview_reference',
}
const ORDER: Record<RankedSort, string> = {
  traffic: 'ranked_serp_element.serp_item.etv,desc',
  volume: 'keyword_data.keyword_info.search_volume,desc',
  position: 'ranked_serp_element.serp_item.rank_group,asc',
}
export const MAX_BRAND_FILTERS = 5

export function rankedBody(
  options: RankedOptions,
  prefix: string | null,
): Record<string, unknown> {
  const filters: unknown[][] = [
    ...(prefix
      ? [['ranked_serp_element.serp_item.relative_url', 'like', `${prefix}%`]]
      : []),
    ...(options.maxPosition
      ? [
          [
            'ranked_serp_element.serp_item.rank_group',
            '<=',
            options.maxPosition,
          ],
        ]
      : []),
    ...(options.minVolume
      ? [['keyword_data.keyword_info.search_volume', '>=', options.minVolume]]
      : []),
    ...(options.without ?? [])
      .slice(0, MAX_BRAND_FILTERS)
      .map((term) => ['keyword_data.keyword', 'not_like', `%${term}%`]),
  ]
  return {
    ...(options.result === 'organic'
      ? {}
      : { item_types: [BLOCKS[options.result]] }),
    order_by: [ORDER[options.sort ?? 'traffic']],
    ...(filters.length
      ? {
          filters:
            filters.length === 1
              ? filters[0]
              : filters.flatMap((filter, index) =>
                  index ? ['and', filter] : [filter],
                ),
        }
      : {}),
  }
}

// The block of DataForSEO's totals that matches the rows.
export const rankedBlock = (result: RankedResult) => BLOCKS[result]

// ranked_keywords' brand terms, result type and the options DataForSEO
// applies before it returns rows. ranked stays null without any, so the
// earlier cache key still reads back.
export function rankedRequest(
  input: RankedChoice & { target?: string },
  target: string,
  names: string[] | undefined,
) {
  const brand =
    input.action === 'ranked_keywords' && target
      ? brandTerms({ domains: [bareDomain(target)], names })
      : null
  const rankedAs = rankedResult(input)
  const typed = rankedAs !== 'organic' && rankedAs !== 'ai_overview'
  const without =
    input.non_brand && brand?.terms.length
      ? brand.terms.slice(0, MAX_BRAND_FILTERS)
      : null
  const ranked =
    typed || input.sort || input.max_position || input.min_volume || without
      ? {
          ...(typed ? { result: rankedAs } : {}),
          ...(input.sort ? { sort: input.sort } : {}),
          ...(input.max_position ? { maxPosition: input.max_position } : {}),
          ...(input.min_volume ? { minVolume: input.min_volume } : {}),
          ...(without ? { without } : {}),
        }
      : null
  return { brand, rankedAs, ranked }
}

// Each row marked brand true or false, when the action labels brand.
export function withBrand<T extends Record<string, unknown>>(
  rows: T[],
  brand: { terms: string[] } | null,
): T[] {
  return brand
    ? rows.map((row) => ({
        ...row,
        brand: isBrandQuery(String(row.keyword ?? ''), brand.terms),
      }))
    : rows
}

// What the brand column means for these ranked_keywords rows, and how much
// of the rows read is brand.
export function brandNote(
  brand: { terms: string[]; from: 'names' | 'domains' },
  rows: Record<string, unknown>[],
  ranked: {
    without?: string[]
    maxPosition?: number
    minVolume?: number
  } | null,
): string {
  const terms = brand.terms.map((term) => `"${term}"`).join(', ')
  const from =
    brand.from === 'names'
      ? 'the brand names given or in the business context'
      : 'the domain name; a brand people search by another name, such as Hevy for hevyapp.com, needs brand passed'
  const etv = (list: Record<string, unknown>[]) =>
    list.reduce((sum, row) => sum + (Number(row.etv) || 0), 0)
  const branded = rows.filter((row) => row.brand === true)
  const left = ranked?.without
    ? ` DataForSEO left out every search containing ${ranked.without.map((t) => `"${t}"`).join(', ')} as text before returning rows, so the rows and the totals are non-brand.`
    : ''
  const limits =
    ranked?.maxPosition || ranked?.minVolume
      ? ` The totals cover only searches that fit the filters${ranked.maxPosition ? `, position ${ranked.maxPosition} or better` : ''}${ranked.minVolume ? `, volume ${ranked.minVolume} or more` : ''}.`
      : ''
  return `brand: true when the search contains ${terms}, from ${from}. Brand in the rows read: ${branded.length} of ${rows.length} searches, ${Math.round(etv(branded))} of ${Math.round(etv(rows))} estimated visits; the rows read are the top by the sort, not every search.${left}${limits}`
}

// An empty list for a site, subfolder or page: the provider has no rows for
// it, which is not the same as no traffic or no links.
// A ranked_keywords result type reads one kind of result only, which the
// other provider does not have.
const RESULT_ROWS: Record<string, string> = {
  ai_overview: 'searches whose AI Overview cites',
  featured_snippet: 'featured snippets held by',
  local_pack: 'local pack places for',
}
export function emptyNote(
  provider: string,
  action: string,
  result?: string,
): string {
  const rows = result && RESULT_ROWS[result]
  if (rows) {
    return `No rows: ${provider} has no ${rows} this target in its database. That does not show there are none; it records only some results pages, so check the target and scope.`
  }
  const what =
    action === 'backlinks' || action === 'pages_by_backlinks'
      ? 'links'
      : 'rankings'
  return `No rows: ${provider} has no ${what} for this target in its database. That does not show the target has none; check the target and scope, or ask the other provider.`
}
