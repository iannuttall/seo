import robotsParserModule from 'robots-parser'
import {
  AI_BOTS,
  AI_FETCH_AGENTS,
  AI_FETCH_BYTES,
  type AiBotPurpose,
  aiFetchResult,
} from '../ai-bots.js'
import { aiQueriesReport } from '../analyze/ai-queries.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import type { BingAiControl } from '../robots-directives.js'
import { boundedText } from './page-facts.js'
import type { AiAction, AiBreakdown } from './surfaces.js'
import type { IndexStatus, PageFacts } from './types.js'

// The AEO readiness checker on seoskill.dev: how ready a site is for AI
// search, how it does there today and what to change first. The free
// part reads Search Console, Google Analytics and robots.txt; the paid part
// asks AI engines live on the account's usage. Pure, apart from the
// robots.txt read, so the page and the email say the same thing.

// The crawlers that fetch pages for AI search answers, or for a person
// asking an assistant. Blocking a training crawler is a choice, not a fix.
const SEARCH_BOTS = AI_BOTS.filter(([, purpose]) => purpose !== 'training')
const ROBOTS_BYTES = 512_000
const ROBOTS_TIMEOUT_MS = 8_000

export type AiCrawlerAccess =
  | {
      state: 'read' | 'missing'
      url: string
      // Every listed AI crawler and Googlebot, with whether robots.txt lets
      // it fetch the home page.
      bots: {
        bot: string
        purpose: AiBotPurpose | 'google'
        allowed: boolean
      }[]
    }
  // robots.txt answered with an error or a web page, so the rules are
  // unknown: never reported as allowed or blocked.
  | { state: 'unknown'; url: string; reason: string }

export async function aiCrawlerAccess(
  home: string,
  get: typeof fetch = fetch,
): Promise<AiCrawlerAccess> {
  const url = new URL('/robots.txt', home).toString()
  let text = ''
  try {
    const response = await get(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(ROBOTS_TIMEOUT_MS),
    })
    if (response.status === 404 || response.status === 410) {
      return { state: 'missing', url, bots: botsFor(url, '', home) }
    }
    if (!response.ok) {
      return {
        state: 'unknown',
        url,
        reason: `robots.txt returned HTTP ${response.status}.`,
      }
    }
    const type = response.headers.get('content-type') ?? ''
    text = (await response.text()).slice(0, ROBOTS_BYTES)
    if (/html/i.test(type) || /^\s*<(!doctype|html)/i.test(text)) {
      return {
        state: 'unknown',
        url,
        reason: 'robots.txt answered with a web page, such as a bot check.',
      }
    }
  } catch {
    return { state: 'unknown', url, reason: 'robots.txt did not answer.' }
  }
  return { state: 'read', url, bots: botsFor(url, text, home) }
}

function botsFor(url: string, text: string, home: string) {
  const parsed = (
    robotsParserModule as unknown as (
      url: string,
      text: string,
    ) => { isAllowed(url: string, ua?: string): boolean | undefined }
  )(url, text)
  const allowed = (bot: string) => parsed.isAllowed(home, bot) ?? true
  return [
    {
      bot: 'Googlebot',
      purpose: 'google' as const,
      allowed: allowed('Googlebot'),
    },
    ...AI_BOTS.map(([bot, purpose]) => ({
      bot,
      purpose,
      allowed: allowed(bot),
    })),
  ]
}

// The home page fetched as a browser, then as AI crawlers that robots.txt
// may allow. A firewall or CDN can turn a crawler away even when robots.txt
// lets it in. These fetches come from our servers, not the crawlers' own
// addresses, so a block here is a likely block, never a certain one.
export type AiBotFetch =
  | {
      state: 'read'
      url: string
      bots: {
        bot: string
        status: number | null
        result: 'ok' | 'blocked' | 'challenge' | 'error'
      }[]
    }
  // The browser fetch failed or met a bot check too, so there is nothing
  // to compare with.
  | { state: 'unknown'; url: string; reason: string }

const BROWSER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

