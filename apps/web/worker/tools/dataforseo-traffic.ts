import {
  basicAuthorization,
  dataForSeoTask,
  fetchProviderJson,
  isRecord,
  nonNegativeInteger,
  nonNegativeNumber,
  normalizeProviderDomain,
  type ProviderAdapterDependencies,
  ProviderAdapterError,
  type ProviderDataStatus,
  providerCheckedAt,
  safeHttpUrl,
} from './provider-adapter.ts'

const HISTORY_ENDPOINT =
  'https://api.dataforseo.com/v3/dataforseo_labs/google/historical_rank_overview/live'
const KEYWORDS_ENDPOINT =
  'https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live'
const PAGES_ENDPOINT =
  'https://api.dataforseo.com/v3/dataforseo_labs/google/relevant_pages/live'
const MONTH_LIMIT = 12
const KEYWORD_LIMIT = 20
const PAGE_LIMIT = 10

export type DataForSeoTrafficInput = {
  target: string
  login: string
  password: string
  // ss:tool:<tool>, the tag on every DataForSEO task (core's dataforseo-api.ts).
  tag: string
  locationCode: number
  languageCode: string
}

export type DataForSeoTrafficMonth = {
  month: string
  estimatedOrganicTraffic: number | null
  rankingResults: number | null
  estimatedTrafficValueUsd: number | null
  positions: {
    first: number | null
    secondToThird: number | null
    fourthToTenth: number | null
    eleventhToTwentieth: number | null
    twentyFirstToHundredth: number | null
  }
  movement: {
    new: number | null
    up: number | null
    down: number | null
    lost: number | null
  }
}

export type DataForSeoTopKeyword = {
  keyword: string
  searchVolume: number | null
  rankGroup: number | null
  rankAbsolute: number | null
  rankingUrl: string | null
  estimatedOrganicTraffic: number | null
  estimatedTrafficValueUsd: number | null
}

export type DataForSeoTopPage = {
  url: string
  estimatedOrganicTraffic: number | null
  rankingResults: number | null
  topThree: number | null
  estimatedTrafficValueUsd: number | null
}

export type DataForSeoTrafficResult = {
  schema: 1
  target: string
  dataStatus: ProviderDataStatus
  latest: DataForSeoTrafficMonth | null
  history: DataForSeoTrafficMonth[]
  topKeywords: DataForSeoTopKeyword[]
  topPages: DataForSeoTopPage[]
  rankingPages: number | null
  warnings: Array<{
    code:
      | 'provider-estimate'
      | 'history-unavailable'
      | 'keywords-unavailable'
      | 'pages-unavailable'
    message: string
  }>
  provenance: {
    provider: 'dataforseo'
    endpoints: {
      history: typeof HISTORY_ENDPOINT
      keywords: typeof KEYWORDS_ENDPOINT
      pages: typeof PAGES_ENDPOINT
    }
    checkedAt: string
    market: {
      locationCode: number
      languageCode: string
    }
    period: {
      dateFrom: string
      dateTo: string
      requestedMonths: 12
      returnedMonths: number
    }
    providerCostUsd: number | null
    limits: {
      historyMonths: 12
      topKeywords: 20
      topPages: 10
    }
  }
}

