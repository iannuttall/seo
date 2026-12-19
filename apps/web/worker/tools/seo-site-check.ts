// The free SEO checker's site check: the page someone enters, checked in
// full, then up to 25 pages from its sitemap and links run through the same
// crawl audit as `seo crawl`, the internal links those pages share, the AI
// search crawlers robots.txt turns away and Google's speed data for the
// page. It fetches nothing but the site and PageSpeed Insights, so it costs
// nothing per run beyond the Worker.

import { AI_BOTS } from '@seo/core/commands'
import {
  auditCrawlPages,
  type CrawlIssue,
  type CrawlPageSnapshot,
  explainRule,
  type PageFetchResult,
  snapshotFetchedPage,
} from '@seo/core/crawl-audit'
import { readJson } from '@seo/core/hosted'
import {
  parseRobotsTxt,
  type RobotsDocument,
  testRobotsUrl,
} from '../../src/lib/robots-txt-validator.ts'
import { spread } from './agent-readiness.ts'
import { jsonResponse } from './http.ts'
import { parsePublicUrl, tracePage } from './page-signals.ts'
import { fetchRobotsTxt } from './robots-txt.ts'
import { checkSeo, type SeoCheckerResult } from './seo-checker.ts'
import { readRequest, ToolFetchError, ToolInputError } from './serp-preview.ts'
import {
  importSitemap,
  isBrowserRequestFromSameSite,
  parseSitemapUrl,
  type SitemapFetcher,
} from './sitemap.ts'

export const SEO_SITE_LIMITS = Object.freeze({
  pages: 25,
  linkChecks: 60,
  concurrency: 5,
  pageBytes: 1_048_576,
  pageMilliseconds: 8_000,
  speedMilliseconds: 50_000,
  speedBytes: 200_000,
  cacheSeconds: 3_600,
})

const USER_AGENT = 'SEO-Checker/1.0 (+https://seoskill.dev/tools/seo-checker)'

// Rules this check can't judge. A page that looks orphaned or deep in a
// sample of 25 is usually linked from a page outside the sample, and the
// page fetch keeps no compression or HSTS header to test.
const SAMPLE_UNSAFE = new Set([
  'orphan_page',
  'no_compression',
  'hsts_missing',
  'deep_page',
  'crawl_single_page_reach',
  'query_coverage_missing',
])

// Points a problem can cost, by its severity in the shared rules. A problem
// on one page in 25 costs half; on every page, all of it. A judgement call
// (the rules call it review) costs half again.
const WEIGHT = { high: 12, medium: 5, low: 2 } as const
// A page Google can't index caps the score, whatever else passes.
const BLOCKED_CAP = 40

export type SiteIssue = {
  ruleId: string
  title: string
  severity: 'high' | 'medium' | 'low'
  review: boolean
  whyItMatters: string
  howToFix: string
  // Every affected URL with what was found there, first 10.
  urls: Array<{ url: string; detail?: string }>
  pagesAffected: number
  points: number
}

export type SiteSpeed =
  | { state: 'pending' }
  | { state: 'unavailable'; reason: string }
  | {
      state: 'done'
      // field: Chrome users' data for this page; origin: for the whole site;
      // lab: Google's test load on a phone, when Chrome has too few visits
      // to report. It gives only the performance score.
      source: 'field' | 'origin' | 'lab'
      category: 'good' | 'needs-improvement' | 'poor' | null
      lcpMs: number | null
      inpMs: number | null
      cls: number | null
      performance: number | null
    }

export type SiteAi = {
  robotsUrl: string
  readable: boolean
  searchBlocked: string[]
  trainingBlocked: string[]
}

export type SeoSiteResult = {
  schema: 2
  done: boolean
  checkedAt: string
  start: string
  host: string
  page: SeoCheckerResult | null
  sitemapUrl: string | null
  sitemapPages: number | null
  // The sitemap had more pages than the import reads, so sitemapPages is a
  // floor.
  sitemapCapped: boolean
  pagesPlanned: number
  pagesChecked: number
  blockedByRobots: number
  linksChecked: number
  pages: Array<{
    url: string
    status: number
    title: string | null
    problems: number
  }>
  issues: SiteIssue[]
  ai: SiteAi | null
  speed: SiteSpeed
  score: number | null
  capped: string | null
  sentence: string
  error?: string
}

type Env = { PAGESPEED_API_KEY?: string }

