// The free agent readiness checker: follows an agent that browses, books
// and buys for a person through a site, from getting in to paying, and says
// where it stops. The Worker reads robots.txt, the home page and up to five
// job pages (pricing, sign-up, contact or booking, a product, the cart) as a
// browser and as AI agents, and parses them with the crawl's core code.
// PageSpeed Insights loads the home page in real Chrome from Google's
// servers, which is the closest free test of how personal agents arrive.
// Results stream as one JSON line per snapshot, so the page fills in while
// Chrome, which can take up to two minutes, is still working.

import {
  type AgentJobKind,
  type AgentPage,
  agentJobKind,
  readAgentPage,
} from '@seo/core/agent-page'
import {
  AI_FETCH_AGENTS,
  AI_FETCH_BYTES,
  aiFetchResult,
  boundedText,
} from '@seo/core/commands'
import { readJson } from '@seo/core/hosted'
import robotsParser from 'robots-parser'
import { isStore } from './agent-readiness-more.ts'
import { agentFocused, probeSelfServe } from './agent-readiness-self.ts'
import {
  type AgentReadinessSnapshot,
  buildSteps,
  type ChromeResult,
  count,
  type Fetched,
  JOB_NAMES,
  PERSON_AGENTS,
  SEARCH_AGENTS,
  type State,
  sentenceOf,
} from './agent-readiness-steps.ts'
import { jsonResponse } from './http.ts'
import { parsePublicUrl, tracePage } from './page-signals.ts'
import { readRequest, ToolInputError } from './serp-preview.ts'
import {
  importSitemap,
  isBrowserRequestFromSameSite,
  parseSitemapUrl,
  type SitemapFetcher,
} from './sitemap.ts'

// A plain desktop Chrome, as Muse, dots and Grok Bot present themselves.
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const AGENT_READINESS_LIMITS = Object.freeze({
  jobPages: 5,
  // Product pages read on a store, counting the one linked from home.
  productPages: 3,
  sitemapSample: 20,
  pageBytes: 2_000_000,
  fetchMilliseconds: 10_000,
  chromeMilliseconds: 150_000,
  // The second Chrome load waits for the first, since Google queues loads
  // of the same site, and runs only if it can finish by this point.
  secondChromeBy: 120_000,
  secondChromeAtLeast: 30_000,
  chromeBytes: 8_000_000,
  cacheSeconds: 86_400,
})

const JOB_ORDER: AgentJobKind[] = [
  'pricing',
  'signup',
  'contact',
  'product',
  'cart',
]
async function getText(
  fetcher: SitemapFetcher,
  url: string,
  userAgent: string,
  maxBytes: number,
): Promise<
  | { status: number; text: string; headers: Headers; url: string }
  | { error: string }
