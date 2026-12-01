// The competitors action on DataForSEO. With keywords, the sites that rank
// across those searches (serp_competitors): the real rivals for a topic,
// where a target's shared keywords (competitors_domain) also pull in
// general sites that rank for everything.

import { bareDomain } from './domain-rating.js'

type Row = Record<string, string | number | boolean | null>
type Item = Record<string, unknown>

// competitors with keywords reads the sites ranking across up to this many.
export const COMPETITOR_KEYWORDS = 20

const value = (item: Item, path: string): Row[string] =>
  (path
    .split('.')
    .reduce<unknown>(
      (current, key) =>
        current && typeof current === 'object'
          ? (current as Item)[key]
          : undefined,
      item,
    ) as Row[string] | undefined) ?? null

// The Labs endpoint and task for a competitors call.
export function competitorsTask(input: {
  keywords: string[]
  target: string
  limit: number
}): { path: string; task: Item } {
  if (input.keywords.length) {
    return {
      path: 'v3/dataforseo_labs/google/serp_competitors/live',
      task: {
        keywords: input.keywords.slice(0, COMPETITOR_KEYWORDS),
        limit: input.limit,
        item_types: ['organic'],
      },
    }
  }
  return {
    path: 'v3/dataforseo_labs/google/competitors_domain/live',
    task: {
      target: input.target.replace(/^https?:\/\//, '').replace(/\/$/, ''),
      limit: input.limit,
    },
  }
}

// Rows in DataForSEO's own metrics. With keywords, positions gives each
// site's best position for each keyword it ranks for, in the order asked.
export function competitorRows(items: Item[], keywords: string[]): Row[] {
  if (!keywords.length) {
    return items.map((item) => ({
      domain: value(item, 'domain'),
      shared_keywords: value(item, 'intersections'),
      avg_position: value(item, 'avg_position'),
      organic_keywords: value(item, 'full_domain_metrics.organic.count'),
      organic_etv: value(item, 'full_domain_metrics.organic.etv'),
    }))
  }
  const asked = keywords.slice(0, COMPETITOR_KEYWORDS)
  return items.map((item) => {
    const positions = (item.keywords_positions ?? {}) as Record<
      string,
      number[]
    >
    return {
      domain: value(item, 'domain'),
      keywords_ranked: value(item, 'keywords_count'),
      avg_position: value(item, 'avg_position'),
      median_position: value(item, 'median_position'),
      etv: value(item, 'etv'),
      positions: asked
        .filter((word) => positions[word]?.length)
        .map((word) => `${word} ${Math.min(...(positions[word] ?? []))}`)
        .join('; '),
    }
  })
}

// Platforms that share keywords with almost every site. Competitor lists
// leave them out, with the target itself, and say how many rows went.
export const GENERIC_PLATFORMS = [
  'youtube.com',
  'facebook.com',
  'wikipedia.org',
  'reddit.com',
  'quora.com',
  'instagram.com',
  'linkedin.com',
  'x.com',
  'twitter.com',
  'pinterest.com',
  'tiktok.com',
  'amazon.com',
  'google.com',
  'medium.com',
  'github.com',
]

const within = (domain: string, parent: string) =>
  domain === parent || domain.endsWith(`.${parent}`)

// Competitor rows without the target (or its subdomains) and generic
// platforms. The note says how many rows went, which ones and why.
export function realCompetitors(
  rows: Row[],
  target: string,
): { rows: Row[]; note: string | null } {
  const self = bareDomain(target)
  const domainOf = (row: Row) =>
    bareDomain(String(row.domain ?? row.competitor_domain ?? ''))
  const isSelf = (domain: string) => self !== '' && within(domain, self)
  const isPlatform = (domain: string) =>
    GENERIC_PLATFORMS.some((name) => within(domain, name))
  const domains = rows.map(domainOf)
  const own = domains.filter(isSelf)
  const platforms = domains.filter((d) => !isSelf(d) && isPlatform(d))
  const gone = own.length + platforms.length
  if (!gone) return { rows, note: null }
  const reasons = [
    own.length ? `the target itself (${own.join(', ')})` : '',
    platforms.length
      ? `generic platforms that share keywords with most sites (${platforms.join(', ')})`
      : '',
  ].filter(Boolean)
  return {
    rows: rows.filter((row) => {
      const domain = domainOf(row)
      return !isSelf(domain) && !isPlatform(domain)
    }),
    note: `Left out ${gone} ${gone === 1 ? 'row' : 'rows'}: ${reasons.join(' and ')}. The fixed platform list is ${GENERIC_PLATFORMS.join(', ')}.`,
  }
}

// competitors rows with the business context's competitors first, marked
// in_context, and a note on the rest: they share keywords with the target,
// which for a name that is also an everyday word can mean only that word.
export function contextFirst(
  rows: Row[],
  saved: string[],
): { rows: Row[]; note: string } {
  const domainOf = (row: Row) =>
    bareDomain(String(row.domain ?? row.competitor_domain ?? ''))
  const listed = (row: Row) =>
    saved.some((domain) => within(domainOf(row), domain))
  const marked = rows.map((row) => ({ ...row, in_context: listed(row) }))
  const found = marked.filter((row) => row.in_context)
  const missing = saved.filter(
    (domain) => !found.some((row) => within(domainOf(row), domain)),
  )
  return {
    rows: [...found, ...marked.filter((row) => !row.in_context)],
    note: `The business context lists ${saved.length} competitors. ${found.length} of them are in these rows, first, with in_context true.${missing.length ? ` Not returned by the provider: ${missing.join(', ')}.` : ''} The other rows share keywords with the target but may not compete with it: when the name is also an everyday word, they can share only that word. Check them against the business context before you treat them as competitors.`,
  }
}

// A note naming the keywords asked for that no row ranks for: DataForSEO
// has no results page for them, so they add nothing to the rows.
export function emptyKeywordsNote(
  rows: { positions?: unknown }[],
  keywords: string[],
): string[] {
  const seen = new Set<string>()
  for (const row of rows) {
    for (const part of String(row.positions ?? '').split('; ')) {
      seen.add(part.replace(/ \d+$/, ''))
    }
  }
  const empty = keywords
    .slice(0, COMPETITOR_KEYWORDS)
    .filter((keyword) => !seen.has(keyword))
  return empty.length
    ? [
        `No sites for ${empty.length} of the keywords: ${empty.map((keyword) => `"${keyword}"`).join(', ')}. DataForSEO has no results page for them, so they add nothing here; check them with serp.`,
      ]
    : []
}
