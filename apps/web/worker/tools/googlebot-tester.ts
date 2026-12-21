// The free Googlebot tester: asks for one page as Googlebot and as Chrome,
// loads it in Cloudflare's browser with Googlebot's user agent, and says in
// plain words what Google and AI crawlers can read before and after
// JavaScript runs. Results stream as one JSON line per snapshot, so the two
// plain fetches show while the browser is still loading the page.
//
// The browser runs on Cloudflare's network, not Google's, and Cloudflare
// marks it as a bot whatever user agent it sends. A site that blocks it may
// still let the real Googlebot in, so a blocked load is reported as ours.
import { type JsOnlyContent, jsOnlyContent, pageText } from '@seo/core/commands'
import {
  parseRobotsTxt,
  testRobotsUrl,
} from '../../src/lib/robots-txt-validator.ts'
import {
  compareViews,
  type PageView,
  readPageView,
  type ViewDifference,
} from './googlebot-view.ts'
import { jsonResponse } from './http.ts'
import {
  type PageTrace,
  parsePublicUrl,
  readPageSignals,
  tracePage,
} from './page-signals.ts'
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
import { fetchRobotsTxt } from './robots-txt.ts'
import { readRequest, ToolInputError } from './serp-preview.ts'
import { isBrowserRequestFromSameSite, type SitemapFetcher } from './sitemap.ts'

const CHROME = '131.0.0.0'
export const CRAWLERS = {
  smartphone: {
    label: 'Googlebot smartphone',
    userAgent: `Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME} Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`,
    viewport: {
      width: 412,
      height: 915,
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    },
  },
  desktop: {
    label: 'Googlebot desktop',
    userAgent: `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/${CHROME} Safari/537.36`,
    viewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
  },
} as const
export type CrawlerId = keyof typeof CRAWLERS

