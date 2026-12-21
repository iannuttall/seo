import { z } from 'zod'
import {
  DATAFORSEO_NO_RESULTS,
  DATAFORSEO_TAG_HEADER,
  type DataForSeoQueued,
  dataForSeoTask,
} from './dataforseo-api.js'
import { type QueueInbox, readTasks, sendTasks } from './dataforseo-queue.js'
import { isLinkList } from './link-lists.js'
import { eachKeyword, LIVE_PARALLEL } from './parallel.js'
import { ahrefs } from './research-ahrefs.js'
import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
} from './research-cache.js'
import { competitorRows, competitorsTask } from './research-competitors.js'
import {
  dataForSeoLanguage,
  dataForSeoMarket,
  locationError,
  locationVolume,
  marketLanguage,
  type ResearchLocation,
  serpLocation,
} from './research-location.js'
import {
  AI_OVERVIEW_FIELDS,
  RANKED_FIELDS,
  type RankedOptions,
  type RankedResult,
  rankedBlock,
  rankedBody,
} from './research-ranked.js'
import {
  type AiOverview,
  CHECKED_SERP,
  dataForSeoSerp,
  fromWeb,
  type LocalPack,
  overlapKey,
  type PeopleAlsoAsk,
  type RelatedSearches,
} from './research-serp.js'
import { CommandError } from './types.js'

// Keyword, competitor and backlink data from the person's own DataForSEO,
// Ahrefs account. Keys come as header-style names (from request
// headers in the hosted MCP, from the local secret store in the CLI) and are
// used for this one call only. Each function returns plain rows with the provider's own metric
// names, so numbers from different providers are never mixed.

export {
  call,
  DATAFORSEO_ENGINE_FAILED,
  DATAFORSEO_NO_RESULTS,
  DATAFORSEO_NOT_READY,
  type DataForSeoQueued,
  dataForSeoGet,
  dataForSeoList,
  dataForSeoPost,
  dataForSeoTask,
  queued,
} from './dataforseo-api.js'
export {
  dataForSeoLanguage,
  dataForSeoMarket,
} from './research-location.js'

export type ResearchProvider = 'dataforseo' | 'ahrefs'
export type ResearchAction =
  | 'keyword_metrics'
  | 'ranked_keywords'
  | 'serp'
  | 'competitors'
  | 'backlinks'
  | 'link_gap'
  | 'ai_answers'
  | 'top_pages'
  | 'pages_by_backlinks'
  | 'keyword_ideas'
  | 'serp_overlap'
  | 'index_check'
  | 'mentions'

// The device a live SERP is read as. Google shows desktop and mobile
// different results, so a SERP check names the one it read.
export const RESEARCH_DEVICES = ['desktop', 'mobile'] as const
export type ResearchDevice = (typeof RESEARCH_DEVICES)[number]

// What a target covers: the whole site with its subdomains, every URL under
// a path (a subfolder such as example.com/blog/), or one page.
export const RESEARCH_SCOPES = ['domain', 'prefix', 'exact'] as const
export type ResearchScope = (typeof RESEARCH_SCOPES)[number]

export type ResearchInput = {
  action: Exclude<ResearchAction, 'ai_answers'>
  keywords: string[]
  target: string
  // Without it the target decides: a bare domain is the site, a path that
  // ends in / is a prefix, any other path is one page.
  scope?: ResearchScope
  // serp: how many results to read per keyword, up to 100.
  depth?: number
  // serp: leave out DataForSEO's paid domain_rank lookup.
  noRank?: boolean
  // serp from DataForSEO: follow goto links, on the queue (queuedSerps).
  resolveGoto?: boolean
  // serp with resolveGoto: where the queued searches are kept between
  // calls, the inbox their results arrive in, and how long to wait.
  queue?: {
    store: ResearchStore | null
    inbox?: QueueInbox | null
    waitMs?: number
  }
  // serp from DataForSEO: desktop (default) or mobile.
  device?: ResearchDevice
  // serp from DataForSEO: how many People Also Ask questions to open for
  // more questions, 0 (default) to 4. Each one opened costs a little more.
  peopleAlsoAskDepth?: number
  // ranked_keywords: AI Overview citations instead (research-ranked.ts).
  aiOverview?: boolean
  // keyword_ideas from DataForSEO: Google's related searches instead.
  related?: boolean
  // pages_by_backlinks from DataForSEO: only pages that return 404 or 410.
  dead?: boolean
  // ranked_keywords: result type, order and filters (research-ranked.ts).
  ranked?: Omit<RankedOptions, 'result'> & { result?: RankedResult }
  // link_gap only: the sites to compare the target with.
  competitors?: string[]
  country: string
  // serp and keyword_metrics on DataForSEO: a place inside the country.
  location?: ResearchLocation
  limit: number
}

type Row = Record<string, string | number | boolean | null>

