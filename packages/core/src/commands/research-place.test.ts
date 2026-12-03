import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { runResearch } from './research.js'
import type { ResearchStore } from './research-cache.js'
import { dataForSeoMarket } from './research-location.js'
import { dataForSeoCountry, keepCountriesIn } from './research-place.js'
import { locationListResponse } from './research-place-test-fixtures.js'
import { CommandError } from './types.js'

const keys = ['login', 'password']
const HOUR = 60 * 60 * 1000

test('the country list is read once, kept for six hours, and its last copy used when DataForSEO fails', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 3) })
  const saved = new Map<string, { value: string; ttl: number }>()
  const store: ResearchStore = {
    get: async (key) => saved.get(key)?.value ?? null,
    put: async (key, value, ttl) => {
      saved.set(key, { value, ttl })
    },
  }
  keepCountriesIn(store)
  const realFetch = globalThis.fetch
  let reads = 0
  let down = false
  globalThis.fetch = (async (input: Request) => {
    assert.equal(new URL(input.url).pathname, '/v3/serp/google/locations')
    reads += 1
    return down
      ? new Response('unavailable', { status: 503 })
      : locationListResponse()
  }) as typeof fetch
  try {
    // DataForSEO's own code and name, not a name worked out here.
    assert.deepEqual(await dataForSeoMarket(keys, 'tr', 'tr'), {
      location_code: 2792,
      language_code: 'tr',
    })
    assert.deepEqual(await dataForSeoCountry(keys, 'TR'), {
      code: 'tr',
      location_code: 2792,
      name: 'Turkiye',
    })
    assert.equal((await dataForSeoCountry(keys, 'hk')).location_code, 2344)
    assert.equal(reads, 1)
    assert.equal([...saved.values()][0]?.ttl, 30 * 24 * 60 * 60)

    mock.timers.tick(5 * HOUR)
    assert.equal((await dataForSeoCountry(keys, 'gb')).location_code, 2826)
    assert.equal(reads, 1)
    // Another process reads the store's copy instead of DataForSEO.
    const other = (await import(
      `./research-place.js?process=${2}`
    )) as typeof import('./research-place.js')
    other.keepCountriesIn(store)
    assert.equal(
      (await other.dataForSeoCountry(keys, 'us')).location_code,
      2840,
    )
    assert.equal(reads, 1)

    // Past six hours the list is read again; when that fails, the last copy.
    mock.timers.tick(2 * HOUR)
    down = true
    assert.equal((await dataForSeoCountry(keys, 'us')).location_code, 2840)
    assert.equal(reads, 3, 'one read and its one retry after a 503')
    await dataForSeoCountry(keys, 'us')
    assert.equal(reads, 3, 'not tried again within ten minutes')

    mock.timers.tick(11 * 60 * 1000)
    down = false
    assert.equal((await dataForSeoCountry(keys, 'id')).location_code, 2360)
    assert.equal(reads, 4)
  } finally {
    mock.timers.reset()
    globalThis.fetch = realFetch
    keepCountriesIn(null)
  }
})

test('serp for a country DataForSEO does not list stops with its nearest codes, before anything is paid for', async () => {
  const realFetch = globalThis.fetch
  const posted: Record<string, unknown>[] = []
  globalThis.fetch = (async (input: Request) => {
    if (input.method !== 'POST') return locationListResponse()
    const tasks = (await input.json()) as Record<string, unknown>[]
    posted.push(...tasks)
    return Response.json({
      tasks: [
        {
          status_code: 20000,
          cost: 0.002,
          result: [{ items: [] }],
        },
      ],
    })
  }) as typeof fetch
  const dataForSeo = new Headers({
    'x-dataforseo-login': 'login',
    'x-dataforseo-password': 'password',
  })
  const serp = (country: string) =>
    runResearch(
      { action: 'serp', keywords: ['example'], country },
      dataForSeo,
      { call: () => '' },
    )
  try {
    await assert.rejects(serp('ir'), (error: unknown) => {
      assert.ok(error instanceof CommandError)
      assert.equal(error.code, 'INVALID_INPUT')
      assert.equal(
        error.message,
        'DataForSEO has no Google location for country "ir", so nothing was searched or charged. The nearest codes in its list: il (Israel), in (India), iq (Iraq), is (Iceland), it (Italy), tr (Turkiye). Use one of them, or another two-letter code from https://docs.dataforseo.com/v3/serp/google/locations/.',
      )
      return true
    })
    assert.equal(posted.length, 0)

    await serp('tr')
    assert.equal(posted[0]?.location_code, 2792)
    assert.equal(posted[0]?.location_name, undefined)
  } finally {
    globalThis.fetch = realFetch
  }
})