const DIAGNOSTICS: PageFetchResult['diagnostics'] = {
  source: 'network',
  cache: 'bypass',
  fetched: true,
  rendered: false,
  blocked: false,
  durationMs: 0,
  retries: 0,
  rateLimit: {
    host: 'seo-checker',
    concurrency: 5,
    intervalCap: 5,
    intervalMs: 0,
  },
}

const sameHost = (url: string, host: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./u, '') === host
  } catch {
    return false
  }
}
const withoutHash = (url: string) => url.split('#')[0] ?? url

async function inBatches<T, R>(
  items: T[],
  size: number,
  run: (item: T) => Promise<R>,
  after?: () => void,
): Promise<R[]> {
  const out: R[] = []
  for (let index = 0; index < items.length; index += size) {
    out.push(...(await Promise.all(items.slice(index, index + size).map(run))))
    after?.()
  }
  return out
}

// One page as the crawler records it, from the Worker's own fetch.
async function snapshotOf(
  url: string,
  fetcher: SitemapFetcher,
  robots: RobotsDocument | null,
  origin: string,
): Promise<{ page?: CrawlPageSnapshot; links: string[] }> {
  const started = Date.now()
  try {
    const trace = await tracePage(new URL(url), fetcher, {
      userAgent: USER_AGENT,
      readBody: true,
      maxBytes: SEO_SITE_LIMITS.pageBytes,
      timeoutMilliseconds: SEO_SITE_LIMITS.pageMilliseconds,
    })
    const headers: Record<string, string> = {}
    if (trace.contentType) headers['content-type'] = trace.contentType
    if (trace.headers.robots) headers['x-robots-tag'] = trace.headers.robots
    if (trace.headers.link) headers.link = trace.headers.link
    const fetched: PageFetchResult = {
      url,
      finalUrl: trace.finalUrl,
      status: trace.finalStatus ?? 0,
      headers,
      html: trace.html ?? '',
      usedJs: false,
      diagnostics: {
        ...DIAGNOSTICS,
        durationMs: Date.now() - started,
        redirectChain: trace.hops.slice(0, -1).map((hop) => ({
          url: hop.url,
          status: hop.status,
          ...(hop.location ? { location: hop.location } : {}),
        })),
      },
      warnings: [],
      ...(robots
        ? {
            robotsTxt: {
              url: `${origin}/robots.txt`,
              allowed:
                testRobotsUrl(robots, trace.finalUrl, 'Googlebot', origin)
                  .verdict !== 'blocked',
              availability: 'available' as const,
            },
          }
        : {}),
    }
    const result = await snapshotFetchedPage(url, fetched)
    return { page: result.page, links: result.urls ?? [] }
  } catch {
    return {
      page: {
        url,
        finalUrl: url,
        status: 0,
        error: 'The page did not answer within 8 seconds.',
        indexable: false,
      } as CrawlPageSnapshot,
      links: [],
    }
  }
}

// The status a link target answers with, following redirects.
async function statusOf(url: string, fetcher: SitemapFetcher): Promise<number> {
  for (const method of ['HEAD', 'GET']) {
    try {
      const response = await fetcher(url, {
        method,
        redirect: 'follow',
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(SEO_SITE_LIMITS.pageMilliseconds),
      })
      await response.body?.cancel().catch(() => undefined)
      // Some servers refuse HEAD but serve the page.
      if (method === 'HEAD' && [403, 405, 501].includes(response.status)) {
        continue
      }
      return response.status
    } catch {
      if (method === 'GET') return 0
    }
  }
  return 0
}

type Psi = {
  loadingExperience?: Crux
  originLoadingExperience?: Crux
  lighthouseResult?: {
    categories?: { performance?: { score?: number | null } }
  }
  error?: { message?: string }
}
type Crux = {
  id?: string
  origin_fallback?: boolean
  overall_category?: string
  metrics?: Record<string, { percentile?: number }>
}

