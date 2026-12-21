import {
  CHECKED_SERP,
  DATAFORSEO_TAG_HEADER,
  dataForSeoLanguage,
  dataForSeoMarket,
  dataForSeoSerp,
  dataForSeoTask,
  GOTO,
  research,
  runResearch,
  titleWords,
  toolTag,
} from '@seo/core/commands'
import { checkDataForSeoBacklinks } from './dataforseo-backlinks.ts'
import {
  checkDataForSeoCompetitorTraffic,
  checkDataForSeoWebsiteTraffic,
} from './dataforseo-traffic.ts'
import {
  checkDomainRating,
  DOMAIN_RATING_LIMITS,
} from './domain-rating-check.ts'
import { exactFields, record } from './http.ts'
import { checkKeywordGap, KEYWORD_GAP_LIMITS } from './keyword-gap-check.ts'
import {
  handleProtectedTool,
  type ProtectedToolParsedInput,
} from './protected-tool-handler.ts'
import { normalizeProviderDomain } from './provider-adapter.ts'
import { checkSpamLinks } from './spam-links.ts'
import { markGapFit } from './traffic-gap-fit.ts'

type TargetInput = { target: string }
type TrafficInput = {
  target: string
  // Up to MAX_TRAFFIC_COMPETITORS other domains to set beside the target.
  competitors: string[]
  locationCode: number
  languageCode: string
}

const MAX_TRAFFIC_COMPETITORS = 2
const TRAFFIC_MARKETS = new Map<number, string>([
  [2840, 'en'],
  [2826, 'en'],
  [2124, 'en'],
  [2036, 'en'],
  [2356, 'en'],
  [2276, 'de'],
  [2250, 'fr'],
  [2724, 'es'],
  [2380, 'it'],
  [2528, 'nl'],
])

function parseTarget(value: unknown): ProtectedToolParsedInput<TargetInput> {
  const input = record(value)
  exactFields(input, ['target', 'turnstileToken'])
  if (
    typeof input.target !== 'string' ||
    typeof input.turnstileToken !== 'string'
  ) {
    throw new TypeError('Invalid request.')
  }
  return {
    target: input.target,
    turnstileToken: input.turnstileToken,
    providerInput: { target: input.target },
  }
}

// A site, its competitors and a market, for the traffic and keyword gap
// checks. At most max competitors.
function parseTraffic(
  value: unknown,
  max = MAX_TRAFFIC_COMPETITORS,
): ProtectedToolParsedInput<TrafficInput> {
  const input = record(value)
  exactFields(input, [
    'target',
    'turnstileToken',
    'locationCode',
    'languageCode',
    'competitors',
  ])
  if (
    typeof input.target !== 'string' ||
    typeof input.turnstileToken !== 'string' ||
    !Number.isSafeInteger(input.locationCode) ||
    typeof input.languageCode !== 'string'
  ) {
    throw new TypeError('Invalid request.')
  }
  const locationCode = input.locationCode as number
  const languageCode = input.languageCode.trim().toLowerCase()
  if (TRAFFIC_MARKETS.get(locationCode) !== languageCode) {
    throw new TypeError('Invalid market.')
  }
  const raw = input.competitors ?? []
  if (
    !Array.isArray(raw) ||
    raw.length > max ||
    raw.some((item) => typeof item !== 'string' || item.length > 253)
  ) {
    throw new TypeError('Invalid competitors.')
  }
  const target = normalizeProviderDomain(input.target)
  const competitors = [
    ...new Set((raw as string[]).map((item) => normalizeProviderDomain(item))),
  ].filter((domain) => domain !== target)
  return {
    target: input.target,
    turnstileToken: input.turnstileToken,
    providerInput: { target, competitors, locationCode, languageCode },
  }
}

export function dailyLimit(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 100_000) {
    return 0
  }
  return parsed
}

export function allowLocalTurnstileTest(request: Request): boolean {
  const hostname = new URL(request.url).hostname
  return hostname === 'localhost' || hostname === '127.0.0.1'
}

export function handleSpamScore(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'spam-score',
    providerDailyLimit: dailyLimit(env.DATAFORSEO_SPAM_DAILY_PROVIDER_LIMIT),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseTarget,
    provider: ({ target }) =>
      checkSpamLinks({
        target,
        login: env.DATAFORSEO_LOGIN,
        password: env.DATAFORSEO_PASSWORD,
        tag: toolTag('spam-score'),
      }),
  })
}