const BROWSER_UA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME} Safari/537.36`

// Crawlers that Vercel's study found fetch pages without running
// JavaScript, and the two it found render them.
// https://vercel.com/blog/the-rise-of-the-ai-crawler
const AI_CRAWLERS = [
  { agent: 'OAI-SearchBot', product: 'ChatGPT search', search: true },
  {
    agent: 'ChatGPT-User',
    product: 'Pages ChatGPT opens for a person',
    search: true,
  },
  { agent: 'PerplexityBot', product: 'Perplexity search', search: true },
  { agent: 'ClaudeBot', product: 'Anthropic model training', search: false },
  { agent: 'GPTBot', product: 'OpenAI model training', search: false },
] as const

export const GOOGLEBOT_LIMITS = Object.freeze({
  pageBytes: 2_000_000,
  fetchMilliseconds: 10_000,
  renderMilliseconds: 25_000,
  // What the page gets back to show in its HTML viewers.
  htmlShown: 150_000,
  cacheSeconds: 600,
})

type Level = 'pass' | 'warn' | 'fail' | 'info' | 'unknown'
export type Check = { level: Level; title: string; detail: string }
export type StepState = 'yes' | 'partly' | 'no' | 'unknown' | 'waiting'
export type Step = {
  id: 'reach' | 'same' | 'js' | 'ai'
  title: string
  state: StepState
  summary: string
  checks: Check[]
}

export type RenderResult =
  | {
      state: 'done'
      status: number
      finalUrl: string
      html: string
      screenshot: string | null
      headers: Record<string, string>
      ms: number | null
    }
  | {
      state: 'blocked'
      status: number
      finalUrl: string
      screenshot: string | null
    }
  | { state: 'unavailable'; reason: string }

export type GooglebotSnapshot = {
  url: string
  crawler: CrawlerId
  done: boolean
  sentence: string
  steps: Step[]
  render: {
    state: 'waiting' | 'done' | 'blocked' | 'unavailable'
    note: string
    screenshot: string | null
  }
  hops: Array<{ url: string; status: number; ms: number }>
  headers: Record<string, string> | null
  raw: PageView | null
  rendered: PageView | null
  difference: ViewDifference | null
  html: { raw: string | null; rendered: string | null; truncated: boolean }
  crawlers: Array<{
    agent: string
    product: string
    robots: 'allowed' | 'blocked' | 'unknown'
    runsJs: false
  }>
}

export type GooglebotEnv = {
  BROWSER?: {
    quickAction(action: 'snapshot', options: unknown): Promise<Response>
  }
  GOOGLEBOT_RENDER_DAILY_LIMIT?: string
  TOOL_QUOTA_HASH_KEY?: string
  PAID_TOOL_GUARD?: ProtectedToolGuardNamespace
}

// Loads the page in Cloudflare's browser as the chosen Googlebot and keeps
// the HTML after scripts ran and a screenshot of the first screen.
export async function renderPage(
  browser: GooglebotEnv['BROWSER'],
  url: string,
  crawler: CrawlerId,
): Promise<RenderResult> {
  if (!browser)
    return { state: 'unavailable', reason: "The browser isn't set up here." }
  const { userAgent, viewport } = CRAWLERS[crawler]
  try {
    const response = await browser.quickAction('snapshot', {
      url,
      userAgent,
      viewport,
      formats: ['content', 'screenshot'],
      screenshotOptions: { type: 'jpeg', quality: 60 },
      gotoOptions: { waitUntil: 'networkidle2', timeout: 20_000 },
      bestAttempt: true,
      cacheTTL: 0,
    })
    const text = await response.text()
    if (text.length > GOOGLEBOT_LIMITS.pageBytes * 2) {
      return {
        state: 'unavailable',
        reason: 'The page was too large to load in full.',
      }
    }
    const data = JSON.parse(text) as {
      success?: boolean
      result?: { content?: string; screenshot?: string }
      meta?: {
        status?: number
        finalUrl?: string
        headers?: Record<string, string>
      }
    }
    if (!response.ok || !data.success || !data.result) {
      return {
        state: 'unavailable',
        reason:
          response.status === 429
            ? 'Too many pages are loading right now. Try again in a minute.'
            : "The browser couldn't load this page. Try again in a minute.",
      }
    }
    const status = data.meta?.status ?? 200
    const finalUrl = data.meta?.finalUrl ?? url
    const screenshot = data.result.screenshot
      ? `data:image/jpeg;base64,${data.result.screenshot}`
      : null
    if (status >= 400) return { state: 'blocked', status, finalUrl, screenshot }
    const ms = Number(response.headers.get('x-browser-ms-used'))
    return {
      state: 'done',
      status,
      finalUrl,
      html: (data.result.content ?? '').slice(0, GOOGLEBOT_LIMITS.pageBytes),
      screenshot,
      headers: data.meta?.headers ?? {},
      ms: Number.isFinite(ms) && ms > 0 ? ms : null,
    }
  } catch {
    return {
      state: 'unavailable',
      reason: "The browser couldn't load this page. Try again in a minute.",
    }
  }
}

async function robotsVerdicts(
  pageUrl: string,
  fetcher: SitemapFetcher,
): Promise<{
  googlebot: { state: 'allowed' | 'blocked' | 'unknown'; detail: string }
  ai: GooglebotSnapshot['crawlers']
}> {
  const origin = new URL(pageUrl).origin
  const robotsUrl = `${origin}/robots.txt`
  const unknown = (detail: string) => ({
    googlebot: { state: 'unknown' as const, detail },
    ai: AI_CRAWLERS.map((crawler) => ({
      agent: crawler.agent,
      product: crawler.product,
      robots: 'unknown' as const,
      runsJs: false as const,
    })),
  })
  let file: Awaited<ReturnType<typeof fetchRobotsTxt>>
  try {
    file = await fetchRobotsTxt(new URL(robotsUrl), fetcher)
  } catch {
    return unknown(`${robotsUrl} could not be read.`)
  }
  if (file.source.availability === 'uncertain') {
    return unknown(
      `${robotsUrl} returned HTTP ${file.source.status}. Google treats a server error on robots.txt as a reason to slow down or stop crawling the site.`,
    )
  }
  if (file.source.availability === 'no-rules') {
    return {
      googlebot: {
        state: 'allowed',
        detail: `${robotsUrl} returned HTTP ${file.source.status}, which means no rules, so Google may crawl everything.`,
      },
      ai: AI_CRAWLERS.map((crawler) => ({
        agent: crawler.agent,
        product: crawler.product,
        robots: 'allowed',
        runsJs: false,
      })),
    }
  }
  let document: ReturnType<typeof parseRobotsTxt>
  try {
    document = parseRobotsTxt(file.content)
  } catch {
    return unknown(`${robotsUrl} is too large to read.`)
  }
  const test = testRobotsUrl(document, pageUrl, 'Googlebot', origin)
  return {
    googlebot: {
      state: test.verdict === 'blocked' ? 'blocked' : 'allowed',
      detail:
        test.verdict === 'blocked' && test.rule
          ? `Line ${test.rule.line} of robots.txt, "${test.rule.directive}: ${test.rule.pattern}", blocks Googlebot from this URL.`
          : 'No robots.txt rule blocks Googlebot from this URL.',
    },
    ai: AI_CRAWLERS.map((crawler) => ({
      agent: crawler.agent,
      product: crawler.product,
      robots:
        testRobotsUrl(document, pageUrl, crawler.agent, origin).verdict ===
        'blocked'
          ? 'blocked'
          : 'allowed',
      runsJs: false,
    })),
  }
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`
}

