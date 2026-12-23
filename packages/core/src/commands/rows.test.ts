import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SearchAnalyticsRequest } from '../gsc/client/types.js'
import { runRows } from './rows.js'
import type { CommandDeps } from './types.js'

type Read = (body: SearchAnalyticsRequest) => {
  rows: {
    keys: string[]
    clicks: number
    impressions: number
    position: number
  }[]
  rowsFetched?: number
}

// seo_data on 11 December 2026: Search Console then keeps data from
// mid-August 2025.
function deps(read: Read, reads: SearchAnalyticsRequest[] = []) {
  return {
    now: () => new Date('2026-12-11T12:00:00Z'),
    call: () => 'next page',
    searchAnalytics: async (_site: string, body: SearchAnalyticsRequest) => {
      reads.push(body)
      const { rows, rowsFetched } = read(body)
      const full = rows.map((row) => ({ ...row, ctr: 0 }))
      return { rows: full, calls: 1, rowsFetched: rowsFetched ?? rows.length }
    },
  } as unknown as CommandDeps
}

const rowsOf = (data: unknown) =>
  (data as { rows: Record<string, unknown>[] }).rows

// Reported by a user: an earlier period before Search Console's 16 months
// showed every row as 0 before, so each change was the whole current value.
test('an earlier period Search Console no longer keeps is empty, not zero', async () => {
  const reads: SearchAnalyticsRequest[] = []
  const result = await runRows(
    {
      site: 'sc-domain:example.com',
      dimensions: ['page'],
      startDate: '2025-08-01',
      endDate: '2026-12-08',
    },
    deps(
      () => ({
        rows: [
          {
            keys: ['https://example.com/a'],
            clicks: 40,
            impressions: 900,
            position: 4,
          },
        ],
      }),
      reads,
    ),
  )
  assert.equal(reads.length, 1)
  const [row] = rowsOf(result.data)
  assert.equal(row?.previous_clicks, null)
  assert.equal(row?.clicks_change, null)
  assert.equal(row?.impressions_change, null)
  assert.match(result.text, /previous values and changes are empty, not zero/)
})

// Days paired with earlier dates Search Console no longer keeps are
// unknown; later ones it does keep, with no row, are real zeros. Position 0
// is no position, so it sorts after real positions.
test('date rows: kept days compare, older ones are empty, position 0 goes last', async () => {
  const result = await runRows(
    {
      site: 'sc-domain:example.com',
      dimensions: ['date'],
      startDate: '2026-01-01',
      endDate: '2026-12-08',
      sort: 'position',
    },
    deps((body) =>
      body.startDate === '2026-01-01'
        ? {
            rows: [
              { keys: ['2026-01-01'], clicks: 0, impressions: 0, position: 0 },
              { keys: ['2026-01-02'], clicks: 5, impressions: 50, position: 9 },
              { keys: ['2026-12-01'], clicks: 3, impressions: 30, position: 2 },
            ],
          }
        : { rows: [] },
    ),
  )
  const rows = rowsOf(result.data)
  assert.deepEqual(
    rows.map((row) => row.date),
    ['2026-12-01', '2026-01-02', '2026-01-01'],
  )
  assert.equal(rows[0]?.previous_clicks, 0)
  assert.equal(rows[0]?.clicks_change, 3)
  assert.equal(rows[1]?.previous_clicks, null)
  assert.match(result.text, /no previous period total/)
})

// The earlier read hit the row limit, so a row missing from it may sit
// below the limit rather than have no clicks.
test('a row missing from a capped earlier period is empty, not zero', async () => {
  const result = await runRows(
    {
      site: 'sc-domain:example.com',
      dimensions: ['page'],
      startDate: '2026-11-01',
      endDate: '2026-11-28',
    },
    deps((body) =>
      body.startDate === '2026-11-01'
        ? {
            rows: [
              {
                keys: ['https://example.com/a'],
                clicks: 7,
                impressions: 70,
                position: 3,
              },
            ],
          }
        : {
            rows: [
              {
                keys: ['https://example.com/b'],
                clicks: 9,
                impressions: 90,
                position: 5,
              },
            ],
            rowsFetched: 25_000,
          },
    ),
  )
  const rows = rowsOf(result.data)
  const a = rows.find((row) => row.page === 'https://example.com/a')
  const b = rows.find((row) => row.page === 'https://example.com/b')
  assert.equal(a?.previous_clicks, null)
  assert.equal(a?.clicks_change, null)
  // The current read was whole, so b really had no clicks this period.
  assert.equal(b?.clicks, 0)
  assert.equal(b?.clicks_change, -9)
})

// Seen live on a social profile: Google gives no brand split, which printed
// "Totals: clicks 0, impressions 0" above a note saying it isn't zero.
test('a brand split Google does not make has no totals, not zero', async () => {
  const input = {
    site: 'sc-domain:example.com',
    dimensions: ['brandedClassification' as const],
    startDate: '2026-11-01',
    endDate: '2026-11-28',
  }
  const none = await runRows(
    input,
    deps(() => ({ rows: [] })),
  )
  assert.doesNotMatch(none.text, /clicks 0/)

  // Classified before, unclassified now: the current values are unknown.
  const lost = await runRows(
    input,
    deps((body) => ({
      rows:
        body.startDate === '2026-11-01'
          ? []
          : [{ keys: ['BRANDED'], clicks: 8, impressions: 80, position: 1 }],
    })),
  )
  const [row] = rowsOf(lost.data)
  assert.equal(row?.clicks, null)
  assert.equal(row?.clicks_change, null)
  assert.equal(row?.previous_clicks, 8)
  assert.doesNotMatch(lost.text, /clicks 0/)
})