async function fetchAs(
  url: string,
  agent: string,
  get: typeof fetch,
): Promise<{
  status: number | null
  result: 'ok' | 'blocked' | 'challenge' | 'error'
}> {
  try {
    const response = await get(url, {
      redirect: 'follow',
      headers: { 'user-agent': agent, accept: 'text/html' },
      signal: AbortSignal.timeout(ROBOTS_TIMEOUT_MS),
    })
    const head = (await boundedText(response, AI_FETCH_BYTES)).slice(
      0,
      AI_FETCH_BYTES,
    )
    return {
      status: response.status,
      result: aiFetchResult(response.status, response.headers, head),
    }
  } catch {
    return { status: null, result: 'error' }
  }
}

export async function aiBotFetch(
  home: string,
  get: typeof fetch = fetch,
): Promise<AiBotFetch> {
  const [browser, ...bots] = await Promise.all([
    fetchAs(home, BROWSER_AGENT, get),
    ...AI_FETCH_AGENTS.map(([, agent]) => fetchAs(home, agent, get)),
  ])
  if (browser?.result !== 'ok') {
    return {
      state: 'unknown',
      url: home,
      reason:
        browser?.result === 'error'
          ? "Your home page didn't answer us."
          : `Your home page turned our browser check away too${browser?.status ? ` (HTTP ${browser.status})` : ''}.`,
    }
  }
  return {
    state: 'read',
    url: home,
    bots: AI_FETCH_AGENTS.map(([bot], index) => ({
      bot,
      status: bots[index]?.status ?? null,
      result: bots[index]?.result ?? 'error',
    })),
  }
}

// The questions people ask AI that reach the site in Search Console, as the
// report's ai-queries section finds them: askable and not about the brand.
export type AiSearchQuestion = {
  query: string
  page: string
  impressions: number
  clicks: number
}

const QUESTIONS = 10

export async function aiSearchQuestions(
  read: SearchAnalyticsQuery,
  site: string,
  range: { startDate: string; endDate: string },
): Promise<AiSearchQuestion[]> {
  const report = await aiQueriesReport({ site, ...range }, read)
  const items = (report.items ?? []) as (AiSearchQuestion & {
    askable: boolean
    branded: boolean
  })[]
  return items
    .filter((item) => item.askable && !item.branded)
    .slice(0, QUESTIONS)
    .map(({ query, page, impressions, clicks }) => ({
      query,
      page,
      impressions,
      clicks,
    }))
}

export type AiReferrals = {
  sessions: number
  previous: number
  keyEvents: number | null
  bySource: { source: string; sessions: number }[]
}

// What the paid checks found, read from the seo_research results.
export type AiAnswersFound = {
  // Each answer read: the engine, the question, whether it cites or
  // mentions the site, and the competitors it names.
  answers: {
    question: string
    engine: string
    result: 'cited' | 'mentioned' | 'neither' | 'no_answer'
    competitors: string[]
    sources: string[]
  }[]
  // The other sites cited most across those answers.
  citedSites: { host: string; answers: number }[]
  // ChatGPT's own web searches, most common first.
  searches: { query: string; answers: number }[]
}

export type AiOverviewCitation = {
  keyword: string
  url: string
  volume: number | null
}

export type AiMentionCount = {
  engine: string
  site: string
  mentions: number
  share: number | null
}

// One page's readiness for AI answers, from a live read of the page and
// Google's URL Inspection.
export type AiPageReadiness = {
  url: string
  status: number | null
  // Google's own verdict, or unknown when the inspection failed.
  indexed: 'indexed' | 'not_indexed' | 'unknown'
  coverage: string | null
  noindex: boolean | null
  nosnippet: boolean
  // A max-snippet limit above 0, in characters, or null.
  snippetLimit: number | null
  // Bing's AI Grounding opt-out, noarchive or nocache, which limit Copilot
  // and Bing's AI answers, or null.
  bing: BingAiControl | null
  // The canonical tag, when it names another URL.
  canonicalElsewhere: string | null
  // Characters of main text in the HTML as served, before any script runs;
  // null when the page could not be read.
  textChars: number | null
  // A sign in that HTML that scripts build the page, such as an empty
  // <div id="root">, or null.
  shell: string | null
}

// Below this many characters of main text in the HTML as served, a page
// likely builds its text with JavaScript. A heuristic.
export const THIN_HTML_CHARS = 500

