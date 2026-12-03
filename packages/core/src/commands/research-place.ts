import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
  workersResearchStore,
} from './research-cache.js'
import type { ResearchLocation } from './research-location.js'
import { call } from './research-providers.js'
import { CommandError } from './types.js'

// DataForSEO's free lists of Google locations, read before anything is paid
// for. Every whole-country task sends the country's location code from
// DataForSEO's own list, and a place name has to be Google's exact one, such
// as "Leeds,West Yorkshire,England,United Kingdom": DataForSEO refuses a
// name it does not know, and its live SERP may search somewhere else.
//
// The lists are larger than any JSON body worth holding (all of Google's
// locations was 42 MB in December 2026), so each is read as a stream and
// only what is needed is kept.

// Bytes read from one list at most.
const LIST_BYTES = 128 * 1024 * 1024
// Names kept per place: more than any town name has in one country.
const KEPT = 200
const SUGGESTIONS = 5

const fold = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim()

const NAME = /"location_name"\s*:\s*"((?:[^"\\]|\\.)*)"/g
// One location in a list: a flat object.
const ENTRY = /\{[^{}]*\}/g

const authorization = ([login, password]: string[]) => ({
  authorization: `Basic ${btoa(`${login}:${password}`)}`,
})

// Reads a location list from DataForSEO, passing each match of pattern to
// take. Returns how many matched: none means DataForSEO sent an error, not a
// list.
async function scanList(
  keys: string[],
  path: string,
  pattern: RegExp,
  take: (match: RegExpExecArray) => void,
): Promise<number> {
  const response = await call(
    'dataforseo',
    new Request(`https://api.dataforseo.com/${path}`, {
      headers: authorization(keys),
    }),
  )
  const reader = response.body?.getReader()
  if (!reader) {
    throw new CommandError(
      'PROVIDER_ERROR',
      `dataforseo: no list at ${path}.`,
      'dataforseo sent no location list',
    )
  }
  const decoder = new TextDecoder()
  let seen = 0
  let read = 0
  let text = ''
  const scan = (chunk: string) => {
    pattern.lastIndex = 0
    let end = 0
    for (let m = pattern.exec(chunk); m; m = pattern.exec(chunk)) {
      seen += 1
      end = pattern.lastIndex
      take(m)
    }
    // Keep the unread tail, which may hold the start of the next match.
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
        `dataforseo: the list at ${path} is larger than ${LIST_BYTES} bytes, so it was not read.`,
        'dataforseo location list too large',
      )
    }
    text = scan(text + decoder.decode(value, { stream: true }))
  }
  scan(text + decoder.decode())
  return seen
}

