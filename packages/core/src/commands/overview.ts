import {
  type LikelyNotHuman,
  notHumanText,
  readLikelyNotHuman,
} from '../analyze/likely-not-human.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { table } from './present.js'
import { pct } from './shared.js'
import type { DateRange } from './types.js'

// Totals, devices, top pages and top queries, now against before. With a
// page filter, only pages whose URL contains it count.
export async function siteOverview(
  read: SearchAnalyticsQuery,
  site: string,
  range: DateRange,
  before: DateRange,
  pageContains?: string,
): Promise<Record<string, unknown>> {
  const filters = pageContains
    ? [
        {
          groupType: 'and' as const,
          filters: [
            {
              dimension: 'page' as const,
              operator: 'contains' as const,
              expression: pageContains,
            },
          ],
        },
      ]
    : undefined
  const get = (dimensions: string[], window: DateRange, maxRows = 1000) =>
    read(site, {
      ...window,
      dimensions,
      type: 'web',
      dataState: 'final',
      maxRows,
      ...(filters ? { dimensionFilterGroups: filters } : {}),
    })
  const flagged = readLikelyNotHuman(read, site, range, before, filters)
  const [
    total,
    totalBefore,
    device,
    deviceBefore,
    pages,
    pagesBefore,
    queries,
    queriesBefore,
  ] = await Promise.all([
    get([], range),
    get([], before),
    get(['device'], range),
    get(['device'], before),
    get(['page'], range, 5000),
    get(['page'], before, 5000),
    get(['query'], range, 5000),
    get(['query'], before, 5000),
  ])
  const row = (r?: {
    clicks: number
    impressions: number
    ctr: number
    position: number
  }) => r ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 }
  const now = row(total.rows[0])
  const then = row(totalBefore.rows[0])
  const compare = (
    current: typeof pages.rows,
    earlier: typeof pages.rows,
    name: string,
    limit: number,
  ) => {
    const old = new Map(earlier.map((r) => [r.keys[0], r]))
    const seen = new Set(current.map((r) => r.keys[0]))
    const rows = current.map((r) => {
      const earlierRow = old.get(r.keys[0])
      return {
        [name]: r.keys[0],
        clicks: r.clicks,
        previousClicks: earlierRow?.clicks ?? 0,
        clicksChange: r.clicks - (earlierRow?.clicks ?? 0),
        impressions: r.impressions,
        previousImpressions: earlierRow?.impressions ?? 0,
        impressionsChange: r.impressions - (earlierRow?.impressions ?? 0),
        position: r.position,
      }
    })
    for (const r of earlier) {
      if (seen.has(r.keys[0])) continue
      rows.push({
        [name]: r.keys[0],
        clicks: 0,
        previousClicks: r.clicks,
        clicksChange: -r.clicks,
        impressions: 0,
        previousImpressions: r.impressions,
        impressionsChange: -r.impressions,
        position: 0,
      })
    }
    const by = (key: 'clicksChange' | 'impressionsChange', sign: 1 | -1) =>
      [...rows]
        .sort((a, b) => sign * (Number(b[key]) - Number(a[key])))
        .filter((r) => sign * Number(r[key]) > 0)
        .slice(0, limit)
    return {
      top: rows.slice(0, limit),
      biggestLosses: by('clicksChange', -1),
      biggestGains: by('clicksChange', 1),
      biggestImpressionLosses: by('impressionsChange', -1),
      biggestImpressionGains: by('impressionsChange', 1),
    }
  }
  const devices = new Map(deviceBefore.rows.map((r) => [r.keys[0], r]))
  const likelyNotHuman = await flagged
  return {
    range,
    comparisonRange: before,
    ...(pageContains ? { pageContains } : {}),
    summary: {
      clicks: now.clicks,
      previousClicks: then.clicks,
      clicksChangePct: pct(now.clicks, then.clicks),
      impressions: now.impressions,
      previousImpressions: then.impressions,
      impressionsChangePct: pct(now.impressions, then.impressions),
      ctr: Math.round(now.ctr * 10000) / 10000,
      previousCtr: Math.round(then.ctr * 10000) / 10000,
      position: Math.round(now.position * 10) / 10,
      previousPosition: Math.round(then.position * 10) / 10,
    },
    devices: device.rows.map((r) => ({
      device: r.keys[0],
      clicks: r.clicks,
      previousClicks: devices.get(r.keys[0])?.clicks ?? 0,
      impressions: r.impressions,
      position: r.position,
    })),
    ...(likelyNotHuman ? { likelyNotHuman } : {}),
    pages: compare(pages.rows, pagesBefore.rows, 'page', 15),
    queries: compare(queries.rows, queriesBefore.rows, 'query', 15),
    caveats: [
      'Totals come from Search Console with no dimension, so they include queries that Search Console hides for privacy.',
      'Page and query lists cover the top 5,000 rows in each period.',
    ],
  }
}

// Totals, devices and the pages and queries that moved, as text.
export function overviewText(
  report: Record<string, unknown>,
  heading: string,
  origin: string,
  rowsPerList: number,
): string {
  const range = report.range as DateRange
  const before = report.comparisonRange as DateRange
  const t = report.summary as Record<string, number | null>
  const change = (value: number | null | undefined) =>
    value === undefined || value === null
      ? 'n/a'
      : `${value > 0 ? '+' : ''}${value}%`
  const section = (name: string, key: 'page' | 'query') => {
    const group = (report[key === 'page' ? 'pages' : 'queries'] ??
      {}) as Record<string, Record<string, unknown>[] | undefined>
    const columns = [
      key,
      'clicks',
      'previousClicks',
      'clicksChange',
      'impressions',
      'impressionsChange',
      'position',
    ]
    const part = (title: string, rows: Record<string, unknown>[]) =>
      rows.length
        ? `${title}:\n${table(rows.slice(0, rowsPerList), columns, origin)}`
        : ''
    return [
      rowsPerList >= 10 ? part(`Top ${name} by clicks`, group.top ?? []) : '',
      part(`Biggest ${name} click losses`, group.biggestLosses ?? []) ||
        `No ${name} lost clicks.`,
      part(
        `Biggest ${name} impression losses`,
        group.biggestImpressionLosses ?? [],
      ),
      part(`Biggest ${name} click gains`, group.biggestGains ?? []),
      part(
        `Biggest ${name} impression gains`,
        group.biggestImpressionGains ?? [],
      ),
    ]
      .filter(Boolean)
      .join('\n\n')
  }
  return [
    `${heading}, ${range.startDate} to ${range.endDate} against ${before.startDate} to ${before.endDate}${report.pageContains ? `, pages whose URL contains "${report.pageContains}"` : ''}.`,
    `Totals: clicks ${t.clicks} (was ${t.previousClicks}, ${change(t.clicksChangePct)}), impressions ${t.impressions} (was ${t.previousImpressions}, ${change(t.impressionsChangePct)}), CTR ${t.ctr} (was ${t.previousCtr}), average position ${t.position} (was ${t.previousPosition}).`,
    notHumanText(report.likelyNotHuman as LikelyNotHuman | undefined),
    `Devices:\n${table(report.devices as Record<string, unknown>[], ['device', 'clicks', 'previousClicks', 'impressions', 'position'], null)}`,
    section('pages', 'page'),
    section('queries', 'query'),
    `Limits:\n${(report.caveats as string[]).map((line) => `- ${line}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}
