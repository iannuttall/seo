// "Can this bot reach my site": reads the site's robots.txt as each of one
// owner's crawlers (the bot guides at /bots), then asks for the page with
// the main crawler's user agent and with Chrome's and compares the two. It
// also reads the robots meta tag and X-Robots-Tag rules aimed at the bot.
//
// The requests come from Cloudflare's network, not the crawler's own
// addresses. A firewall that checks the owner's IP list turns us away while
// still letting the real crawler in, so a blocked fetch is reported as ours.
import {
  BOT_FAMILIES,
  type BotFamily,
  CRAWLERS,
  type Crawler,
  type CrawlerId,
  isBotFamily,
  possessive,
} from '../../src/lib/bots.ts'
import {
  parseRobotsTxt,
  type RobotsDocument,
  testRobotsUrl,
} from '../../src/lib/robots-txt-validator.ts'
import { jsonResponse } from './http.ts'
import {
  type PageTrace,
  parsePublicUrl,
  readPageSignals,
  tracePage,
} from './page-signals.ts'
import { fetchRobotsTxt } from './robots-txt.ts'
import { readRequest, ToolInputError } from './serp-preview.ts'
import { isBrowserRequestFromSameSite, type SitemapFetcher } from './sitemap.ts'

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export type CrawlerAccess = {
  id: CrawlerId
  token: string
  job: (typeof CRAWLERS)[CrawlerId]['job']
  purpose: string
  verdict: 'allowed' | 'blocked' | 'unknown'
  // The robots.txt group it follows: its own token, "*" or none.
  group: string | null
  rule: { line: number; text: string } | null
  crawlDelay: number | null
  // What the owner says about the group it follows, when that applies.
  note: string | null
}

type Fetched = {
  status: number | null
  finalUrl: string
  bytes: number | null
  error: string | null
}

export type BotAccess = {
  url: string
  family: BotFamily
  robots: {
    url: string
    status: number | null
    state: 'rules' | 'no-rules' | 'uncertain' | 'failed'
  }
  crawlers: CrawlerAccess[]
  bot: Fetched
  browser: Fetched
  // Robots meta tag and X-Robots-Tag rules that apply to the main crawler.
  meta: Array<{ source: 'meta' | 'header'; name: string; value: string }>
  verdict: 'allowed' | 'robots' | 'server' | 'unknown'
  sentence: string
}

// Crawl-delay from the group the crawler follows, picked the way groups are
// picked for Allow and Disallow: the longest token in the crawler's name,
// else "*". Google ignores the line; the guides say which bots read it.
export function crawlDelayFor(content: string, token: string): number | null {
  const name = token.toLowerCase()
  const groups: Array<{ agents: string[]; delay: number | null }> = []
  let current: { agents: string[]; delay: number | null } | null = null
  let lastWasAgent = false
  for (const raw of content.split(/\r?\n|\r/u)) {
    const line = raw.replace(/#.*$/u, '').trim()
    const match = line.match(/^([a-z-]+)\s*:\s*(.*)$/iu)
    if (!match) continue
    const field = match[1]?.toLowerCase()
    const value = match[2]?.trim() ?? ''
    if (field === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], delay: null }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (field === 'crawl-delay' && current) {
      const seconds = Number(value)
      if (Number.isFinite(seconds) && seconds >= 0) current.delay = seconds
    }
  }
  let best: { length: number; delay: number | null } | null = null
  for (const group of groups) {
    for (const agent of group.agents) {
      if (agent === '*' || !name.includes(agent)) continue
      if (!best || agent.length > best.length)
        best = { length: agent.length, delay: group.delay }
      else if (agent.length === best.length && best.delay === null)
        best.delay = group.delay
    }
  }
  if (best) return best.delay
  return (
    groups.find((group) => group.agents.includes('*') && group.delay !== null)
      ?.delay ?? null
  )
}

function crawlerAccess(
  id: CrawlerId,
  url: string,
  origin: string,
  document: RobotsDocument | null,
  content: string,
  state: BotAccess['robots']['state'],
): CrawlerAccess {
  const crawler: Crawler = CRAWLERS[id]
  const base = {
    id,
    token: crawler.token,
    job: crawler.job,
    purpose: crawler.purpose,
  }
  if (state === 'no-rules') {
    return {
      ...base,
      verdict: 'allowed',
      group: null,
      rule: null,
      crawlDelay: null,
      note: null,
    }
  }
  if (!document) {
    return {
      ...base,
      verdict: 'unknown',
      group: null,
      rule: null,
      crawlDelay: null,
      note: null,
    }
  }
  const test = testRobotsUrl(document, url, crawler.token, origin)
  const group = test.groupUserAgents[0] ?? null
  return {
    ...base,
    verdict:
      test.verdict === 'blocked'
        ? 'blocked'
        : test.verdict === 'allowed'
          ? 'allowed'
          : 'unknown',
    group,
    rule: test.rule
      ? {
          line: test.rule.line,
          text: `${test.rule.directive === 'allow' ? 'Allow' : 'Disallow'}: ${test.rule.pattern}`,
        }
      : null,
    crawlDelay: crawlDelayFor(content, crawler.token),
    note:
      group === null || group === '*'
        ? (crawler.noGroup ?? null)
        : group !== crawler.token.toLowerCase()
          ? (crawler.otherGroup ?? null)
          : null,
  }
}

