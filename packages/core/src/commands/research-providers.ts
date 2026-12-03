import { readJson } from '../http/read-json.js'
import { isLinkList } from './link-lists.js'
import { eachKeyword, LIVE_PARALLEL } from './parallel.js'
import { ahrefs } from './research-ahrefs.js'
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
} from './research-serp.js'
import { CommandError } from './types.js'

// Keyword, competitor and backlink data from the person's own DataForSEO,
// Ahrefs account. Keys come as header-style names (from request
// headers in the hosted MCP, from the local secret store in the CLI) and are
// used for this one call only. Each function returns plain rows with the provider's own metric
// names, so numbers from different providers are never mixed.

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
  // serp from DataForSEO: follow goto links (free, about a minute each).
  resolveGoto?: boolean
  // serp from DataForSEO: desktop (default) or mobile.
  device?: ResearchDevice
  // serp from DataForSEO: how many People Also Ask questions to open for
  // more questions, 0 (default) to 4. Each one opened costs a little more.
  peopleAlsoAskDepth?: number
  // ranked_keywords: AI Overview citations instead (research-ranked.ts).
  aiOverview?: boolean
  // keyword_ideas from DataForSEO: Google's related searches instead.
  related?: boolean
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
      `No ${provider} key. Hosted MCP: save it at https://seoskill.dev/account#keys. CLI and local MCP: run \`seo login\` to use the account's keys, or \`seo providers ${provider} connect\`.`,
    )
  }
  return values as string[]
}

// How long one attempt may take. DataForSEO's live tasks, AI answers among
// them, can take most of a minute; lists and Ahrefs answer in seconds.
const TASK_TIMEOUT_MS = 60_000
// DataForSEO caps a live task that follows goto links at 260 seconds.
const GOTO_TIMEOUT_MS = 270_000
const READ_TIMEOUT_MS = 30_000
const RETRY_DELAY_MS = 250

const retryStatus = (status: number) => status === 429 || status >= 500

// One provider request with a timeout, tried twice when that is safe. A
// read (GET) is retried after a timeout, a network failure, a 429 or a 5xx.
// A DataForSEO task (POST) is charged once the provider takes it, so it is
// retried only when the provider refused it with a 429 or a 5xx, never
// after a timeout that may have been charged.
export async function call(
  provider: ResearchProvider,
  request: Request,
  taskTimeoutMs = TASK_TIMEOUT_MS,
): Promise<Response> {
  const read = request.method === 'GET'
  const timeoutMs = read ? READ_TIMEOUT_MS : taskTimeoutMs
  for (let attempt = 1; ; attempt += 1) {
    const last = attempt === 2
    let response: Response
    try {
      response = await fetch(request.clone(), {
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      if (read && !last) {
        await wait(RETRY_DELAY_MS)
        continue
      }
      // Never "timed out...": the hosted server retries those as Google's.
      const timedOut = (error as { name?: string }).name === 'TimeoutError'
      const reason = timedOut
        ? `${provider} did not answer within ${timeoutMs / 1000} seconds`
        : `${provider} could not be reached`
      const message = timedOut
        ? reason
        : `${reason}: ${(error as Error).message}`
      throw new CommandError('PROVIDER_ERROR', `${message}.`, reason)
    }
    if (response.ok) return response
    if (retryStatus(response.status) && !last) {
      await response.body?.cancel()
      await wait(RETRY_DELAY_MS)
      continue
    }
    const text = (await response.text()).slice(0, 300)
    throw new CommandError(
      response.status === 401 || response.status === 403
        ? 'NO_KEY'
        : response.status === 429
          ? 'RATE_LIMITED'
          : 'PROVIDER_ERROR',
      `${provider} answered ${response.status}. ${text}`,
      `${provider} HTTP ${response.status}`,
    )
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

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
  // serp from DataForSEO: each keyword whose page showed a map pack.
  localPacks?: LocalPack[]
  // serp from an installed provider package: its own quality warnings.
  warnings?: string[]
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

// The DataForSEO login and password, or a NO_KEY error.
export function dataForSeoKeys(headers: Headers): string[] {
  return need(headers, 'dataforseo')
}

// A free DataForSEO list, such as an engine's locations or languages.
export async function dataForSeoList(
  [login, password]: string[],
  path: string,
  maxBytes?: number,
): Promise<Record<string, unknown>[]> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      headers: { authorization: `Basic ${btoa(`${login}:${password}`)}` },
    }),
  )
  const data = (await readJson(response, 'DataForSEO', { maxBytes })) as {
    tasks?: { status_code: number; result?: Record<string, unknown>[] | null }[]
  }
  const task = data.tasks?.[0]
  if (!task || task.status_code >= 40000) {
    const reason = `dataforseo list ${task?.status_code ?? 'missing'}`
    throw new CommandError('PROVIDER_ERROR', `${reason} at ${path}`, reason)
  }
  return task.result ?? []
}