export async function checkDataForSeoWebsiteTraffic(
  input: DataForSeoTrafficInput,
  dependencies: ProviderAdapterDependencies = {},
): Promise<DataForSeoTrafficResult> {
  const target = normalizeProviderDomain(input.target)
  const locationCode = validLocationCode(input.locationCode)
  const languageCode = validLanguageCode(input.languageCode)
  const checkedAt = providerCheckedAt(dependencies)
  const now = new Date(checkedAt)
  const period = twelveMonthPeriod(now)
  const authorization = basicAuthorization(input.login, input.password)
  const sharedTask = {
    target,
    location_code: locationCode,
    language_code: languageCode,
    ignore_synonyms: false,
    include_clickstream_data: false,
    tag: input.tag,
  }
  const historyPayload = await fetchProviderJson(
    HISTORY_ENDPOINT,
    {
      method: 'POST',
      headers: {
        authorization,
        accept: 'application/json',
        'content-type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify([
        {
          ...sharedTask,
          date_from: period.dateFrom,
          date_to: period.dateTo,
          correlate: true,
        },
      ]),
    },
    dependencies,
  )
  const historyTask = dataForSeoTask(historyPayload)
  validateMarketResult(historyTask.result, target, locationCode, languageCode)
  const history = normalizeHistory(historyTask.result.items)
  const warnings: DataForSeoTrafficResult['warnings'] = [
    {
      code: 'provider-estimate',
      message:
        'Traffic, keyword, and traffic value figures are DataForSEO estimates for the selected market. They are not owner-verified analytics.',
    },
  ]
  if (history.length === 0) {
    warnings.push({
      code: 'history-unavailable',
      message: 'DataForSEO did not return historical traffic for this domain.',
    })
  }

  const providerRequest = (body: Record<string, unknown>) => ({
    method: 'POST',
    headers: {
      authorization,
      accept: 'application/json',
      'content-type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify([{ ...sharedTask, ...body }]),
  })
  const [keywordSettled, pageSettled] = await Promise.allSettled([
    fetchProviderJson(
      KEYWORDS_ENDPOINT,
      providerRequest({
        item_types: ['organic'],
        historical_serp_mode: 'live',
        order_by: ['ranked_serp_element.serp_item.etv,desc'],
        limit: KEYWORD_LIMIT,
      }),
      dependencies,
    ),
    fetchProviderJson(
      PAGES_ENDPOINT,
      providerRequest({
        item_types: ['organic'],
        order_by: ['metrics.organic.etv,desc'],
        limit: PAGE_LIMIT,
      }),
      dependencies,
    ),
  ])

  let keywordCostUsd: number | null = null
  let topKeywords: DataForSeoTopKeyword[] = []
  try {
    if (keywordSettled.status === 'rejected') throw keywordSettled.reason
    const keywordTask = dataForSeoTask(keywordSettled.value)
    validateMarketResult(keywordTask.result, target, locationCode, languageCode)
    keywordCostUsd = keywordTask.costUsd
    topKeywords = normalizeKeywords(keywordTask.result.items, target)
  } catch {
    topKeywords = []
  }
  const keywordsAvailable = topKeywords.length > 0
  if (!keywordsAvailable) {
    warnings.push({
      code: 'keywords-unavailable',
      message: 'DataForSEO did not return the top keywords.',
    })
  }

  let pageCostUsd: number | null = null
  let topPages: DataForSeoTopPage[] = []
  let rankingPages: number | null = null
  try {
    if (pageSettled.status === 'rejected') throw pageSettled.reason
    const pageTask = dataForSeoTask(pageSettled.value)
    validateMarketResult(pageTask.result, target, locationCode, languageCode)
    pageCostUsd = pageTask.costUsd
    topPages = normalizePages(pageTask.result.items, target)
    rankingPages = topPages.length
      ? nonNegativeInteger(pageTask.result.total_count)
      : null
  } catch {
    topPages = []
  }
  const pagesAvailable = topPages.length > 0
  if (!pagesAvailable) {
    warnings.push({
      code: 'pages-unavailable',
      message: 'DataForSEO did not return the top pages.',
    })
  }

  const costParts = [historyTask.costUsd, keywordCostUsd, pageCostUsd].filter(
    (cost): cost is number => cost !== null,
  )
  const providerCostUsd =
    costParts.length > 0
      ? Number(costParts.reduce((sum, cost) => sum + cost, 0).toFixed(6))
      : null
  const dataStatus: ProviderDataStatus =
    history.length === 0
      ? keywordsAvailable || pagesAvailable
        ? 'partial'
        : 'unavailable'
      : keywordsAvailable && pagesAvailable
        ? 'complete'
        : 'partial'

  return {
    schema: 1,
    target,
    dataStatus,
    latest: history.at(-1) ?? null,
    history,
    topKeywords,
    topPages,
    rankingPages,
    warnings,
    provenance: {
      provider: 'dataforseo',
      endpoints: {
        history: HISTORY_ENDPOINT,
        keywords: KEYWORDS_ENDPOINT,
        pages: PAGES_ENDPOINT,
      },
      checkedAt,
      market: { locationCode, languageCode },
      period: {
        ...period,
        requestedMonths: MONTH_LIMIT,
        returnedMonths: history.length,
      },
      providerCostUsd,
      limits: {
        historyMonths: MONTH_LIMIT,
        topKeywords: KEYWORD_LIMIT,
        topPages: PAGE_LIMIT,
      },
    },
  }
}

