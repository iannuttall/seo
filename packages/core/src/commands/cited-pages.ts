import { Parser } from 'htmlparser2'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import { firstMentioned, type Site, siteFor } from './ai-answers.js'
import { brandNames } from './context.js'
import { type LinkContext, linkContext } from './link-context.js'
import { boundedText, headFacts } from './page-facts.js'
import type { Detail } from './present.js'
import { contextDefinition } from './progress.js'
import { AI_ANSWER_REUSE_DAYS, answerShares } from './progress-answers.js'
import type { AnswerRun, ProgressRun } from './progress-track.js'
import { OUTREACH_GUIDE } from './research-link-targets.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import { type CommandDeps, CommandError, type CommandResult } from './types.js'

// The pages on other sites that the site's AI answer checks cite, as a list
// to work through: every cited page, what kind of page it is, whether it
// already mentions the site and the next step for it. Read from the latest
// AI answer check kept in progress, of the business context's AI questions
// when it has one, else of whatever questions were asked, so it
// spends no provider credit. The most cited pages are read live to see if
// they mention the site; what was read is kept with the check, so the same
// check is not read twice.

export const CITED_PAGES_SECTION = 'cited-pages'
export const CITED_PAGES_SECTION_TEXT =
  "every page on another site that the latest AI answer check of the site cites (of the business context's AI questions when there is one, else of any questions), most cited first, with the answers that cite it against the check before, the engines and the first question, its type (a guess from the URL and title: listicle, review, article, directory, app_store, video, social, forum and so on, or competitor and rival_list for the competitors in the business context, and homepage for another business's home page), whether it mentions the site (mentioned, not_mentioned, or unknown when the page could not be read or was not read; the most cited are read live), which competitors in the business context it mentions, and the next step for it. Pages that mention a competitor but not the site come first, with how to find a topical reason to pitch each one. The notes also list the questions competitors win (answers cite or name a competitor and never the site), with the competitors' cited pages and how to compare them with the site's own page, and the sites that may be competitors missing from the business context (a guess). Spends no provider credit."

// Pages read live each time, most cited first.
const MAX_READ = 20
const TIMEOUT_MS = 6000
const MAX_BYTES = 1_000_000
// Less visible text than this is a page drawn by JavaScript: unknown.
const MIN_TEXT = 500
const DAY_MS = 86_400_000

export type MentionState = 'mentioned' | 'not_mentioned' | 'unknown'

export type PageCheck = {
  url: string
  mentioned: MentionState
  // Why it is unknown, such as "status 403".
  reason?: string
  // The competitors in the business context the page names, by domain; null
  // when that is unknown, as for mentioned. Checks from before it was kept
  // lack the field and are read again.
  competitors?: string[] | null
  title?: string | null
  read_at: string
}

type CitedType = LinkContext | 'competitor' | 'rival_list' | 'homepage'

const INERT = new Set(['script', 'style', 'template', 'noscript', 'svg'])

// The text a reader sees, without scripts and styles.
function visibleText(html: string): string {
  let depth = 0
  const parts: string[] = []
  const parser = new Parser(
    {
      onopentag: (name) => {
        if (INERT.has(name)) depth++
      },
      onclosetag: (name) => {
        if (INERT.has(name) && depth > 0) depth--
      },
      ontext: (text) => {
        if (!depth) parts.push(text)
      },
    },
    { decodeEntities: true },
  )
  parser.write(html)
  parser.end()
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

export type Rival = { domain: string; site: Site }

// Whether a page's HTML mentions the site, and which competitors it names. A
// page that could not be read, was cut off before its end without naming the
// site, or shows too little text to judge is unknown: never not_mentioned,
// which would send someone to pitch a page that may already list them. The
// same goes for competitors: none named is null on such a page, not [].
export function mentionState(
  html: string | null,
  site: Site,
  capped = false,
  rivals: Rival[] = [],
): {
  mentioned: MentionState
  reason?: string
  competitors: string[] | null
} {
  if (html === null) {
    return { mentioned: 'unknown', reason: 'not read', competitors: null }
  }
  const text = visibleText(html)
  const lower = text.toLowerCase()
  const named = rivals
    .filter((rival) => firstMentioned(text, lower, rival.site) !== null)
    .map((rival) => rival.domain)
  const reason = capped
    ? 'page too long to read in full'
    : text.length < MIN_TEXT
      ? 'page shows its text with JavaScript'
      : null
  const competitors = named.length || !reason ? named : null
  if (firstMentioned(text, lower, site) !== null) {
    return { mentioned: 'mentioned', competitors }
  }
  return reason
    ? { mentioned: 'unknown', reason, competitors }
    : { mentioned: 'not_mentioned', competitors }
}

async function readPage(
  url: string,
  site: Site,
  rivals: Rival[],
  at: string,
): Promise<PageCheck> {
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': SEO_CRAWLER_USER_AGENT, accept: 'text/html' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (
      response.status !== 200 ||
      !response.headers.get('content-type')?.includes('html')
    ) {
      await response.body?.cancel()
      return {
        url,
        mentioned: 'unknown',
        reason:
          response.status !== 200
            ? `status ${response.status}`
            : 'not an HTML page',
        competitors: null,
        read_at: at,
      }
    }
    const html = await boundedText(response, MAX_BYTES)
    const capped = new TextEncoder().encode(html).byteLength >= MAX_BYTES
    return {
      url,
      ...mentionState(html, site, capped, rivals),
      title: headFacts(html, url).title,
      read_at: at,
    }
  } catch (error) {
    return {
      url,
      mentioned: 'unknown',
      reason: error instanceof Error ? error.message : 'fetch failed',
      competitors: null,
      read_at: at,
    }
  }
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname
  } catch {
    return ''
  }
}

