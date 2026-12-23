import { SeoError, type SeoErrorCode } from '../errors.js'
import type { Ga4AccountSummary } from '../ga4/account-summaries.js'
import { collectGa4AccountSummaries } from '../ga4/account-summaries.js'
import type {
  SearchAnalyticsRequest,
  SearchAnalyticsResult,
} from '../gsc/client/types.js'
import { rememberPlatform } from '../gsc/property.js'
import { readJson } from '../http/read-json.js'
import type { GscRow } from '../types.js'

// Google API calls shared by every surface: Search Console rows, sites, URL
// Inspection and Google Analytics. Each surface passes a fetch that adds its
// own access token: the CLI's local sign-in or the hosted MCP's sealed token.
// Works in Node and in Workers; caching and quotas stay in the Node binding.

export type GoogleFetch = (url: string, init?: RequestInit) => Promise<Response>

export type GoogleCallOptions = {
  // What to do when Google rejects the sign-in, such as "Run `seo auth
  // login` again." or "Reconnect the MCP server."
  signIn: string
  // Shared by one run's Google requests, so they wait here, before their
  // timeout starts, rather than in the runtime's connection queue.
  queue?: GoogleQueue | undefined
}

// Runs a request when fewer than its size are running, else queues it in
// order.
export type GoogleQueue = <T>(send: () => Promise<T>) => Promise<T>

// A Cloudflare Worker has at most six fetches waiting for an answer at
// once and queues the rest, with their timeouts running. Four leaves room
// for the page, sitemap and CrUX fetches a report makes beside Google.
export const GOOGLE_AT_ONCE = 4

export function googleQueue(size: number): GoogleQueue {
  let running = 0
  const waiting: (() => void)[] = []
  return async (send) => {
    if (running < size) running += 1
    else await new Promise<void>((resolve) => waiting.push(resolve))
    try {
      return await send()
    } finally {
      // The slot passes straight to the next request in line.
      const next = waiting.shift()
      if (next) next()
      else running -= 1
    }
  }
}

export class GoogleApiError extends SeoError {
  constructor(
    code: SeoErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(code, message, `HTTP ${status}`)
  }
}

// How long one Google API request, from token to parsed body, may take.
// URL Inspection gets longer because Google itself often takes a minute.
export const GOOGLE_TIMEOUT_MS = 30_000
export const URL_INSPECTION_TIMEOUT_MS = 60_000
// A page of 10,000 to 25,000 Search Console rows can take Google 15 to 45
// seconds. Most MCP clients wait 60 seconds for a tool, so this still
// leaves time to answer.
export const SEARCH_ANALYTICS_TIMEOUT_MS = 45_000

// Runs one Google API request within timeoutMs, so a stuck call cannot hang
// a whole run. The caller's signal still stops it sooner. The timer races
// the request too, so a fetch that ignores its signal is still bounded.
export async function withinGoogleTimeout<T>(
  what: string,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController()
  const fromCaller = () => controller.abort(signal?.reason)
  if (signal?.aborted) fromCaller()
  else signal?.addEventListener('abort', fromCaller, { once: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new SeoError(
        'PROVIDER_UNAVAILABLE',
        `${what} did not answer within ${timeoutMs / 1000} seconds, so the request was stopped. Google is sometimes slow, so try the same request once more; if it times out again, ask for less data or try later.`,
        `timed out after ${timeoutMs / 1000} seconds`,
      )
      reject(error)
      controller.abort(error)
    }, timeoutMs)
  })
  try {
    return await Promise.race([run(controller.signal), timedOut])
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', fromCaller)
  }
}

// A fetch that adds a bearer token and a JSON content type.
export function bearerFetch(
  token: () => Promise<string> | string,
): GoogleFetch {
  return async (url, init) =>
    fetch(url, {
      ...init,
      headers: {
        ...(init?.headers as Record<string, string> | undefined),
        authorization: `Bearer ${await token()}`,
        'content-type': 'application/json',
      },
    })
}

