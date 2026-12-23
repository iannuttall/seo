import assert from 'node:assert/strict'
import { test } from 'node:test'
import type {
  SearchAnalyticsRequest,
  SearchAnalyticsResult,
} from '../gsc/client/types.js'
import { latestHours } from './hourly.js'
import { runRows } from './rows.js'
import type { CommandDeps } from './types.js'

// 23:50 on 22 December in Search Console's Pacific time, already the 23rd
// in UTC. Google's hours end at 20:00 and it is still counting from 18:00.
const now = new Date('2026-12-23T07:50:00Z')

type Value = { clicks: number; impressions: number }

// Google's hourly rows for the dates asked for, from the first hour it still
// keeps. A null value is an hour Google sends no row for.
function google(value: (day: number, hour: number) => Value | null) {
  return async (
    _site: string,
    body: SearchAnalyticsRequest,
  ): Promise<SearchAnalyticsResult> => {
    assert.equal(body.dataState, 'hourly_all')
    const rows = []
    for (let day = 13; day <= 22; day += 1) {
      const date = `2026-12-${day}`
      if (date < body.startDate || date > body.endDate) continue
      for (let hour = day === 13 ? 2 : 0; hour < 24; hour += 1) {
        if (day === 22 && hour > 20) break
        const found = value(day, hour)
        if (!found) continue
        const key = `${date}T${String(hour).padStart(2, '0')}:00:00-08:00`
        rows.push({ keys: [key], ...found, ctr: 0, position: 5 })
      }
    }
    return {
      rows,
      calls: 1,
      rowsFetched: rows.length,
      ...(body.endDate >= '2026-12-22'
        ? { firstIncompleteHour: '2026-12-22T18:00:00-08:00' }
        : {}),
    }
  }
}

const deps = (read: ReturnType<typeof google>) =>
  ({
    now: () => now,
    call: () => 'next page',
    searchAnalytics: read,
  }) as unknown as CommandDeps

type Row = Record<string, unknown>
const rowAt = (data: unknown, hour: string) =>
  (data as { rows: Row[] }).rows.find((row) => row.hour === hour)

test('hours compare with a week earlier, and unfinished ones never do', async () => {
  const result = await runRows(
    { site: 'sc-domain:example.com', dimensions: ['hour'], detail: 'rows' },
    deps(
      google((day, hour) => {
        // The site fell out of Google from 10:00 to 11:59 on the 22nd.
        if (day === 22 && (hour === 10 || hour === 11)) return null
        if (day === 22 && hour >= 18) return { clicks: 0, impressions: 4 }
        return day >= 21
          ? { clicks: 3, impressions: 30 }
          : { clicks: 5, impressions: 50 }
      }),
    ),
  )
  const finished = rowAt(result.data, '2026-12-22T17:00')
  assert.equal(finished?.previous_clicks, 5)
  assert.equal(finished?.clicks_change, -2)
  // A finished hour with no row, where a week earlier had one, is a real
  // fall. An unfinished hour is not.
  assert.equal(rowAt(result.data, '2026-12-22T10:00')?.clicks, 0)
  assert.equal(rowAt(result.data, '2026-12-22T10:00')?.clicks_change, -5)
  const open = rowAt(result.data, '2026-12-22T18:00')
  assert.equal(open?.counted, 'unfinished')
  assert.equal(open?.clicks_change, null)
  assert.equal(rowAt(result.data, '2026-12-22T21:00'), undefined)
  // 24 hours of the 21st and 18 of the 22nd: 40 at 3 clicks, 2 at none.
  assert.match(
    result.text,
    /42 finished hours .*clicks 120, impressions 1200; a week earlier clicks 210, impressions 2100/,
  )
})

test('an hour whose week before Google has dropped has no change', async () => {
  const result = await runRows(
    {
      site: 'sc-domain:example.com',
      dimensions: ['hour'],
      startDate: '2026-12-16',
      endDate: '2026-12-16',
    },
    deps(google(() => ({ clicks: 5, impressions: 50 }))),
  )
  const row = rowAt(result.data, '2026-12-16T12:00')
  assert.equal(row?.clicks, 5)
  assert.equal(row?.previous_clicks, null)
  assert.equal(row?.clicks_change, null)
  assert.match(result.text, /No totals/)
  assert.doesNotMatch(result.text, /still counting/)
})

test('the latest 24 finished hours leave out the hours still being counted', async () => {
  const { data } = await latestHours(
    google((day, hour) =>
      day === 22 && hour >= 18
        ? { clicks: 0, impressions: 4 }
        : day >= 21
          ? { clicks: 1, impressions: 10 }
          : { clicks: 4, impressions: 40 },
    ),
    'sc-domain:example.com',
    '2026-12-18',
    now,
  )
  assert.deepEqual(data.last24, {
    start: '2026-12-21T18:00',
    end: '2026-12-22T18:00',
    clicks: 24,
    impressions: 240,
  })
  assert.deepEqual(data.weekEarlier, { clicks: 96, impressions: 960 })
  assert.deepEqual((data.days as Record<string, Row>)['2026-12-22'], {
    clicks: 18,
    impressions: 180,
    finishedHours: 18,
  })
})