export function pageReadiness(
  facts: PageFacts,
  index: IndexStatus | null,
  text: { characters: number; shell: string | null } | null,
): AiPageReadiness {
  const canonical = facts.canonical?.trim() || null
  const same = (a: string, b: string) =>
    a.replace(/\/$/, '').toLowerCase() === b.replace(/\/$/, '').toLowerCase()
  return {
    url: facts.url,
    status: facts.status,
    indexed: !index?.verdict
      ? 'unknown'
      : index.verdict === 'PASS'
        ? 'indexed'
        : 'not_indexed',
    coverage: index?.coverage ?? null,
    noindex: facts.google_noindex,
    nosnippet: facts.google_nosnippet === true,
    snippetLimit: facts.google_snippet_limit ?? null,
    bing: facts.bing_ai ?? null,
    canonicalElsewhere:
      canonical && !same(canonical, facts.url) ? canonical : null,
    textChars: text?.characters ?? null,
    shell: text?.shell ?? null,
  }
}

export type AiSearchFix = {
  kind:
    | 'blocked_search_bot'
    | 'blocked_googlebot'
    | 'page_error'
    | 'noindex'
    | 'not_indexed'
    | 'canonical_elsewhere'
    | 'nosnippet'
    | 'thin_html'
    | 'client_rendered'
    | 'bing_grounding_disallow'
    | 'bing_grounding_disallowextended'
    | 'bing_noarchive'
    | 'bing_nocache'
    | 'snippet_limit'
    | 'bot_firewall'
    | 'competitor_named'
    | 'cited_elsewhere'
    | AiAction['kind']
  title: string
  text: string
  page?: string
}

export type AiSearchFree = {
  site: string
  questions: AiSearchQuestion[]
  crawlers: AiCrawlerAccess
  fetches: AiBotFetch
  referrals: AiReferrals | null
  pages: AiPageReadiness[]
  fixes: AiSearchFix[]
  // What the paid checks may spend, in US dollars of usage, and whether
  // they run here at all.
  usage: { on: boolean; left: number }
}

export type AiSearchPaid = {
  // Answers still queued: ask again to read them at no cost.
  pending: boolean
  answers: (AiAnswersFound & { shareOfVoice: AiShareOfVoice[] }) | null
  citations: AiOverviewCitation[] | null
  counts: AiMentionCount[] | null
  // Why a part did not run, such as no usage left.
  errors: { part: 'answers' | 'citations' | 'counts'; message: string }[]
  spent: number
  fixes: AiSearchFix[]
  emailed: boolean
}

export type AiShareOfVoice = {
  domain: string
  read: number
  cited: number
  mentioned: number
}

