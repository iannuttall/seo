import { Parser } from 'htmlparser2'
import { z } from 'zod'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import { boundedText } from './page-facts.js'
import { inParallel, LIVE_PARALLEL } from './parallel.js'

// The outline of a live page: its H1 to H3 headings in page order and a
// count of the words people read on it. One request per URL, redirects
// followed, at most OUTLINE_BYTES of HTML read, nothing stored. Pure
// JavaScript with htmlparser2, so it runs in Node and in Workers: serp's
// outlines option and the site's tools read pages the same way.

// Top-ranking pages read per keyword, and pages read in one call.
export const OUTLINE_TOP = 5
export const OUTLINE_PAGES = 25
export const OUTLINE_BYTES = 1_000_000
export const OUTLINE_HEADINGS = 60

// seo_research's input for serp outlines.
export const OUTLINE_INPUTS = {
  outlines: z
    .boolean()
    .default(false)
    .describe(
      `serp only: also read the top ${OUTLINE_TOP} organic pages of each keyword live and return their H1 to H3 headings and word count. It costs no more, but DataForSEO then follows Google's redirect links to find each page, which takes a minute or two longer.`,
    ),
}
const TIMEOUT_MS = 8000
const HEADING_CHARS = 200

export type OutlineHeading = { level: 1 | 2 | 3; text: string }

export type PageOutline = {
  url: string
  // The last response's status and URL, after redirects; null when the
  // request failed.
  status: number | null
  final_url: string | null
  title: string | null
  headings: OutlineHeading[]
  // Words from the first H1 on, outside navigation, header, footer,
  // aside, forms and code: a heuristic for the page's own text. Null when
  // no HTML was read.
  word_count: number | null
  // The HTML was longer than OUTLINE_BYTES or had more than
  // OUTLINE_HEADINGS headings, so the outline and count stop there.
  capped: boolean
  error: string | null
}

// Elements whose text is code, not words on the page.
const CODE = new Set(['script', 'style', 'noscript', 'template', 'svg'])
// Elements around the page's own text, left out of the word count.
const CHROME = new Set(['nav', 'header', 'footer', 'aside', 'form'])
// Of those, the ones whose headings are not the page's own: a site's H1
// often sits in its header.
const NOT_OUTLINE = new Set(['nav', 'footer', 'aside'])

const clean = (value: string) => value.replace(/\s+/g, ' ').trim()

// A word is a run of letters or digits; each Chinese, Japanese or Korean
// character counts as one, as those scripts have no spaces.
const WORDS =
  /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu
const countWords = (text: string) => text.match(WORDS)?.length ?? 0