// Google's speed data for one URL from PageSpeed Insights: what real Chrome
// users saw over 28 days when Chrome has enough visits, else one test load
// on a mobile phone.
export async function speedOf(
  url: string,
  key: string | undefined,
  fetcher: SitemapFetcher,
): Promise<SiteSpeed> {
  if (!key) {
    return { state: 'unavailable', reason: "The speed test isn't set up here." }
  }
  const query = new URLSearchParams({
    url,
    strategy: 'MOBILE',
    category: 'PERFORMANCE',
    key,
    // The field filter can't name audits with a hyphen, so a site with no
    // Chrome user data gets the test load's performance score only.
    fields:
      'loadingExperience,originLoadingExperience,lighthouseResult/categories/performance/score',
  })
  try {
    const response = await fetcher(
      `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${query}`,
      { signal: AbortSignal.timeout(SEO_SITE_LIMITS.speedMilliseconds) },
    )
    const data = await readJson<Psi>(response, 'PageSpeed Insights', {
      maxBytes: SEO_SITE_LIMITS.speedBytes,
    })
    if (!response.ok) {
      return {
        state: 'unavailable',
        reason: /quota/i.test(data.error?.message ?? '')
          ? 'Google’s daily limit for speed tests is used up. Try again tomorrow.'
          : 'Google’s speed test could not load the page.',
      }
    }
    const crux = [data.loadingExperience, data.originLoadingExperience].find(
      (item) => item?.metrics && Object.keys(item.metrics).length,
    )
    const percentile = (name: string) =>
      typeof crux?.metrics?.[name]?.percentile === 'number'
        ? (crux.metrics[name].percentile as number)
        : null
    const performance = data.lighthouseResult?.categories?.performance?.score
    if (crux) {
      const cls = percentile('CUMULATIVE_LAYOUT_SHIFT_SCORE')
      return {
        state: 'done',
        source:
          crux === data.loadingExperience && !crux.origin_fallback
            ? 'field'
            : 'origin',
        category:
          crux.overall_category === 'FAST'
            ? 'good'
            : crux.overall_category === 'AVERAGE'
              ? 'needs-improvement'
              : crux.overall_category === 'SLOW'
                ? 'poor'
                : null,
        lcpMs: percentile('LARGEST_CONTENTFUL_PAINT_MS'),
        inpMs: percentile('INTERACTION_TO_NEXT_PAINT'),
        cls: cls === null ? null : cls / 100,
        performance: typeof performance === 'number' ? performance : null,
      }
    }
    return {
      state: 'done',
      source: 'lab',
      category: null,
      lcpMs: null,
      inpMs: null,
      cls: null,
      performance: typeof performance === 'number' ? performance : null,
    }
  } catch {
    return {
      state: 'unavailable',
      reason: 'Google’s speed test took too long for this page.',
    }
  }
}

function aiAccess(
  robots: RobotsDocument | null,
  robotsUrl: string,
  start: string,
  origin: string,
): SiteAi {
  const blocked = (purpose: string) =>
    robots
      ? AI_BOTS.filter(([, kind]) => kind === purpose)
          .filter(
            ([agent]) =>
              testRobotsUrl(robots, start, agent, origin).verdict === 'blocked',
          )
          .map(([agent]) => agent)
      : []
  return {
    robotsUrl,
    readable: Boolean(robots),
    searchBlocked: blocked('search'),
    trainingBlocked: blocked('training'),
  }
}

function group(
  issues: CrawlIssue[],
  pagesChecked: number,
  extra: SiteIssue[],
): SiteIssue[] {
  const byRule = new Map<string, CrawlIssue[]>()
  for (const issue of issues) {
    if (SAMPLE_UNSAFE.has(issue.ruleId)) continue
    byRule.set(issue.ruleId, [...(byRule.get(issue.ruleId) ?? []), issue])
  }
  const grouped: SiteIssue[] = [...byRule].map(([ruleId, list]) => {
    const rule = explainRule(ruleId)
    const severity = (list[0]?.severity ?? 'low') as SiteIssue['severity']
    const review = rule?.recommendation === 'review'
    const pages = new Set(list.map((item) => item.url)).size
    const share = Math.min(1, pages / Math.max(1, pagesChecked))
    return {
      ruleId,
      title: rule?.title ?? list[0]?.title ?? ruleId,
      severity,
      review,
      whyItMatters: rule?.whyItMatters ?? '',
      howToFix: rule?.howToFix ?? '',
      urls: list.slice(0, 10).map((item) => ({
        url: item.url,
        ...(item.detail ? { detail: item.detail } : {}),
      })),
      pagesAffected: pages,
      points: WEIGHT[severity] * (0.5 + 0.5 * share) * (review ? 0.5 : 1),
    }
  })
  return (
    [...grouped, ...extra]
      .map((issue) => ({
        ...issue,
        points: Math.round(issue.points * 10) / 10,
      }))
      // Fixes first, then checks, each by the points they cost.
      .sort(
        (left, right) =>
          Number(left.review) - Number(right.review) ||
          right.points - left.points ||
          right.pagesAffected - left.pagesAffected ||
          (left.ruleId < right.ruleId
            ? -1
            : left.ruleId > right.ruleId
              ? 1
              : 0),
      )
  )
}