function need(headers: Headers, provider: ResearchProvider): string[] {
  const values =
    provider === 'dataforseo'
      ? [
          headers.get('x-dataforseo-login'),
          headers.get('x-dataforseo-password'),
        ]
      : [headers.get('x-ahrefs-key')]
  if (values.some((value) => !value)) {
    throw new CommandError(
      'NO_KEY',
      provider === 'dataforseo'
        ? 'No DataForSEO key here. The hosted MCP at https://seoskill.dev/mcp runs research on the account’s usage with no key. To run it here, save a key at https://seoskill.dev/account#keys and run `seo login`, or run `seo providers dataforseo connect` to keep it on this machine only.'
        : 'No Ahrefs key. Save it at https://seoskill.dev/account#keys (the CLI and local MCP then need `seo login`), or run `seo providers ahrefs connect` to keep it on this machine only.',
    )
  }
  // DataForSEO's third key is the tag its tasks carry (dataforseo-api.ts).
  const tag = provider === 'dataforseo' && headers.get(DATAFORSEO_TAG_HEADER)
  return tag ? [...(values as string[]), tag] : (values as string[])
}

// Actions that take keywords instead of a target.
const KEYWORD_ACTIONS: ResearchAction[] = [
  'keyword_metrics',
  'keyword_ideas',
  'serp',
  'serp_overlap',
]

// The default SERP depth, and how many keywords one call reads: serp reads
// up to 5 at any depth, serp_overlap up to 10 at depth 10.
export const SERP_DEPTH = 20
const SERP_KEYWORDS = 5
export const OVERLAP_KEYWORDS = 10
const OVERLAP_DEPTH = 10
// keyword_ideas reads ideas for up to this many seed keywords.
export const IDEA_SEEDS = 5

// A keyword_ideas seed with a *, such as "best * software": the words to
// ask DataForSEO's suggestions for, and the pattern each search must fit,
// where * stands for any words. Null for a seed without one.
export function wildcardSeed(
  seed: string,
): { words: string; like: string } | null {
  if (!seed.includes('*')) return null
  const words = seed.replace(/\*/g, ' ').replace(/\s+/g, ' ').trim()
  if (!words) {
    throw new CommandError(
      'INVALID_INPUT',
      'A keyword_ideas seed needs a word beside the *, such as "best * software".',
    )
  }
  const like = seed.replace(/\*/g, '%').replace(/\s+/g, ' ').trim()
  return { words: words.toLowerCase(), like: like.toLowerCase() }
}

// seo_research's keyword_ideas and pages_by_backlinks options.
export const FILTER_INPUTS = {
  related: z
    .boolean()
    .optional()
    .describe(
      'keyword_ideas only, DataForSEO: the searches Google shows as related to each seed, two steps out, such as rival product names and other words for the same need, instead of searches that contain the seed. Same price.',
    ),
  dead: z
    .boolean()
    .optional()
    .describe(
      "pages_by_backlinks only, DataForSEO: only the target's pages that return 404 or 410 in DataForSEO's last crawl and still have links, most referring domains first. Same price.",
    ),
}

// Checks the dead and * filters and returns the notes for their rows.
export function researchFilters(
  input: {
    action: string
    keywords?: string[]
    target: string
    related?: boolean
    dead?: boolean
  },
  provider: string,
): string[] {
  if (
    input.dead &&
    (input.action !== 'pages_by_backlinks' || provider !== 'dataforseo')
  ) {
    throw new CommandError(
      'INVALID_INPUT',
      'dead works with pages_by_backlinks on dataforseo only.',
    )
  }
  const wildcards =
    input.action === 'keyword_ideas'
      ? (input.keywords ?? []).filter((seed) => wildcardSeed(seed))
      : []
  if (wildcards.length && (provider !== 'dataforseo' || input.related)) {
    throw new CommandError(
      'INVALID_INPUT',
      'A * in a keyword_ideas seed works on dataforseo only, without related.',
    )
  }
  return [
    ...(wildcards.length
      ? [
          `Searches that fit ${wildcards.map((seed) => `"${seed}"`).join(', ')}, where * stands for one or more words, from DataForSEO's keyword database. A search it doesn't hold is missing, not zero.`,
        ]
      : []),
    ...(input.dead
      ? [
          `Pages on ${input.target} that returned 404 or 410 in DataForSEO's last crawl and still have links. The crawl can be weeks old, so check each page live first. For one that is still gone, run backlinks with the dead page as target and pages true: each linking page is a site to offer your own page on the same thing.`,
        ]
      : []),
  ]
}

function requireInput(input: ResearchInput) {
  const needsKeywords = KEYWORD_ACTIONS.includes(input.action)
  if (needsKeywords && input.keywords.length === 0) {
    throw new CommandError('INVALID_INPUT', `${input.action} needs keywords.`)
  }
  if (input.action === 'link_gap' && !input.target) {
    throw new CommandError(
      'INVALID_INPUT',
      'link_gap needs a target domain and competitors.',
    )
  }
  const byKeywords = input.action === 'competitors' && input.keywords.length
  if (!needsKeywords && !byKeywords && !input.target) {
    throw new CommandError(
      'INVALID_INPUT',
      `${input.action} needs a target domain or URL.`,
    )
  }
}

