import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
} from './research-cache.js'
import type { ResearchLocation } from './research-location.js'
import { call } from './research-providers.js'
import { CommandError } from './types.js'

// A place// A place name checked against DataForSEO's free list of Google locations
// for the country before anything is paid for. DataForSEO's live SERP takes
// a name it does not know and searches somewhere else without saying so,
// and Google Ads refuses it, so a name has to be Google's exact one, such
// as "Leeds,West Yorkshire,England,United Kingdom".
//
// The United States list is larger than any JSON body worth holding, so the
// list is read as a stream and only the names that start with the place
// asked for are kept. Those are saved for a day per country and place.

// Bytes read from the list at most; the United States list is the largest.
const LIST_BYTES = 64 * 1024 * 1024
// Names kept per place: more than any town name has in one country.
const KEPT = 200
const SUGGESTIONS = 5

const fold = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim()

const NAME = /"location_name"\s*:\s*"((?:[^"\\]|\\.)*)"/g

// Google's names in the country whose first part is head, such as every
// place called Leeds.
async function placeNames(
  [login, password]: string[],
  country: string,
  head: string,
  store: ResearchStore | null,
): Promise<string[]> {
  const key = await researchKey(['google_locations', country, head])
  const saved = store ? await store.get(key).catch(() => null) : null
  if (saved) return JSON.parse(saved) as string[]
  const response = await call(
    'dataforseo',
    new Request(
      `https://api.dataforseo.com/v3/keywords_data/google_ads/locations/${country}`,
      { headers: { authorization: `Basic ${btoa(`${login}:${password}`)}` } },
    ),
  )
  const reader = response.body?.getReader()
  if (!reader) throw new CommandError('PROVIDER_ERROR', 'dataforseo: no list')
  const decoder = new TextDecoder()
  const found = new Set<string>()
  let seen = 0
  let read = 0
  let text = ''
  const take = (chunk: string) => {
    NAME.lastIndex = 0
    let end = 0
    for (let m = NAME.exec(chunk); m; m = NAME.exec(chunk)) {
      seen += 1
      end = NAME.lastIndex
      const name = JSON.parse(`"${m[1]}"`) as string
      if (fold(name).split(',')[0] === head && found.size < KEPT)
        found.add(name)
    }
    // Keep the unread tail, which may hold the start of the next name.
    return chunk.slice(Math.max(end, chunk.length - 512))
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    read += value.byteLength
    if (read > LIST_BYTES) {
      await reader.cancel()
      throw new CommandError(
        'PROVIDER_ERROR',
        `dataforseo: the ${country} location list is larger than ${LIST_BYTES} bytes, so it was not read.`,
      )
    }
    text = take(text + decoder.decode(value, { stream: true }))
  }
  take(text + decoder.decode())
  // No names at all means DataForSEO sent an error, not a list.
  if (!seen) {
    throw new CommandError(
      'PROVIDER_ERROR',
      `dataforseo: no location list for country ${country}.`,
    )
  }
  const names = [...found]
  if (store) {
    await store
      .put(key, JSON.stringify(names), RESEARCH_TTL_SECONDS)
      .catch(() => undefined)
  }
  return names
}

// The two-letter country a place name ends with, such as gb for
// "Leeds,West Yorkshire,England,United Kingdom", or null.
const REGIONS = new Intl.DisplayNames('en', { type: 'region' })
let countryCodes: Map<string, string> | null = null
export function placeCountry(text: string | undefined): string | null {
  if (!text?.includes(',')) return null
  if (!countryCodes) {
    countryCodes = new Map()
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b)
        // Only ISO codes: UK is an alias of GB, and DataForSEO wants GB.
        if (Intl.getCanonicalLocales(`und-${code}`)[0] !== `und-${code}`)
          continue
        const name = REGIONS.of(code)
        if (name && name !== code)
          countryCodes.set(fold(name), code.toLowerCase())
      }
    }
  }
  const last = fold(text.split(',').at(-1) ?? '')
  return countryCodes.get(last) ?? null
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
  const asked = fold(location.name)
  const parts = asked.split(',')
  const head = parts[0] ?? ''
  const names = await placeNames(keys, country.toLowerCase(), head, store)
  const exact = names.find((name) => fold(name) === asked)
  if (exact) return { kind: 'name', name: exact }
  // Names that start with the same place and contain every other part
  // asked, such as Leeds,England,United Kingdom for
  // Leeds,West Yorkshire,England,United Kingdom.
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
    : [...names].sort((a, b) => a.length - b.length || a.localeCompare(b))
  throw new CommandError(
    'INVALID_INPUT',
    starts.length
      ? `${parts.length === 1 ? `Google has more than one place called "${location.name}" in country ${country}. Use its full name, such as one of` : `Google has no place named "${location.name}" in country ${country}. It may be one of`}: ${starts
          .slice(0, SUGGESTIONS)
          .map((name) => `"${name}"`)
          .join(', ')}. Nothing was charged.`
      : `Google has no place named "${location.name}" in country ${country}. Set country to the place's country, give Google's full name for it (City,Region,Country, such as "Leeds,West Yorkshire,England,United Kingdom"), or use a latitude,longitude coordinate. Nothing was charged.`,
  )
}
