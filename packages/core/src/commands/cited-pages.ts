import { Parser } from 'htmlparser2'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import { firstMentioned, type Site, siteFor } from './ai-answers.js'
import { brandNames } from './context.js'
import { boundedText, headFacts } from './page-facts.js'
import type { Detail } from './present.js'
import { contextDefinition } from './progress.js'
import { AI_ANSWER_REUSE_DAYS, answerShares } from './progress-answers.js'
import type { AnswerRun, ProgressRun } from './progress-track.js'
import { type LinkContext, linkContext } from './research-link-targets.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import { type CommandDeps, CommandError, type CommandResult } from './types.js'

// The pages on other sites that the site's AI answer checks cite, as a list
// to work through: every cited page, what kind of page it is, whether it
// already mentions the site and the next step for it. Read from the latest
// check of the business context's AI questions kept in progress, so it
// spends no provider credit. The most cited pages are read live to see if
// they mention the site; what was read is kept with the check, so the same
// check is not read twice.

export const CITED_PAGES_SECTION = 'cited-pages'
export const CITED_PAGES_SECTION_TEXT =
  "every page on another site that the latest AI answer check of the business context's questions cites, most cited first, with the answers that cite it against the check before, the engines and the first question, its type (a guess from the URL and title: listicle, review, article, directory, app_store, video, social, forum and so on, or competitor and rival_list for the competitors in the business context, and homepage for another business's home page), whether it mentions the site (mentioned, not_mentioned, or unknown when the page could not be read or was not read; the most cited are read live) and the next step for it. Spends no provider credit."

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

// Whether a page's HTML mentions the site. A page that could not be read, was
// cut off before its end without naming the site, or shows too little text
// to judge is unknown: never not_mentioned, which would send someone to pitch a
// page that may already list them.
export function mentionState(
  html: string | null,
  site: Site,
  capped = false,
): { mentioned: MentionState; reason?: string } {
  if (html === null) return { mentioned: 'unknown', reason: 'not read' }
  const text = visibleText(html)
  if (firstMentioned(text, text.toLowerCase(), site) !== null) {
    return { mentioned: 'mentioned' }
  }
  if (capped) {
    return { mentioned: 'unknown', reason: 'page too long to read in full' }
  }
  if (text.length < MIN_TEXT) {
    return {
      mentioned: 'unknown',
      reason: 'page shows its text with JavaScript',
    }
  }
  return { mentioned: 'not_mentioned' }
}

async function readPage(
  url: string,
  site: Site,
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
        read_at: at,
      }
    }
    const html = await boundedText(response, MAX_BYTES)
    const capped = new TextEncoder().encode(html).byteLength >= MAX_BYTES
    return {
      url,
      ...mentionState(html, site, capped),
      title: headFacts(html, url).title,
      read_at: at,
    }
  } catch (error) {
    return {
      url,
      mentioned: 'unknown',
      reason: error instanceof Error ? error.message : 'fetch failed',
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
          ? `Pitch the editor with a real reason to add the site, such as a test result, a feature their readers ask for or a fair price comparison. A free trial is fine with no conditions, disclosed by the editor; never pay for the mention or offer a link back.${type === 'article' ? ' Only where the product fits the article.' : ''}`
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
  const context = await deps.context.read(site)
  if (!context) {
    throw new CommandError(
      'NO_DATA',
      `${site} has no business context, which holds the AI questions and competitors. Write it first: ${deps.call('next', { site })}.`,
    )
  }
  const { definition } = contextDefinition(site, context)
  const runs = (await store.runs(site)).filter(
    (run): run is ProgressRun & AnswerRun => run.kind === 'ai_answers',
  )
  const shares = answerShares(runs, definition.questions)
  const latest = shares?.latest
  const ask = deps.call('research', { action: 'ai_answers', target: site })
  if (!shares || !latest) {
    throw new CommandError(
      'NO_DATA',
      `No AI answer check is kept for ${site} yet. Check its AI questions first: ${ask}.`,
    )
  }
  const prior = shares.runs.at(-2)
  const own = siteFor(site, [], brandNames(context.text))
  const competitors = (definition.competitors ?? []).map((c) =>
    c.domain.toLowerCase().replace(/^www\./, ''),
  )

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
      .filter((check) => Date.parse(check.read_at) >= fresh)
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
    toRead.map((url) => kept.get(url) ?? readPage(url, own, at)),
  )
  const checks = new Map(read.map((check) => [check.url, check]))
  if (read.some((check) => !kept.has(check.url))) {
    await store.saveRun(site, { ...latest, page_checks: read })
  }

  const rows = cited.map(([url, found]) => {
    const check = checks.get(url)
    const type = typeOf(url, check?.title ?? '')
    const competing =
      type === 'competitor' || type === 'rival_list' || type === 'homepage'
    const mentioned: MentionState | null = competing
      ? null
      : (check?.mentioned ?? 'unknown')
    const question = found.questions[0] ?? ''
    return {
      page: url,
      answers: before
        ? `${before.get(url)?.answers ?? 0} → ${found.answers}`
        : found.answers,
      engines: [...found.engines].sort().join(', '),
      type,
      mentions_site: mentioned ?? 'n/a',
      ...(check?.reason && mentioned === 'unknown'
        ? { why_unknown: check.reason }
        : {}),
      question,
      next_step: nextStep(type, mentioned, question),
    }
  })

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
    `Each answer is one sample and the cited pages change from check to check, so work on the pages cited again and again first. Never pay for a mention, offer a link back or post as anyone but yourself.`,
  ]
  return {
    text: rowsText({
      title: `Pages on other sites cited by the AI answers to ${site}'s ${latest.questions?.length ?? new Set(latest.answers.map((a) => a.question)).size} AI questions, from the check of ${latest.ran_at.slice(0, 10)}${prior ? ` against ${prior.ran_at.slice(0, 10)}` : ''}, most cited first.`,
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
    data: { site, checked_at: latest.ran_at, rows },
  }
}
