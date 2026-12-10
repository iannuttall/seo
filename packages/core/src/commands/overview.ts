import {
  type LikelyNotHuman,
  notHumanText,
  readLikelyNotHuman,
} from '../analyze/likely-not-human.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { table } from './present.js'
import { escapeRegex, pct } from './shared.js'
import type { DateRange } from './types.js'

// Page and query rows read per period for the lists.
const LIST_ROWS = 5000
// Rounds of exact lookups for listed rows missing from a capped period,
// and the most keys looked up per period each round.
const LOOKUP_ROUNDS = 3
const LOOKUP_KEYS = 250
// Search Console caps a filter expression at 4,096 characters.
const REGEX_CHARS = 4000

// Keys in groups whose exact-match regex fits one filter expression.
function regexBatches(keys: string[]): string[][] {
  const batches: string[][] = []
  let batch: string[] = []
  let size = 6
  for (const key of keys) {
    const length = escapeRegex(key).length + 1
    if (length + 6 > REGEX_CHARS) continue
    if (batch.length && size + length > REGEX_CHARS) {
      batches.push(batch)
      batch = []
      size = 6
    }
    batch.push(key)
    size += length
  }
  if (batch.length) batches.push(batch)
  return batches
}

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
    get(['page'], range, LIST_ROWS),
    get(['page'], before, LIST_ROWS),
    get(['query'], range, LIST_ROWS),
    get(['query'], before, LIST_ROWS),
  ])
  const row = (r?: {
    clicks: number
    impressions: number
    ctr: number
    position: number
  }) => r ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 }
  const now = row(total.rows[0])
  const then = row(totalBefore.rows[0])
  // A page or query missing from a period whose read hit its row limit is
  // unknown there, not zero. The listed ones are looked up exactly, in a
  // few rounds, since a corrected row can let another unknown one in.
  // Any still unknown after that keep empty values.
  const compare = async (
    name: 'page' | 'query',
    current: typeof pages.rows,
    earlier: typeof pages.rows,
    limit: number,
  ) => {
    const period = (rows: typeof pages.rows, window: DateRange) => ({
      rows: new Map(rows.map((r) => [r.keys[0] ?? '', r])),
      range: window,
      capped: rows.length >= LIST_ROWS,
      // Keys looked up exactly, and keys already tried, whose lookup may
      // have failed or been too long for one filter.
      checked: new Set<string>(),
      tried: new Set<string>(),
    })
    type Period = ReturnType<typeof period>
    const after = period(current, range)
    const prior = period(earlier, before)
    const keys = [...new Set([...after.rows.keys(), ...prior.rows.keys()])]
    const known = (key: string, p: Period) =>
      p.rows.has(key) || !p.capped || p.checked.has(key)
    const value = (key: string, p: Period) =>
      p.rows.get(key) ?? { clicks: 0, impressions: 0, position: 0 }
    const lists = () => {
      const rows = keys.map((key) => {
        const [now, then] = [value(key, after), value(key, prior)]
        return {
          key,
          clicksChange: now.clicks - then.clicks,
          impressionsChange: now.impressions - then.impressions,
        }
      })
      // An unknown value counts as zero, which overstates the change, so
      // the unknown rows ranked above the limit-th known one are the ones
      // to look up.
      const needed = new Set<string>()
      const by = (
        field: 'clicksChange' | 'impressionsChange',
        sign: 1 | -1,
      ) => {
        const sorted = rows
          .filter((r) => sign * r[field] > 0)
          .sort(
            (a, b) =>
              sign * (b[field] - a[field]) || a.key.localeCompare(b.key),
          )
        let seen = 0
        for (const r of sorted) {
          if (known(r.key, after) && known(r.key, prior)) seen++
          else needed.add(r.key)
          if (seen >= limit) break
        }
        return sorted.slice(0, limit).map((r) => r.key)
      }
      const top = [...after.rows.keys()].slice(0, limit)
      for (const key of top) needed.add(key)
      return {
        shown: {
          top,
          biggestLosses: by('clicksChange', -1),
          biggestGains: by('clicksChange', 1),
          biggestImpressionLosses: by('impressionsChange', -1),
          biggestImpressionGains: by('impressionsChange', 1),
        },
        needed,
      }
    }
    let { shown, needed } = lists()
    for (let round = 0; round < LOOKUP_ROUNDS; round++) {
      const looked = await Promise.all(
        [after, prior].map(async (p) => {
          const missing = [...needed]
            .filter((key) => !known(key, p) && !p.tried.has(key))
            .slice(0, LOOKUP_KEYS)
          for (const key of missing) p.tried.add(key)
          await Promise.all(
            regexBatches(missing).map(async (batch) => {
              const found = await read(site, {
                ...p.range,
                dimensions: [name],
                type: 'web',
                dataState: 'final',
                maxRows: batch.length,
                dimensionFilterGroups: [
                  {
                    groupType: 'and',
                    filters: [
                      // The keys already passed the page filter.
                      ...(name === 'query'
                        ? (filters?.[0]?.filters ?? [])
                        : []),
                      {
                        dimension: name,
                        operator: 'includingRegex',
                        expression: `^(?:${batch.map(escapeRegex).join('|')})$`,
                      },
                    ],
                  },
                ],
              }).catch(() => null)
              if (!found) return
              for (const row of found.rows) p.rows.set(row.keys[0] ?? '', row)
              for (const key of batch) p.checked.add(key)
            }),
          )
          return missing.length
        }),
      )
      if (!looked[0] && !looked[1]) break
      ;({ shown, needed } = lists())
    }
    const row = (key: string) => {
      const [nowKnown, thenKnown] = [known(key, after), known(key, prior)]
      const [now, then] = [value(key, after), value(key, prior)]
      const both = nowKnown && thenKnown
      return {
        [name]: key,
        clicks: nowKnown ? now.clicks : null,
        previousClicks: thenKnown ? then.clicks : null,
        clicksChange: both ? now.clicks - then.clicks : null,
        impressions: nowKnown ? now.impressions : null,
        previousImpressions: thenKnown ? then.impressions : null,
        impressionsChange: both ? now.impressions - then.impressions : null,
        position: nowKnown ? now.position : null,
      }
    }
    return Object.fromEntries(
      Object.entries(shown).map(([list, listed]) => [list, listed.map(row)]),
    ) as Record<keyof typeof shown, ReturnType<typeof row>[]>
  }
  const [pageLists, queryLists] = await Promise.all([
    compare('page', pages.rows, pagesBefore.rows, 15),
    compare('query', queries.rows, queriesBefore.rows, 15),
  ])
  const unknownRows = [pageLists, queryLists].some((lists) =>
    Object.values(lists).some((rows) =>
      rows.some((r) => r.clicksChange === null),
    ),
  )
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
    pages: pageLists,
    queries: queryLists,
    caveats: [
      'Totals come from Search Console with no dimension, so they include queries that Search Console hides for privacy.',
      'Page and query lists come from the top 5,000 rows in each period. A listed page or query below them in one period is looked up exactly.',
      ...(unknownRows
        ? [
            'An empty value is a page or query below the top 5,000 rows in that period that could not be looked up, not a zero.',
          ]
        : []),
    ],
  }
}

// Totals, devices and the pages and queries that moved, as text.
export function overviewText(
  report: Record<string, unknown>,
  heading: string,
  origin: string,
  rowsPerList: number,
  // Lines that go straight after the heading, such as compare's verdict.
  lead?: string | null,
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
    lead,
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