// Rows, plus what DataForSEO says the calls cost (null for Ahrefs, whose
// responses carry no cost), whether any call came back partial, the
// keywords that failed while others answered, and the keywords the provider
// answered with no data, so an empty answer is never silent.
export type ResearchRows = {
  rows: Row[]
  costUsd: number | null
  partial: boolean
  missed: string[]
  noData: string[]
  // link_gap: the authority the gap stops at, when a site's list was cut.
  floor?: { field: string; value: number }
  // link_gap: link lists, shorteners and directories left out.
  leftOut?: string[]
  // How many rows the provider has in all, when it says.
  available?: number
  // ranked_keywords: the provider's own estimate for the whole target.
  siteTotal?: SiteTotal
  // serp from DataForSEO: its domain_rank call failed, so the column is
  // missing, not zero.
  rankFailed?: boolean
  // serp_overlap: the top results read, and how many had a page and a site
  // to compare.
  compared?: {
    results: number
    withPage: number
    withSite: number
    fromBreadcrumb: number
  }
  // serp from DataForSEO: each keyword whose page showed an AI Overview,
  // with the pages it cites.
  aiOverviews?: AiOverview[]
  // serp from DataForSEO: keywords whose poisoned results were replaced.
  fromWeb?: string[]
  // serp from DataForSEO: each keyword whose page showed People Also Ask,
  // with its questions.
  peopleAlsoAsk?: PeopleAlsoAsk[]
  // serp from DataForSEO: each keyword whose page showed People also
  // search for, with its searches.
  relatedSearches?: RelatedSearches[]
  // serp from DataForSEO: each keyword whose page showed a map pack.
  localPacks?: LocalPack[]
  // serp from an installed provider package: its own quality warnings.
  warnings?: string[]
  // serp with resolveGoto: keywords whose queued search is not back yet.
  // While any are, there are no rows; the next call reads them back.
  waiting?: string[]
}

// A provider's monthly organic traffic estimate for the whole target, in
// its own metric, with the keywords it counts.
export type SiteTotal = {
  metric: 'etv' | `${string}.etv` | 'org_traffic'
  traffic: number
  keywords: number | null
}

export async function research(
  provider: ResearchProvider,
  headers: Headers,
  input: ResearchInput,
): Promise<ResearchRows> {
  requireInput(input)
  if (input.action === 'link_gap') return linkGap(provider, headers, input)
  if (input.action === 'serp_overlap') {
    return serpOverlap(provider, headers, input)
  }
  const keys = need(headers, provider)
  if (provider === 'dataforseo') return dataForSeo(keys, input)
  const missed: string[] = []
  const totals: { siteTotal?: SiteTotal } = {}
  const rows = await ahrefs(keys[0] ?? '', input, missed, totals)
  return {
    rows,
    costUsd: null,
    partial: false,
    missed,
    noData: withoutData(input, rows, missed, 100),
    ...totals,
  }
}

// DataForSEO

// The DataForSEO login and password, and the tag every task carries when
// the surface set one (dataforseo-api.ts), or a NO_KEY error.
export function dataForSeoKeys(headers: Headers): string[] {
  return need(headers, 'dataforseo')
}

async function dataForSeo(
  keys: string[],
  input: ResearchInput,
): Promise<ResearchRows> {
  const spent: Spent = { cost: 0, partial: false, missed: [] }
  const rows = await dataForSeoRows(keys, input, spent)
  return {
    rows,
    costUsd: Math.round(spent.cost * 10_000) / 10_000,
    partial: spent.partial,
    missed: spent.missed,
    noData: spent.waiting?.length
      ? []
      : withoutData(input, rows, spent.missed, 700),
    ...(spent.available !== undefined ? { available: spent.available } : {}),
    ...(spent.siteTotal ? { siteTotal: spent.siteTotal } : {}),
    ...(spent.aiOverviews ? { aiOverviews: spent.aiOverviews } : {}),
    ...(spent.peopleAlsoAsk ? { peopleAlsoAsk: spent.peopleAlsoAsk } : {}),
    ...(spent.relatedSearches
      ? { relatedSearches: spent.relatedSearches }
      : {}),
    ...(spent.localPacks ? { localPacks: spent.localPacks } : {}),
    ...(spent.fromWeb ? { fromWeb: spent.fromWeb } : {}),
    ...(spent.rankFailed ? { rankFailed: true } : {}),
    ...(spent.waiting?.length ? { waiting: spent.waiting } : {}),
  }
}

// Why some keywords have no rows: the provider has no data for them, or
// Google showed no results, which is not the same as nobody ranking.
export function noDataNote(
  provider: string,
  action: string,
  keywords: string[],
): string {
  const list = keywords.join(', ')
  if (action === 'serp_overlap') {
    return `Not compared: ${provider} got no organic results for ${list}, so pairs with ${keywords.length === 1 ? 'it' : 'them'} would read as no overlap. Google sometimes shows no results for rare or filtered searches and shows them on the next request. Ask again later.`
  }
  if (action === 'serp') {
    return `No results: ${provider} got an empty results page for ${list}. Google sometimes shows no results for rare or filtered searches and shows them on the next request, so this does not mean nothing ranks. Ask again later${provider === 'dataforseo' ? ', or use provider ahrefs' : ''}.`
  }
  return `No data: ${provider} has no metrics for ${keywords.length} of the keywords asked for (${list}). Their volume is unknown, not zero.`
}

