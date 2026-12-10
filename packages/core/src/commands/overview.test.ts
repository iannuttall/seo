import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SearchAnalyticsRequest } from '../gsc/client/types.js'
import { siteOverview } from './overview.js'

const after = { startDate: '2026-10-01', endDate: '2026-10-28' }
const before = { startDate: '2026-09-03', endDate: '2026-09-30' }

type Metrics = { clicks: number; impressions: number }

// A Search Console reader over full data for each period. Like Google, it
// returns rows by clicks and stops at maxRows, and a regex filter matches
// page URLs.
function reader(periods: {
  after: Map<string, Metrics>
  before: Map<string, Metrics>
}) {
  return async (_site: string, body: SearchAnalyticsRequest) => {
    const data =
      body.startDate === after.startDate ? periods.after : periods.before
    if (!body.dimensions?.length) {
      const sum = [...data.values()].reduce(
        (total, row) => ({
          clicks: total.clicks + row.clicks,
          impressions: total.impressions + row.impressions,
        }),
        { clicks: 0, impressions: 0 },
      )
      return {
        rows: [{ keys: [], ...sum, ctr: 0, position: 5 }],
        calls: 1,
        rowsFetched: 1,
      }
    }
    if (body.dimensions[0] !== 'page')
      return { rows: [], calls: 1, rowsFetched: 0 }
    const regex = body.dimensionFilterGroups?.[0]?.filters.find(
      (filter) => filter.operator === 'includingRegex',
    )
    const pattern = regex ? new RegExp(regex.expression) : null
    const rows = [...data]
      .filter(
        ([url, row]) => row.impressions > 0 && (!pattern || pattern.test(url)),
      )
      .sort((a, b) => b[1].clicks - a[1].clicks || a[0].localeCompare(b[0]))
      .slice(0, body.maxRows ?? 1000)
      .map(([url, row]) => ({ keys: [url], ...row, ctr: 0, position: 4 }))
    return { rows, calls: 1, rowsFetched: rows.length }
  }
}

test('a page below the row limit after the date shows its real clicks, not zero', async () => {
  // 6,000 pages with clicks in both periods, more than the 5,000 rows read.
  // Page 0 fell from 90 clicks to 1 and sits far below the top 5,000 after.
  const periods = {
    after: new Map<string, Metrics>(),
    before: new Map<string, Metrics>(),
  }
  for (let i = 1; i <= 6000; i++) {
    const url = `https://example.com/p/${i}`
    periods.before.set(url, { clicks: 5, impressions: 100 })
    periods.after.set(url, { clicks: 5, impressions: 100 })
  }
  periods.before.set('https://example.com/p/0', {
    clicks: 90,
    impressions: 2000,
  })
  periods.after.set('https://example.com/p/0', { clicks: 1, impressions: 640 })

  const report = await siteOverview(
    reader(periods),
    'sc-domain:example.com',
    after,
    before,
  )
  const pages = report.pages as { biggestLosses: Record<string, unknown>[] }
  assert.deepEqual(pages.biggestLosses[0], {
    page: 'https://example.com/p/0',
    clicks: 1,
    previousClicks: 90,
    clicksChange: -89,
    impressions: 640,
    previousImpressions: 2000,
    impressionsChange: -1360,
    position: 4,
  })
})