const OVERVIEW_ENDPOINT =
  'https://api.dataforseo.com/v3/dataforseo_labs/google/domain_rank_overview/live'
const GAP_ENDPOINT =
  'https://api.dataforseo.com/v3/dataforseo_labs/google/domain_intersection/live'
// Searches read from the competitor's side of the gap, its strongest first,
// and the pages and searches shown from them.
const GAP_KEYWORDS = 100
const GAP_PAGES = 8
const GAP_PAGE_KEYWORDS = 3
const COMPETITOR_PAGES = 5

export type DataForSeoGapPage = {
  url: string
  // The competitor's estimated visits from searches the target doesn't
  // rank for in the top 100, summed over the searches read.
  estimatedOrganicTraffic: number
  keywords: number
  topKeywords: Array<{
    keyword: string
    searchVolume: number | null
    rankGroup: number | null
  }>
}

export type DataForSeoCompetitorTraffic = {
  domain: string
  dataStatus: ProviderDataStatus
  estimatedOrganicTraffic: number | null
  rankingResults: number | null
  topTen: number | null
  estimatedTrafficValueUsd: number | null
  topPages: DataForSeoTopPage[]
  // The competitor's pages that win searches the target has no ranking
  // for, by the visits those searches bring them. Searches that name the
  // competitor are left out.
  gapPages: DataForSeoGapPage[]
  gapKeywordsRead: number
  providerCostUsd: number | null
}