// The keywords asked for that got no row and did not fail: the provider
// has no data for them, or Google showed no results.
function withoutData(
  input: ResearchInput,
  rows: Row[],
  missed: string[],
  keywordLimit: number,
): string[] {
  if (input.action === 'keyword_metrics' || input.action === 'serp') {
    const max = input.action === 'serp' ? serpKeywords(input) : keywordLimit
    // A keyword_metrics row with no volume is no data too: the volume is
    // unknown, not zero.
    const answered = new Set(
      rows
        .filter(
          (row) =>
            input.action === 'serp' ||
            (row.search_volume ?? row.volume ?? null) !== null,
        )
        .map((row) => String(row.keyword ?? '').toLowerCase()),
    )
    const failed = new Set(missed)
    return input.keywords
      .slice(0, max)
      .filter(
        (keyword) =>
          !failed.has(keyword) && !answered.has(keyword.toLowerCase()),
      )
  }
  return []
}

type Spent = {
  cost: number
  partial: boolean
  missed: string[]
  available?: number
  siteTotal?: SiteTotal
  // serp: the domain_rank call failed.
  rankFailed?: boolean
  aiOverviews?: AiOverview[]
  peopleAlsoAsk?: PeopleAlsoAsk[]
  relatedSearches?: RelatedSearches[]
  localPacks?: LocalPack[]
  fromWeb?: string[]
  waiting?: string[]
}

