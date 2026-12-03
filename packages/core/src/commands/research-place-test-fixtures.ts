import type { ResearchStore } from './research-cache.js'
import type { DataForSeoCountry } from './research-place.js'

// Entries as DataForSEO's v3/serp/google/locations list gives them: countries
// and regions have no parent, and every other place sits inside one.
export const LOCATION_LIST = [
  {
    location_code: 2826,
    location_name: 'United Kingdom',
    location_code_parent: null,
    country_iso_code: 'GB',
    location_type: 'Country',
  },
  {
    location_code: 2344,
    location_name: 'Hong Kong',
    location_code_parent: null,
    country_iso_code: 'HK',
    location_type: 'Region',
  },
  {
    location_code: 2360,
    location_name: 'Indonesia',
    location_code_parent: null,
    country_iso_code: 'ID',
    location_type: 'Country',
  },
  {
    location_code: 2372,
    location_name: 'Ireland',
    location_code_parent: null,
    country_iso_code: 'IE',
    location_type: 'Country',
  },
  {
    location_code: 2376,
    location_name: 'Israel',
    location_code_parent: null,
    country_iso_code: 'IL',
    location_type: 'Country',
  },
  {
    location_code: 2356,
    location_name: 'India',
    location_code_parent: null,
    country_iso_code: 'IN',
    location_type: 'Country',
  },
  {
    location_code: 2368,
    location_name: 'Iraq',
    location_code_parent: null,
    country_iso_code: 'IQ',
    location_type: 'Country',
  },
  {
    location_code: 2352,
    location_name: 'Iceland',
    location_code_parent: null,
    country_iso_code: 'IS',
    location_type: 'Country',
  },
  {
    location_code: 2380,
    location_name: 'Italy',
    location_code_parent: null,
    country_iso_code: 'IT',
    location_type: 'Country',
  },
  {
    location_code: 2792,
    location_name: 'Turkiye',
    location_code_parent: null,
    country_iso_code: 'TR',
    location_type: 'Country',
  },
  {
    location_code: 2840,
    location_name: 'United States',
    location_code_parent: null,
    country_iso_code: 'US',
    location_type: 'Country',
  },
  {
    location_code: 21167,
    location_name: 'New York,United States',
    location_code_parent: 2840,
    country_iso_code: 'US',
    location_type: 'State',
  },
  {
    location_code: 1012763,
    location_name: 'Istanbul,Istanbul,Turkiye',
    location_code_parent: 20469,
    country_iso_code: 'TR',
    location_type: 'City',
  },
]

export const locationListResponse = (): Response =>
  Response.json({
    status_code: 20000,
    tasks: [{ status_code: 20000, cost: 0, result: LOCATION_LIST }],
  })

// A store that already holds the countries, read just now, for tests that
// fake DataForSEO's paid tasks only.
export function savedCountries(): ResearchStore {
  const countries: DataForSeoCountry[] = LOCATION_LIST.filter(
    (entry) => entry.location_code_parent === null,
  ).map((entry) => ({
    code: entry.country_iso_code.toLowerCase(),
    location_code: entry.location_code,
    name: entry.location_name,
  }))
  return {
    get: async () => JSON.stringify({ savedAt: Date.now(), countries }),
    put: async () => undefined,
  }
}