const onDomain = (host: string, domain: string) =>
  host === domain || host.endsWith(`.${domain}`)

// The content type from seo_next's list (content-types.ts) that fits the
// site's own page for a question, from the question's words.
function contentTypeFor(question: string): string {
  const q = question.toLowerCase()
  if (/\bvs\.?\b|versus|compare/.test(q)) return 'Comparison'
  if (/alternative|instead of|apps like/.test(q)) return 'Alternatives page'
  if (/\b(best|top)\b/.test(q)) return 'Best-of list'
  if (/pric|cost|how much|\bfree\b/.test(q)) return 'Pricing page'
  if (/^(how|what|why|is|can|does)\b/.test(q))
    return 'Guide with a short answer'
  return 'Feature or use case page'
}

function nextStep(
  type: CitedType,
  mentioned: MentionState | null,
  question: string,
  rivals: string[],
) {
  const kind = contentTypeFor(question)
  const own = `Make the site's own page answer "${question}", ${/^[AEIOU]/.test(kind) ? 'an' : 'a'} ${kind} under Content types, proposed in seo_next's new pages step`
  switch (type) {
    case 'homepage':
      return `${own}. Nothing to pitch: it is another product's own site. When it is a real competitor, propose adding it to "## Competitors" in the business context.`
    case 'competitor':
      return `${own}. Nothing to pitch: it is a competitor's page.`
    case 'rival_list':
      return `${own}. Don't pitch it: a competitor publishes it.`
    case 'listicle':
    case 'review':
    case 'github_list':
    case 'article':
      return mentioned === 'mentioned'
        ? 'It mentions the site: keep it accurate, and send the editor an update when the facts change.'
        : mentioned === 'not_mentioned'
          ? `${rivals.length ? `It mentions ${rivals.join(', ')} but not the site. ` : ''}Pitch the editor with one topical reason to add the site, under Outreach in the notes: a product or section the page lacks, a fact that is out of date, a stat or tool the site has, or a comparison the page lacks. A free trial is fine with no conditions, disclosed by the editor; never pay for the mention or offer a link back.${type === 'article' ? ' Only where the product fits the article.' : ''}`
          : 'Read it. If it leaves the site out, pitch the editor with a real reason to add it.'
    case 'directory':
    case 'app_store':
      return 'Check the site has a listing here and it is complete, then ask happy customers for reviews.'
    case 'forum':
    case 'social':
      return 'Answer where the site can genuinely help, as a real person who says who they work for. Link to a page that answers the question.'
    case 'video':
      return `Make a short video that answers "${question}".`
    case 'podcast':
      return 'Offer someone from the business as a guest on the topic.'
    case 'github':
      return 'Read it. Add the site only where the repository invites it.'
    case 'spam':
      return 'Leave it.'
  }
}

type Answer = AnswerRun['answers'][number]
const NAMED = new Set(['cited', 'mentioned'])
const CAME_BACK = new Set(['cited', 'mentioned', 'neither'])
const bare = (domain: string) => domain.toLowerCase().replace(/^www\./, '')

export type CompetitorWin = {
  question: string
  // Answers that came back, and how many of them cite or name a competitor.
  answers: number
  named: number
  // Each competitor with the answers that cite or name it, most first.
  competitors: { domain: string; answers: number }[]
  // The competitors' own pages the answers cite.
  pages: string[]
}