// One competitor next to the target: its traffic this month, its top pages
// and the searches it wins that the target doesn't rank for. Three calls,
// about $0.04, and no twelve-month history, which costs $0.13 on its own.
export async function checkDataForSeoCompetitorTraffic(
  input: DataForSeoTrafficInput & { competitor: string },
  dependencies: ProviderAdapterDependencies = {},
): Promise<DataForSeoCompetitorTraffic> {
  const target = normalizeProviderDomain(input.target)
  const domain = normalizeProviderDomain(input.competitor)
  const locationCode = validLocationCode(input.locationCode)
  const languageCode = validLanguageCode(input.languageCode)
  const authorization = basicAuthorization(input.login, input.password)
  const request = (body: Record<string, unknown>) => ({
    method: 'POST',
    headers: {
      authorization,
      accept: 'application/json',
      'content-type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify([
      {
        location_code: locationCode,
        language_code: languageCode,
        ...body,
        tag: input.tag,
      },
    ]),
  })
  const [overviewSettled, pagesSettled, gapSettled] = await Promise.allSettled([
    fetchProviderJson(
      OVERVIEW_ENDPOINT,
      request({ target: domain }),
      dependencies,
    ),
    fetchProviderJson(
      PAGES_ENDPOINT,
      request({
        target: domain,
        item_types: ['organic'],
        order_by: ['metrics.organic.etv,desc'],
        limit: COMPETITOR_PAGES,
      }),
      dependencies,
    ),
    fetchProviderJson(
      GAP_ENDPOINT,
      request({
        target1: domain,
        target2: target,
        intersections: false,
        item_types: ['organic'],
        filters: [['first_domain_serp_element.etv', '>', 0]],
        order_by: ['first_domain_serp_element.etv,desc'],
        limit: GAP_KEYWORDS,
      }),
      dependencies,
    ),
  ])
  const costs: number[] = []
  const task = (settled: PromiseSettledResult<unknown>) => {
    if (settled.status === 'rejected') return null
    try {
      const value = dataForSeoTask(settled.value)
      if (
        value.result.location_code !== locationCode ||
        value.result.language_code !== languageCode
      ) {
        return null
      }
      if (value.costUsd !== null) costs.push(value.costUsd)
      return value.result
    } catch {
      return null
    }
  }

  const overview = task(overviewSettled)
  const firstItem =
    overview?.target === domain && Array.isArray(overview.items)
      ? overview.items[0]
      : undefined
  const organic =
    isRecord(firstItem) && isRecord(firstItem.metrics)
      ? isRecord(firstItem.metrics.organic)
        ? firstItem.metrics.organic
        : undefined
      : undefined

  const pagesResult = task(pagesSettled)
  const topPages =
    pagesResult?.target === domain
      ? normalizePages(pagesResult.items, domain).slice(0, COMPETITOR_PAGES)
      : []

  const gapResult = task(gapSettled)
  const gapItems =
    gapResult?.target1 === domain &&
    gapResult.target2 === target &&
    Array.isArray(gapResult.items)
      ? gapResult.items
      : null
  const gapPages = gapItems ? normalizeGap(gapItems, domain) : []

  const known = [organic, gapItems].filter(Boolean).length
  return {
    domain,
    dataStatus: known === 2 ? 'complete' : known ? 'partial' : 'unavailable',
    estimatedOrganicTraffic: nonNegativeNumber(organic?.etv),
    rankingResults: nonNegativeInteger(organic?.count),
    topTen: organic
      ? sumKnownIntegers([organic.pos_1, organic.pos_2_3, organic.pos_4_10])
      : null,
    estimatedTrafficValueUsd: nonNegativeNumber(
      organic?.estimated_paid_traffic_cost,
    ),
    topPages,
    gapPages,
    gapKeywordsRead: gapItems?.length ?? 0,
    providerCostUsd: costs.length
      ? Number(costs.reduce((sum, cost) => sum + cost, 0).toFixed(6))
      : null,
  }
}

// The words in a domain's name, such as "typeform" for typeform.com, which
// make a search about that brand rather than a topic another site can win.
export function brandWord(domain: string): string {
  return domain.split('.')[0]?.toLowerCase() ?? domain
}

function normalizeGap(items: unknown[], domain: string): DataForSeoGapPage[] {
  const brand = brandWord(domain)
  const pages = new Map<
    string,
    {
      traffic: number
      keywords: Array<{
        keyword: string
        searchVolume: number | null
        rankGroup: number | null
        etv: number
      }>
    }
  >()
  for (const item of items) {
    if (!isRecord(item) || !isRecord(item.keyword_data)) continue
    const keyword = item.keyword_data.keyword
    const serp = item.first_domain_serp_element
    if (
      typeof keyword !== 'string' ||
      !keyword.trim() ||
      keyword.length > 500 ||
      hasControlCharacters(keyword) ||
      !isRecord(serp) ||
      serp.type !== 'organic'
    ) {
      continue
    }
    // A search that names the competitor is about the competitor.
    if (
      brand.length >= 3 &&
      keyword.toLowerCase().replace(/\s+/gu, '').includes(brand)
    ) {
      continue
    }
    const url = safeRankingUrl(serp.url, domain)
    const etv = nonNegativeNumber(serp.etv)
    if (!url || etv === null) continue
    // Subdomains such as help., community. or a form builder's hosted forms
    // are often written by users, not pages the competitor chose to write.
    if (new URL(url).hostname.replace(/^www\./u, '') !== domain) continue
    const info = isRecord(item.keyword_data.keyword_info)
      ? item.keyword_data.keyword_info
      : undefined
    const page = pages.get(url) ?? { traffic: 0, keywords: [] }
    page.traffic += etv
    page.keywords.push({
      keyword: keyword.trim(),
      searchVolume: nonNegativeInteger(info?.search_volume),
      rankGroup: nonNegativeInteger(serp.rank_group),
      etv,
    })
    pages.set(url, page)
  }
  return [...pages]
    .map(([url, page]) => ({
      url,
      estimatedOrganicTraffic: Number(page.traffic.toFixed(2)),
      keywords: page.keywords.length,
      topKeywords: page.keywords
        .sort(
          (left, right) =>
            right.etv - left.etv ||
            codepointCompare(left.keyword, right.keyword),
        )
        .slice(0, GAP_PAGE_KEYWORDS)
        .map(({ etv: _, ...keyword }) => keyword),
    }))
    .filter((page) => page.estimatedOrganicTraffic >= 1)
    .sort(
      (left, right) =>
        right.estimatedOrganicTraffic - left.estimatedOrganicTraffic ||
        codepointCompare(left.url, right.url),
    )
    .slice(0, GAP_PAGES)
}

