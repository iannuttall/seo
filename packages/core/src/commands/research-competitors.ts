// The competitors action on DataForSEO. With keywords, the sites that rank
// across those searches (serp_competitors): the real rivals for a topic,
// where a target's shared keywords (competitors_domain) also pull in
// general sites that rank for everything.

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