async function dataForSeoRows(
  keys: string[],
  input: ResearchInput,
  spent: Spent,
): Promise<Row[]> {
  const language = dataForSeoLanguage(input.country)
  // The Backlinks API and live SERPs work for any country; Labs does not.
  const anyCountry = ['serp', 'backlinks', 'pages_by_backlinks']
  const byPlace = Boolean(input.location) && input.action === 'keyword_metrics'
  if (!language && !anyCountry.includes(input.action) && !byPlace) {
    throw new CommandError(
      'INVALID_INPUT',
      `DataForSEO has no ${input.action} data for country "${input.country}".`,
    )
  }
  // A place replaces the country for a live SERP and for search volume, and
  // link data has no country, so only the rest send the country's location.
  const language_code = marketLanguage(input.country, language)
  const market =
    input.location && input.action === 'serp'
      ? { language_code, ...serpLocation(input.location) }
      : byPlace || ['backlinks', 'pages_by_backlinks'].includes(input.action)
        ? { language_code }
        : await dataForSeoMarket(keys, input.country, language)
  const where = targetParts(input)
  // The last task's result without its items, for totals.
  let header: Record<string, unknown> | null = null
  const post = async (
    path: string,
    task: Record<string, unknown>,
    attempts = 1,
  ): Promise<Record<string, unknown>[]> => {
    const done = await dataForSeoTask(keys, path, {
      ...market,
      ...task,
    }).catch((error: unknown) => {
      spent.cost += (error as { cost?: number }).cost ?? 0
      throw input.location ? locationError(error, input.location) : error
    })
    spent.cost += done.cost
    spent.partial ||= done.partial
    header = done.result
    const total = done.result?.total_count
    if (typeof total === 'number') spent.available = total
    // Google sometimes shows DataForSEO no results for a search that has
    // them; a second request usually gets the page.
    if (done.noResults && attempts > 1) return post(path, task, attempts - 1)
    return (done.result?.items as Record<string, unknown>[] | undefined) ?? []
  }
  const get = (value: unknown, path: string): unknown =>
    path
      .split('.')
      .reduce<unknown>(
        (current, key) =>
          current && typeof current === 'object'
            ? (current as Record<string, unknown>)[key]
            : undefined,
        value,
      )
  const pick = (item: unknown, fields: Record<string, string>): Row =>
    Object.fromEntries(
      Object.entries(fields).map(([name, path]) => [
        name,
        (get(item, path) as Row[string] | undefined) ?? null,
      ]),
    )

  if (input.action === 'keyword_metrics' && input.location) {
    const location = input.location
    return locationVolume(
      (path, task) =>
        dataForSeoTask(keys, path, task).then(
          (done) => {
            spent.cost += done.cost
            return done.results ?? []
          },
          (error: unknown) => {
            spent.cost += (error as { cost?: number }).cost ?? 0
            throw locationError(error, location)
          },
        ),
      location,
      market.language_code,
      input.keywords,
    )
  }
  if (input.action === 'keyword_metrics') {
    const items = await post(
      'v3/dataforseo_labs/google/keyword_overview/live',
      { keywords: input.keywords.slice(0, 700) },
    )
    return items.map((item) =>
      pick(item, {
        keyword: 'keyword',
        search_volume: 'keyword_info.search_volume',
        keyword_difficulty: 'keyword_properties.keyword_difficulty',
        cpc: 'keyword_info.cpc',
        competition: 'keyword_info.competition',
        main_intent: 'search_intent_info.main_intent',
      }),
    )
  }
  if (input.action === 'keyword_ideas') {
    // Keyword suggestions contain the seed, as Ahrefs' matching terms do.
    // DataForSEO's keyword_ideas, by category, drifts to unrelated searches.
    return eachKeyword(
      input.keywords.slice(0, IDEA_SEEDS),
      spent.missed,
      async (seed) => {
        // related: Google's related searches, two steps from the seed.
        // A * in the seed: suggestions for the seed's words, kept on
        // DataForSEO's side to the ones that fit the pattern.
        const wild = input.related ? null : wildcardSeed(seed)
        const items = await post(
          `v3/dataforseo_labs/google/${input.related ? 'related_keywords' : 'keyword_suggestions'}/live`,
          {
            keyword: wild?.words ?? seed,
            ...(input.related
              ? { depth: 2 }
              : wild
                ? { filters: ['keyword', 'like', wild.like] }
                : { include_seed_keyword: true }),
            limit: input.limit,
            order_by: [
              `${input.related ? 'keyword_data.' : ''}keyword_info.search_volume,desc`,
            ],
          },
        )
        const at = input.related ? 'keyword_data.' : ''
        return items.map((item) => ({
          seed,
          ...pick(item, {
            keyword: `${at}keyword`,
            search_volume: `${at}keyword_info.search_volume`,
            keyword_difficulty: `${at}keyword_properties.keyword_difficulty`,
            cpc: `${at}keyword_info.cpc`,
            main_intent: `${at}search_intent_info.main_intent`,
          }),
        }))
      },
    )
  }
  if (input.action === 'ranked_keywords') {
    const result: RankedResult = input.aiOverview
      ? 'ai_overview'
      : (input.ranked?.result ?? 'organic')
    const items = await post('v3/dataforseo_labs/google/ranked_keywords/live', {
      target: where.scope === 'exact' ? where.page : where.host,
      limit: input.limit,
      ...rankedBody(
        { ...input.ranked, result },
        where.scope === 'prefix' ? where.path : null,
      ),
    })
    // The totals cover the whole target (or prefix) after the filters, not
    // only these rows.
    const block = rankedBlock(result)
    const organic = get(header, `metrics.${block}`)
    const etv = get(organic, 'etv')
    if (typeof etv === 'number') {
      const count = get(organic, 'count')
      spent.siteTotal = {
        metric: block === 'organic' ? 'etv' : `${block}.etv`,
        traffic: Math.round(etv),
        keywords: typeof count === 'number' ? count : null,
      }
    }
    return items.map((item) =>
      pick(item, result === 'ai_overview' ? AI_OVERVIEW_FIELDS : RANKED_FIELDS),
    )
  }
  if (input.action === 'serp') {
    const keywords = input.keywords.slice(0, serpKeywords(input))
    // Kept by keyword, so their order never depends on which search
    // finished first.
    const overviews = new Map<string, AiOverview>()
    const asked = new Map<string, PeopleAlsoAsk>()
    const related = new Map<string, RelatedSearches>()
    const packs = new Map<string, LocalPack>()
    const task = (keyword: string) => ({
      keyword,
      depth: serpDepth(input),
      device: input.device ?? 'desktop',
      ...CHECKED_SERP,
      ...(input.peopleAlsoAskDepth
        ? {
            people_also_ask_click_depth: Math.min(
              4,
              Math.max(1, Math.round(input.peopleAlsoAskDepth)),
            ),
          }
        : {}),
    })
    const queued = input.resolveGoto
      ? await queuedSerps(
          keys,
          keywords,
          keywords.map((keyword) => ({
            ...market,
            ...task(keyword),
            resolve_goto_urls: true,
          })),
          input.queue,
          spent,
        )
      : null
    if (spent.waiting?.length) return []
    const rows = await eachKeyword(
      keywords,
      spent.missed,
      async (keyword) => {
        const items = queued
          ? queuedItems(queued.get(keyword), spent)
          : await post('v3/serp/google/organic/live/advanced', task(keyword), 2)
        const found = dataForSeoSerp(keyword, items)
        if (found.overview) overviews.set(keyword, found.overview)
        if (found.questions) asked.set(keyword, found.questions)
        if (found.related) related.set(keyword, found.related)
        if (found.localPack) packs.set(keyword, found.localPack)
        // In finishing order; research sorts them by keyword.
        if (fromWeb(items)) spent.fromWeb = [...(spent.fromWeb ?? []), keyword]
        return found.rows
      },
      LIVE_PARALLEL,
    )
    const inOrder = <T>(found: Map<string, T>) =>
      found.size ? keywords.flatMap((k) => found.get(k) ?? []) : undefined
    spent.aiOverviews = inOrder(overviews)
    spent.peopleAlsoAsk = inOrder(asked)
    spent.relatedSearches = inOrder(related)
    spent.localPacks = inOrder(packs)
    return input.noRank ? rows : withDomainRank(keys, rows, spent)
  }
  if (input.action === 'top_pages') {
    const items = await post('v3/dataforseo_labs/google/relevant_pages/live', {
      target: where.host,
      limit: input.limit,
      order_by: ['metrics.organic.etv,desc'],
      ...(where.scope === 'domain'
        ? {}
        : {
            filters:
              where.scope === 'prefix'
                ? ['page_address', 'like', likePrefix(where.host, where.path)]
                : ['page_address', '=', where.page],
          }),
    })
    return items.map((item) =>
      pick(item, {
        url: 'page_address',
        etv: 'metrics.organic.etv',
        keywords: 'metrics.organic.count',
        pos_1: 'metrics.organic.pos_1',
        pos_2_3: 'metrics.organic.pos_2_3',
        pos_4_10: 'metrics.organic.pos_4_10',
      }),
    )
  }
  if (input.action === 'pages_by_backlinks') {
    const scoped =
      where.scope === 'domain'
        ? null
        : where.scope === 'prefix'
          ? ['page', 'like', likePrefix(where.host, where.path)]
          : ['page', '=', where.page]
    // dead: pages gone for good in DataForSEO's last crawl. A 429 or 5xx
    // can be a busy server, so only 404 and 410 count.
    const dead = input.dead ? ['status_code', 'in', [404, 410]] : null
    const filters =
      scoped && dead ? [scoped, 'and', dead] : (scoped ?? dead ?? undefined)
    const items = await post('v3/backlinks/domain_pages/live', {
      target: where.host,
      limit: input.limit,
      order_by: ['page_summary.referring_domains,desc'],
      ...(filters ? { filters } : {}),
    })
    return items.map((item) =>
      pick(item, {
        url: 'page',
        status: 'status_code',
        title: 'meta.title',
        referring_domains: 'page_summary.referring_domains',
        backlinks: 'page_summary.backlinks',
        rank: 'page_summary.rank',
        first_seen: 'page_summary.first_seen',
      }),
    )
  }
  if (input.action === 'backlinks') {
    const items = await post('v3/backlinks/referring_domains/live', {
      target: where.scope === 'exact' ? where.page : where.host,
      limit: input.limit,
      order_by: ['rank,desc'],
      ...(where.scope === 'prefix'
        ? {
            backlinks_filters: [
              'url_to',
              'like',
              likePrefix(where.host, where.path),
            ],
          }
        : {}),
    })
    return items.map((item) =>
      pick(item, {
        domain: 'domain',
        rank: 'rank',
        backlinks: 'backlinks',
        referring_pages: 'referring_pages',
        first_seen: 'first_seen',
      }),
    )
  }
  const competitors = competitorsTask({ ...input, target: input.target })
  return competitorRows(
    await post(competitors.path, competitors.task),
    input.keywords,
  )
}