function stateOf(checks: Check[]): StepState {
  if (checks.some((check) => check.level === 'fail')) return 'no'
  if (checks.some((check) => check.level === 'warn')) return 'partly'
  if (checks.length && checks.every((check) => check.level === 'unknown'))
    return 'unknown'
  return 'yes'
}

const TITLES: Record<Step['id'], string> = {
  reach: 'Google can crawl and index it',
  same: 'Googlebot gets the same page as a browser',
  js: 'Your content is in the HTML before JavaScript runs',
  ai: 'AI crawlers can read it',
}

function step(id: Step['id'], checks: Check[], summary: string): Step {
  return { id, title: TITLES[id], state: stateOf(checks), summary, checks }
}

function waiting(id: Step['id'], summary: string): Step {
  return { id, title: TITLES[id], state: 'waiting', summary, checks: [] }
}

export type Evidence = {
  url: string
  crawler: CrawlerId
  googlebot: PageTrace
  chrome: PageTrace | null
  robots: Awaited<ReturnType<typeof robotsVerdicts>>
  render: RenderResult | null
}

function reachStep(evidence: Evidence): Step {
  const { googlebot, robots } = evidence
  const checks: Check[] = []
  const status = googlebot.finalStatus
  if (googlebot.outcome !== 'done' || status === null) {
    checks.push({
      level: 'fail',
      title: 'Googlebot got no page',
      detail: googlebot.error ?? 'The page did not answer.',
    })
  } else if (status >= 400) {
    checks.push({
      level: 'fail',
      title: `The page answers Googlebot with HTTP ${status}`,
      detail:
        status === 404 || status === 410
          ? 'Google drops pages that return 404 or 410 from its index. Fix the link, or redirect it to the closest live page.'
          : status >= 500
            ? 'Google retries server errors, then slows down and drops the page if they keep happening.'
            : 'Google does not index pages that return a 4xx error. If the page works in your browser, a firewall or bot rule is likely turning Googlebot away.',
    })
  } else {
    checks.push({
      level: 'pass',
      title: `The page answers HTTP ${status}`,
      detail:
        googlebot.redirects > 0
          ? `After ${plural(googlebot.redirects, 'redirect')} it lands on ${googlebot.finalUrl}.`
          : 'No redirects.',
    })
    if (googlebot.redirects > 2) {
      checks.push({
        level: 'warn',
        title: `${plural(googlebot.redirects, 'redirect')} before the page`,
        detail:
          'Google follows up to 10, but each one slows crawling. Point links and the redirect straight at the final URL.',
      })
    }
  }
  checks.push({
    level:
      robots.googlebot.state === 'blocked'
        ? 'fail'
        : robots.googlebot.state === 'unknown'
          ? 'unknown'
          : 'pass',
    title:
      robots.googlebot.state === 'blocked'
        ? 'robots.txt blocks Googlebot'
        : robots.googlebot.state === 'unknown'
          ? "robots.txt couldn't be checked"
          : 'robots.txt lets Googlebot in',
    detail:
      robots.googlebot.state === 'blocked'
        ? `${robots.googlebot.detail} Google can't crawl it, so it never sees the content or a noindex.`
        : robots.googlebot.detail,
  })
  if (googlebot.html !== null) {
    const signals = readPageSignals(
      googlebot.html,
      googlebot.finalUrl,
      googlebot.headers,
    )
    if (signals.google.noindex) {
      const where = signals.robots.find(
        (rule) =>
          (rule.audience === 'all' || rule.audience === 'google') &&
          rule.directives.includes('noindex'),
      )
      checks.push({
        level: 'fail',
        title: 'A noindex keeps the page out of Google',
        detail: `${where?.source === 'header' ? 'The X-Robots-Tag header' : `The ${where?.name ?? 'robots'} meta tag`} says "${where?.value ?? 'noindex'}". Remove it if the page should be found.`,
      })
    } else {
      checks.push({
        level: 'pass',
        title: 'No noindex in the HTML or headers',
        detail: 'Nothing tells Google to leave the page out.',
      })
    }
    const canonical = signals.canonical.href ?? signals.canonical.header
    if (signals.canonical.count > 1) {
      checks.push({
        level: 'warn',
        title: `${signals.canonical.count} canonical tags`,
        detail: 'Google may ignore all of them when they disagree. Keep one.',
      })
    } else if (canonical && canonical !== googlebot.finalUrl) {
      checks.push({
        level: 'info',
        title: 'The canonical points to another URL',
        detail: `It names ${canonical}, so Google is likely to index that URL instead of this one.`,
      })
    } else if (canonical) {
      checks.push({
        level: 'pass',
        title: 'The canonical points to this page',
        detail: canonical,
      })
    }
  } else if (status !== null && status < 400) {
    checks.push({
      level: 'unknown',
      title: "The page isn't HTML",
      detail: `It was sent as ${googlebot.contentType ?? 'an unknown type'}, so there are no tags to read.`,
    })
  }
  const state = stateOf(checks)
  return step(
    'reach',
    checks,
    state === 'yes'
      ? 'Googlebot can crawl it and nothing keeps it out of the index.'
      : state === 'no'
        ? 'Something stops Google crawling or indexing this page.'
        : 'Google can crawl it, with something to check.',
  )
}