type BacklinksInput = { target: string; competitor?: string }

// The target, plus an optional competitor domain for the link gap.
function parseBacklinks(
  value: unknown,
): ProtectedToolParsedInput<BacklinksInput> {
  const input = record(value)
  exactFields(input, ['target', 'turnstileToken', 'competitor'])
  if (
    typeof input.target !== 'string' ||
    typeof input.turnstileToken !== 'string' ||
    (input.competitor !== undefined &&
      (typeof input.competitor !== 'string' || input.competitor.length > 253))
  ) {
    throw new TypeError('Invalid request.')
  }
  const competitor = input.competitor?.trim()
  // A competitor that isn't a public domain fails here, before Turnstile
  // and the quota, not after the provider is paid.
  if (competitor) normalizeProviderDomain(competitor)
  return {
    target: input.target,
    turnstileToken: input.turnstileToken,
    providerInput: competitor
      ? { target: input.target, competitor }
      : { target: input.target },
  }
}

export function handleBacklinks(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'backlinks',
    providerDailyLimit: dailyLimit(
      env.DATAFORSEO_BACKLINKS_DAILY_PROVIDER_LIMIT,
    ),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseBacklinks,
    provider: ({ target, competitor }) =>
      checkDataForSeoBacklinks({
        target,
        competitor,
        login: env.DATAFORSEO_LOGIN,
        password: env.DATAFORSEO_PASSWORD,
        tag: toolTag('backlinks'),
      }),
  })
}

type DomainRatingInput = { target: string; competitors: string[] }

// The site, plus up to three competitors; none means the check suggests them.
function parseDomainRating(
  value: unknown,
): ProtectedToolParsedInput<DomainRatingInput> {
  const input = record(value)
  exactFields(input, ['target', 'turnstileToken', 'competitors'])
  const competitors = input.competitors ?? []
  if (
    typeof input.target !== 'string' ||
    typeof input.turnstileToken !== 'string' ||
    !Array.isArray(competitors) ||
    competitors.length > DOMAIN_RATING_LIMITS.competitors ||
    competitors.some(
      (domain) => typeof domain !== 'string' || domain.length > 253,
    )
  ) {
    throw new TypeError('Invalid request.')
  }
  const typed = (competitors as string[])
    .map((domain) => domain.trim())
    .filter(Boolean)
  // A domain that isn't public fails here, before Turnstile and the quota.
  normalizeProviderDomain(input.target)
  for (const domain of typed) normalizeProviderDomain(domain)
  return {
    target: input.target,
    turnstileToken: input.turnstileToken,
    providerInput: { target: input.target, competitors: typed },
  }
}

export function handleDomainRating(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'domain-rating',
    providerDailyLimit: dailyLimit(env.DATAFORSEO_RATING_DAILY_PROVIDER_LIMIT),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseDomainRating,
    provider: ({ target, competitors }) =>
      checkDomainRating({
        target,
        competitors,
        login: env.DATAFORSEO_LOGIN,
        password: env.DATAFORSEO_PASSWORD,
        tag: toolTag('domain-rating'),
        ahrefsKey: env.AHREFS_API_KEY,
      }),
  })
}

export function handleWebsiteTraffic(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'website-traffic',
    providerDailyLimit: dailyLimit(env.DATAFORSEO_TRAFFIC_DAILY_PROVIDER_LIMIT),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseTraffic,
    provider: async ({ target, competitors, locationCode, languageCode }) => {
      const market = {
        target,
        login: env.DATAFORSEO_LOGIN,
        password: env.DATAFORSEO_PASSWORD,
        tag: toolTag('website-traffic'),
        locationCode,
        languageCode,
      }
      const [own, ...others] = await Promise.all([
        checkDataForSeoWebsiteTraffic(market),
        ...competitors.map((competitor) =>
          checkDataForSeoCompetitorTraffic({ ...market, competitor }),
        ),
      ])
      if (!others.length) return { ...own, competitors: [] }
      const ownDomain = normalizeProviderDomain(target)
      const judged = await markGapFit(
        {
          domain: ownDomain,
          keywords: own.topKeywords.map((row) => row.keyword),
          pages: (own.topPages ?? []).map((page) => page.url),
        },
        others,
        env,
      )
      return { ...own, ...judged }
    },
  })
}