// Fixes, most important first. Access before content: a page an AI engine
// cannot fetch or Google may not show in AI answers is fixed before its
// wording. Each comes from one piece of evidence and says which.
export function aiSearchFixes(input: {
  breakdown: AiBreakdown | null
  crawlers: AiCrawlerAccess | null
  fetches: AiBotFetch | null
  // The pages read for readiness.
  pages: AiPageReadiness[]
  answers: AiAnswersFound | null
  site: string
}): AiSearchFix[] {
  const fixes: AiSearchFix[] = []
  const crawlers = input.crawlers
  if (crawlers && crawlers.state !== 'unknown') {
    const google = crawlers.bots.find((bot) => bot.bot === 'Googlebot')
    if (google && !google.allowed) {
      fixes.push({
        kind: 'blocked_googlebot',
        title: 'robots.txt blocks Googlebot from your home page',
        text: 'AI Overviews and AI Mode only show pages Google can crawl and index. Remove the rule that blocks Googlebot unless you meant it.',
      })
    }
    const blocked = crawlers.bots.filter(
      (bot) => !bot.allowed && SEARCH_BOTS.some(([name]) => name === bot.bot),
    )
    if (blocked.length) {
      fixes.push({
        kind: 'blocked_search_bot',
        title: `robots.txt blocks ${blocked.length === 1 ? 'an AI search crawler' : `${blocked.length} AI search crawlers`}`,
        text: `${blocked.map((bot) => bot.bot).join(', ')} ${blocked.length === 1 ? 'fetches' : 'fetch'} pages to answer people in AI search, not to train models. While blocked, those assistants can't read your pages to cite them.`,
      })
    }
  }
  // Only crawlers robots.txt lets in: a robots.txt block is its own fix.
  const turned =
    input.fetches?.state === 'read' && crawlers && crawlers.state !== 'unknown'
      ? input.fetches.bots.filter(
          (bot) =>
            (bot.result === 'blocked' || bot.result === 'challenge') &&
            crawlers.bots.some((rule) => rule.bot === bot.bot && rule.allowed),
        )
      : []
  if (turned.length) {
    fixes.push({
      kind: 'bot_firewall',
      title: `Your server may turn away ${turned.length === 1 ? 'an AI crawler' : `${turned.length} AI crawlers`} that robots.txt allows`,
      text: `Asked as ${turned.map((bot) => `${bot.bot} (${bot.result === 'challenge' ? 'bot check' : `HTTP ${bot.status}`})`).join(', ')}, your home page didn't load, while a browser got it. That's usually a firewall or CDN rule, such as Cloudflare's AI crawler setting. We can't ask from the crawlers' own addresses, so check that setting or your server logs before you change anything.`,
    })
  }
  for (const page of input.pages) {
    const fix = aiPageFix(page)
    if (fix) fixes.push({ ...fix, page: page.url })
  }
  const answers = input.answers
  if (answers) {
    // Questions where an answer mentions a competitor and not the site.
    const lost = new Map<string, Set<string>>()
    for (const answer of answers.answers) {
      if (answer.result !== 'neither' || !answer.competitors.length) continue
      const set = lost.get(answer.question) ?? new Set()
      for (const name of answer.competitors) set.add(name)
      lost.set(answer.question, set)
    }
    for (const [question, names] of [...lost]
      .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
      .slice(0, 3)) {
      fixes.push({
        kind: 'competitor_named',
        title: `AI answers mention ${[...names].sort().join(', ')} for “${question}”, not you`,
        text: 'Give one page a direct answer to this question in its first paragraph, with facts only you have, such as prices, numbers or how it works. Then get onto the pages these answers cite.',
      })
    }
    const own = input.site.replace(/^www\./, '')
    const elsewhere = answers.citedSites
      .filter((site) => !site.host.replace(/^www\./, '').endsWith(own))
      .slice(0, 3)
    if (
      elsewhere.length &&
      answers.answers.some((a) => a.result === 'neither')
    ) {
      fixes.push({
        kind: 'cited_elsewhere',
        title: 'AI answers lean on a few other sites',
        text: `${elsewhere.map((site) => `${site.host} (${site.answers})`).join(', ')}. These are often review sites, lists and forums. A page there that mentions your competitors and not you is worth a polite email.`,
      })
    }
  }
  const order: AiAction['kind'][] = ['falling', 'low_ctr', 'missing']
  const actions = [...(input.breakdown?.actions ?? [])].sort(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind),
  )
  const flagged = new Set(fixes.flatMap((fix) => (fix.page ? [fix.page] : [])))
  for (const action of actions) {
    if (flagged.has(action.page)) continue
    fixes.push({
      kind: action.kind,
      page: action.page,
      ...ACTION_FIX[action.kind],
    })
  }
  return fixes
}