> {
  try {
    const response = await fetcher(url, {
      headers: { 'user-agent': userAgent, accept: 'text/html,text/plain,*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(AGENT_READINESS_LIMITS.fetchMilliseconds),
    })
    return {
      status: response.status,
      text: await boundedText(response, maxBytes),
      headers: response.headers,
      url: response.url || url,
    }
  } catch (error) {
    return {
      error:
        error instanceof Error && error.name === 'TimeoutError'
          ? 'It did not answer within 10 seconds.'
          : 'It could not be fetched.',
    }
  }
}

async function readPage(
  fetcher: SitemapFetcher,
  url: string,
  kind: Fetched['kind'],
): Promise<Fetched> {
  const trace = await tracePage(new URL(url), fetcher, {
    userAgent: BROWSER_UA,
    readBody: true,
    maxBytes: AGENT_READINESS_LIMITS.pageBytes,
    timeoutMilliseconds: AGENT_READINESS_LIMITS.fetchMilliseconds,
  })
  const page = trace.html ? readAgentPage(trace.html, trace.finalUrl) : null
  const noindex =
    /noindex/i.test(trace.headers.robots ?? '') ||
    (trace.html
      ? /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(trace.html)
      : false)
  return {
    url: trace.finalUrl,
    kind,
    status: trace.finalStatus,
    ...(trace.outcome === 'done'
      ? {}
      : { error: trace.error ?? 'It could not be loaded.' }),
    page,
    noindex,
    linkHeader: trace.headers.link,
  }
}

// Files under the site root that tell agents what it offers. Each is
// optional; a web page at the address counts as not found.
const AGENT_FILES: Array<[string, string]> = [
  ['llms.txt', '/llms.txt'],
  ['Agent skills index', '/.well-known/agent-skills/index.json'],
  ['MCP server card', '/.well-known/mcp/server-card.json'],
  ['API catalog', '/.well-known/api-catalog'],
  ['OAuth protected resource', '/.well-known/oauth-protected-resource'],
  ['Agent catalog (ARD)', '/.well-known/ard.json'],
  ['Commerce profile (UCP)', '/.well-known/ucp'],
  ['Agent checkout (ACP)', '/.well-known/acp.json'],
]

async function probeFile(
  fetcher: SitemapFetcher,
  home: URL,
  name: string,
  path: string,
): Promise<State['files'][number]> {
  const url = new URL(path, home).toString()
  // llms.txt and the MCP card are read by later checks, so they get more
  // room and keep their text.
  const keep = name === 'llms.txt' || name === 'MCP server card'
  const result = await getText(fetcher, url, BROWSER_UA, keep ? 64_000 : 8_000)
  if ('error' in result) return { name, url, found: null }
  const html = /^\s*<(?:!doctype|html)/i.test(result.text)
  const found = result.status === 200 && !html && result.text.trim().length > 0
  return { name, url, found, ...(keep && found ? { text: result.text } : {}) }
}

const CHROME_AUDITS = [
  'largest-contentful-paint',
  'total-blocking-time',
  'landmark-one-main',
  'heading-order',
  'image-alt',
  'aria-hidden-focus',
  'focus-traps',
  'target-size',
  'document-title',
  'html-has-lang',
  'webmcp-form-coverage',
  'webmcp-schema-validity',
  'agent-accessibility-tree',
  'label',
  'button-name',
  'link-name',
  'autocomplete-valid',
  'cumulative-layout-shift',
  'webmcp-registered-tools',
  'llms-txt',
  'ard-schema',
]

type Lighthouse = {
  lighthouseResult?: {
    finalDisplayedUrl?: string
    runtimeError?: { code?: string; message?: string }
    runWarnings?: string[]
    audits?: Record<
      string,
      {
        score?: number | null
        scoreDisplayMode?: string
        title?: string
        numericValue?: number
        details?: { items?: unknown[]; data?: unknown }
      }
    >
  }
  error?: { message?: string }
}

// Loads the page in real Chrome through PageSpeed Insights and keeps only
// the audits the result uses.
export async function runChrome(
  url: string,
  key: string | undefined,
  fetcher: SitemapFetcher,
  timeout: number = AGENT_READINESS_LIMITS.chromeMilliseconds,
): Promise<ChromeResult> {
  if (!key)
    return {
      state: 'unavailable',
      reason: "The real browser test isn't set up here.",
    }
  const query = new URLSearchParams({ url, strategy: 'DESKTOP', key })
  query.append('category', 'AGENTIC_BROWSING')
  query.append('category', 'ACCESSIBILITY')
  // Performance adds LCP and the screenshot of what loaded, from the same
  // page load.
  query.append('category', 'PERFORMANCE')
  try {
    const response = await fetcher(
      `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${query}`,
      {
        signal: AbortSignal.timeout(timeout),
      },
    )
    const data = await readJson<Lighthouse>(response, 'PageSpeed Insights', {
      maxBytes: AGENT_READINESS_LIMITS.chromeBytes,
    })
    const result = data.lighthouseResult
    if (!response.ok || !result) {
      const message = data.error?.message ?? ''
      // PageSpeed reports a page that refused it as an error, not a result.
      if (
        /status code: (4\d\d|5\d\d)|FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST/i.test(
          message,
        )
      ) {
        const status = /status code: (\d{3})/i.exec(message)?.[1]
        return {
          state: 'done',
          url,
          finalUrl: url,
          screenshot: null,
          blocked: status ? `HTTP ${status}` : 'an error',
          warnings: [],
          audits: {},
          webmcpTools: [],
        }
      }
      return {
        state: 'unavailable',
        reason: /quota/i.test(message)
          ? 'Google’s daily limit for the real browser test is used up. Try again tomorrow.'
          : 'Google’s real browser test failed for this page. Try again in a minute.',
      }
    }
    const audits: Extract<ChromeResult, { state: 'done' }>['audits'] = {}
    for (const id of CHROME_AUDITS) {
      const audit = result.audits?.[id]
      if (!audit) continue
      audits[id] = {
        score: typeof audit.score === 'number' ? audit.score : null,
        mode: audit.scoreDisplayMode ?? '',
        title: audit.title ?? id,
        items: Array.isArray(audit.details?.items)
          ? audit.details.items.length
          : 0,
        value:
          typeof audit.numericValue === 'number' ? audit.numericValue : null,
      }
    }
    const shot = result.audits?.['final-screenshot']?.details?.data
    const screenshot =
      typeof shot === 'string' &&
      shot.startsWith('data:image/') &&
      shot.length < 400_000
        ? shot
        : null
    const tools = JSON.stringify(
      result.audits?.['webmcp-registered-tools']?.details ?? {},
    )
    const runtime = result.runtimeError?.code
    return {
      state: 'done',
      url,
      finalUrl: result.finalDisplayedUrl ?? url,
      blocked:
        runtime && runtime !== 'NO_ERROR'
          ? (result.runtimeError?.message?.slice(0, 120) ?? runtime)
          : null,
      warnings: (result.runWarnings ?? []).slice(0, 3),
      audits,
      screenshot,
      webmcpTools: [...tools.matchAll(/"tool":"([^"]{1,60})"/g)]
        .map((match) => match[1] as string)
        .slice(0, 8),
    }
  } catch (error) {
    return {
      state: 'unavailable',
      reason:
        error instanceof Error && error.name === 'TimeoutError'
          ? `Chrome took longer than ${Math.round(timeout / 1000)} seconds to load the page, so this part could not finish.`
          : 'Google’s real browser test failed for this page. Try again in a minute.',
    }
  }
}

export function snapshot(
  state: State,
  done: boolean,
  now = new Date(),
): AgentReadinessSnapshot {
  const steps = buildSteps(state)
  return {
    site: state.site,
    done,
    sentence:
      state.home && state.jobsRead
        ? sentenceOf(state.site, steps)
        : `Reading ${state.site}…`,
    steps,
    pages: [state.home, ...state.jobs, ...state.samples]
      .filter((item): item is Fetched => Boolean(item))
      .map((item) => ({
        kind: item.kind === 'home' ? 'home' : JOB_NAMES[item.kind],
        url: item.url,
        status: item.status,
      })),
    chrome: chromeNote(state),
    checkedAt: now.toISOString(),
  }
}

function chromeNote(state: State): AgentReadinessSnapshot['chrome'] {
  const { chrome, chrome2 } = state
  const screenshot = chrome.state === 'done' ? chrome.screenshot : null
  const second = chrome2 ? ` and your ${JOB_NAMES[chrome2.kind]} page` : ''
  if (chrome.state === 'waiting')
    return {
      state: 'waiting',
      note: `Loading your home page in real Chrome from Google's servers${second ? `, then${second.replace(' and', '')}` : ''}. This can take up to two minutes.`,
      screenshot,
    }
  if (chrome2?.result.state === 'waiting')
    return {
      state: 'waiting',
      note: `Loaded your home page. Now loading${second.replace(' and', '')} in Chrome.`,
      screenshot,
    }
  if (chrome.state === 'unavailable')
    return { state: 'unavailable', note: chrome.reason, screenshot }
  const loaded = chrome2?.result.state === 'done' ? second : ''
  const tools = chrome.webmcpTools
  return {
    state: 'done',
    note: `Loaded your home page${loaded} in Chrome from Google's servers${tools.length ? `. Your home page offers ${count(tools.length, 'WebMCP tool')}, ${tools.join(', ')}` : ''}.`,
    screenshot,
  }
}

const wait = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))