// Research lookups for the SERP checker page. They
// run the same research as the agent's seo research command, on the site's
// DataForSEO account, so the free page shows exactly what a person gets.
export const RESEARCH_COUNTRIES = [
  'us',
  'gb',
  'ca',
  'au',
  'in',
  'de',
  'fr',
  'es',
  'it',
  'nl',
] as const

type SerpInput = { keyword: string; country: string }

function country(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !RESEARCH_COUNTRIES.includes(value as (typeof RESEARCH_COUNTRIES)[number])
  ) {
    throw new TypeError('Invalid market.')
  }
  return value
}

export function parseSerp(value: unknown): ProtectedToolParsedInput<SerpInput> {
  const input = record(value)
  exactFields(input, ['target', 'turnstileToken', 'country'])
  if (
    typeof input.target !== 'string' ||
    typeof input.turnstileToken !== 'string'
  ) {
    throw new TypeError('Invalid request.')
  }
  const keyword = input.target.trim().replace(/\s+/gu, ' ')
  if (!keyword || keyword.length > 200) throw new TypeError('Invalid keyword.')
  return {
    target: keyword,
    turnstileToken: input.turnstileToken,
    providerInput: { keyword, country: country(input.country) },
  }
}

async function researchRows(
  env: Cloudflare.Env,
  input: {
    action: 'serp'
    target?: string
    keywords?: string[]
    country: string
    depth?: number
  },
) {
  const { data } = await runResearch(
    { provider: 'dataforseo', ...input },
    new Headers({
      'x-dataforseo-login': env.DATAFORSEO_LOGIN,
      'x-dataforseo-password': env.DATAFORSEO_PASSWORD,
      [DATAFORSEO_TAG_HEADER]: toolTag('serp-checker'),
    }),
    // The free tools show live results, so nothing is read from a saved run.
    { drKey: env.AHREFS_API_KEY, call: () => '', store: null },
  )
  const result = data as Record<string, unknown>
  return {
    action: input.action,
    target: input.target ?? input.keywords?.[0] ?? '',
    country: input.country,
    rows: result.rows,
    total: result.total,
    partial: result.partial,
    leftOut: result.leftOut,
    targetDomainRating: result.targetDomainRating,
    checkedAt: new Date().toISOString(),
  }
}

export function handleCompetitorKeywords(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'competitor-keywords',
    providerDailyLimit: dailyLimit(
      env.DATAFORSEO_RESEARCH_DAILY_PROVIDER_LIMIT,
    ),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: (value) => parseTraffic(value, KEYWORD_GAP_LIMITS.competitors),
    provider: (input) =>
      checkKeywordGap(
        {
          ...input,
          login: env.DATAFORSEO_LOGIN,
          password: env.DATAFORSEO_PASSWORD,
          tag: toolTag('competitor-keywords'),
        },
        env,
      ),
  })
}

export function handleSerpChecker(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'serp-checker',
    providerDailyLimit: dailyLimit(
      env.DATAFORSEO_RESEARCH_DAILY_PROVIDER_LIMIT,
    ),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseSerp,
    provider: ({ keyword, country }) =>
      researchRows(env, {
        action: 'serp',
        keywords: [keyword],
        country,
        depth: 30,
      }),
  })
}

// The title tag word counter and the People Also Ask finder read one live
// results page each on the site's DataForSEO account, without the paid
// domain rank lookup neither page shows.
const TITLE_DEPTH = 50

function serpKeys(env: Cloudflare.Env, tool: string): string[] {
  return [env.DATAFORSEO_LOGIN, env.DATAFORSEO_PASSWORD, toolTag(tool)]
}

async function liveSerp(
  env: Cloudflare.Env,
  tool: string,
  input: {
    keyword: string
    country: string
    depth: number
    paa?: number
  },
) {
  return research(
    'dataforseo',
    new Headers({
      'x-dataforseo-login': env.DATAFORSEO_LOGIN,
      'x-dataforseo-password': env.DATAFORSEO_PASSWORD,
      [DATAFORSEO_TAG_HEADER]: toolTag(tool),
    }),
    {
      action: 'serp',
      keywords: [input.keyword],
      target: '',
      country: input.country,
      depth: input.depth,
      limit: input.depth,
      noRank: true,
      ...(input.paa ? { peopleAlsoAskDepth: input.paa } : {}),
    },
  )
}