// DataForSEO's own authority score for each result's domain, 0 to 100, as
// domain_rank right after domain: one bulk_ranks call for every domain in
// the SERPs (at most 5 searches of 100 results). It is not Ahrefs' Domain
// Rating. When the call fails the rows stay, with domain_rank null.
async function withDomainRank(
  keys: string[],
  rows: Row[],
  spent: Spent,
): Promise<Row[]> {
  const domains = [
    ...new Set(rows.map((row) => String(row.domain ?? '')).filter(Boolean)),
  ].slice(0, 1000)
  const ranks = new Map<string, number | null>()
  if (domains.length) {
    try {
      const done = await dataForSeoTask(keys, 'v3/backlinks/bulk_ranks/live', {
        targets: domains,
        rank_scale: 'one_hundred',
      })
      spent.cost += done.cost
      const items = (done.result?.items ?? []) as {
        target?: string
        rank?: number
      }[]
      for (const item of items) {
        if (item.target) ranks.set(item.target, item.rank ?? null)
      }
    } catch (error) {
      spent.cost += (error as { cost?: number }).cost ?? 0
      spent.rankFailed = true
    }
  }
  return rows.map((row) => {
    const next: Row = {}
    for (const [name, value] of Object.entries(row)) {
      next[name] = value
      if (name === 'domain') {
        next.domain_rank = ranks.get(String(value ?? '')) ?? null
      }
    }
    return next
  })
}

const siteOf = (url: unknown) => {
  try {
    return new URL(String(url)).hostname
  } catch {
    return ''
  }
}

// How long a call waits for queued searches before saying to call again:
// within what an MCP client waits.
const SERP_QUEUE_WAIT_MS = 40_000

// serp with resolve: following Google's redirect links takes DataForSEO
// one to four minutes a search, longer than an MCP client waits for a live
// answer. So the searches go on its high-priority queue, their references
// are kept before the wait, and a call that runs out of time leaves the
// rest for the next call with the same input to read back at no cost.
// Each keyword's finished task, null where it could not be queued; the
// keywords still waiting go in spent.waiting.
async function queuedSerps(
  keys: string[],
  keywords: string[],
  tasks: Record<string, unknown>[],
  queue: ResearchInput['queue'],
  spent: Spent,
): Promise<Map<string, DataForSeoQueued | null>> {
  const store = queue?.store ?? null
  const inbox = queue?.inbox ?? null
  const key = await researchKey([
    'serp_queue',
    keys[0],
    inbox?.scope ?? '',
    tasks,
  ])
  const saved = await store?.get(key).catch(() => null)
  let refs = saved ? (JSON.parse(saved) as (string | null)[]) : null
  if (!refs) {
    const sent = await sendTasks(keys, 'organic', tasks, {
      mode: 'priority',
      inbox,
      waitMs: 0,
    })
    spent.cost += sent.cost
    refs = sent.refs
    await store
      ?.put(key, JSON.stringify(refs), RESEARCH_TTL_SECONDS)
      .catch(() => undefined)
  }
  const live = refs.filter((ref): ref is string => ref !== null)
  const read = await readTasks(keys, live, {
    inbox,
    waitMs: queue?.waitMs ?? SERP_QUEUE_WAIT_MS,
    ...(saved ? {} : { postedAt: Date.now() }),
  })
  const found = new Map<string, DataForSeoQueued | null>()
  keywords.forEach((keyword, index) => {
    const ref = refs[index] ?? null
    if (ref && !read.ready.has(ref)) {
      spent.waiting = [...(spent.waiting ?? []), keyword]
    }
    found.set(keyword, ref ? (read.ready.get(ref) ?? null) : null)
  })
  return found
}