// A product page read after a pause, and once more after a longer one if
// the site asks us to slow down. Stores often rate-limit a burst of
// requests, and an agent shopping for a person would not be that quick.
async function readPolitely(
  fetcher: SitemapFetcher,
  url: string,
): Promise<Fetched> {
  await wait(1_500)
  const first = await readPage(fetcher, url, 'product')
  if (first.status !== 429) return first
  await wait(6_000)
  return readPage(fetcher, url, 'product')
}

// One more try when Google's browser test fails quickly for a reason other
// than its daily limit, since those failures are often one-offs.
async function runChromeOnce(
  url: string,
  key: string | undefined,
  fetcher: SitemapFetcher,
  timeout: number = AGENT_READINESS_LIMITS.chromeMilliseconds,
): Promise<ChromeResult> {
  const started = Date.now()
  const result = await runChrome(url, key, fetcher, timeout)
  const left = timeout - (Date.now() - started)
  if (
    result.state === 'unavailable' &&
    key &&
    !/limit|isn't set up|longer than/i.test(result.reason) &&
    left > AGENT_READINESS_LIMITS.secondChromeAtLeast
  )
    return runChrome(url, key, fetcher, left)
  return result
}

function hasPage(item: Fetched): item is Fetched & { page: AgentPage } {
  return Boolean(item.page)
}