function speedIssue(speed: SiteSpeed): SiteIssue | null {
  if (speed.state !== 'done') return null
  const slow =
    speed.category === 'poor'
      ? 10
      : speed.category === 'needs-improvement'
        ? 4
        : speed.source === 'lab' &&
            speed.performance !== null &&
            speed.performance < 0.5
          ? 4
          : 0
  if (!slow) return null
  return {
    ruleId: 'core_web_vitals',
    title:
      speed.source === 'lab'
        ? 'Slow in Google’s test load'
        : speed.category === 'poor'
          ? 'Poor Core Web Vitals'
          : 'Core Web Vitals that need work',
    severity: slow >= 10 ? 'high' : 'medium',
    review: false,
    whyItMatters:
      'Google uses Core Web Vitals as one of its page experience signals. A slow page also loses visitors before it loads.',
    howToFix:
      'Start with the largest element above the fold: serve it in the HTML, size and compress it, and load it first. Then cut the JavaScript that runs before the page responds to a tap.',
    urls: [],
    pagesAffected: 1,
    points: slow,
  }
}

function aiIssue(ai: SiteAi | null): SiteIssue | null {
  if (!ai?.searchBlocked.length) return null
  return {
    ruleId: 'ai_search_bot_blocked',
    title: 'robots.txt blocks AI search crawlers',
    severity: 'medium',
    review: false,
    whyItMatters:
      'AI search tools such as ChatGPT search and Claude only cite pages their crawler may read. A block keeps the site out of their answers.',
    howToFix: `Remove the Disallow for ${ai.searchBlocked.join(', ')} in robots.txt, unless keeping out of AI answers is a choice you made.`,
    urls: [
      { url: ai.robotsUrl, detail: `Blocked: ${ai.searchBlocked.join(', ')}` },
    ],
    pagesAffected: 1,
    points: 8,
  }
}

export function scoreOf(
  issues: SiteIssue[],
  page: SeoCheckerResult | null,
): { score: number; capped: string | null } {
  const lost = issues.reduce((sum, issue) => sum + issue.points, 0)
  let score = Math.max(0, Math.round(100 - lost))
  let capped: string | null = null
  if (page && page.verdict !== 'indexable' && score > BLOCKED_CAP) {
    score = BLOCKED_CAP
    capped = 'Capped at 40 because Google can’t index the page you entered.'
  }
  return { score, capped }
}

// "Duplicate title" reads "duplicate title" mid-sentence, while "Core Web
// Vitals" keeps its capitals.
const midSentence = (title: string) =>
  /^[A-Z][a-z]/u.test(title) && !/^Core\b/u.test(title)
    ? `${title[0]?.toLowerCase()}${title.slice(1)}`
    : title

function sentenceOf(result: SeoSiteResult): string {
  const page = result.page
  if (page && page.verdict !== 'indexable') {
    return `Google can’t index ${page.finalUrl}: ${page.headline.replace(/\.$/u, '').toLowerCase()}.`
  }
  const fixes = result.issues.filter((issue) => !issue.review)
  const top = fixes[0] ?? result.issues[0]
  const of = `${result.pagesChecked} ${result.pagesChecked === 1 ? 'page' : 'pages'}`
  if (!top) {
    return `${result.host} scores ${result.score} out of 100. Nothing on the ${of} checked stops Google indexing or reading them.`
  }
  const where =
    top.ruleId === 'core_web_vitals' || top.ruleId === 'ai_search_bot_blocked'
      ? ''
      : top.pagesAffected === 1
        ? ' on 1 page'
        : ` on ${top.pagesAffected} of ${of}`
  return `${result.host} scores ${result.score} out of 100. ${fixes.length ? `${fixes.length} ${fixes.length === 1 ? 'fix' : 'fixes'}, and the biggest is ${midSentence(top.title)}${where}.` : `Nothing needs a fix, but ${result.issues.length} ${result.issues.length === 1 ? 'thing needs' : 'things need'} a look.`}`
}