// The title, headings and word count from one page's HTML. Menus often
// carry headings of their own outside any nav element, so when the page
// has an H1, the outline and the count start there.
export function outlineFromHtml(html: string): {
  title: string | null
  headings: OutlineHeading[]
  word_count: number
  // More than OUTLINE_HEADINGS headings; the rest are left out.
  headings_capped: boolean
} {
  let title: string | null = null
  let inTitle = false
  let code = 0
  let chrome = 0
  let aside = 0
  let words = 0
  // Words and headings before the first H1, used only when there is none.
  let before = 0
  let h1 = false
  let heading: OutlineHeading | null = null
  let more = false
  let earlyMore = false
  const early: OutlineHeading[] = []
  const headings: OutlineHeading[] = []
  const parser = new Parser(
    {
      onopentag(name) {
        if (CODE.has(name)) code++
        else if (CHROME.has(name)) {
          chrome++
          if (NOT_OUTLINE.has(name)) aside++
        } else if (name === 'title' && title === null) inTitle = true
        else if (/^h[1-3]$/.test(name) && !code && !aside) {
          if (name === 'h1') h1 = true
          heading = { level: Number(name[1]) as 1 | 2 | 3, text: '' }
        }
      },
      ontext(text) {
        if (inTitle) {
          title = (title ?? '') + text
          return
        }
        if (code) return
        if (heading) heading.text += text
        if (chrome) return
        if (h1) words += countWords(text)
        else before += countWords(text)
      },
      onclosetag(name) {
        if (CODE.has(name) && code) code--
        else if (CHROME.has(name) && chrome) {
          chrome--
          if (NOT_OUTLINE.has(name) && aside) aside--
        } else if (name === 'title') inTitle = false
        else if (heading && name === `h${heading.level}`) {
          const text = clean(heading.text).slice(0, HEADING_CHARS)
          const list = h1 ? headings : early
          if (text && list.length < OUTLINE_HEADINGS) {
            list.push({ level: heading.level, text })
          } else if (text && h1) more = true
          else if (text) earlyMore = true
          heading = null
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true },
  )
  parser.write(html)
  parser.end()
  return {
    title: title === null ? null : clean(title) || null,
    headings: h1 ? headings : early,
    word_count: h1 ? words : before,
    headings_capped: h1 ? more : earlyMore,
  }
}

// One page's outline, read live.
export async function readOutline(url: string): Promise<PageOutline> {
  const out: PageOutline = {
    url,
    status: null,
    final_url: null,
    title: null,
    headings: [],
    word_count: null,
    capped: false,
    error: null,
  }
  if (!/^https?:\/\//i.test(url)) return { ...out, error: 'not a web URL' }
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': SEO_CRAWLER_USER_AGENT, accept: 'text/html' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    out.status = response.status
    out.final_url = response.url || url
    if (!response.ok) {
      await response.body?.cancel()
      return { ...out, error: `HTTP ${response.status}` }
    }
    if (!response.headers.get('content-type')?.includes('html')) {
      await response.body?.cancel()
      return { ...out, error: 'not an HTML page' }
    }
    const html = await boundedText(response, OUTLINE_BYTES)
    const { headings_capped, ...outline } = outlineFromHtml(html)
    return {
      ...out,
      ...outline,
      capped:
        headings_capped ||
        new TextEncoder().encode(html).byteLength >= OUTLINE_BYTES,
    }
  } catch (error) {
    out.error =
      error instanceof Error && error.name === 'TimeoutError'
        ? `no answer in ${TIMEOUT_MS / 1000} seconds`
        : error instanceof Error
          ? error.message
          : 'fetch failed'
    return out
  }
}

// Each URL's outline in order, the first OUTLINE_PAGES only, a few at once.
export function readOutlines(urls: string[]): Promise<PageOutline[]> {
  return inParallel(urls.slice(0, OUTLINE_PAGES), LIVE_PARALLEL, readOutline)
}

// One ranking page's outline, for serp's outlines option.
export type SerpOutline = {
  keyword: string
  position: number
  domain: string | null
} & PageOutline

type SerpRow = Record<string, string | number | boolean | null>

// The outlines of each keyword's top OUTLINE_TOP organic results, read
// live. The list is fixed before any request: at most OUTLINE_TOP a
// keyword and OUTLINE_PAGES in all, each URL read once. A result behind a
// Google redirect link has no page to read, so it says so.
export async function serpOutlines(
  rows: SerpRow[],
  keywords: string[],
): Promise<SerpOutline[]> {
  const picked = keywords
    .flatMap((keyword) =>
      rows
        .filter(
          (row) =>
            row.keyword === keyword &&
            row.type === 'organic' &&
            typeof row.position === 'number' &&
            row.position <= OUTLINE_TOP,
        )
        .sort((a, b) => Number(a.position) - Number(b.position))
        .slice(0, OUTLINE_TOP),
    )
    .slice(0, OUTLINE_PAGES)
  const urls = [
    ...new Set(
      picked.flatMap((row) => (typeof row.url === 'string' ? [row.url] : [])),
    ),
  ]
  const read = new Map(
    (await readOutlines(urls)).map((outline) => [outline.url, outline]),
  )
  return picked.map((row) => {
    const url = typeof row.url === 'string' ? row.url : null
    const outline = url ? read.get(url) : undefined
    return {
      keyword: String(row.keyword),
      position: Number(row.position),
      domain: typeof row.domain === 'string' ? row.domain : null,
      ...(outline ?? {
        url: String(row.url_hint ?? ''),
        status: null,
        final_url: null,
        title: null,
        headings: [],
        word_count: null,
        capped: false,
        error: 'Google redirect link: no page to read',
      }),
    }
  })
}

const TEXT_HEADINGS = 25

// The outlines as text: per keyword the word counts read, then each page's
// headings, indented by level.
export function outlinesText(outlines: SerpOutline[]): string {
  const keywords = [...new Set(outlines.map((o) => o.keyword))]
  const lines = [
    `Outlines of the top ${OUTLINE_TOP} organic results per keyword, read live from the pages, at no extra provider cost. Headings and word_count start at the page's first H1 and leave out navigation, header, footer, aside and forms, a heuristic. A page that blocks automated readers or draws its text in the browser shows few or no headings: unknown, not a short page.`,
  ]
  for (const keyword of keywords) {
    const pages = outlines.filter((o) => o.keyword === keyword)
    const counts = pages
      .flatMap((o) => (o.word_count && o.headings.length ? [o.word_count] : []))
      .sort((a, b) => a - b)
    const n = (value: number) => value.toLocaleString('en-US')
    lines.push(
      '',
      `${keyword}: ${counts.length} of ${pages.length} pages read with headings${counts.length ? `, ${n(counts[0] as number)} to ${n(counts.at(-1) as number)} words, median ${n(counts[Math.floor((counts.length - 1) / 2)] as number)}` : ''}.`,
    )
    for (const page of pages) {
      lines.push(
        `- #${page.position} ${page.url}${page.error ? `: not read (${page.error})` : ` (${page.word_count === null ? 'words unknown' : `${n(page.word_count)} words`}, ${page.headings.length}${page.capped ? '+' : ''} headings)`}`,
        ...page.headings
          .slice(0, TEXT_HEADINGS)
          .map((h) => `${'  '.repeat(h.level)}H${h.level} ${h.text}`),
        ...(page.headings.length > TEXT_HEADINGS
          ? [
              `  and ${page.headings.length - TEXT_HEADINGS} more headings in the data.`,
            ]
          : []),
      )
    }
  }
  return lines.join('\n')
}