export function handleTitleWords(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'title-words',
    providerDailyLimit: dailyLimit(
      env.DATAFORSEO_RESEARCH_DAILY_PROVIDER_LIMIT,
    ),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseSerp,
    provider: async ({ keyword, country }) => {
      const serp = await liveSerp(env, 'title-words', {
        keyword,
        country,
        depth: TITLE_DEPTH,
      })
      const results = serp.rows
        .filter((row) => typeof row.title === 'string' && row.title)
        .map((row) => ({
          position: typeof row.position === 'number' ? row.position : null,
          title: String(row.title),
          domain: typeof row.domain === 'string' ? row.domain : null,
        }))
      return {
        keyword,
        country,
        ...titleWords(results.map((row) => row.title)),
        results,
        partial: serp.partial,
        checkedAt: new Date().toISOString(),
      }
    },
  })
}

// Google answers most People Also Ask questions with its own AI text, so
// the page for each question is the first result when the question itself
// is searched. Google links most results through its own redirect, which
// DataForSEO resolves (resolve_goto_urls); we never follow those links
// ourselves, so one it could not resolve leaves the page unknown, with
// only its site.
const PAA_QUESTIONS = 5

async function answeringPage(
  env: Cloudflare.Env,
  question: string,
  country: string,
): Promise<{
  url: string | null
  domain: string | null
  title: string | null
}> {
  try {
    const done = await dataForSeoTask(
      serpKeys(env, 'people-also-ask'),
      'v3/serp/google/organic/live/advanced',
      {
        ...(await dataForSeoMarket(
          serpKeys(env, 'people-also-ask'),
          country,
          dataForSeoLanguage(country),
        )),
        keyword: question,
        depth: 10,
        resolve_goto_urls: true,
        ...CHECKED_SERP,
      },
    )
    const items = (done.result?.items ?? []) as Record<string, unknown>[]
    const first = items.find(
      (item) => item.type === 'organic' || item.type === 'featured_snippet',
    )
    const row = dataForSeoSerp(question, items).rows[0]
    if (!first || !row) return { url: null, domain: null, title: null }
    const raw = typeof first.url === 'string' ? first.url : ''
    const url = raw && !GOTO.test(raw) ? raw : null
    const host = url ? new URL(url).hostname : null
    return {
      url,
      domain: host ?? (typeof row.domain === 'string' ? row.domain : null),
      title: typeof row.title === 'string' ? row.title : null,
    }
  } catch {
    return { url: null, domain: null, title: null }
  }
}

// Each page's estimated monthly organic traffic, from one bulk DataForSEO
// call. A page DataForSEO has no data for stays null (unknown), and a
// failed call leaves every page unknown rather than zero.
async function pageTraffic(
  env: Cloudflare.Env,
  urls: string[],
  country: string,
): Promise<{ traffic: Map<string, number>; failed: boolean }> {
  const traffic = new Map<string, number>()
  if (!urls.length) return { traffic, failed: false }
  try {
    const done = await dataForSeoTask(
      serpKeys(env, 'people-also-ask'),
      'v3/dataforseo_labs/google/bulk_traffic_estimation/live',
      {
        ...(await dataForSeoMarket(
          serpKeys(env, 'people-also-ask'),
          country,
          dataForSeoLanguage(country),
        )),
        targets: urls,
        item_types: ['organic'],
      },
    )
    const items = (done.result?.items ?? []) as Record<string, unknown>[]
    for (const item of items) {
      const organic = (item.metrics as Record<string, unknown> | undefined)
        ?.organic as Record<string, unknown> | undefined
      if (typeof item.target === 'string' && typeof organic?.etv === 'number') {
        traffic.set(item.target.toLowerCase(), Math.round(organic.etv))
      }
    }
    return { traffic, failed: false }
  } catch {
    return { traffic, failed: true }
  }
}

// The SEO ROI calculator's lookup: volume, difficulty, cost per click and
// whether Google shows an AI Overview, for up to 20 searches in one
// keyword overview call. The forecast itself runs in the browser.
export const ROI_KEYWORDS = 20

type RoiInput = { keywords: string[]; country: string }