async function failure(
  response: Response,
  label: string,
  subject: string | undefined,
  options: GoogleCallOptions,
): Promise<GoogleApiError> {
  const detail = (await response.text().catch(() => '')).slice(0, 300)
  const status = response.status
  const what = subject ? `${label} for ${subject}` : label
  // A 400 is a request Google will refuse every time, such as a bad date or
  // dimension, so it is an input error with Google's own reason.
  if (status === 400) {
    let reason = detail
    try {
      reason =
        (JSON.parse(detail) as { error?: { message?: string } }).error
          ?.message ?? detail
    } catch {}
    return new GoogleApiError(
      'INVALID_INPUT',
      `${label} rejected the request: ${reason}`.trim(),
      status,
    )
  }
  if (status === 401) {
    return new GoogleApiError(
      'AUTH_EXPIRED',
      `Google rejected the sign-in. ${options.signIn}`,
      status,
    )
  }
  if (status === 403) {
    return new GoogleApiError(
      'ACCESS_DENIED',
      `Google denied access to ${what}. Check the Google account, its access to this property, and the granted scopes. ${detail}`.trim(),
      status,
    )
  }
  if (status === 404) {
    return new GoogleApiError(
      'PROPERTY_NOT_FOUND',
      `Google could not find ${what}. Check the property and account access.`,
      status,
    )
  }
  if (status === 429) {
    return new GoogleApiError(
      'RATE_LIMITED',
      `Google quota reached for ${label}. Wait and try again. ${detail}`.trim(),
      status,
    )
  }
  // googleJson has already tried a 5xx twice when this reaches the agent.
  const advice =
    status >= 500
      ? ' Google failed on its side twice in a row. Try the same request once more; if it fails again, ask for less, such as a shorter date range or simpler filters, or try later.'
      : ''
  return new GoogleApiError(
    'PROVIDER_UNAVAILABLE',
    `${label} answered ${status}.${advice} ${detail}`.trim(),
    status,
  )
}

// Google sometimes answers one request with a 5xx that the next one does not
// get, so a 5xx is tried once more after this pause. Every call here only
// reads. Timeouts are not retried here: most MCP clients stop waiting
// after 60 seconds, so the error asks the agent to call again instead.
const GOOGLE_RETRY_PAUSE_MS = 1_000

export async function googleJson<T>(
  gfetch: GoogleFetch,
  url: string,
  input: {
    body?: unknown
    label: string
    subject?: string
    maxBytes?: number
    timeoutMs?: number
    // What was asked, without a site, URL or filter value, added to a
    // failure's reason so a failure report shows it.
    shape?: string
  } & GoogleCallOptions,
): Promise<T> {
  try {
    try {
      return await googleJsonOnce<T>(gfetch, url, input)
    } catch (error) {
      if (!(error instanceof GoogleApiError && error.status >= 500)) throw error
      await new Promise((resolve) => setTimeout(resolve, GOOGLE_RETRY_PAUSE_MS))
      return await googleJsonOnce<T>(gfetch, url, input)
    }
  } catch (error) {
    if (input.shape && error instanceof SeoError) {
      error.reason = `${error.reason ?? 'no reason'}; ${input.shape}`
    }
    throw error
  }
}

// A Search Console query's shape: dimensions, days, search type, row cap
// and how many filters, never the site or a filter's value.
function queryShape(body: SearchAnalyticsRequest, maxRows: number | undefined) {
  const days =
    Math.round(
      (Date.parse(body.endDate) - Date.parse(body.startDate)) / 86_400_000,
    ) + 1
  const filters = (body.dimensionFilterGroups ?? []).reduce(
    (n, group) =>
      n + (group.filters?.length ?? 0) + (group.filterLists?.length ?? 0),
    0,
  )
  return [
    `Search Console ${body.type ?? 'web'}${body.scope === 'generativeAi' ? ' generative AI' : ''} by ${(body.dimensions ?? ['query', 'page']).join(',') || 'total'}`,
    `${Number.isFinite(days) ? days : '?'} days`,
    maxRows === undefined ? 'all rows' : `up to ${maxRows} rows`,
    `${filters} filters`,
  ].join(', ')
}

function googleJsonOnce<T>(
  gfetch: GoogleFetch,
  url: string,
  input: Parameters<typeof googleJson>[2],
): Promise<T> {
  // The timeout starts when the request is sent, not while it is queued.
  const send = () =>
    withinGoogleTimeout(
      input.subject ? `${input.label} for ${input.subject}` : input.label,
      input.timeoutMs ?? GOOGLE_TIMEOUT_MS,
      undefined,
      async (signal) => {
        const response = await gfetch(url, {
          method: input.body === undefined ? 'GET' : 'POST',
          body:
            input.body === undefined ? undefined : JSON.stringify(input.body),
          signal,
        })
        if (!response.ok) {
          throw await failure(response, input.label, input.subject, input)
        }
        return readJson<T>(response, input.label, { maxBytes: input.maxBytes })
      },
    )
  return input.queue ? input.queue(send) : send()
}

const GSC = 'https://www.googleapis.com/webmasters/v3'
const PAGE_ROWS = 25_000