export async function checkSite(
  start: URL,
  requested: string,
  env: Env,
  fetcher: SitemapFetcher,
  send: (result: SeoSiteResult) => void,
  now = new Date(),
): Promise<SeoSiteResult> {
  const host = start.hostname.replace(/^www\./u, '')
  const result: SeoSiteResult = {
    schema: 2,
    done: false,
    checkedAt: now.toISOString(),
    start: requested,
    host,
    page: null,
    sitemapUrl: null,
    sitemapPages: null,
    sitemapCapped: false,
    pagesPlanned: SEO_SITE_LIMITS.pages,
    pagesChecked: 0,
    blockedByRobots: 0,
    linksChecked: 0,
    pages: [],
    issues: [],
    ai: null,
    speed: { state: 'pending' },
    score: null,
    capped: null,
    sentence: '',
  }
  const speed = speedOf(start.toString(), env.PAGESPEED_API_KEY, fetcher).then(
    (value) => {
      result.speed = value
      return value
    },
  )

  result.page = await checkSeo(start, requested, fetcher, now)
  send(result)
  const origin = new URL(result.page.finalUrl || start.toString()).origin

  const robotsUrl = `${origin}/robots.txt`
  let robots: RobotsDocument | null = null
  try {
    const file = await fetchRobotsTxt(new URL(robotsUrl), fetcher)
    if (file.source.availability === 'no-rules') robots = parseRobotsTxt('')
    else if (file.source.availability !== 'uncertain') {
      robots = parseRobotsTxt(file.content)
    }
  } catch {
    robots = null
  }
  result.ai = aiAccess(robots, robotsUrl, result.page.finalUrl, origin)

  const sitemapUrl =
    robots?.sitemaps.find((item) => item.valid && sameHost(item.value, host))
      ?.value ?? `${origin}/sitemap.xml`
  let sitemap: string[] = []
  try {
    const found = await importSitemap(parseSitemapUrl(sitemapUrl), fetcher)
    sitemap = found.urls
      .map((item) => item.url)
      .filter((url) => sameHost(url, host))
    result.sitemapUrl = sitemapUrl
    result.sitemapPages = found.source.urlsFound
    result.sitemapCapped = found.truncation.possiblyTruncated
  } catch {
    sitemap = []
  }

  const first = await snapshotOf(
    result.page.finalUrl || start.toString(),
    fetcher,
    robots,
    origin,
  )
  const seen = new Set([
    withoutHash(result.page.finalUrl),
    withoutHash(start.toString()),
  ])
  const candidates = [...new Set([...first.links, ...sitemap].map(withoutHash))]
    .filter((url) => sameHost(url, host) && !seen.has(url))
    .filter((url) => {
      const allowed =
        !robots ||
        testRobotsUrl(robots, url, 'Googlebot', origin).verdict !== 'blocked'
      if (!allowed) result.blockedByRobots += 1
      return allowed
    })
  const planned = spread(candidates, SEO_SITE_LIMITS.pages - 1)
  result.pagesPlanned = planned.length + 1
  const crawled: Array<{ page?: CrawlPageSnapshot; links: string[] }> = [first]
  result.pagesChecked = 1
  send(result)
  crawled.push(
    ...(await inBatches(
      planned,
      SEO_SITE_LIMITS.concurrency,
      (url) => snapshotOf(url, fetcher, robots, origin),
      () => {
        result.pagesChecked = Math.min(
          result.pagesPlanned,
          result.pagesChecked + SEO_SITE_LIMITS.concurrency,
        )
        send(result)
      },
    )),
  )
  const pages = crawled.flatMap((item) => (item.page ? [item.page] : []))
  result.pagesChecked = pages.length

  // Inlinks among the pages read, which the audit needs to call a dead page
  // a broken link.
  const keyOf = (url: string) => withoutHash(url).replace(/\/$/u, '')
  const fetchedKeys = new Set(
    pages.flatMap((page) => [keyOf(page.url), keyOf(page.finalUrl)]),
  )
  const sources = new Map<string, Set<string>>()
  for (const item of crawled) {
    const page = item.page
    if (!page) continue
    if (page.status !== 200) continue
    for (const link of item.links) {
      if (!sameHost(link, host)) continue
      const key = keyOf(link)
      sources.set(key, (sources.get(key) ?? new Set()).add(page.url))
    }
  }
  for (const page of pages) {
    page.internalInlinkCount = sources.get(keyOf(page.url))?.size ?? 0
  }

  // Links to pages outside the sample, checked for a dead end.
  const unchecked = [...sources.keys()]
    .filter((key) => !fetchedKeys.has(key))
    .sort()
    .slice(0, SEO_SITE_LIMITS.linkChecks)
  const statuses = await inBatches(unchecked, 10, (url) =>
    statusOf(url, fetcher),
  )
  result.linksChecked = unchecked.length
  const broken = unchecked.flatMap((url, index) => {
    const status = statuses[index] ?? 0
    return status >= 400 || status === 0
      ? [{ url, status, from: [...(sources.get(url) ?? [])].sort() }]
      : []
  })
  const brokenRule = explainRule('broken_internal_link')
  const extra: SiteIssue[] = []
  if (broken.length) {
    extra.push({
      ruleId: 'broken_internal_link_target',
      title: brokenRule?.title ?? 'Broken internal link',
      severity: 'high',
      review: false,
      whyItMatters: brokenRule?.whyItMatters ?? '',
      howToFix: brokenRule?.howToFix ?? '',
      urls: broken.slice(0, 10).map((item) => ({
        url: item.url,
        detail: `${item.status ? `HTTP ${item.status}` : 'No answer'}, linked from ${item.from.slice(0, 3).join(', ')}${item.from.length > 3 ? ` and ${item.from.length - 3} more` : ''}`,
      })),
      pagesAffected: new Set(broken.flatMap((item) => item.from)).size,
      points:
        WEIGHT.high *
        (0.5 +
          0.5 *
            Math.min(
              1,
              new Set(broken.flatMap((item) => item.from)).size /
                Math.max(1, pages.length),
            )),
    })
  }
  const ai = aiIssue(result.ai)
  if (ai) extra.push(ai)

  const audit = auditCrawlPages(pages, {
    startUrl: result.page.finalUrl,
    sitemapUrls: new Set(sitemap),
  })
  const perPage = new Map<string, number>()
  for (const issue of audit) {
    if (SAMPLE_UNSAFE.has(issue.ruleId)) continue
    perPage.set(issue.url, (perPage.get(issue.url) ?? 0) + 1)
  }
  result.pages = pages.map((page) => ({
    url: page.url,
    status: page.status,
    title: page.title ?? null,
    problems: perPage.get(page.url) ?? 0,
  }))
  result.issues = group(audit, pages.length, extra)
  send(result)

  const speedResult = await speed
  const slow = speedIssue(speedResult)
  if (slow) result.issues = group([], pages.length, [...result.issues, slow])
  Object.assign(result, scoreOf(result.issues, result.page))
  result.sentence = sentenceOf(result)
  result.done = true
  send(result)
  return result
}