// A page's most important problem, or null. One fix per page: a page that
// Google can't index gains nothing from more text yet.
export function aiPageFix(
  page: AiPageReadiness,
): Omit<AiSearchFix, 'page'> | null {
  if (page.status !== null && page.status !== 200) {
    return {
      kind: 'page_error',
      title: `A page AI search sends people to answers ${page.status}`,
      text: 'Fix or redirect it. An AI answer only cites a page it can read.',
    }
  }
  if (page.noindex) {
    return {
      kind: 'noindex',
      title: 'A page says noindex',
      text: "Google keeps a noindex page out of Search and AI Overviews, and AI Mode won't find it for a question. It only reads the page when someone pastes its URL. Remove the tag if the page should show.",
    }
  }
  if (page.indexed === 'not_indexed') {
    return {
      kind: 'not_indexed',
      title: "Google hasn't indexed a page",
      text: `${page.coverage ? `Search Console says “${page.coverage}”. ` : ''}A page has to be indexed to show in AI Overviews or AI Mode.`,
    }
  }
  if (page.canonicalElsewhere) {
    return {
      kind: 'canonical_elsewhere',
      title: 'A page names another URL as its canonical',
      text: `It points to ${page.canonicalElsewhere}, so Google may show that URL instead. Fine if you meant it.`,
    }
  }
  if (page.nosnippet) {
    return {
      kind: 'nosnippet',
      title: 'A page blocks snippets, which keeps it out of AI answers',
      text: "Google's AI features only link pages that can show a snippet. Remove nosnippet or max-snippet:0, or put data-nosnippet on just the part to hide.",
    }
  }
  if (page.bing === 'grounding_disallow') {
    return {
      kind: 'bing_grounding_disallow',
      title: "A page opts out of Bing's AI answers",
      text: `Its ai-grounding:disallow tag tells Bing not to use the page in Copilot or any AI answer Bing grounds, from 1 February 2027. Remove the tag if the page should show there: with no tag, Bing allows it.`,
    }
  }
  if (page.bing === 'grounding_disallowextended') {
    return {
      kind: 'bing_grounding_disallowextended',
      title: "A page opts out of other companies' AI answers built on Bing",
      text: `Its ai-grounding:disallowextended tag keeps the page in Copilot and Bing's own AI answers, but out of the Bing grounding Microsoft sells to other companies' AI tools, from 1 February 2027. Remove the tag if the page should show there too: with no tag, Bing allows it.`,
    }
  }
  if (page.bing === 'noarchive') {
    return {
      kind: 'bing_noarchive',
      title: "A page says noarchive, so Copilot won't link it",
      text: `Bing reads noarchive as “don't link in Copilot”. To be in Bing's AI answers, remove it and add nothing in its place. Only if you meant to keep the page out, set Bing's AI Grounding preference on the page and record it in Bing Webmaster Tools before 1 March 2027, when Bing stops reading noarchive for AI answers.`,
    }
  }
  if (
    page.textChars !== null &&
    page.textChars < THIN_HTML_CHARS &&
    page.shell
  ) {
    return {
      kind: 'client_rendered',
      title: 'A page builds its content with JavaScript',
      text: `Its HTML has ${page.shell} and ${page.textChars} characters of main text, so scripts fill the page in the browser. ChatGPT's, Claude's and Perplexity's crawlers don't run scripts, so they see an almost empty page. Render the main text on the server or prerender the page.`,
    }
  }
  if (page.textChars !== null && page.textChars < THIN_HTML_CHARS) {
    return {
      kind: 'thin_html',
      title: 'A page has little text in its HTML before scripts run',
      text: `We found ${page.textChars} characters of main text. If the page builds its text with JavaScript, AI crawlers that don't run scripts see little to quote. Serve the main text in the HTML.`,
    }
  }
  if (page.snippetLimit !== null) {
    return {
      kind: 'snippet_limit',
      title: `A page limits snippets to ${page.snippetLimit} characters`,
      text: "Google's AI features follow max-snippet, so they can quote little of this page. Raise or remove the limit unless you need it.",
    }
  }
  if (page.bing === 'nocache') {
    return {
      kind: 'bing_nocache',
      title: 'A page says nocache, so Copilot shows only its title and snippet',
      text: `To be in Bing's AI answers, remove nocache and add nothing in its place. Only if you meant to limit the page, set Bing's AI Grounding preference on it and record it in Bing Webmaster Tools before 1 March 2027, when Bing stops reading nocache for AI answers.`,
    }
  }
  return null
}

const ACTION_FIX: Record<AiAction['kind'], { title: string; text: string }> = {
  falling: {
    title: 'A page is showing up less in AI answers',
    text: 'Check whether it changed, and which pages AI answers show for its questions now.',
  },
  low_ctr: {
    title: 'A page is seen in AI answers but rarely clicked',
    text: 'The answer may already tell people enough. Give them a reason to visit, such as your own data, a tool or a worked example.',
  },
  missing: {
    title: "A top search page doesn't show up in AI answers",
    text: 'Google reported no AI impressions for it. Check what AI answers say for the same questions and which pages they cite instead.',
  },
}