function sameStep(evidence: Evidence, raw: PageView | null): Step {
  const { googlebot, chrome } = evidence
  const checks: Check[] = []
  if (!chrome) return waiting('same', 'Asking for the page as Chrome…')
  const g = googlebot.finalStatus
  const c = chrome.finalStatus
  if (g !== null && c !== null && g >= 400 && c < 400) {
    checks.push({
      level: 'fail',
      title: `Googlebot gets HTTP ${g}, a browser gets ${c}`,
      detail:
        'A firewall, CDN or bot rule is likely turning Googlebot away by its user agent. Check the rule lets verified Googlebot in, then use URL Inspection in Search Console to confirm Google gets the page.',
    })
  } else if (g !== null && c !== null && g >= 400 && c >= 400) {
    checks.push({
      level: 'unknown',
      title: `Both got HTTP ${g === c ? g : `${g} and ${c}`}`,
      detail:
        'The site turned away our requests as Googlebot and as a browser. It may block data centres, which would not stop the real Googlebot. URL Inspection in Search Console shows what Google gets.',
    })
  } else if (g !== null && c !== null) {
    checks.push({
      level: 'pass',
      title: `Both get HTTP ${g}`,
      detail: 'Googlebot and a browser get the same answer.',
    })
  }
  if (
    googlebot.finalUrl &&
    chrome.finalUrl &&
    googlebot.finalUrl !== chrome.finalUrl &&
    g !== null &&
    g < 400
  ) {
    checks.push({
      level: 'warn',
      title: 'Googlebot lands on a different URL',
      detail: `Googlebot ends on ${googlebot.finalUrl}, a browser on ${chrome.finalUrl}. Redirecting by user agent can look like cloaking; send both to the same page.`,
    })
  }
  if (raw && chrome.html) {
    const view = readPageView(chrome.html, chrome.finalUrl)
    if (view.title !== raw.title) {
      checks.push({
        level: 'warn',
        title: 'Googlebot gets a different title',
        detail: `Googlebot: "${raw.title ?? 'no title'}". Browser: "${view.title ?? 'no title'}". Serve Google the page people see.`,
      })
    }
    const larger = Math.max(view.words, raw.words)
    if (larger >= 100 && Math.abs(view.words - raw.words) / larger > 0.3) {
      checks.push({
        level: 'warn',
        title: 'Googlebot gets a different amount of text',
        detail: `${plural(raw.words, 'word')} for Googlebot against ${plural(view.words, 'word')} for a browser, before JavaScript. Google's spam policies name showing search engines different content from people as cloaking.`,
      })
    } else if (view.title === raw.title) {
      checks.push({
        level: 'pass',
        title: 'Same title and text',
        detail: `${plural(raw.words, 'word')} for both before JavaScript.`,
      })
    }
  }
  const state = stateOf(checks)
  return step(
    'same',
    checks,
    state === 'yes'
      ? 'Googlebot and a browser get the same page.'
      : state === 'unknown'
        ? 'The site turned our requests away, so this could not be compared.'
        : 'Googlebot gets something different from a browser.',
  )
}