// Page URLs from the site's sitemap, or null when there is none to read.
async function readSitemapUrls(
  fetcher: SitemapFetcher,
  url: string,
): Promise<string[] | null> {
  try {
    const result = await importSitemap(parseSitemapUrl(url), fetcher)
    return result.urls.map((item) => item.url)
  } catch {
    return null
  }
}

// Product pages to sample: linked from the pages we read first, then from
// the sitemap.
function productCandidates(pages: Fetched[], sitemapUrls: string[]): string[] {
  const urls = [
    ...pages.flatMap((item) =>
      (item.page?.links ?? [])
        .filter((link) => agentJobKind(link.url, '') === 'product')
        .map((link) => link.url),
    ),
    ...sitemapUrls.filter((url) => agentJobKind(url, '') === 'product'),
  ]
  // Gift cards have no stock, brand or GTIN, so they say little about the
  // store's products.
  return [...new Set(urls)].filter((url) => !/gift/i.test(url))
}

// Up to `limit` URLs spread across the site's sections, so one big section
// does not fill the sample.
export function spread(urls: string[], limit: number): string[] {
  const sections = new Map<string, string[]>()
  for (const url of urls) {
    let section = ''
    try {
      section = new URL(url).pathname.split('/')[1] ?? ''
    } catch {
      continue
    }
    sections.set(section, [...(sections.get(section) ?? []), url])
  }
  const picked: string[] = []
  const lists = [...sections.keys()]
    .sort()
    .map((key) => sections.get(key) as string[])
  for (let index = 0; picked.length < limit; index += 1) {
    const round = lists
      .map((list) => list[index])
      .filter((url): url is string => Boolean(url))
    if (!round.length) break
    picked.push(...round.slice(0, limit - picked.length))
  }
  return picked
}