// The questions competitors win: no answer that came back cites or names
// the site, and at least one cites or names a competitor. A question one
// engine answers with the site is not won by anyone else.
export function competitorWins(
  answers: Answer[],
  competitors: string[],
): CompetitorWin[] {
  const domains = competitors.map(bare)
  const byQuestion = new Map<string, Answer[]>()
  for (const answer of answers) {
    if (!CAME_BACK.has(answer.result)) continue
    byQuestion.set(answer.question, [
      ...(byQuestion.get(answer.question) ?? []),
      answer,
    ])
  }
  const wins: CompetitorWin[] = []
  for (const [question, read] of byQuestion) {
    if (read.some((answer) => NAMED.has(answer.result))) continue
    const counts = new Map<string, number>()
    let named = 0
    for (const answer of read) {
      const rivals = Object.entries(answer.competitors ?? {})
        .filter(([, result]) => NAMED.has(result))
        .map(([domain]) => bare(domain))
      if (rivals.length) named++
      for (const domain of new Set(rivals)) {
        counts.set(domain, (counts.get(domain) ?? 0) + 1)
      }
    }
    if (!named) continue
    wins.push({
      question,
      answers: read.length,
      named,
      competitors: [...counts]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([domain, n]) => ({ domain, answers: n })),
      pages: [...new Set(read.flatMap((answer) => answer.sources ?? []))]
        .filter((url) => domains.some((d) => onDomain(hostOf(url), d)))
        .sort(),
    })
  }
  return wins.sort(
    (a, b) => b.named - a.named || a.question.localeCompare(b.question),
  )
}

// Sites outside the business context's competitors that look like other
// products: a home page an answer cites, or only article pages cited for 2
// or more questions. A heuristic from the URL and title; the person decides.
const PRODUCT_TYPES = new Set<CitedType>(['article', 'homepage'])
function unlistedSites(
  pages: {
    url: string
    type: CitedType
    answers: number
    questions: string[]
  }[],
): { host: string; answers: number; questions: number }[] {
  const hosts = new Map<
    string,
    { answers: number; questions: Set<string>; home: boolean; other: boolean }
  >()
  for (const page of pages) {
    const host = hostOf(page.url)
    const found = hosts.get(host) ?? {
      answers: 0,
      questions: new Set<string>(),
      home: false,
      other: false,
    }
    found.answers += page.answers
    for (const question of page.questions) found.questions.add(question)
    if (page.type === 'homepage') found.home = true
    if (!PRODUCT_TYPES.has(page.type)) found.other = true
    hosts.set(host, found)
  }
  return [...hosts]
    .filter(
      ([, found]) => !found.other && (found.home || found.questions.size >= 2),
    )
    .map(([host, found]) => ({
      host,
      answers: found.answers,
      questions: found.questions.size,
    }))
    .sort(
      (a, b) =>
        b.questions - a.questions ||
        b.answers - a.answers ||
        a.host.localeCompare(b.host),
    )
}

// Sites shown that may be competitors. Every won question is shown: a
// check asks at most 30.
const UNLISTED_SHOWN = 5

