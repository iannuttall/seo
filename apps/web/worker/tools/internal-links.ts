// The free internal linking check on seoskill.dev: no account, up to
// FREE_PAGES pages read from the site's sitemap (or by following its links),
// with no Search Console. Jev judges each link and picks its anchor while the
// daily Jev budget lasts (a few runs a person, a site-wide cap in cents);
// after that, or without a key, text matching alone. The full version runs
// through the hosted MCP's seo_internal_links. The analysis is the same
// shared code, so links go only in body copy, three new ones a page at most.
import {
  type CrawledPage,
  crawlUrl,
  type DecisionModel,
  internalLinksReportWith,
  type LinkSentence,
  linkPageFacts,
  readLinkPage,
  resolveAliases,
  type SiteCrawl,
  SiteIndex,
  typesafeDecisionModel,
} from '@seo/core/hosted'
import robotsParser from 'robots-parser'
import { jsonResponse, readBoundedBytes } from './http.ts'
import { parsePublicUrl, tracePage } from './page-signals.ts'
import {
  derivePaidToolIdentityFromRequest,
  identityLimitFor,
  paidToolIdentityLimit,
  paidToolQuotaObjectName,
  utcDay,
} from './paid-tool-guard-core.ts'
import { dailyLimit } from './paid-tool-routes.ts'
import {
  type ProtectedToolGuardNamespace,
  reservePaidToolQuota,
} from './protected-tool-handler.ts'
import {
  readRequest,
  ToolFetchError,
  ToolInputError,
  ToolLimitError,
} from './serp-preview.ts'
import {
  importSitemap,
  isBrowserRequestFromSameSite,
  type SitemapFetcher,
} from './sitemap.ts'

export const FREE_PAGES = 25
const LINKS_SHOWN = 10
const ORPHANS_SHOWN = 10
const PAGE_BYTES = 1_048_576
const ROBOTS_BYTES = 200_000
const USER_AGENT =
  'SEOSkillBot/1.0 (+https://seoskill.dev/tools/internal-linking-tool)'
const ROBOTS_AGENT = 'SEOSkillBot'

export type FreeLinksResult = {
  schema: 1
  site: string
  method: 'sitemap' | 'links'
  pagesCrawled: number
  pageLimit: number
  // jev when Jev judged the links, text when text matching alone did.
  judgedBy: 'jev' | 'text'
  capReached: boolean
  blockedByRobots: number
  links: Array<{
    source: string
    target: string
    anchor: string | null
    sentence: string | null
  }>
  linksFound: number
  orphans: string[]
  orphansFound: number
  warnings: string[]
}

const bare = (host: string) => host.toLowerCase().replace(/^www\./, '')

async function robotsFor(origin: string, fetcher: SitemapFetcher) {
  const url = `${origin}/robots.txt`
  try {
    const trace = await tracePage(new URL(url), fetcher, {
      userAgent: USER_AGENT,
      readBody: false,
    })
    // tracePage reads bodies only for HTML, so fetch the text once more
    // from where it ended.
    if (trace.finalStatus !== 200) return robotsParser(url, '')
    const response = await fetcher(trace.finalUrl, {
      headers: { 'user-agent': USER_AGENT },
      redirect: 'manual',
      signal: AbortSignal.timeout(8_000),
    })
    if (response.status !== 200) return robotsParser(url, '')
    const bytes = await readBoundedBytes(response.body, ROBOTS_BYTES)
    const text = new TextDecoder().decode(bytes)
    return robotsParser(url, /<html/i.test(text) ? '' : text)
  } catch {
    return robotsParser(url, '')
  }
}