// The largest sections of text missing before JavaScript, by heading.
function missingSections(text: JsOnlyContent): string {
  const { sections, more } = text
  return `${sections
    .slice(0, 3)
    .map((section) =>
      section.heading
        ? `"${section.heading}" (${plural(section.words, 'word')})`
        : `"${section.quote}"`,
    )
    .join(', ')}${sections.length > 3 || more ? ' and more' : ''}`
}

function jsStep(
  render: RenderResult | null,
  raw: PageView | null,
  rendered: PageView | null,
  difference: ViewDifference | null,
): Step {
  if (!render)
    return waiting('js', 'Loading the page in a browser as Googlebot…')
  if (render.state !== 'done' || !raw || !rendered || !difference) {
    return step(
      'js',
      [
        {
          level: 'unknown',
          title:
            render.state === 'blocked'
              ? `Our browser got HTTP ${render.status}`
              : "The page couldn't be loaded in our browser",
          detail:
            render.state === 'blocked'
              ? "Our browser runs on Cloudflare's network, which the site turned away. The real Googlebot may still get in. URL Inspection in Search Console shows the page as Google rendered it."
              : render.state === 'unavailable'
                ? render.reason
                : 'There was no HTML before JavaScript to compare.',
        },
      ],
      'This step needs the page loaded in a browser.',
    )
  }
  const checks: Check[] = []
  const { wordsBefore, wordsAfter } = difference
  const missing = wordsAfter - wordsBefore
  if (wordsAfter >= 50 && wordsBefore < wordsAfter * 0.5) {
    checks.push({
      level: 'fail',
      title: `${Math.round((missing / wordsAfter) * 100)}% of the text only appears after JavaScript`,
      detail: `${plural(wordsBefore, 'word')} before JavaScript, ${plural(wordsAfter, 'word')} after.${difference.textAfter ? ` Missing before: ${missingSections(difference.textAfter)}.` : ''} Google renders JavaScript, but later than it reads the HTML, and crawlers that don't run JavaScript see almost nothing. Render the main content on the server.`,
    })
  } else if (difference.textAfter) {
    checks.push({
      level: 'warn',
      title: `${plural(difference.textAfter.missingWords, 'word')} only appear after JavaScript`,
      detail: `${missingSections(difference.textAfter)}. Crawlers that skip JavaScript can't read or quote it. Check that it isn't content you want found, or put it in the HTML your server sends.`,
    })
  } else {
    checks.push({
      level: 'pass',
      title: 'The text is there before JavaScript',
      detail: `${plural(wordsBefore, 'word')} before JavaScript, ${plural(wordsAfter, 'word')} after.`,
    })
  }
  if (difference.headingsAfter.length) {
    checks.push({
      level: 'warn',
      title: `${plural(difference.headingsAfter.length, 'heading')} only after JavaScript`,
      detail: difference.headingsAfter
        .slice(0, 5)
        .map((heading) => `"${heading.text}"`)
        .join(', ')
        .concat(difference.headingsAfter.length > 5 ? ' and more.' : '.'),
    })
  }
  if (difference.internalAfter) {
    checks.push({
      level:
        difference.internalAfter > difference.internalTotal / 2
          ? 'fail'
          : 'warn',
      title: `${difference.internalAfter} of ${plural(difference.internalTotal, 'link')} to your own pages only after JavaScript`,
      detail:
        'Google finds pages through links in the HTML, and Google says it can only follow links that are <a> tags with an href. Put the links in the HTML your server sends.',
    })
  } else if (difference.internalTotal) {
    checks.push({
      level: 'pass',
      title: 'Links to your own pages are in the HTML',
      detail: `All ${plural(difference.internalTotal, 'link')} to your own pages are there before JavaScript.`,
    })
  }
  if (difference.schemaAfter.length) {
    checks.push({
      level: 'warn',
      title: 'Structured data added by JavaScript',
      detail: `${difference.schemaAfter.join(', ')} only appears after JavaScript. Google reads it after rendering; other crawlers miss it. Put it in the HTML your server sends.`,
    })
  }
  for (const change of difference.changed) {
    if (
      change.tag === 'robots' &&
      /noindex/i.test(change.before ?? '') &&
      !/noindex/i.test(change.after ?? '')
    ) {
      checks.push({
        level: 'fail',
        title: 'JavaScript removes a noindex',
        detail:
          'The HTML says noindex and JavaScript takes it out. Google says it may skip rendering a page with noindex in its HTML, so the page stays out of the index. Remove the noindex from the HTML.',
      })
    } else if (change.tag === 'robots') {
      checks.push({
        level: /noindex/i.test(change.after ?? '') ? 'fail' : 'warn',
        title: 'JavaScript changes the robots meta tag',
        detail: `Before: "${change.before ?? 'none'}". After: "${change.after ?? 'none'}". Set it in the HTML your server sends.`,
      })
    } else if (change.tag === 'canonical') {
      checks.push({
        level: 'warn',
        title: 'JavaScript changes the canonical',
        detail: `Before: ${change.before ?? 'none'}. After: ${change.after ?? 'none'}. Google doesn't recommend setting the canonical with JavaScript, and it must never conflict with the HTML.`,
      })
    } else {
      const name = change.tag === 'h1' ? 'H1' : change.tag
      checks.push({
        level: change.before ? 'info' : 'warn',
        title: change.before
          ? `JavaScript changes the ${name}`
          : `The ${name} only appears after JavaScript`,
        detail: `Before: "${change.before ?? 'none'}". After: "${change.after ?? 'none'}".`,
      })
    }
  }
  const state = stateOf(checks)
  return step(
    'js',
    checks,
    state === 'yes'
      ? 'What matters is in the HTML before JavaScript runs.'
      : state === 'no'
        ? 'Important content only appears after JavaScript runs.'
        : 'Some content only appears after JavaScript runs.',
  )
}