export async function checkAgentReadiness(
  start: URL,
  env: { PAGESPEED_API_KEY?: string },
  fetcher: SitemapFetcher,
  emit: (value: AgentReadinessSnapshot) => void,
): Promise<AgentReadinessSnapshot> {
  const startedAt = Date.now()
  const home = new URL('/', start)
  const state: State = {
    site: home.hostname.replace(/^www\./, ''),
    robots: { state: 'unknown', allows: {}, sitemap: false },
    home: null,
    agents: [],
    jobs: [],
    jobsRead: false,
    soft404: null,
    https: null,
    files: [],
    markdown: null,
    contentSignals: false,
    blockedAssets: [],
    chrome: { state: 'waiting' },
    chrome2: null,
    selfServe: null,
    samples: [],
    sitemapRobots: null,
  }
  // Chrome runs alongside everything else, since it is the slow part.
  const chrome = runChromeOnce(
    home.toString(),
    env.PAGESPEED_API_KEY,
    fetcher,
  ).then((result) => {
    state.chrome = result
  })
  emit(snapshot(state, false))

  const robotsUrl = new URL('/robots.txt', home).toString()
  let robotsRules: ReturnType<typeof robotsParser> | null = null
  const [robots, homePage] = await Promise.all([
    getText(fetcher, robotsUrl, BROWSER_UA, 500_000),
    readPage(fetcher, home.toString(), 'home'),
  ])
  if (
    'status' in robots &&
    robots.status < 400 &&
    !/<html/i.test(robots.text.slice(0, 500))
  ) {
    const parsed = robotsParser(robotsUrl, robots.text)
    robotsRules = parsed
    state.contentSignals = /^\s*content-signal\s*:/im.test(robots.text)
    state.robots = {
      state: 'read',
      sitemap: parsed.getSitemaps().length > 0,
      allows: Object.fromEntries(
        [...PERSON_AGENTS, ...SEARCH_AGENTS].map((agent) => [
          agent,
          parsed.isAllowed(home.toString(), agent) ?? true,
        ]),
      ),
    }
  } else if (
    'status' in robots &&
    robots.status >= 400 &&
    robots.status < 500
  ) {
    state.robots = {
      state: 'missing',
      sitemap: false,
      allows: Object.fromEntries(
        [...PERSON_AGENTS, ...SEARCH_AGENTS].map((agent) => [agent, true]),
      ),
    }
  }
  state.home = homePage
  if (!homePage.page) state.jobsRead = true
  const sitemap = readSitemapUrls(
    fetcher,
    robotsRules?.getSitemaps()[0] ?? new URL('/sitemap.xml', home).toString(),
  )
  if (robotsRules && homePage.page) {
    const rules = robotsRules
    state.blockedAssets = homePage.page.assets.filter(
      (asset) => rules.isAllowed(asset, 'ChatGPT-User') === false,
    )
  }
  emit(snapshot(state, false))

  if (homePage.page) {
    const picked = new Map<AgentJobKind, string>()
    for (const link of homePage.page.links) {
      const kind = agentJobKind(link.url, link.text)
      if (kind === 'product' && /gift/i.test(link.url)) continue
      if (kind && !picked.has(kind) && link.url !== homePage.url)
        picked.set(kind, link.url)
    }
    const jobs = JOB_ORDER.filter((kind) => picked.has(kind)).slice(
      0,
      AGENT_READINESS_LIMITS.jobPages,
    )
    const allowed = AI_FETCH_AGENTS.filter(
      ([agent]) => state.robots.allows[agent] !== false,
    )
    const plain = new URL(home)
    plain.protocol = 'http:'
    const [jobPages, agents, soft, files, markdown, http] = await Promise.all([
      Promise.all(
        jobs.map((kind) => readPage(fetcher, picked.get(kind) as string, kind)),
      ),
      Promise.all(
        allowed.map(async ([agent, userAgent]) => {
          const result = await getText(
            fetcher,
            homePage.url,
            userAgent,
            AI_FETCH_BYTES,
          )
          return 'error' in result
            ? { agent, result: 'error' as const }
            : {
                agent,
                status: result.status,
                result: aiFetchResult(
                  result.status,
                  result.headers,
                  result.text,
                ),
              }
        }),
      ),
      getText(
        fetcher,
        new URL(
          `/agent-readiness-${crypto.randomUUID().slice(0, 8)}`,
          home,
        ).toString(),
        BROWSER_UA,
        4_000,
      ),
      Promise.all(
        AGENT_FILES.map(([name, path]) => probeFile(fetcher, home, name, path)),
      ),
      fetcher(homePage.url, {
        headers: { 'user-agent': BROWSER_UA, accept: 'text/markdown' },
        signal: AbortSignal.timeout(AGENT_READINESS_LIMITS.fetchMilliseconds),
      })
        .then(async (response) => {
          if (!/markdown/i.test(response.headers.get('content-type') ?? '')) {
            response.body?.cancel().catch(() => undefined)
            return null
          }
          return boundedText(response, 200_000)
        })
        .catch(() => null),
      fetcher(plain.toString(), {
        headers: { 'user-agent': BROWSER_UA },
        redirect: 'follow',
        signal: AbortSignal.timeout(AGENT_READINESS_LIMITS.fetchMilliseconds),
      })
        .then((response) => {
          response.body?.cancel().catch(() => undefined)
          return response.url.startsWith('https:')
            ? ('yes' as const)
            : ('no' as const)
        })
        .catch(() => 'unknown' as const),
    ])
    state.files = files
    state.markdown = markdown !== null
    state.markdownText = markdown
    // Sites that look built for agents get the sign up and pay step, which
    // follows the MCP server's sign-in the way a client does.
    if (agentFocused(state)) {
      state.selfServe = await probeSelfServe(
        fetcher,
        home,
        files.find((file) => file.name === 'MCP server card')?.text,
      )
      // The protected resource file sits under the MCP path, so the root
      // probe misses it. Count it once the MCP server points us to it.
      const found = state.selfServe.resourceMetadata
      if (found)
        state.files = state.files.map((file) =>
          file.name === 'OAuth protected resource'
            ? { ...file, url: found, found: true }
            : file,
        )
    }
    state.https =
      home.protocol === 'https:' && http === 'unknown' ? 'yes' : http
    state.jobs = jobPages
    state.agents = agents
    state.jobsRead = true
    state.soft404 =
      'error' in soft
        ? 'unknown'
        : soft.status === 200
          ? 'soft'
          : soft.status >= 400
            ? 'ok'
            : 'unknown'

    // The second Chrome load starts as soon as we know the page.
    const store = isStore(state, [homePage, ...jobPages].filter(hasPage))
    const linked = productCandidates([homePage, ...jobPages], [])
    let second = store
      ? (jobPages.find((job) => job.kind === 'product' && job.status === 200)
          ?.url ?? linked[0])
      : jobPages.find((job) => job.kind === 'pricing' && job.status === 200)
          ?.url
    // Only a store with no product link waits for the sitemap first.
    const sitemapUrls = second ? null : await sitemap
    const candidates = productCandidates(
      [homePage, ...jobPages],
      sitemapUrls ?? [],
    )
    if (store && !second) second = candidates[0]
    let chrome2: Promise<void> = Promise.resolve()
    if (second) {
      const kind: AgentJobKind = store ? 'product' : 'pricing'
      const url = second
      state.chrome2 = { kind, result: { state: 'waiting' } }
      chrome2 = chrome.then(async () => {
        const left =
          AGENT_READINESS_LIMITS.secondChromeBy - (Date.now() - startedAt)
        state.chrome2 = {
          kind,
          result:
            state.chrome.state !== 'done'
              ? {
                  state: 'unavailable',
                  reason:
                    "Chrome couldn't load your home page, so we didn't try this one.",
                }
              : left < AGENT_READINESS_LIMITS.secondChromeAtLeast
                ? {
                    state: 'unavailable',
                    reason: `Your home page took ${Math.round((Date.now() - startedAt) / 1000)} seconds in Chrome, which left no time to load this one too.`,
                  }
                : await runChromeOnce(
                    url,
                    env.PAGESPEED_API_KEY,
                    fetcher,
                    left,
                  ),
        }
        emit(snapshot(state, false))
      })
    }
    const allUrls = sitemapUrls ?? (await sitemap)
    if (robotsRules && allUrls?.length) {
      const rules = robotsRules
      const sample = spread(allUrls, AGENT_READINESS_LIMITS.sitemapSample)
      state.sitemapRobots = {
        sampled: sample.length,
        blocked: [...PERSON_AGENTS, ...SEARCH_AGENTS]
          .filter((agent) => state.robots.allows[agent] !== false)
          .map((agent) => ({
            agent,
            urls: sample.filter((url) => rules.isAllowed(url, agent) === false),
          }))
          .filter((item) => item.urls.length > 0),
      }
    }
    emit(snapshot(state, false))

    // More product pages, one at a time so a store's rate limit is less
    // likely to turn us away.
    if (store) {
      // A product page turned away in the first burst gets one more try.
      const linkedProduct = state.jobs.findIndex(
        (job) => job.kind === 'product' && job.status === 429,
      )
      if (linkedProduct >= 0) {
        const job = state.jobs[linkedProduct] as Fetched
        const retried = await readPolitely(fetcher, job.url)
        state.jobs = state.jobs.map((item, index) =>
          index === linkedProduct ? retried : item,
        )
        emit(snapshot(state, false))
      }
      const have = jobPages.some((job) => job.kind === 'product') ? 1 : 0
      for (const url of productCandidates(
        [homePage, ...jobPages],
        allUrls ?? [],
      )
        .filter((url) => !jobPages.some((job) => job.url === url))
        .slice(0, AGENT_READINESS_LIMITS.productPages - have)) {
        state.samples = [...state.samples, await readPolitely(fetcher, url)]
        emit(snapshot(state, false))
      }
    }
    await chrome2
  }

  await chrome
  const final = snapshot(state, true)
  emit(final)
  return final
}

