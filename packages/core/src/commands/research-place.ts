import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
} from './research-cache.js'
import type { ResearchLocation } from './research-location.js'
import { dataForSeoList } from './research-providers.js'
import { CommandError } from './types.js'

// A place name checked against DataForSEO's free list of Google locations
// for the country before anything is paid for. DataForSEO's live SERP takes
// a name it does not know and searches somewhere else without saying so,
// and Google Ads refuses it, so a name has to be Google's exact one, such
// as "Leeds,West Yorkshire,England,United Kingdom". The list is kept for a
// day per country.

// The largest country list, the United States, is about 25,000 places.
const LIST_BYTES = 8 * 1024 * 1024
const SUGGESTIONS = 5

const fold = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim()

async function placeNames(
  keys: string[],
  country: string,
  store: ResearchStore | null,
): Promise<string[]> {
  const key = await researchKey(['google_locations', country])
  const saved = store ? await store.get(key).catch(() => null) : null
  if (saved) return JSON.parse(saved) as string[]
  const rows = await dataForSeoList(
    keys,
    `v3/keywords_data/google_ads/locations/${country}`,
    LIST_BYTES,
  )
  // Google lists some places twice, under different location codes.
  const names = [
    ...new Set(
      rows.flatMap((row) =>
        typeof row.location_name === 'string' ? [row.location_name] : [],
      ),
    ),
  ]
  if (store && names.length) {
    await store
      .put(key, JSON.stringify(names), RESEARCH_TTL_SECONDS)
      .catch(() => undefined)
  }
  return names
}

// The location with Google's exact name, or an error that lists the names
// it may have meant. A coordinate is returned as it is.
export async function resolvePlace(
  keys: string[],
  location: ResearchLocation,
  country: string,
  store: ResearchStore | null,
): Promise<ResearchLocation> {
  if (location.kind !== 'name') return location
  const names = await placeNames(keys, country.toLowerCase(), store)
  const asked = fold(location.name)
  const exact = names.find((name) => fold(name) === asked)
  if (exact) return { kind: 'name', name: exact }
  // Names that start with the same place and contain every other part
  // asked, such as Leeds,England,United Kingdom for
  // Leeds,West Yorkshire,England,United Kingdom.
  const parts = asked.split(',')
  const head = parts[0] ?? ''
  const near = names
    .filter((name) => {
      const folded = fold(name).split(',')
      return (
        folded[0] === head && parts.slice(1).every((p) => folded.includes(p))
      )
    })
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
  if (near.length === 1) return { kind: 'name', name: near[0] as string }
  const starts = near.length
    ? near
    : names
        .filter((name) => fold(name).split(',')[0] === head)
        .sort((a, b) => a.length - b.length || a.localeCompare(b))
  throw new CommandError(
    'INVALID_INPUT',
    starts.length
      ? `Google has no place named "${location.name}" in country ${country}. It may be one of: ${starts
          .slice(0, SUGGESTIONS)
          .map((name) => `"${name}"`)
          .join(', ')}. Nothing was charged.`
      : `Google has no place named "${location.name}" in country ${country}. Set country to the place's country, give Google's full name for it (City,Region,Country, such as "Leeds,West Yorkshire,England,United Kingdom"), or use a latitude,longitude coordinate. Nothing was charged.`,
  )
}