type TaskDone = {
  cost: number
  result: Record<string, unknown> | null
  // Every result, for endpoints that answer with one per keyword.
  results?: Record<string, unknown>[]
  partial: boolean
  noResults?: boolean
}

// One DataForSEO task: its first result and what it cost, in USD. A task
// Google's side failed to read (40101) is tried up to SE_TRIES times; the
// cost of every try goes with the answer or the error.
export async function dataForSeoTask(
  keys: string[],
  path: string,
  task: Record<string, unknown>,
): Promise<TaskDone> {
  let spent = 0
  for (let attempt = 1; ; attempt += 1) {
    try {
      const done = await dataForSeoTaskOnce(keys, path, task)
      return { ...done, cost: done.cost + spent }
    } catch (error) {
      const failed = error as { cost?: number; status?: number }
      spent += failed.cost ?? 0
      if (!SE_ERRORS.has(failed.status ?? 0) || attempt >= SE_TRIES) {
        throw Object.assign(error as Error, {
          cost: spent,
          ...(attempt > 1 ? { tries: attempt } : {}),
        })
      }
      await wait(SE_RETRY_MS[attempt - 1] ?? 3_000)
    }
  }
}

async function dataForSeoTaskOnce(
  [login, password]: string[],
  path: string,
  task: Record<string, unknown>,
): Promise<TaskDone> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`${login}:${password}`)}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify([task]),
    }),
    task.resolve_goto_urls ? GOTO_TIMEOUT_MS : TASK_TIMEOUT_MS,
  )
  const data = (await readJson(response, 'DataForSEO')) as {
    tasks?: {
      status_code: number
      status_message: string
      cost?: number
      result?: Record<string, unknown>[] | null
    }[]
  }
  const result = data.tasks?.[0]
  // 40102 is DataForSEO's "No Search Results": an empty answer, not an
  // error. 40106 is a result with some pages missing.
  if (result?.status_code === NO_RESULTS) {
    return {
      cost: result.cost ?? 0,
      result: null,
      partial: false,
      noResults: true,
    }
  }
  if (
    !result ||
    (result.status_code >= 40000 && result.status_code !== PARTIAL)
  ) {
    // A failed task can still be charged; the cost goes with the error.
    throw Object.assign(
      new CommandError(
        'PROVIDER_ERROR',
        `dataforseo: ${result?.status_message ?? 'no task result'}`,
        `dataforseo ${result?.status_code ?? 'sent no task'} ${result?.status_message ?? ''}`.trim(),
      ),
      { cost: result?.cost ?? 0, status: result?.status_code ?? 0 },
    )
  }
  return {
    cost: result.cost ?? 0,
    result: result.result?.[0] ?? null,
    results: result.result ?? [],
    partial: result.status_code === PARTIAL,
  }
}

const NO_RESULTS = 40102
const PARTIAL = 40106
// "Internal SE Server Error": Google's page could not be read this time.
// It is not charged and usually works on the next try. 50000 is
// DataForSEO's own internal error.
const SE_ERRORS = new Set([40101, 50000])
// Tries for a task that failed with SE_ERRORS, and the wait before each
// retry. Bounded, so a search that keeps failing is reported as missed.
const SE_TRIES = 3
const SE_RETRY_MS = [1_000, 3_000]

// One DataForSEO task in the queue: what task_post or task_get said about it.
export type DataForSeoQueued = {
  id: string
  status_code: number
  status_message: string
  cost: number
  data: Record<string, unknown>
  result: Record<string, unknown> | null
}