// A finished queued search's results, as the live search returns them.
function queuedItems(
  task: DataForSeoQueued | null | undefined,
  spent: Spent,
): Record<string, unknown>[] {
  if (!task) {
    throw new CommandError(
      'PROVIDER_ERROR',
      'dataforseo did not queue the search.',
      'dataforseo queue refused',
    )
  }
  if (task.status_code === DATAFORSEO_NO_RESULTS) return []
  if (task.status_code >= 40000 && task.status_code !== 40106) {
    throw new CommandError(
      'PROVIDER_ERROR',
      `dataforseo: ${task.status_message}`,
      `dataforseo ${task.status_code}`,
    )
  }
  spent.partial ||= task.status_code === 40106
  return (task.result?.items as Record<string, unknown>[] | undefined) ?? []
}

export const serpKeywords = (input: ResearchInput) =>
  input.action === 'serp_overlap' ? OVERLAP_KEYWORDS : SERP_KEYWORDS
export const serpDepth = (input: ResearchInput) =>
  Math.max(1, Math.min(input.depth ?? SERP_DEPTH, 100))

// For each pair of keywords, how many of their top 10 results are the same
// page and the same site: one SERP per keyword at depth 10. A result whose
// page the provider did not return (a Google redirect link) is compared by
// Google's breadcrumb, site and path, when the breadcrumb is not shortened
// and names more than the site; otherwise it is counted, not compared.
async function serpOverlap(
  provider: ResearchProvider,
  headers: Headers,
  input: ResearchInput,
): Promise<ResearchRows> {
  const serps = await research(provider, headers, {
    ...input,
    action: 'serp',
    depth: OVERLAP_DEPTH,
    limit: OVERLAP_DEPTH,
    noRank: true,
  })
  const keywords = [
    ...new Set(input.keywords.slice(0, OVERLAP_KEYWORDS)),
  ].filter(
    (keyword) =>
      !serps.missed.includes(keyword) && !serps.noData.includes(keyword),
  )
  const host = (value: unknown) =>
    String(value ?? '')
      .toLowerCase()
      .replace(/^www\./, '')
  const top = new Map(
    keywords.map((keyword) => {
      // The first ten organic results; rank_absolute also counts ads and
      // other features, so it is not used to cut.
      const rows = serps.rows
        .filter(
          (row) => row.keyword === keyword && row.type !== 'featured_snippet',
        )
        .slice(0, OVERLAP_DEPTH)
      const keys = rows.map(overlapKey)
      const pages = new Set(keys.map((k) => k.key).filter(Boolean))
      const fromBreadcrumb = new Set(
        keys.filter((k) => k.key && k.breadcrumb).map((k) => k.key),
      ).size
      const sites = new Set(
        rows.map((row) => host(row.domain ?? siteOf(row.url))).filter(Boolean),
      )
      return [
        keyword,
        { results: rows.length, pages, sites, fromBreadcrumb },
      ] as const
    }),
  )
  // A results page with no organic results, such as one with only a
  // featured snippet, has nothing to compare: counting it would read as no
  // overlap, so it is left out and named like an empty page.
  const empty = keywords.filter((keyword) => !top.get(keyword)?.results)
  const compared = keywords.filter((keyword) => !empty.includes(keyword))
  const rows: Row[] = []
  for (const [i, a] of compared.entries()) {
    for (const b of compared.slice(i + 1)) {
      const left = top.get(a)
      const right = top.get(b)
      if (!left || !right) continue
      rows.push({
        keyword_a: a,
        keyword_b: b,
        shared_pages: [...left.pages].filter((url) => right.pages.has(url))
          .length,
        shared_sites: [...left.sites].filter((site) => right.sites.has(site))
          .length,
        pages_compared_a: left.pages.size,
        pages_compared_b: right.pages.size,
        results_a: left.results,
        results_b: right.results,
      })
    }
  }
  rows.sort(
    (x, y) =>
      Number(y.shared_pages) - Number(x.shared_pages) ||
      Number(y.shared_sites) - Number(x.shared_sites) ||
      String(x.keyword_a).localeCompare(String(y.keyword_a)) ||
      String(x.keyword_b).localeCompare(String(y.keyword_b)),
  )
  const results = [...top.values()]
  return {
    ...serps,
    rows,
    noData: [...serps.noData, ...empty],
    compared: {
      results: results.reduce((sum, item) => sum + item.results, 0),
      withPage: results.reduce((sum, item) => sum + item.pages.size, 0),
      withSite: results.reduce((sum, item) => sum + item.sites.size, 0),
      fromBreadcrumb: results.reduce(
        (sum, item) => sum + item.fromBreadcrumb,
        0,
      ),
    },
  }
}

// How many referring domains link_gap reads per site, highest authority
// first, and how many competitors it compares.
const GAP_DOMAINS = 1000
export const GAP_COMPETITORS = 5