function aiStep(
  evidence: Evidence,
  raw: PageView | null,
  difference: ViewDifference | null,
): Step {
  const checks: Check[] = []
  const blockedSearch = evidence.robots.ai.filter(
    (crawler) =>
      crawler.robots === 'blocked' &&
      AI_CRAWLERS.find((item) => item.agent === crawler.agent)?.search,
  )
  const blockedTraining = evidence.robots.ai.filter(
    (crawler) =>
      crawler.robots === 'blocked' &&
      !AI_CRAWLERS.find((item) => item.agent === crawler.agent)?.search,
  )
  if (blockedSearch.length) {
    checks.push({
      level: 'warn',
      title: `robots.txt blocks ${blockedSearch.map((crawler) => crawler.agent).join(', ')}`,
      detail:
        'These crawlers fetch pages for AI search answers, so a blocked page cannot be read or cited there.',
    })
  }
  if (blockedTraining.length) {
    checks.push({
      level: 'info',
      title: `robots.txt blocks ${blockedTraining.map((crawler) => crawler.agent).join(', ')}`,
      detail:
        'These collect pages for model training. Blocking them is a choice and does not affect AI search.',
    })
  }
  if (
    !blockedSearch.length &&
    evidence.robots.ai.every((crawler) => crawler.robots === 'allowed')
  ) {
    checks.push({
      level: 'pass',
      title: 'robots.txt lets the AI crawlers in',
      detail: AI_CRAWLERS.map((crawler) => crawler.agent).join(', '),
    })
  }
  if (difference && difference.wordsAfter >= 50) {
    const share = difference.wordsBefore / difference.wordsAfter
    checks.push({
      level: share < 0.5 ? 'fail' : share < 0.85 ? 'warn' : 'pass',
      title:
        share < 0.85
          ? `AI crawlers that skip JavaScript see ${plural(difference.wordsBefore, 'word')} of ${difference.wordsAfter.toLocaleString('en-US')}`
          : 'AI crawlers see the same text as Google',
      detail:
        "Vercel's crawler study found the crawlers from OpenAI, Anthropic and Perplexity don't run JavaScript, so they read only the HTML your server sends.",
    })
  } else if (raw && !difference) {
    checks.push({
      level: 'info',
      title: `AI crawlers that skip JavaScript see ${plural(raw.words, 'word')}`,
      detail:
        "That's the text in the HTML your server sends. Without the browser load, it can't be compared with what JavaScript adds.",
    })
  }
  if (!checks.length) {
    checks.push({
      level: 'unknown',
      title: "AI crawler access couldn't be checked",
      detail: 'robots.txt and the page could not be read.',
    })
  }
  const state = stateOf(checks)
  return step(
    'ai',
    checks,
    state === 'yes'
      ? 'AI crawlers can read the same page as Google.'
      : state === 'no'
        ? 'AI crawlers miss most of this page.'
        : 'AI crawlers miss part of this page.',
  )
}