function validLocationCode(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > 999_999_999) {
    throw new ProviderAdapterError(
      'invalid-request',
      'Choose a valid DataForSEO location.',
    )
  }
  return value
}

function validLanguageCode(value: string): string {
  if (typeof value !== 'string') {
    throw new ProviderAdapterError(
      'invalid-request',
      'Choose a valid DataForSEO language.',
    )
  }
  const normalized = value.trim().toLowerCase()
  if (!/^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/u.test(normalized)) {
    throw new ProviderAdapterError(
      'invalid-request',
      'Choose a valid DataForSEO language.',
    )
  }
  return normalized
}

function validateMarketResult(
  result: Record<string, unknown>,
  target: string,
  locationCode: number,
  languageCode: string,
): void {
  if (
    result.target !== target ||
    result.location_code !== locationCode ||
    result.language_code !== languageCode
  ) {
    throw new ProviderAdapterError(
      'invalid-response',
      'DataForSEO returned an invalid response.',
    )
  }
}

function twelveMonthPeriod(now: Date): { dateFrom: string; dateTo: string } {
  const dateFrom = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1),
  )
  return {
    dateFrom: dateFrom.toISOString().slice(0, 10),
    dateTo: now.toISOString().slice(0, 10),
  }
}

function normalizeHistory(value: unknown): DataForSeoTrafficMonth[] {
  if (!Array.isArray(value)) return []
  const byMonth = new Map<string, DataForSeoTrafficMonth>()
  for (const item of value) {
    if (!isRecord(item)) continue
    const year = item.year
    const month = item.month
    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      (year as number) < 2020 ||
      (year as number) > 3000 ||
      (month as number) < 1 ||
      (month as number) > 12
    ) {
      continue
    }
    const metrics = isRecord(item.metrics) ? item.metrics : undefined
    const organic = isRecord(metrics?.organic) ? metrics.organic : undefined
    if (!organic) continue
    const monthKey = `${year}-${String(month).padStart(2, '0')}`
    const candidate: DataForSeoTrafficMonth = {
      month: monthKey,
      estimatedOrganicTraffic: nonNegativeNumber(organic.etv),
      rankingResults: nonNegativeInteger(organic.count),
      estimatedTrafficValueUsd: nonNegativeNumber(
        organic.estimated_paid_traffic_cost,
      ),
      positions: {
        first: nonNegativeInteger(organic.pos_1),
        secondToThird: nonNegativeInteger(organic.pos_2_3),
        fourthToTenth: nonNegativeInteger(organic.pos_4_10),
        eleventhToTwentieth: nonNegativeInteger(organic.pos_11_20),
        twentyFirstToHundredth: sumKnownIntegers([
          organic.pos_21_30,
          organic.pos_31_40,
          organic.pos_41_50,
          organic.pos_51_60,
          organic.pos_61_70,
          organic.pos_71_80,
          organic.pos_81_90,
          organic.pos_91_100,
        ]),
      },
      movement: {
        new: nonNegativeInteger(organic.is_new),
        up: nonNegativeInteger(organic.is_up),
        down: nonNegativeInteger(organic.is_down),
        lost: nonNegativeInteger(organic.is_lost),
      },
    }
    const previous = byMonth.get(monthKey)
    if (!previous || JSON.stringify(candidate) < JSON.stringify(previous)) {
      byMonth.set(monthKey, candidate)
    }
  }
  return [...byMonth.values()]
    .sort((left, right) => codepointCompare(left.month, right.month))
    .slice(-MONTH_LIMIT)
}