// Referring domains that link to two or more competitors and not to the
// target. Each site's list is its top GAP_DOMAINS referring domains by the
// provider's own authority (Ahrefs Domain Rating, DataForSEO rank). When a
// list is cut there, a domain below its lowest authority may be missing
// from it, so the gap stops at that authority and says so.
async function linkGap(
  provider: ResearchProvider,
  headers: Headers,
  input: ResearchInput,
): Promise<ResearchRows> {
  const target = bareTarget(input.target).replace(/^www\./, '')
  const competitors = [
    ...new Set(
      (input.competitors ?? []).map((site) =>
        bareTarget(site).replace(/^www\./, ''),
      ),
    ),
  ].filter((site) => site && site !== target)
  if (competitors.length < 2 || competitors.length > GAP_COMPETITORS) {
    throw new CommandError(
      'INVALID_INPUT',
      `link_gap needs a target and 2 to ${GAP_COMPETITORS} competitors.`,
    )
  }
  const score = provider === 'ahrefs' ? 'domain_rating' : 'rank'
  const sites = [target, ...competitors]
  const lists: Row[][] = []
  let cost = 0
  let partial = false
  for (const site of sites) {
    const got = await research(provider, headers, {
      ...input,
      action: 'backlinks',
      target: site,
      scope: 'domain',
      limit: GAP_DOMAINS,
    })
    cost += got.costUsd ?? 0
    partial ||= got.partial
    lists.push(got.rows)
  }
  const domainOf = (row: Row) =>
    String(row.domain ?? '')
      .toLowerCase()
      .replace(/^www\./, '')
  const authority = (row: Row) => Number(row[score] ?? 0)
  const floors = lists
    .filter((rows) => rows.length >= GAP_DOMAINS)
    .map((rows) => Math.min(...rows.map(authority)))
  const floor = floors.length ? Math.max(...floors) : null
  const own = new Set((lists[0] ?? []).map(domainOf))
  const found = new Map<string, { value: number; sites: string[] }>()
  competitors.forEach((site, index) => {
    for (const row of lists[index + 1] ?? []) {
      const domain = domainOf(row)
      if (!domain || own.has(domain) || domain === target) continue
      if (domain.endsWith(`.${target}`)) continue
      const entry = found.get(domain) ?? { value: 0, sites: [] }
      entry.value = Math.max(entry.value, authority(row))
      if (!entry.sites.includes(site)) entry.sites.push(site)
      found.set(domain, entry)
    }
  })
  const gap = [...found.entries()].filter(
    ([, entry]) =>
      entry.sites.length >= 2 && (floor === null || entry.value >= floor),
  )
  const linkLists = gap
    .map(([domain]) => domain)
    .filter(isLinkList)
    .sort((a, b) => a.localeCompare(b))
  const rows = gap
    .filter(([domain]) => !isLinkList(domain))
    .sort(
      ([a, left], [b, right]) =>
        right.value - left.value ||
        right.sites.length - left.sites.length ||
        a.localeCompare(b),
    )
    .map(([domain, entry]) => ({
      domain,
      [score]: entry.value,
      competitors_linking: entry.sites.length,
      links_to: entry.sites.join(' '),
    }))
  return {
    rows,
    costUsd:
      provider === 'dataforseo' ? Math.round(cost * 10_000) / 10_000 : null,
    partial,
    missed: [],
    noData: [],
    ...(floor !== null ? { floor: { field: score, value: floor } } : {}),
    ...(linkLists.length ? { leftOut: linkLists } : {}),
  }
}

function bareTarget(target: string): string {
  return target.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

// The scope a target is read in: the one asked for, else a bare domain is
// the site, a path that ends in / is a prefix and any other path one page.
export function researchScope(
  target: string,
  scope?: ResearchScope,
): ResearchScope {
  if (scope) return scope
  const bare = target.trim().replace(/^https?:\/\//, '')
  if (!/\/./.test(bare)) return 'domain'
  return bare.endsWith('/') ? 'prefix' : 'exact'
}

// The target's host, its path (ending in / for a prefix) and the page as an
// absolute URL, which DataForSEO needs to read one page: without the scheme
// it answers for the whole domain, or with no rows.
export function targetParts(input: ResearchInput) {
  const scope = researchScope(input.target, input.scope)
  const bare = input.target.trim().replace(/^https?:\/\//, '')
  const slash = bare.indexOf('/')
  const host = (slash === -1 ? bare : bare.slice(0, slash)).toLowerCase()
  let path = slash === -1 ? '/' : bare.slice(slash)
  if (scope === 'prefix' && !path.endsWith('/')) path += '/'
  const scheme = /^http:\/\//.test(input.target.trim()) ? 'http' : 'https'
  return {
    scope,
    host,
    path,
    page: `${scheme}://${host}${path}`,
    // Ahrefs reads a target in one of its own modes.
    ahrefs:
      scope === 'domain'
        ? { target: host, mode: 'subdomains' }
        : scope === 'prefix'
          ? { target: `${host}${path}`, mode: 'prefix' }
          : { target: `${host}${path}`, mode: 'exact' },
  }
}

// A DataForSEO "like" pattern for every URL under the prefix.
const likePrefix = (host: string, path: string) => `%${host}${path}%`