function sentenceOf(
  steps: Step[],
  difference: ViewDifference | null,
  render: RenderResult | null,
): string {
  const reach = steps.find((item) => item.id === 'reach')
  const js = steps.find((item) => item.id === 'js')
  const same = steps.find((item) => item.id === 'same')
  if (reach?.state === 'no') {
    const first = reach.checks.find((check) => check.level === 'fail')
    return `${first?.title ?? 'Something stops Google'}, so this page can't be in Google.`
  }
  if (same?.state === 'no')
    return 'Google may not see this page: Googlebot is turned away while a browser gets in.'
  const lead =
    reach?.state === 'yes'
      ? 'Google can crawl and index this page'
      : 'Google can crawl this page'
  if (!difference || render?.state !== 'done') {
    return `${lead}. Our browser couldn't load it, so what JavaScript adds wasn't compared.`
  }
  if (js?.state === 'no' || js?.state === 'partly') {
    const parts: string[] = []
    const missing = difference.wordsAfter - difference.wordsBefore
    if (difference.textAfter)
      parts.push(plural(difference.textAfter.missingWords, 'word'))
    else if (
      missing > 0 &&
      difference.wordsBefore < difference.wordsAfter * 0.85
    )
      parts.push(plural(missing, 'word'))
    if (difference.headingsAfter.length)
      parts.push(plural(difference.headingsAfter.length, 'heading'))
    if (difference.internalAfter)
      parts.push(
        `${difference.internalAfter} of ${plural(difference.internalTotal, 'link')}`,
      )
    if (parts.length) {
      const list =
        parts.length > 1
          ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
          : parts[0]
      return `${lead}, but ${list} only appear after JavaScript runs, so ChatGPT, Claude and Perplexity never see them.`
    }
    return `${lead}, but JavaScript changes what Google reads in the HTML.`
  }
  return `${lead}, and its content is in the HTML before JavaScript runs, so AI crawlers read it too.`
}

function renderNote(render: RenderResult | null, crawler: CrawlerId): string {
  if (!render)
    return `Loading the page in a browser as ${CRAWLERS[crawler].label}…`
  if (render.state === 'done')
    return `Loaded in a browser as ${CRAWLERS[crawler].label}, from Cloudflare's network, after scripts finished.`
  if (render.state === 'blocked')
    return `The site turned our browser away with HTTP ${render.status}. It runs on Cloudflare's network and identifies as a bot, so the real Googlebot may still get in.`
  return render.reason
}

export function snapshotOf(
  evidence: Evidence,
  done: boolean,
): GooglebotSnapshot {
  const raw = evidence.googlebot.html
    ? readPageView(evidence.googlebot.html, evidence.googlebot.finalUrl)
    : null
  const render = evidence.render
  const rendered =
    render?.state === 'done' && render.html
      ? readPageView(render.html, render.finalUrl)
      : null
  const difference =
    raw && rendered && evidence.googlebot.html && render?.state === 'done'
      ? {
          ...compareViews(raw, rendered),
          textAfter: jsOnlyContent(
            pageText(evidence.googlebot.html),
            pageText(render.html),
          ),
        }
      : null
  const steps = [
    reachStep(evidence),
    sameStep(evidence, raw),
    jsStep(render, raw, rendered, difference),
    render
      ? aiStep(evidence, raw, difference)
      : waiting(
          'ai',
          'Comparing what crawlers that skip JavaScript would read…',
        ),
  ]
  const shown = GOOGLEBOT_LIMITS.htmlShown
  const rawHtml = evidence.googlebot.html
  const renderedHtml = render?.state === 'done' ? render.html : null
  return {
    url: evidence.url,
    crawler: evidence.crawler,
    done,
    sentence: done ? sentenceOf(steps, difference, render) : '',
    steps,
    render: {
      state: render ? render.state : 'waiting',
      note: renderNote(render, evidence.crawler),
      screenshot:
        render && render.state !== 'unavailable' ? render.screenshot : null,
    },
    hops: evidence.googlebot.hops.map((hop) => ({
      url: hop.url,
      status: hop.status,
      ms: hop.ms,
    })),
    headers:
      render?.state === 'done' && Object.keys(render.headers).length
        ? render.headers
        : null,
    raw,
    rendered,
    difference,
    html: {
      raw: rawHtml ? rawHtml.slice(0, shown) : null,
      rendered: renderedHtml ? renderedHtml.slice(0, shown) : null,
      truncated:
        (rawHtml?.length ?? 0) > shown || (renderedHtml?.length ?? 0) > shown,
    },
    crawlers: evidence.robots.ai,
  }
}