function sumKnownIntegers(values: unknown[]): number | null {
  const numbers = values.map(nonNegativeInteger)
  if (numbers.some((number) => number === null)) return null
  const total = (numbers as number[]).reduce((sum, number) => sum + number, 0)
  return Number.isSafeInteger(total) ? total : null
}

function normalizeKeywords(
  value: unknown,
  target: string,
): DataForSeoTopKeyword[] {
  if (!Array.isArray(value)) return []
  const keywords: DataForSeoTopKeyword[] = []
  for (const item of value) {
    if (!isRecord(item) || !isRecord(item.keyword_data)) continue
    const keyword = item.keyword_data.keyword
    if (
      typeof keyword !== 'string' ||
      !keyword.trim() ||
      keyword.length > 500 ||
      hasControlCharacters(keyword) ||
      !isRecord(item.ranked_serp_element) ||
      !isRecord(item.ranked_serp_element.serp_item)
    ) {
      continue
    }
    const keywordInfo = isRecord(item.keyword_data.keyword_info)
      ? item.keyword_data.keyword_info
      : undefined
    const serpItem = item.ranked_serp_element.serp_item
    if (serpItem.type !== 'organic') continue
    keywords.push({
      keyword: keyword.trim(),
      searchVolume: nonNegativeInteger(keywordInfo?.search_volume),
      rankGroup: nonNegativeInteger(serpItem.rank_group),
      rankAbsolute: nonNegativeInteger(serpItem.rank_absolute),
      rankingUrl: safeRankingUrl(serpItem.url, target),
      estimatedOrganicTraffic: nonNegativeNumber(serpItem.etv),
      estimatedTrafficValueUsd: nonNegativeNumber(
        serpItem.estimated_paid_traffic_cost,
      ),
    })
  }

  return keywords
    .sort((left, right) => {
      const traffic =
        (right.estimatedOrganicTraffic ?? -1) -
        (left.estimatedOrganicTraffic ?? -1)
      return traffic || codepointCompare(left.keyword, right.keyword)
    })
    .slice(0, KEYWORD_LIMIT)
}

function normalizePages(value: unknown, target: string): DataForSeoTopPage[] {
  if (!Array.isArray(value)) return []
  const pages = new Map<string, DataForSeoTopPage>()
  for (const item of value) {
    if (!isRecord(item) || !isRecord(item.metrics)) continue
    const organic = isRecord(item.metrics.organic)
      ? item.metrics.organic
      : undefined
    const url = safeRankingUrl(item.page_address, target)
    if (!organic || !url || pages.has(url)) continue
    pages.set(url, {
      url,
      estimatedOrganicTraffic: nonNegativeNumber(organic.etv),
      rankingResults: nonNegativeInteger(organic.count),
      topThree: sumKnownIntegers([organic.pos_1, organic.pos_2_3]),
      estimatedTrafficValueUsd: nonNegativeNumber(
        organic.estimated_paid_traffic_cost,
      ),
    })
  }
  return [...pages.values()]
    .sort((left, right) => {
      const traffic =
        (right.estimatedOrganicTraffic ?? -1) -
        (left.estimatedOrganicTraffic ?? -1)
      return traffic || codepointCompare(left.url, right.url)
    })
    .slice(0, PAGE_LIMIT)
}

export function safeRankingUrl(value: unknown, target: string): string | null {
  const normalized = safeHttpUrl(value)
  if (!normalized) return null
  const hostname = new URL(normalized).hostname
    .toLowerCase()
    .replace(/^www\./u, '')
  return hostname === target || hostname.endsWith(`.${target}`)
    ? normalized
    : null
}

function codepointCompare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

export function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const codepoint = character.codePointAt(0)
    if (codepoint !== undefined && (codepoint < 32 || codepoint === 127)) {
      return true
    }
  }
  return false
}