function fetched(trace: PageTrace): Fetched {
  return {
    status: trace.finalStatus,
    finalUrl: trace.finalUrl,
    bytes:
      trace.html === null
        ? null
        : new TextEncoder().encode(trace.html).byteLength,
    error:
      trace.outcome === 'done'
        ? null
        : (trace.error ?? 'The page could not be fetched.'),
  }
}

const turnedAway = (status: number | null) => status !== null && status >= 400

export async function checkBotAccess(
  start: URL,
  family: BotFamily,
  fetcher: SitemapFetcher = fetch,
): Promise<BotAccess> {
  const ids = BOT_FAMILIES[family]
  const main = CRAWLERS[ids[0]]
  const robotsUrl = new URL('/robots.txt', start.origin)
  const trace = (userAgent: string) =>
    tracePage(start, fetcher, { userAgent, readBody: true }).catch(
      (): PageTrace => ({
        hops: [],
        redirects: 0,
        finalUrl: start.toString(),
        finalStatus: null,
        outcome: 'error',
        error: 'The page could not be fetched.',
        contentType: null,
        headers: { robots: null, link: null, platform: null },
        html: null,
      }),
    )
  const [file, botTrace, browserTrace] = await Promise.all([
    fetchRobotsTxt(robotsUrl, fetcher).catch(() => null),
    trace(main.userAgent),
    trace(BROWSER_UA),
  ])

  const state: BotAccess['robots']['state'] = !file
    ? 'failed'
    : file.source.availability === 'rules'
      ? 'rules'
      : file.source.availability === 'no-rules'
        ? 'no-rules'
        : 'uncertain'
  let document: RobotsDocument | null = null
  if (file && state === 'rules') {
    try {
      document = parseRobotsTxt(file.content)
    } catch {
      document = null
    }
  }
  const crawlers = ids.map((id) =>
    crawlerAccess(
      id,
      start.toString(),
      start.origin,
      document,
      file?.content ?? '',
      state,
    ),
  )

  const signals = readPageSignals(
    botTrace.html,
    botTrace.finalUrl,
    botTrace.headers,
  )
  const token = main.token.toLowerCase()
  const meta = signals.robots
    .filter(
      (rule) =>
        rule.name === 'robots' || rule.name === '' || rule.name === token,
    )
    .map((rule) => ({
      source: rule.source,
      name: rule.name || 'all crawlers',
      value: rule.value,
    }))

  const bot = fetched(botTrace)
  const browser = fetched(browserTrace)
  const first = crawlers[0]
  let verdict: BotAccess['verdict']
  let sentence: string
  if (first?.verdict === 'blocked') {
    verdict = 'robots'
    sentence = `Your robots.txt blocks ${main.token} from this page${first.rule ? `, on line ${first.rule.line} (${first.rule.text})` : ''}.`
  } else if (
    turnedAway(bot.status) &&
    !turnedAway(browser.status) &&
    browser.status !== null
  ) {
    verdict = 'server'
    sentence = `Your server turned away our request with ${main.token}’s user agent (HTTP ${bot.status}) but answered Chrome (HTTP ${browser.status}). A rule that blocks only fake crawlers does this too, because our request doesn’t come from ${possessive(main.owner)} addresses, so check your logs for the real ${main.token}.`
  } else if (
    bot.status === null ||
    state === 'failed' ||
    state === 'uncertain' ||
    first?.verdict === 'unknown'
  ) {
    verdict = 'unknown'
    sentence =
      state === 'uncertain'
        ? `${robotsUrl} answered HTTP ${file?.source.status}, so crawlers can’t read your rules. Google, for one, stops crawling for up to 12 hours, then uses its last copy of the file.`
        : bot.status === null
          ? `We couldn’t fetch the page as ${main.token}. ${bot.error ?? ''}`.trim()
          : `We couldn’t read ${robotsUrl}, so the robots.txt part of this check isn’t complete.`
  } else if (turnedAway(bot.status)) {
    verdict = 'server'
    sentence = `Your server answered both ${main.token}’s user agent and Chrome with HTTP ${bot.status}, so the page isn’t reachable from our addresses at all.`
  } else {
    verdict = 'allowed'
    sentence = `Robots.txt allows ${main.token}, and your server answered our request with its user agent (HTTP ${bot.status}).`
  }

  return {
    url: start.toString(),
    family,
    robots: {
      url: robotsUrl.toString(),
      status: file?.source.status ?? null,
      state,
    },
    crawlers,
    bot,
    browser,
    meta,
    verdict,
    sentence,
  }
}

export async function handleBotAccess(
  request: Request,
  fetcher: SitemapFetcher = fetch,
): Promise<Response> {
  if (request.method !== 'POST')
    return jsonResponse({ error: 'Method not allowed' }, 405)
  if (!isBrowserRequestFromSameSite(request))
    return jsonResponse({ error: 'Not found' }, 404)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return jsonResponse({ error: 'Send a JSON request.' }, 400)
  let start: URL
  let family: BotFamily
  try {
    const body = await readRequest(request)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new ToolInputError('Enter a page URL.')
    const { url, bot, ...rest } = body as Record<string, unknown>
    if (Object.keys(rest).length)
      throw new ToolInputError('Send only the page URL and the bot.')
    if (!isBotFamily(bot)) throw new ToolInputError('Choose a bot.')
    family = bot
    start = parsePublicUrl(url)
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof ToolInputError
            ? error.message
            : 'Enter a public page URL.',
      },
      400,
    )
  }
  return jsonResponse({
    schema: 1,
    result: await checkBotAccess(start, family, fetcher),
  })
}