export function parseRoi(value: unknown): ProtectedToolParsedInput<RoiInput> {
  const input = record(value)
  exactFields(input, ['keywords', 'turnstileToken', 'country'])
  if (
    !Array.isArray(input.keywords) ||
    typeof input.turnstileToken !== 'string'
  ) {
    throw new TypeError('Invalid request.')
  }
  const keywords = [
    ...new Set(
      input.keywords.map((keyword) => {
        if (typeof keyword !== 'string') throw new TypeError('Invalid keyword.')
        const clean = keyword.trim().replace(/\s+/gu, ' ').toLowerCase()
        if (!clean || clean.length > 80) throw new TypeError('Invalid keyword.')
        return clean
      }),
    ),
  ]
  if (keywords.length === 0 || keywords.length > ROI_KEYWORDS) {
    throw new TypeError('Invalid keywords.')
  }
  return {
    target: keywords.join('\n'),
    turnstileToken: input.turnstileToken,
    providerInput: { keywords, country: country(input.country) },
  }
}

const finite = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

export function handleSeoRoi(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'seo-roi',
    providerDailyLimit: dailyLimit(
      env.DATAFORSEO_RESEARCH_DAILY_PROVIDER_LIMIT,
    ),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseRoi,
    provider: async ({ keywords, country }) => {
      const done = await dataForSeoTask(
        serpKeys(env, 'seo-roi'),
        'v3/dataforseo_labs/google/keyword_overview/live',
        {
          ...(await dataForSeoMarket(
            serpKeys(env, 'seo-roi'),
            country,
            dataForSeoLanguage(country),
          )),
          keywords,
          include_serp_info: true,
        },
      )
      const found = new Map<string, Record<string, unknown>>()
      for (const item of (done.result?.items ?? []) as Record<
        string,
        unknown
      >[]) {
        if (typeof item.keyword === 'string') {
          found.set(item.keyword.toLowerCase(), item)
        }
      }
      return {
        country,
        // A search DataForSEO has no data for is left out of its answer, so
        // it comes back with unknown figures, never as zero searches.
        rows: keywords.map((keyword) => {
          const item = found.get(keyword)
          const info = item?.keyword_info as Record<string, unknown> | undefined
          const properties = item?.keyword_properties as
            | Record<string, unknown>
            | undefined
          const serp = item?.serp_info as Record<string, unknown> | undefined
          const types = serp?.serp_item_types
          return {
            keyword,
            volume: finite(info?.search_volume),
            difficulty: finite(properties?.keyword_difficulty),
            cpc: finite(info?.cpc),
            aiOverview: Array.isArray(types)
              ? types.includes('ai_overview')
              : null,
          }
        }),
        checkedAt: new Date().toISOString(),
      }
    },
  })
}

export function handlePeopleAlsoAsk(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'people-also-ask',
    providerDailyLimit: dailyLimit(
      env.DATAFORSEO_RESEARCH_DAILY_PROVIDER_LIMIT,
    ),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseSerp,
    provider: async ({ keyword, country }) => {
      // Opening the first questions makes Google show a few more.
      // No link resolving here: a question whose page is behind a Google
      // redirect is looked up again below, where DataForSEO resolves it.
      const serp = await liveSerp(env, 'people-also-ask', {
        keyword,
        country,
        depth: 10,
        paa: 1,
      })
      const asked = (serp.peopleAlsoAsk?.[0]?.questions ?? []).slice(
        0,
        PAA_QUESTIONS,
      )
      const pages = await Promise.all(
        asked.map((item) =>
          item.url
            ? { url: item.url, domain: item.domain, title: item.title }
            : answeringPage(env, item.question, country),
        ),
      )
      const urls = [
        ...new Set(pages.map((page) => page.url).filter((url) => url !== null)),
      ]
      const { traffic, failed } = await pageTraffic(env, urls, country)
      return {
        keyword,
        country,
        questions: asked.map((item, index) => {
          const page = pages[index]
          return {
            question: item.question,
            aiAnswer: item.aiAnswer,
            // Google linked this page in the answer box itself.
            linked: item.url !== null,
            url: page?.url ?? null,
            domain: page?.domain ?? null,
            title: page?.title ?? null,
            traffic: page?.url
              ? (traffic.get(page.url.toLowerCase()) ?? null)
              : null,
          }
        }),
        // The same results page's People also search for box.
        relatedSearches: serp.relatedSearches?.[0]?.searches ?? [],
        trafficFailed: failed,
        partial: serp.partial,
        checkedAt: new Date().toISOString(),
      }
    },
  })
}