export async function handleAgentReadiness(
  request: Request,
  env: { PAGESPEED_API_KEY?: string },
  waitUntil: (promise: Promise<unknown>) => void,
  fetcher: SitemapFetcher = fetch,
): Promise<Response> {
  if (request.method !== 'POST')
    return jsonResponse({ error: 'Method not allowed' }, 405)
  if (!isBrowserRequestFromSameSite(request))
    return jsonResponse({ error: 'Not found' }, 404)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return jsonResponse({ error: 'Send a JSON request.' }, 400)
  let start: URL
  try {
    const body = await readRequest(request)
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).join() !== 'url'
    )
      throw new ToolInputError('Send only the website address.')
    start = parsePublicUrl((body as { url?: unknown }).url)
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

  // One result per site for a day, so a shared link or a re-run is free.
  const cacheKey = new Request(
    `https://seoskill.dev/api/tools/agent-readiness/cache/v4/${encodeURIComponent(start.hostname)}`,
  )
  const cache = typeof caches === 'undefined' ? undefined : caches.default
  const cached = await cache?.match(cacheKey)
  const headers = {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  }
  if (cached) return new Response(`${await cached.text()}\n`, { headers })

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()
  const write = (value: AgentReadinessSnapshot) => {
    writer
      .write(encoder.encode(`${JSON.stringify(value)}\n`))
      .catch(() => undefined)
  }
  waitUntil(
    checkAgentReadiness(start, env, fetcher, write)
      .then(async (final) => {
        if (final.chrome.state === 'done' && cache)
          await cache.put(
            cacheKey,
            new Response(JSON.stringify(final), {
              headers: {
                'cache-control': `max-age=${AGENT_READINESS_LIMITS.cacheSeconds}`,
              },
            }),
          )
      })
      .catch(() => {
        writer
          .write(
            encoder.encode(
              `${JSON.stringify({ error: 'The site could not be checked.' })}\n`,
            ),
          )
          .catch(() => undefined)
      })
      .finally(() => writer.close().catch(() => undefined)),
  )
  return new Response(readable, { headers })
}