export async function handleSeoSiteCheck(
  request: Request,
  env: Env,
  waitUntil: (promise: Promise<unknown>) => void,
  fetcher: SitemapFetcher = fetch,
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }
  if (!isBrowserRequestFromSameSite(request)) {
    return jsonResponse({ error: 'Not found' }, 404)
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return jsonResponse({ error: 'Send a JSON request.' }, 400)
  }
  let start: URL
  let requested: string
  try {
    const body = await readRequest(request)
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).join() !== 'url'
    ) {
      throw new ToolInputError('Send only the site or page URL.')
    }
    requested = String((body as { url?: unknown }).url ?? '').trim()
    start = parsePublicUrl(requested)
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof ToolInputError
            ? error.message
            : 'Enter a public website URL.',
      },
      400,
    )
  }

  const headers = {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  }
  // The same URL within an hour gets the result already given, so a re-run
  // or a shared link costs the site nothing.
  const cacheKey = new Request(
    `https://seoskill.dev/api/tools/seo-checker/cache/v2/${encodeURIComponent(start.toString())}`,
  )
  const cache = typeof caches === 'undefined' ? undefined : caches.default
  const cached = await cache?.match(cacheKey)
  if (cached) return new Response(`${await cached.text()}\n`, { headers })

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()
  const write = (value: unknown) => {
    writer
      .write(encoder.encode(`${JSON.stringify(value)}\n`))
      .catch(() => undefined)
  }
  waitUntil(
    checkSite(start, requested, env, fetcher, write)
      .then(async (final) => {
        await cache?.put(
          cacheKey,
          new Response(JSON.stringify(final), {
            headers: {
              'cache-control': `max-age=${SEO_SITE_LIMITS.cacheSeconds}`,
            },
          }),
        )
      })
      .catch((error) =>
        write({
          error:
            error instanceof ToolFetchError
              ? error.message
              : 'The site could not be checked.',
        }),
      )
      .finally(() => writer.close().catch(() => undefined)),
  )
  return new Response(readable, { headers })
}