// Google's names in the country whose first part is head, such as every
// place called Leeds. Saved for a day per country and place.
async function placeNames(
  keys: string[],
  country: string,
  head: string,
  store: ResearchStore | null,
): Promise<string[]> {
  const key = await researchKey(['google_locations', country, head])
  const saved = store ? await store.get(key).catch(() => null) : null
  if (saved) return JSON.parse(saved) as string[]
  const found = new Set<string>()
  const seen = await scanList(
    keys,
    `v3/keywords_data/google_ads/locations/${country}`,
    NAME,
    (m) => {
      const name = JSON.parse(`"${m[1]}"`) as string
      if (fold(name).split(',')[0] === head && found.size < KEPT)
        found.add(name)
    },
  )
  if (!seen) {
    throw new CommandError(
      'PROVIDER_ERROR',
      `dataforseo: no location list for country ${country}.`,
      'dataforseo sent no location list',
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

// A country or region in DataForSEO's list of Google locations: its
// two-letter code, location code and name, such as tr, 2792, "Turkiye".
export type DataForSeoCountry = {
  code: string
  location_code: number
  name: string
}

type SavedCountries = { savedAt: number; countries: DataForSeoCountry[] }

// The countries are read again after this long, and the last copy is kept
// this long, for when the list cannot be read. After a failed read the last
// copy is used for RETRY_MS before the list is tried again.
const COUNTRIES_FRESH_MS = 6 * 60 * 60 * 1000
const COUNTRIES_KEPT_SECONDS = 30 * 24 * 60 * 60
const RETRY_MS = 10 * 60 * 1000

// The countries this process read last, and when it last failed to read
// them again.
let held: (SavedCountries & { failedAt?: number }) | null = null
// Where the countries are kept between runs on this machine (the CLI and
// the local MCP); the Workers cache where there is one.
let machineStore: ResearchStore | null = null
export function keepCountriesIn(store: ResearchStore | null): void {
  machineStore = store
}

// The top-level entries of DataForSEO's list of Google locations: 213
// countries and 27 regions, such as Hong Kong, in December 2026. Every other
// entry is inside one of them.
async function readCountries(keys: string[]): Promise<DataForSeoCountry[]> {
  const byCode = new Map<string, DataForSeoCountry>()
  await scanList(keys, 'v3/serp/google/locations', ENTRY, (m) => {
    if (!m[0].includes('"location_code_parent":null')) return
    const entry = JSON.parse(m[0]) as Record<string, unknown>
    const code = String(entry.country_iso_code ?? '').toLowerCase()
    const location = Number(entry.location_code)
    if (!code || !Number.isInteger(location) || byCode.has(code)) return
    byCode.set(code, {
      code,
      location_code: location,
      name: String(entry.location_name ?? ''),
    })
  })
  if (!byCode.size) {
    throw new CommandError(
      'PROVIDER_ERROR',
      'dataforseo: its list of Google locations had no countries.',
      'dataforseo location list had no countries',
    )
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code))
}

// DataForSEO's countries, from this process, the store or DataForSEO, read
// again after COUNTRIES_FRESH_MS. When they cannot be read, the last copy.
export async function dataForSeoCountries(
  keys: string[],
): Promise<DataForSeoCountry[]> {
  const now = Date.now()
  const fresh = (copy: SavedCountries | null) =>
    copy !== null && now - copy.savedAt < COUNTRIES_FRESH_MS
  if (
    held &&
    (fresh(held) ||
      (held.failedAt !== undefined && now - held.failedAt < RETRY_MS))
  ) {
    return held.countries
  }
  const store = machineStore ?? workersResearchStore()
  const key = await researchKey(['dataforseo_countries'])
  const saved = store
    ? await store
        .get(key)
        .then((text) => (text ? (JSON.parse(text) as SavedCountries) : null))
        .catch(() => null)
    : null
  const last = saved && (!held || saved.savedAt > held.savedAt) ? saved : held
  if (last && fresh(last)) {
    held = last
    return last.countries
  }
  try {
    held = { savedAt: now, countries: await readCountries(keys) }
  } catch (error) {
    if (!last) throw error
    held = { ...last, failedAt: now }
    return last.countries
  }
  await store
    ?.put(key, JSON.stringify(held), COUNTRIES_KEPT_SECONDS)
    .catch(() => undefined)
  return held.countries
}

// The country DataForSEO searches for a two-letter code, or an error that
// lists the codes next to it in DataForSEO's list.
export async function dataForSeoCountry(
  keys: string[],
  country: string,
): Promise<DataForSeoCountry> {
  const countries = await dataForSeoCountries(keys)
  const code = country.toLowerCase()
  const found = countries.find((entry) => entry.code === code)
  if (found) return found
  const after = countries.findIndex((entry) => entry.code > code)
  const at = after === -1 ? countries.length : after
  const near = countries.slice(Math.max(0, at - 3), at + 3)
  throw new CommandError(
    'INVALID_INPUT',
    `DataForSEO has no Google location for country "${code}", so nothing was searched or charged. The nearest codes in its list: ${near
      .map((entry) => `${entry.code} (${entry.name})`)
      .join(
        ', ',
      )}. Use one of them, or another two-letter code from https://docs.dataforseo.com/v3/serp/google/locations/.`,
  )
}

// The two-letter country a place name ends with, such as gb for
// "Leeds,West Yorkshire,England,United Kingdom", or null.
export async function placeCountry(
  keys: string[],
  text: string | undefined,
): Promise<string | null> {
  if (!text?.includes(',')) return null
  const last = fold(text.split(',').at(-1) ?? '')
  const countries = await dataForSeoCountries(keys)
  return countries.find((entry) => fold(entry.name) === last)?.code ?? null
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
