import { z } from 'zod'
import { dataForSeoCountry } from './research-place.js'
import { CommandError } from './types.js'

// Where DataForSEO searches: a whole country, or a place inside it.

// The country's main language, for the SERP API, which takes any pair.
function mainLanguage(country: string): string {
  try {
    return new Intl.Locale(`und-${country.toUpperCase()}`).maximize().language
  } catch {
    return 'en'
  }
}

// DataForSEO Labs has data only for these countries, each in fixed
// languages. This is the one language used per country: the country's main
// language when Labs has it, else the first Labs language (English for India,
// Pakistan and Malaysia, where most search is in English). From the free
// v3/dataforseo_labs/locations_and_languages list.
const LABS_LANGUAGES: ReadonlyMap<string, string> = new Map(
  `
  ae:ar al:sq am:hy ao:pt ar:es at:de au:en az:az ba:bs bd:bn be:nl bf:fr
  bg:bg bh:ar bo:es br:pt ca:en ch:de ci:fr cl:es cm:fr co:es cr:es cy:el
  cz:cs de:de dk:da dz:ar ec:es ee:et eg:ar es:es fi:fi fr:fr gb:en gh:en
  gr:el gt:es hk:en hr:hr hu:hu id:id ie:en il:he in:en it:it jo:ar jp:ja
  ke:en kh:en kr:ko kz:ru lk:en lt:lt lv:lv ma:ar mc:fr md:ro mk:mk mm:en
  mt:en mx:es my:en ng:en ni:es nl:nl no:nb nz:en pa:es pe:es ph:en pk:en
  pl:pl pt:pt py:es ro:ro rs:sr sa:ar se:sv sg:en si:sl sk:sk sn:fr sv:es
  th:th tn:ar tr:tr tw:zh-TW ua:uk us:en uy:es ve:es vn:vi za:en
`
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(':') as [string, string]),
)

// The language DataForSEO gets for a country, or null when DataForSEO Labs
// has no data for it.
export function dataForSeoLanguage(country: string): string | null {
  return LABS_LANGUAGES.get(country.toLowerCase()) ?? null
}

// The language a whole-country task is asked in: the given one, else the
// country's main language.
export const marketLanguage = (country: string, language: string | null) =>
  language ?? mainLanguage(country)

// The DataForSEO fields for a whole country: its location code from
// DataForSEO's own list (research-place.ts), so a country DataForSEO does
// not list is refused before anything is paid for, and the language.
export async function dataForSeoMarket(
  keys: string[],
  country: string,
  language: string | null,
): Promise<{ location_code: number; language_code: string }> {
  const { location_code } = await dataForSeoCountry(keys, country)
  return { location_code, language_code: marketLanguage(country, language) }
}

// A place inside a country for serp and keyword_metrics, for local search:
// Google's own name for it, such as "Leeds,West Yorkshire,England,United
// Kingdom", checked against Google's list first (research-place.ts), or a
// "latitude,longitude" coordinate.

export type ResearchLocation =
  | { kind: 'name'; name: string }
  | { kind: 'point'; lat: number; lng: number }

export const LOCATION_ACTIONS = [
  'serp',
  'keyword_metrics',
  'maps_grid',
  'business_profile',
] as const

export const LOCATION_HELP =
  'serp and keyword_metrics, DataForSEO only: a place instead of the whole country, for local search. Google\'s name for it, City,Region,Country, checked against Google\'s list at no cost, such as "Leeds,West Yorkshire,England,United Kingdom" or "Austin,Texas,United States"; the country at the end sets country. A town name on its own, such as "Leeds", works when the country has one place by that name. Or a "latitude,longitude" coordinate (serp, and maps_grid, where it is the grid centre). keyword_metrics by place uses Google Ads search volume, about $0.10 a call for up to 700 keywords, and has no keyword difficulty.'

export const LOCATION_INPUT = {
  location: z.string().min(2).max(200).optional().describe(LOCATION_HELP),
}

const POINT = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/

export function parseLocation(text: string): ResearchLocation {
  const point = POINT.exec(text)
  if (point) {
    const lat = Number(point[1])
    const lng = Number(point[2])
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new CommandError(
        'INVALID_INPUT',
        'A location coordinate is latitude,longitude, with latitude from -90 to 90 and longitude from -180 to 180.',
      )
    }
    // DataForSEO takes at most 7 decimal places.
    const round = (value: number) => Math.round(value * 1e7) / 1e7
    return { kind: 'point', lat: round(lat), lng: round(lng) }
  }
  const name = text
    .split(',')
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join(',')
  // A bare name, such as Newport, is looked up in the country's list and
  // resolves when the country has one place by that name.
  if (!name) {
    throw new CommandError(
      'INVALID_INPUT',
      'Give the location as Google names it, City,Region,Country, or as latitude,longitude.',
    )
  }
  return { kind: 'name', name }
}

export const locationText = (location: ResearchLocation) =>
  location.kind === 'name' ? location.name : `${location.lat},${location.lng}`

// The DataForSEO fields for a live SERP searched from the place. A point
// takes DataForSEO's documented radius example, 200.
export const serpLocation = (location: ResearchLocation) =>
  location.kind === 'name'
    ? { location_name: location.name }
    : { location_coordinate: `${location.lat},${location.lng},200` }

// The same error, with how to give a location DataForSEO knows.
export function locationError(error: unknown, location: ResearchLocation) {
  const message = error instanceof Error ? error.message : String(error)
  if (!/location/i.test(message)) return error
  return Object.assign(
    new CommandError(
      'INVALID_INPUT',
      `DataForSEO does not know the location "${locationText(location)}" (${message}). Use Google's name for the place, City,Region,Country as in Google Ads location targeting, such as "Leeds,West Yorkshire,England,United Kingdom", or a latitude,longitude coordinate for serp.`,
    ),
    { cost: (error as { cost?: number }).cost },
  )
}

// keyword_metrics by place. Labs has whole countries only; Google Ads has
// search volume by place, for up to 700 keywords a call.
export async function locationVolume(
  task: (
    path: string,
    body: Record<string, unknown>,
  ) => Promise<Record<string, unknown>[]>,
  location: ResearchLocation,
  language: string,
  keywords: string[],
) {
  if (location.kind !== 'name') {
    throw new CommandError(
      'INVALID_INPUT',
      'keyword_metrics by place needs Google\'s name for it, such as "Leeds,West Yorkshire,England,United Kingdom": Google Ads gives a coordinate the whole country\'s volume.',
    )
  }
  const results = await task('v3/keywords_data/google_ads/search_volume/live', {
    location_name: location.name,
    language_code: language,
    keywords: keywords.slice(0, 700),
  })
  const value = (item: Record<string, unknown>, key: string) => {
    const found = item[key]
    return typeof found === 'string' || typeof found === 'number' ? found : null
  }
  return results.map((item) => ({
    keyword: value(item, 'keyword'),
    search_volume: value(item, 'search_volume'),
    cpc: value(item, 'cpc'),
    competition: value(item, 'competition'),
  }))
}
