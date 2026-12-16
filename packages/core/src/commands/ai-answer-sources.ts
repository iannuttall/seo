import { linkContext } from './link-context.js'

// Which URLs in an AI answer count as its sources, and its openings.

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

// Placeholder domains answers write into examples, such as
// https://yourdomain.com/llms.txt. They are never a cited site, a citation
// or a mention.
const PLACEHOLDERS = ['example.com', 'example.org', 'example.net']
const PLACEHOLDER = /^your-?(domain|site|url|website|company|blog)(\.[a-z]+)?$/
export const isPlaceholder = (host: string) =>
  PLACEHOLDER.test(host) ||
  PLACEHOLDERS.some((name) => host === name || host.endsWith(`.${name}`))

// Hosts that show up in answers without being a source: DataForSEO's own
// API, image hosts and CDNs, and placeholder domains.
const NOT_SOURCES = [
  'dataforseo.com',
  'images.openai.com',
  'gstatic.com',
  'googleusercontent.com',
  'ggpht.com',
]
// An image, or a Google redirect link DataForSEO did not follow, which
// hides the cited site.
const NOT_PAGE =
  /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)|^https?:\/\/(www\.)?google\.[a-z.]+\/(goto|url)\?/i
export const isSource = (url: string) => {
  const host = hostOf(url)
  if (!host || NOT_PAGE.test(url) || isPlaceholder(host)) return false
  return !NOT_SOURCES.some((name) => host === name || host.endsWith(`.${name}`))
}

// Openings in AI answers: questions whose answers don't cite the site and
// lean on forum threads and social posts, the kind of source a page that
// answers the question well can replace. Judged from the cited URLs alone,
// so a guess.

type Answered = {
  question: string
  engine: string
  result: string
  // The other sites the answer cites, by host, and the page cited on each.
  sources: string[]
  source_urls: string[]
}

const WEAK = new Set(['forum', 'social'])

// The hosts among an answer's sources whose cited page is a forum thread or
// a social post.
export const weakSources = (row: Answered) =>
  row.sources.filter((_, index) =>
    WEAK.has(linkContext(row.source_urls[index] ?? '', '')),
  )

// An answer that doesn't cite the site and takes at least half its sources
// from forum threads and social posts.
const isOpening = (row: Answered) => {
  const weak = weakSources(row).length
  return (
    (row.result === 'mentioned' || row.result === 'neither') &&
    weak > 0 &&
    weak * 2 >= row.sources.length
  )
}

export type Opening = { question: string; engines: string[] }

// Each question with such an answer, and the engines that gave one.
export function answerOpenings(rows: Answered[]): Opening[] {
  const byQuestion = new Map<string, Set<string>>()
  for (const row of rows.filter(isOpening)) {
    byQuestion.set(
      row.question,
      (byQuestion.get(row.question) ?? new Set()).add(row.engine),
    )
  }
  return [...byQuestion].map(([question, engines]) => ({
    question,
    engines: [...engines],
  }))
}

export function openingsNote(openings: Opening[], site: string): string {
  const shown = openings
    .slice(0, 10)
    .map((o) => `"${o.question}" (${o.engines.join(', ')})`)
    .join(', ')
  const more = openings.length > 10 ? `, and ${openings.length - 10} more` : ''
  return `Openings, a guess from the URLs: answers that don't cite ${site} and lean on forum threads and social posts for at least half their sources, for ${openings.length} ${openings.length === 1 ? 'question' : 'questions'}: ${shown}${more}. A page on the site that answers one of these directly may be the better source to cite; it is no measure of how likely that is.`
}