// Search Console rows, following pagination up to maxRows.
export async function searchAnalyticsRows(
  gfetch: GoogleFetch,
  site: string,
  body: SearchAnalyticsRequest,
  options: GoogleCallOptions,
): Promise<SearchAnalyticsResult> {
  const rows: GscRow[] = []
  const { maxRows: requested, ...apiBody } = body
  const maxRows = requested ?? body.rowLimit
  const url = `${GSC}/sites/${encodeURIComponent(site)}/searchAnalytics/query`
  let startRow = 0
  let calls = 0
  let firstIncompleteHour: string | undefined
  const shape = queryShape(body, maxRows)
  while (true) {
    const remaining =
      typeof maxRows === 'number' ? maxRows - rows.length : undefined
    if (typeof remaining === 'number' && remaining <= 0) break
    const rowLimit = Math.min(
      apiBody.rowLimit ?? PAGE_ROWS,
      remaining ?? PAGE_ROWS,
      PAGE_ROWS,
    )
    const json = await googleJson<{
      rows?: GscRow[]
      metadata?: { firstIncompleteHour?: string }
    }>(gfetch, url, {
      ...options,
      label: 'Search Console',
      subject: site,
      shape,
      timeoutMs: SEARCH_ANALYTICS_TIMEOUT_MS,
      body: {
        ...apiBody,
        rowLimit,
        startRow,
        dataState: apiBody.dataState ?? 'final',
        dimensions: apiBody.dimensions ?? ['query', 'page'],
        type: apiBody.type ?? 'web',
        aggregationType: apiBody.aggregationType ?? 'auto',
      },
    })
    calls += 1
    firstIncompleteHour ??= json.metadata?.firstIncompleteHour
    const page = json.rows ?? []
    rows.push(...page)
    if (
      page.length < rowLimit ||
      (typeof maxRows === 'number' && rows.length >= maxRows)
    ) {
      break
    }
    startRow += rowLimit
  }
  return {
    rows,
    calls,
    rowsFetched: rows.length,
    ...(firstIncompleteHour ? { firstIncompleteHour } : {}),
  }
}

export type SearchConsoleSite = {
  siteUrl: string
  permissionLevel?: string
  siteType?: string
  // Platform properties only: the platform and the account's handle.
  platformProperty?: { platform?: string; handle?: string }
}

export async function listSearchConsoleSites(
  gfetch: GoogleFetch,
  options: GoogleCallOptions,
): Promise<SearchConsoleSite[]> {
  const json = await googleJson<{ siteEntry?: SearchConsoleSite[] }>(
    gfetch,
    `${GSC}/sites`,
    { ...options, label: 'Search Console' },
  )
  const sites = json.siteEntry ?? []
  for (const site of sites)
    rememberPlatform(site.siteUrl, site.platformProperty)
  return sites
}

export async function inspectSearchConsoleUrl(
  gfetch: GoogleFetch,
  site: string,
  url: string,
  options: GoogleCallOptions & { languageCode?: string },
): Promise<unknown> {
  return googleJson(
    gfetch,
    'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
    {
      ...options,
      label: 'URL Inspection',
      subject: url,
      timeoutMs: URL_INSPECTION_TIMEOUT_MS,
      body: {
        siteUrl: site,
        inspectionUrl: url,
        ...(options.languageCode ? { languageCode: options.languageCode } : {}),
      },
    },
  )
}

export async function listAnalyticsAccounts(
  gfetch: GoogleFetch,
  options: GoogleCallOptions,
): Promise<Ga4AccountSummary[]> {
  return collectGa4AccountSummaries(async (pageToken) => {
    const url = new URL(
      'https://analyticsadmin.googleapis.com/v1beta/accountSummaries',
    )
    url.searchParams.set('pageSize', '200')
    if (pageToken) url.searchParams.set('pageToken', pageToken)
    return googleJson(gfetch, url.toString(), {
      ...options,
      label: 'Google Analytics accounts',
      maxBytes: 10 * 1024 * 1024,
    })
  })
}

export interface Ga4DataStream {
  name: string
  displayName?: string
  type?: string
  webStreamData?: {
    defaultUri?: string
    measurementId?: string
  }
}

// The first 200 data streams of one Google Analytics property. A property
// has at most 50 web streams, so one page holds them all.
export async function listAnalyticsDataStreams(
  gfetch: GoogleFetch,
  propertyId: string,
  options: GoogleCallOptions,
): Promise<Ga4DataStream[]> {
  const json = await googleJson<{ dataStreams?: Ga4DataStream[] }>(
    gfetch,
    `https://analyticsadmin.googleapis.com/v1beta/properties/${propertyId}/dataStreams?pageSize=200`,
    {
      ...options,
      label: 'Google Analytics data streams',
      subject: `property ${propertyId}`,
      maxBytes: 1024 * 1024,
    },
  )
  return json.dataStreams ?? []
}

export async function runAnalyticsReport<T = unknown>(
  gfetch: GoogleFetch,
  propertyId: string,
  body: unknown,
  options: GoogleCallOptions,
): Promise<T> {
  if (!/^\d+$/.test(propertyId)) {
    throw new SeoError(
      'INVALID_INPUT',
      'The Google Analytics property must be its numeric id.',
    )
  }
  return googleJson<T>(
    gfetch,
    `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
    {
      ...options,
      label: 'Google Analytics',
      subject: `property ${propertyId}`,
      body,
    },
  )
}