export async function runCitedPages(
  input: { site: string; detail?: Detail; offset?: number },
  deps: CommandDeps,
): Promise<CommandResult> {
  const store = deps.siteProgress
  if (!store || !deps.context) {
    throw new CommandError(
      'INVALID_INPUT',
      `The ${CITED_PAGES_SECTION} section is not available here.`,
    )
  }
  const { site } = input
  // Without a business context there are no competitors or brand names to
  // judge by, but the site's own check still lists the pages it cites.
  const context = await deps.context.read(site)
  const definition = context
    ? contextDefinition(site, context).definition
    : undefined
  const runs = (await store.runs(site)).filter(
    (run): run is ProgressRun & AnswerRun => run.kind === 'ai_answers',
  )
  const shares = answerShares(runs, definition?.questions)
  const latest = shares?.latest
  const ask = deps.call('research', { action: 'ai_answers', target: site })
  if (!shares || !latest) {
    throw new CommandError(
      'NO_DATA',
      `No AI answer check is kept for ${site} yet. Check its AI answers first: ${ask}.`,
    )
  }
  const prior = shares.runs.at(-2)
  const own = siteFor(site, [], context ? brandNames(context.text) : [])
  const rivals: Rival[] = (definition?.competitors ?? []).map((c) => ({
    domain: c.domain.toLowerCase().replace(/^www\./, ''),
    site: siteFor(c.domain, [], c.brand ?? []),
  }))
  const competitors = rivals.map((rival) => rival.domain)

  // Every cited page in the check: the answers that cite it, the engines
  // and the questions, in the order first seen.
  type Found = { answers: number; engines: Set<string>; questions: string[] }
  const count = (run: AnswerRun) => {
    const pages = new Map<string, Found>()
    for (const answer of run.answers) {
      for (const url of new Set(answer.sources ?? [])) {
        const found = pages.get(url) ?? {
          answers: 0,
          engines: new Set<string>(),
          questions: [],
        }
        found.answers++
        found.engines.add(answer.engine)
        if (!found.questions.includes(answer.question)) {
          found.questions.push(answer.question)
        }
        pages.set(url, found)
      }
    }
    return pages
  }
  const now = count(latest)
  const before = prior ? count(prior) : null
  let ownPages = 0
  const cited = [...now]
    .filter(([url]) => {
      const host = hostOf(url)
      const mine = own.domains.some((domain) => onDomain(host, domain))
      if (mine) ownPages++
      return host && !mine
    })
    .sort((a, b) => b[1].answers - a[1].answers || a[0].localeCompare(b[0]))

  if (!cited.length) {
    throw new CommandError(
      'NO_DATA',
      latest.answers.some((a) => a.sources)
        ? `The AI answer check of ${latest.ran_at.slice(0, 10)} cites no pages on other sites.`
        : `The AI answer check of ${latest.ran_at.slice(0, 10)} was kept before cited pages were, so it has none. The next check keeps them: ${ask}.`,
    )
  }

  // The kind of each page, then the most cited pages that could mention the
  // site are read live, or taken from this check's earlier read.
  const typeOf = (url: string, title: string): CitedType => {
    const host = hostOf(url)
    const kind = linkContext(url, title)
    if (competitors.some((domain) => onDomain(host, domain))) {
      return kind === 'listicle' || kind === 'review'
        ? 'rival_list'
        : 'competitor'
    }
    // Another business's home page, which an AI answer cites to mention it.
    return kind === 'article' && /^\/?$/.test(pathOf(url)) ? 'homepage' : kind
  }
  const today = deps.now?.() ?? new Date()
  const fresh = today.getTime() - AI_ANSWER_REUSE_DAYS * DAY_MS
  const kept = new Map(
    (latest.page_checks ?? [])
      .filter(
        (check) =>
          Date.parse(check.read_at) >= fresh && check.competitors !== undefined,
      )
      .map((check) => [check.url, check]),
  )
  const toRead = cited
    .filter(
      ([url]) =>
        !['competitor', 'rival_list', 'homepage', 'spam'].includes(
          typeOf(url, ''),
        ),
    )
    .slice(0, MAX_READ)
    .map(([url]) => url)
  const at = today.toISOString()
  const read = await Promise.all(
    toRead.map((url) => kept.get(url) ?? readPage(url, own, rivals, at)),
  )
  const checks = new Map(read.map((check) => [check.url, check]))
  if (read.some((check) => !kept.has(check.url))) {
    await store.saveRun(site, { ...latest, page_checks: read })
  }

  const unsorted = cited.map(([url, found]) => {
    const check = checks.get(url)
    const type = typeOf(url, check?.title ?? '')
    const competing =
      type === 'competitor' || type === 'rival_list' || type === 'homepage'
    const mentioned: MentionState | null = competing
      ? null
      : (check?.mentioned ?? 'unknown')
    const question = found.questions[0] ?? ''
    const named = competing ? null : (check?.competitors ?? null)
    return {
      page: url,
      answers: before
        ? `${before.get(url)?.answers ?? 0} → ${found.answers}`
        : found.answers,
      engines: [...found.engines].sort().join(', '),
      type,
      mentions_site: mentioned ?? 'n/a',
      names_competitors: competing
        ? 'n/a'
        : named === null
          ? 'unknown'
          : named.join(', ') || 'none',
      ...(check?.reason && mentioned === 'unknown'
        ? { why_unknown: check.reason }
        : {}),
      question,
      next_step: nextStep(type, mentioned, question, named ?? []),
    }
  })
  // Pages that mention a competitor but not the site first, the ones to pitch,
  // then the rest; each group keeps the most cited first.
  const gap = (row: (typeof unsorted)[number]) =>
    row.mentions_site === 'not_mentioned' &&
    !['n/a', 'unknown', 'none'].includes(row.names_competitors)
  const rows = [...unsorted.filter(gap), ...unsorted.filter((row) => !gap(row))]
  const gaps = rows.filter(gap).length
  const wins = competitorWins(latest.answers, competitors)
  const unlisted = unlistedSites(
    cited.map(([url, found]) => ({
      url,
      type: typeOf(url, checks.get(url)?.title ?? ''),
      answers: found.answers,
      questions: found.questions,
    })),
  )
  const asked = new Set(latest.answers.map((a) => a.question)).size
  const winsNote = wins.length
    ? [
        `Questions competitors win: ${wins.length} of ${asked} questions get answers that cite or name a competitor and never the site, most answers first.`,
        ...wins.map(
          (win) =>
            `- "${win.question}": ${win.competitors.map((c) => `${c.domain} in ${c.answers}`).join(', ')} of ${win.answers} answers; their pages cited: ${win.pages.join(', ') || 'none, only named'}`,
        ),
        `For each, compare the competitor's page with the site's. Find the site's page for the question, the one Search Console shows for its closest search with ${deps.call('data', { site, dimensions: 'page', query: '<main words of the question>' })}, and read it and the competitor's cited pages with ${deps.call('page', { url: '<url>' })}; with none of theirs cited, read the pages the rows below list for the question. List what the competitor's page explains that the site's page doesn't, such as what the product does for that job, how it works, its limits, prices and integrations. Each point that is true of the business is an improve job for the site's page; with no page, the question is a candidate when new pages are due. A claim about a competitor goes on a page only when the competitor's own pages confirm it.`,
      ]
    : []
  const unlistedNote = unlisted.length
    ? [
        `Sites that may be competitors missing from "## Competitors". A guess: the answers cite their home page, or their product pages for 2 or more questions:`,
        ...unlisted
          .slice(0, UNLISTED_SHOWN)
          .map(
            (s) =>
              `- ${s.host}: cited ${s.answers} ${s.answers === 1 ? 'time' : 'times'} for ${s.questions} ${s.questions === 1 ? 'question' : 'questions'}`,
          ),
        ...(unlisted.length > UNLISTED_SHOWN
          ? [`- and ${unlisted.length - UNLISTED_SHOWN} more, cited less.`]
          : []),
        `Ask the person which are real competitors, and add those under "## Competitors" in the business context, so share of voice and these lists count them from the next check.`,
      ]
    : []

  const tally = (values: string[]) =>
    [
      ...values.reduce(
        (m, v) => m.set(v, (m.get(v) ?? 0) + 1),
        new Map<string, number>(),
      ),
    ]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')
  const others = rows.filter((row) => row.mentions_site !== 'n/a')
  const notes = [
    `By type: ${tally(rows.map((row) => row.type))}. Types are a guess from the URL and title; reading the page tells them apart.`,
    `Mentions the site, on the ${others.length} pages not run by a competitor or another product: ${tally(others.map((row) => row.mentions_site))}. ${read.length} of the most cited were read live; the rest are unknown, not unmentioned.${ownPages ? ` ${ownPages} cited ${ownPages === 1 ? 'page is' : 'pages are'} on the site itself and left out.` : ''}`,
    competitors.length
      ? `Mentions a competitor but not the site: ${gaps} ${gaps === 1 ? 'page' : 'pages'}, listed first. names_competitors reads the same pages for the competitors in the business context, by domain and the name beside it; unknown where the page was not read or could not be judged.`
      : context
        ? 'The business context lists no competitors, so names_competitors says none. Add them under "## Competitors" to see which pages mention them but not the site.'
        : `The site has no business context, so names_competitors says none and the site is matched by its domain name only. Write it to add competitors and brand names: ${deps.call('next', { site })}.`,
    ...winsNote,
    ...unlistedNote,
    `Each answer is one sample and the cited pages change from check to check, so work on the pages cited again and again first. Never pay for a mention, offer a link back or post as anyone but yourself.`,
    `Outreach: ${OUTREACH_GUIDE}`,
  ]
  return {
    text: rowsText({
      title: `Pages on other sites cited by the AI answers to ${site}'s ${latest.questions?.length ?? new Set(latest.answers.map((a) => a.question)).size} AI questions, from the check of ${latest.ran_at.slice(0, 10)}${prior ? ` against ${prior.ran_at.slice(0, 10)}` : ''}: pages that mention a competitor but not the site first, then most cited first.`,
      rows,
      offset: input.offset ?? 0,
      limit: PAGE_SIZE,
      detail: input.detail ?? 'summary',
      notes,
      more: (offset) =>
        deps.call('report', {
          site,
          section: CITED_PAGES_SECTION,
          detail: 'rows',
          offset,
        }),
    }),
    data: {
      site,
      checked_at: latest.ran_at,
      rows,
      competitor_wins: wins,
      unlisted_sites: unlisted,
    },
  }
}