export async function checkInternalLinks(
  start: URL,
  fetcher: SitemapFetcher = fetch,
  model: DecisionModel | null = null,
): Promise<FreeLinksResult> {
  const warnings: string[] = []
  const first = await tracePage(start, fetcher, {
    userAgent: USER_AGENT,
    readBody: true,
    maxBytes: PAGE_BYTES,
  })
  if (first.finalStatus === null || first.error) {
    throw new ToolFetchError(first.error ?? `${start} did not answer.`)
  }
  const origin = new URL(first.finalUrl).origin
  const site = bare(new URL(origin).host)
  const inScope = (href: string) => {
    try {
      const url = new URL(href)
      return (
        bare(url.host) === site &&
        !/\.(avif|css|gif|ico|jpe?g|js|json|pdf|png|svg|webp|xml|zip|txt|mp4)$/i.test(
          url.pathname,
        )
      )
    } catch {
      return false
    }
  }
  const robots = await robotsFor(origin, fetcher)

  // The sitemap's URLs first, when it has any; otherwise the links found.
  let method: FreeLinksResult['method'] = 'links'
  const queue: string[] = []
  const queued = new Set<string>()
  const add = (url: string | undefined) => {
    if (!url || !inScope(url) || queued.has(url)) return
    queued.add(url)
    queue.push(url)
  }
  add(crawlUrl(first.finalUrl))
  try {
    const sitemap = await importSitemap(
      new URL(`${origin}/sitemap.xml`),
      fetcher,
    )
    if (sitemap.urls.length) {
      method = 'sitemap'
      for (const { url } of sitemap.urls) add(crawlUrl(url))
    }
  } catch {
    // No sitemap: follow links instead.
  }

  const urls: string[] = []
  const idOf = new Map<string, number>()
  const id = (url: string) => {
    let at = idOf.get(url)
    if (at === undefined) {
      at = urls.length
      urls.push(url)
      idOf.set(url, at)
    }
    return at
  }
  const pages: CrawledPage[] = []
  const pageOfUrl = new Map<number, number>()
  const aliases = new Map<number, number>()
  const index = new SiteIndex()
  const sentences: LinkSentence[][] = []
  let blocked = 0
  let read = 0

  while (queue.length && pages.length < FREE_PAGES && read < FREE_PAGES * 2) {
    const url = queue.shift() as string
    if (!robots.isAllowed(url, ROBOTS_AGENT)) {
      blocked += 1
      continue
    }
    read += 1
    const trace =
      read === 1 && url === crawlUrl(first.finalUrl)
        ? first
        : await tracePage(new URL(url), fetcher, {
            userAgent: USER_AGENT,
            readBody: true,
            maxBytes: PAGE_BYTES,
          }).catch(() => null)
    if (!trace?.html || trace.finalStatus !== 200) continue
    const final = crawlUrl(trace.finalUrl)
    if (!final || !inScope(final)) continue
    if (final !== url) aliases.set(id(url), id(final))
    if (pageOfUrl.has(id(final))) continue
    const page = await readLinkPage(new Response(trace.html), PAGE_BYTES)
    const canonical = page.canonical ? crawlUrl(page.canonical, final) : null
    if (canonical && canonical !== final && inScope(canonical)) {
      aliases.set(id(final), id(canonical))
      add(canonical)
      continue
    }
    const facts = linkPageFacts({
      url: final,
      page,
      xRobotsTag: trace.headers.robots,
      inScope,
    })
    const contextual = new Set<number>()
    const other = new Set<number>()
    for (const link of facts.links) {
      ;(link.contextual ? contextual : other).add(id(link.href))
      if (method === 'links') add(link.href)
    }
    pageOfUrl.set(id(final), pages.length)
    pages.push({
      ...facts.record,
      contextual: [...contextual],
      other: [...other],
      text: { offset: sentences.length, length: 1 },
    })
    sentences.push(facts.sentences)
    index.addPage(facts.terms)
  }
  if (!pages.length) {
    throw new ToolFetchError(
      blocked
        ? "The site's robots.txt does not let crawlers read its pages."
        : 'No HTML pages could be read on that site.',
    )
  }
  resolveAliases(urls.length, pageOfUrl, aliases)
  index.finish()
  if (blocked) warnings.push(`${blocked} pages were left out by robots.txt.`)

  const crawl: SiteCrawl = {
    origin,
    method,
    pages,
    urls,
    pageOfUrl,
    index,
    sentences: {
      read: async (ref) => sentences[ref.offset] ?? [],
      close: async () => undefined,
    },
    genericAnchors: [],
    stats: {
      maxPages: FREE_PAGES,
      pageLimit: FREE_PAGES,
      urlsFound: queued.size,
      pagesCrawled: pages.length,
      capReached: queue.length > 0,
      skipped: blocked ? { robots: blocked } : {},
      crawlDelaySeconds: null,
      blockedByRobots: false,
      redirectsChecked: 0,
    },
    warnings,
  }
  const report = await internalLinksReportWith(
    { site: origin, maxPages: FREE_PAGES },
    {
      crawl: async () => crawl,
      searchConsole: { unavailable: 'the free check reads no Search Console' },
      decisionModel: model
        ? { model, keySource: 'environment' }
        : { unavailable: 'the free check uses text matching today' },
    },
  )
  const orphans = report.pageInventory
    .filter((page) => page.inboundLinksAnywhere === 0 && page.type !== 'home')
    .map((page) => page.url)
    .filter((url) => new URL(url).pathname !== '/')
    .sort()
  return {
    schema: 1,
    site: origin,
    method,
    pagesCrawled: pages.length,
    pageLimit: FREE_PAGES,
    judgedBy: model ? 'jev' : 'text',
    capReached: crawl.stats.capReached,
    blockedByRobots: blocked,
    links: report.items.slice(0, LINKS_SHOWN).map((item) => ({
      source: item.source,
      target: item.target,
      anchor: item.anchor,
      sentence: item.sentence,
    })),
    linksFound: report.items.length,
    orphans: orphans.slice(0, ORPHANS_SHOWN),
    orphansFound: orphans.length,
    warnings,
  }
}