export const queued = (task: Record<string, unknown>): DataForSeoQueued => ({
  id: String(task.id ?? ''),
  status_code: Number(task.status_code ?? 0),
  status_message: String(task.status_message ?? ''),
  cost: Number(task.cost ?? 0),
  data: (task.data ?? {}) as Record<string, unknown>,
  result: (task.result as Record<string, unknown>[] | null)?.[0] ?? null,
})

// Up to 100 tasks queued in one request (DataForSEO's Standard method).
// Each task is charged when it is queued; its result is read later with
// dataForSeoGet, for free, for 30 days.
export async function dataForSeoPost(
  [login, password]: string[],
  path: string,
  tasks: Record<string, unknown>[],
): Promise<DataForSeoQueued[]> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`${login}:${password}`)}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(tasks),
    }),
  )
  const data = (await readJson(response, 'DataForSEO')) as {
    tasks?: Record<string, unknown>[]
  }
  return (data.tasks ?? []).map(queued)
}

// Task in queue (40601 handed, 40602 in queue): not ready yet.
export const DATAFORSEO_NOT_READY = new Set([40601, 40602])
export const DATAFORSEO_NO_RESULTS = NO_RESULTS

// A queued task's state and, once it is done, its first result.
export async function dataForSeoGet(
  [login, password]: string[],
  path: string,
): Promise<DataForSeoQueued> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      headers: { authorization: `Basic ${btoa(`${login}:${password}`)}` },
    }),
  )
  const data = (await readJson(response, 'DataForSEO')) as {
    tasks?: Record<string, unknown>[]
  }
  const task = data.tasks?.[0]
  if (!task) {
    const reason = 'dataforseo sent no task'
    throw new CommandError('PROVIDER_ERROR', `${reason} at ${path}`, reason)
  }
  return queued(task)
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
    noData: withoutData(input, rows, spent.missed, 700),
    ...(spent.available !== undefined ? { available: spent.available } : {}),
    ...(spent.siteTotal ? { siteTotal: spent.siteTotal } : {}),
    ...(spent.aiOverviews ? { aiOverviews: spent.aiOverviews } : {}),
    ...(spent.peopleAlsoAsk ? { peopleAlsoAsk: spent.peopleAlsoAsk } : {}),
    ...(spent.localPacks ? { localPacks: spent.localPacks } : {}),
    ...(spent.fromWeb ? { fromWeb: spent.fromWeb } : {}),
    ...(spent.rankFailed ? { rankFailed: true } : {}),
  }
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
  localPacks?: LocalPack[]
  fromWeb?: string[]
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
        const items = await post(
          `v3/dataforseo_labs/google/${input.related ? 'related_keywords' : 'keyword_suggestions'}/live`,
          {
            keyword: seed,
            ...(input.related ? { depth: 2 } : { include_seed_keyword: true }),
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
    const packs = new Map<string, LocalPack>()
    const rows = await eachKeyword(
      keywords,
      spent.missed,
      async (keyword) => {
        const items = await post(
          'v3/serp/google/organic/live/advanced',
          {
            keyword,
            depth: serpDepth(input),
            device: input.device ?? 'desktop',
            ...CHECKED_SERP,
            ...(input.resolveGoto ? { resolve_goto_urls: true } : {}),
            ...(input.peopleAlsoAskDepth
              ? {
                  people_also_ask_click_depth: Math.min(
                    4,
                    Math.max(1, Math.round(input.peopleAlsoAskDepth)),
                  ),
                }
              : {}),
          },
          2,
        )
        const found = dataForSeoSerp(keyword, items)
        if (found.overview) overviews.set(keyword, found.overview)
        if (found.questions) asked.set(keyword, found.questions)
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
    const items = await post('v3/backlinks/domain_pages/live', {
      target: where.host,
      limit: input.limit,
      order_by: ['page_summary.referring_domains,desc'],
      ...(where.scope === 'domain'
        ? {}
        : {
            filters:
              where.scope === 'prefix'
                ? ['page', 'like', likePrefix(where.host, where.path)]
                : ['page', '=', where.page],
          }),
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
  const rows: Row[] = []
  for (const [i, a] of keywords.entries()) {
    for (const b of keywords.slice(i + 1)) {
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