// Today's browser budget for this person and the site, or why not.
async function renderAllowed(
  request: Request,
  env: GooglebotEnv,
): Promise<string | null> {
  const limit = dailyLimit(env.GOOGLEBOT_RENDER_DAILY_LIMIT)
  if (!limit || !env.TOOL_QUOTA_HASH_KEY || !env.PAID_TOOL_GUARD)
    return "The browser isn't set up here."
  try {
    const day = utcDay()
    const identityHash = await derivePaidToolIdentityFromRequest(
      request,
      day,
      env.TOOL_QUOTA_HASH_KEY,
    )
    if (!identityHash) return "The browser isn't set up here."
    const reservation = await reservePaidToolQuota(
      env.PAID_TOOL_GUARD.getByName(paidToolQuotaObjectName(day)),
      {
        day,
        identityHash,
        tool: 'googlebot-render',
        providerDailyLimit: limit,
        identityLimit: identityLimitFor(
          request,
          paidToolIdentityLimit('googlebot-render'),
        ),
      },
    )
    if (reservation.allowed) return null
    return reservation.reason === 'provider-limit'
      ? "Today's browser loads are used up. Try again tomorrow."
      : "You've used today's browser loads. Try again tomorrow."
  } catch {
    return "The browser couldn't be reserved. Try again in a minute."
  }
}

export async function checkGooglebot(
  url: URL,
  crawler: CrawlerId,
  env: GooglebotEnv,
  fetcher: SitemapFetcher,
  write: (snapshot: GooglebotSnapshot) => void,
  allowRender: () => Promise<string | null>,
): Promise<GooglebotSnapshot> {
  const trace = (userAgent: string) =>
    tracePage(url, fetcher, {
      userAgent,
      readBody: true,
      maxBytes: GOOGLEBOT_LIMITS.pageBytes,
      timeoutMilliseconds: GOOGLEBOT_LIMITS.fetchMilliseconds,
    })
  const rendering = allowRender().then((blocked) =>
    blocked
      ? ({ state: 'unavailable', reason: blocked } as const)
      : renderPage(env.BROWSER, url.toString(), crawler),
  )
  const [googlebot, chrome] = await Promise.all([
    trace(CRAWLERS[crawler].userAgent),
    trace(BROWSER_UA),
  ])
  const robots = await robotsVerdicts(googlebot.finalUrl, fetcher)
  const evidence: Evidence = {
    url: url.toString(),
    crawler,
    googlebot,
    chrome,
    robots,
    render: null,
  }
  write(snapshotOf(evidence, false))
  evidence.render = await rendering
  const final = snapshotOf(evidence, true)
  write(final)
  return final
}

export async function handleGooglebotTester(
  request: Request,
  env: GooglebotEnv,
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
  let crawler: CrawlerId
  try {
    const body = await readRequest(request)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new ToolInputError('Send the page address.')
    const { url, crawler: chosen, ...rest } = body as Record<string, unknown>
    if (Object.keys(rest).length)
      throw new ToolInputError('Send only the page address and crawler.')
    if (chosen !== undefined && chosen !== 'smartphone' && chosen !== 'desktop')
      throw new ToolInputError('Choose Googlebot smartphone or desktop.')
    crawler = chosen ?? 'smartphone'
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

  // A shared link or a quick re-run reuses the last result for ten minutes.
  const cacheKey = new Request(
    `https://seoskill.dev/api/tools/googlebot-tester/cache/v1/${crawler}/${encodeURIComponent(start.toString())}`,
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
  const write = (value: GooglebotSnapshot) => {
    writer
      .write(encoder.encode(`${JSON.stringify(value)}\n`))
      .catch(() => undefined)
  }
  waitUntil(
    checkGooglebot(start, crawler, env, fetcher, write, () =>
      renderAllowed(request, env),
    )
      .then(async (final) => {
        if (final.render.state === 'done' && cache)
          await cache.put(
            cacheKey,
            new Response(JSON.stringify(final), {
              headers: {
                'cache-control': `max-age=${GOOGLEBOT_LIMITS.cacheSeconds}`,
              },
            }),
          )
      })
      .catch(() => {
        writer
          .write(
            encoder.encode(
              `${JSON.stringify({ error: 'The page could not be checked.' })}\n`,
            ),
          )
          .catch(() => undefined)
      })
      .finally(() => writer.close().catch(() => undefined)),
  )
  return new Response(readable, { headers })
}