export type InternalLinksEnv = {
  TYPESAFE_API_KEY?: string
  TYPESAFE_DAILY_CENTS?: string
  TOOL_QUOTA_HASH_KEY?: string
  PAID_TOOL_GUARD?: ProtectedToolGuardNamespace
}

// Jev for this run, when the key is set and today's Jev budget has room for
// this person and the site. Anything that fails means text matching.
async function jevFor(
  request: Request,
  env: InternalLinksEnv,
): Promise<DecisionModel | null> {
  const apiKey = env.TYPESAFE_API_KEY
  const limit = dailyLimit(env.TYPESAFE_DAILY_CENTS)
  if (!apiKey || !limit || !env.TOOL_QUOTA_HASH_KEY || !env.PAID_TOOL_GUARD) {
    return null
  }
  try {
    const day = utcDay()
    const identityHash = await derivePaidToolIdentityFromRequest(
      request,
      day,
      env.TOOL_QUOTA_HASH_KEY,
    )
    if (!identityHash) return null
    const reservation = await reservePaidToolQuota(
      env.PAID_TOOL_GUARD.getByName(paidToolQuotaObjectName(day)),
      {
        day,
        identityHash,
        tool: 'internal-links-jev',
        providerDailyLimit: limit,
        identityLimit: identityLimitFor(
          request,
          paidToolIdentityLimit('internal-links-jev'),
        ),
      },
    )
    return reservation.allowed ? typesafeDecisionModel({ apiKey }) : null
  } catch {
    return null
  }
}

export async function handleInternalLinks(
  request: Request,
  fetcher: SitemapFetcher = fetch,
  env: InternalLinksEnv = {},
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
  try {
    const body = await readRequest(request)
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).join() !== 'url'
    ) {
      throw new ToolInputError('Send only the site URL.')
    }
    const start = parsePublicUrl((body as { url?: unknown }).url)
    return jsonResponse(
      await checkInternalLinks(start, fetcher, await jevFor(request, env)),
    )
  } catch (error) {
    if (error instanceof ToolInputError) {
      return jsonResponse({ error: error.message }, 400)
    }
    if (error instanceof ToolLimitError) {
      return jsonResponse({ error: error.message }, 413)
    }
    if (error instanceof ToolFetchError) {
      return jsonResponse({ error: error.message }, 422)
    }
    return jsonResponse({ error: 'The site could not be checked.' }, 503)
  }
}
