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
import { isBrowserRequestFromSameSite, type SitemapFetcher } from './sitemap.ts'

// A plain desktop Chrome, as Muse, dots and Grok Bot present themselves.
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const AGENT_READINESS_LIMITS = Object.freeze({
  jobPages: 5,
  pageBytes: 2_000_000,
  fetchMilliseconds: 10_000,
  chromeMilliseconds: 150_000,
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
  }
}

const CHROME_AUDITS = [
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
        details?: { items?: unknown[] }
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
): Promise<ChromeResult> {
  if (!key)
    return {
      state: 'unavailable',
      reason: "The real browser test isn't set up here.",
    }
  const query = new URLSearchParams({ url, strategy: 'DESKTOP', key })
  query.append('category', 'AGENTIC_BROWSING')
  query.append('category', 'ACCESSIBILITY')
  try {
    const response = await fetcher(
      `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${query}`,
      {
        signal: AbortSignal.timeout(AGENT_READINESS_LIMITS.chromeMilliseconds),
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
      }
    }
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
      webmcpTools: [...tools.matchAll(/"tool":"([^"]{1,60})"/g)]
        .map((match) => match[1] as string)
        .slice(0, 8),
    }
  } catch (error) {
    return {
      state: 'unavailable',
      reason:
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Chrome took longer than two and a half minutes to load the page, so this part could not finish.'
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
    pages: [state.home, ...state.jobs]
      .filter((item): item is Fetched => Boolean(item))
      .map((item) => ({
        kind: item.kind === 'home' ? 'home' : JOB_NAMES[item.kind],
        url: item.url,
        status: item.status,
      })),
    chrome: {
      state: state.chrome.state,
      note:
        state.chrome.state === 'waiting'
          ? "Loading your home page in real Chrome from Google's servers. This can take up to two minutes."
          : state.chrome.state === 'done'
            ? `Loaded in Chrome from Google's servers${state.chrome.webmcpTools.length ? `. It offers ${count(state.chrome.webmcpTools.length, 'WebMCP tool')}: ${state.chrome.webmcpTools.join(', ')}` : ''}.`
            : state.chrome.reason,
    },
    checkedAt: now.toISOString(),
  }
}

export async function checkAgentReadiness(
  start: URL,
  env: { PAGESPEED_API_KEY?: string },
  fetcher: SitemapFetcher,
  emit: (value: AgentReadinessSnapshot) => void,
): Promise<AgentReadinessSnapshot> {
  const home = new URL('/', start)
  const state: State = {
    site: home.hostname.replace(/^www\./, ''),
    robots: { state: 'unknown', allows: {}, sitemap: false },
    home: null,
    agents: [],
    jobs: [],
    jobsRead: false,
    soft404: null,
    chrome: { state: 'waiting' },
  }
  // Chrome runs alongside everything else, since it is the slow part.
  const chrome = runChrome(
    home.toString(),
    env.PAGESPEED_API_KEY,
    fetcher,
  ).then((result) => {
    state.chrome = result
  })
  emit(snapshot(state, false))

  const robotsUrl = new URL('/robots.txt', home).toString()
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
  emit(snapshot(state, false))

  if (homePage.page) {
    const picked = new Map<AgentJobKind, string>()
    for (const link of homePage.page.links) {
      const kind = agentJobKind(link.url, link.text)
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
    const [jobPages, agents, soft] = await Promise.all([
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
    ])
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
    emit(snapshot(state, false))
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
    `https://seoskill.dev/api/tools/agent-readiness/cache/${encodeURIComponent(start.hostname)}`,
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
