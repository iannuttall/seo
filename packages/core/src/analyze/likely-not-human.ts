import type {
  SearchAnalyticsQuery,
  SearchAnalyticsRequest,
} from '../gsc/client/types.js'
import type { GscRow } from '../types.js'
import type { TrafficAnomaly } from './traffic-anomaly-analysis.js'

// Devices and countries whose Search Console impressions look automated,
// such as rank trackers and scrapers: many impressions at page-one positions
// with almost no clicks, while the rest of the site gets clicks. A heuristic
// from one [device, country] request per period. Clicks are never removed;
// the CTR checks leave these segments out of their requests.

export const LIKELY_NOT_HUMAN_RULE = {
  heuristic: true,
  minImpressions: 1000,
  minImpressionShare: 0.05,
  maxCtrAgainstRest: 0.1,
  maxPosition: 10,
  minRestClicks: 20,
  maxCountries: 5,
  description:
    'Heuristic. A device, or a country within the other devices, is flagged when it has at least 1,000 impressions and 5% of them, an average position of 10 or better, and a CTR under a tenth of the CTR of everything else, which needs at least 20 clicks.',
} as const

// Rows a [device, country] request returns at most: three devices and about
// 250 countries.
const MAX_ROWS = 1000

export type Totals = {
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type FlaggedSegment = {
  dimension: 'device' | 'country'
  value: string
  current: Totals
  previous: Totals
}

export type LikelyNotHuman = {
  segments: FlaggedSegment[]
  // Site totals without the flagged segments.
  without: { current: Totals; previous: Totals }
  // The segments in words, such as "desktop and country BRA".
  label: string
  rule: typeof LIKELY_NOT_HUMAN_RULE
}

type Sum = { clicks: number; impressions: number; weighted: number }

function sumOf(rows: GscRow[]): Sum {
  const sum = { clicks: 0, impressions: 0, weighted: 0 }
  for (const row of rows) {
    sum.clicks += row.clicks
    sum.impressions += row.impressions
    sum.weighted += row.position * row.impressions
  }
  return sum
}

function totals(sum: Sum): Totals {
  return {
    clicks: sum.clicks,
    impressions: sum.impressions,
    ctr: sum.impressions
      ? Math.round((sum.clicks / sum.impressions) * 1e4) / 1e4
      : 0,
    position: sum.impressions
      ? Math.round((sum.weighted / sum.impressions) * 10) / 10
      : 0,
  }
}

const KEY = { device: 0, country: 1 } as const

// The segments of one dimension that pass every test, most impressions
// first, then by name.
function flagged(
  rows: GscRow[],
  dimension: 'device' | 'country',
): { value: string; sum: Sum }[] {
  const all = sumOf(rows)
  const groups = new Map<string, GscRow[]>()
  for (const row of rows) {
    const value = row.keys[KEY[dimension]] ?? ''
    groups.set(value, [...(groups.get(value) ?? []), row])
  }
  const rule = LIKELY_NOT_HUMAN_RULE
  return [...groups.entries()]
    .map(([value, group]) => ({ value, sum: sumOf(group) }))
    .filter(({ sum }) => {
      const restClicks = all.clicks - sum.clicks
      const restImpressions = all.impressions - sum.impressions
      return (
        sum.impressions >= rule.minImpressions &&
        sum.impressions >= rule.minImpressionShare * all.impressions &&
        sum.weighted / sum.impressions <= rule.maxPosition &&
        restClicks >= rule.minRestClicks &&
        sum.clicks / sum.impressions <
          rule.maxCtrAgainstRest * (restClicks / restImpressions)
      )
    })
    .sort(
      (a, b) =>
        b.sum.impressions - a.sum.impressions ||
        (a.value < b.value ? -1 : a.value > b.value ? 1 : 0),
    )
}

/**
 * Flags devices first, then countries within the devices left. Rows are
 * [device, country] rows for the current and the previous period. Null when
 * nothing is flagged.
 */
export function findLikelyNotHuman(
  current: GscRow[],
  previous: GscRow[],
): LikelyNotHuman | null {
  const devices = flagged(current, 'device')
    // At least one device always stays.
    .slice(0, Math.max(0, new Set(current.map((r) => r.keys[0])).size - 1))
  const deviceSet = new Set(devices.map((item) => item.value))
  const countries = flagged(
    current.filter((row) => !deviceSet.has(row.keys[0] ?? '')),
    'country',
  ).slice(0, LIKELY_NOT_HUMAN_RULE.maxCountries)
  if (!devices.length && !countries.length) return null
  const countrySet = new Set(countries.map((item) => item.value))
  // A country counts only within the devices left, so segments never
  // overlap and their impressions add up.
  const inSegment = (
    row: GscRow,
    dimension: 'device' | 'country',
    value: string,
  ) =>
    row.keys[KEY[dimension]] === value &&
    (dimension === 'device' || !deviceSet.has(row.keys[0] ?? ''))
  const segments: FlaggedSegment[] = [
    ...devices.map((item) => ({ dimension: 'device' as const, ...item })),
    ...countries.map((item) => ({ dimension: 'country' as const, ...item })),
  ].map(({ dimension, value, sum }) => ({
    dimension,
    value,
    current: totals(sum),
    previous: totals(
      sumOf(previous.filter((row) => inSegment(row, dimension, value))),
    ),
  }))
  const kept = (rows: GscRow[]) =>
    rows.filter(
      (row) =>
        !deviceSet.has(row.keys[0] ?? '') && !countrySet.has(row.keys[1] ?? ''),
    )
  return {
    segments,
    without: {
      current: totals(sumOf(kept(current))),
      previous: totals(sumOf(kept(previous))),
    },
    label: segmentLabel(segments),
    rule: LIKELY_NOT_HUMAN_RULE,
  }
}

function name(segment: Pick<FlaggedSegment, 'dimension' | 'value'>): string {
  return segment.dimension === 'device'
    ? segment.value.toLowerCase()
    : `country ${segment.value.toUpperCase()}`
}

function segmentLabel(segments: FlaggedSegment[]): string {
  const names = segments.map(name)
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

const count = (value: number) => value.toLocaleString('en-US')

/** One line per flagged segment, now against before. */
export function segmentLines(found: LikelyNotHuman): string {
  return found.segments
    .map(
      (segment) =>
        `${name(segment)} with ${count(segment.current.impressions)} impressions and ${count(segment.current.clicks)} clicks at position ${segment.current.position} (was ${count(segment.previous.impressions)} and ${count(segment.previous.clicks)})`,
    )
    .join('; ')
}

/** The overview's line: what looks automated and the totals without it. */
export function notHumanText(found: LikelyNotHuman | undefined): string | null {
  if (!found) return null
  const now = found.without.current
  const then = found.without.previous
  return `Likely not human: ${segmentLines(found)}. These get almost no clicks at page-one positions while the rest of the site gets clicks, which looks like rank trackers or scrapers, not people (a heuristic). The totals above include their impressions, which pull CTR down and move average position. Without ${found.label}: clicks ${now.clicks} (was ${then.clicks}), impressions ${now.impressions} (was ${then.impressions}), CTR ${now.ctr} (was ${then.ctr}), average position ${now.position} (was ${then.position}).`
}

/** The note a CTR section adds when it left segments out. */
export function sectionNote(found: LikelyNotHuman): string {
  return `Left out ${found.label}, whose impressions look automated: ${segmentLines(found)}. This section, and the site's CTR curve where it uses one, come from the rest of the site.`
}

/** The [device, country] request, so every caller shares one cached read. */
export function readLikelyNotHuman(
  read: SearchAnalyticsQuery,
  site: string,
  range: { startDate: string; endDate: string },
  before: { startDate: string; endDate: string },
  filters?: SearchAnalyticsRequest['dimensionFilterGroups'],
): Promise<LikelyNotHuman | null> {
  const get = (window: { startDate: string; endDate: string }) =>
    read(site, {
      startDate: window.startDate,
      endDate: window.endDate,
      dimensions: ['device', 'country'],
      type: 'web',
      dataState: 'final',
      maxRows: MAX_ROWS,
      ...(filters ? { dimensionFilterGroups: filters } : {}),
    })
  return Promise.all([get(range), get(before)]).then(([now, then]) =>
    findLikelyNotHuman(now.rows, then.rows),
  )
}

/**
 * Runs a search section without the segments whose impressions look automated,
 * so its rows and the site's CTR curve come from people, and says so.
 */
export async function withoutAutomated<
  D extends { searchAnalytics: SearchAnalyticsQuery },
>(
  dependencies: D,
  site: string,
  range: { startDate: string; endDate: string },
  before: { startDate: string; endDate: string },
  make: (dependencies: D) => Promise<object>,
): Promise<object> {
  const read = dependencies.searchAnalytics
  const found = await readLikelyNotHuman(read, site, range, before)
  if (!found) return make(dependencies)
  const result = await make({
    ...dependencies,
    searchAnalytics: withoutSegments(read, found.segments),
  })
  return { ...result, finding: sectionNote(found), likelyNotHuman: found }
}

const daysIn = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1

/**
 * A significant impressions spike that the flagged segments account for at
 * least half of, measured in average daily impressions over the spike's own
 * windows. Null otherwise.
 */
export async function automatedSpike(
  read: SearchAnalyticsQuery,
  site: string,
  anomalies: TrafficAnomaly[],
): Promise<{
  anomaly: TrafficAnomaly
  found: LikelyNotHuman
  text: string
} | null> {
  const anomaly = anomalies.find(
    (item) =>
      item.metric === 'impressions' &&
      item.significant &&
      item.direction === 'spike',
  )
  if (!anomaly) return null
  const found = await readLikelyNotHuman(
    read,
    site,
    { startDate: anomaly.comparisonStart, endDate: anomaly.comparisonEnd },
    { startDate: anomaly.baselineStart, endDate: anomaly.baselineEnd },
  )
  if (!found) return null
  const after = daysIn(anomaly.comparisonStart, anomaly.comparisonEnd)
  const before = daysIn(anomaly.baselineStart, anomaly.baselineEnd)
  const rise = found.segments.reduce(
    (sum, segment) =>
      sum +
      segment.current.impressions / after -
      segment.previous.impressions / before,
    0,
  )
  if (rise < 0.5 * (anomaly.comparisonMean - anomaly.baselineMean)) return null
  const daily = (value: number, days: number) => count(Math.round(value / days))
  const { current, previous } = found.without
  return {
    anomaly,
    found,
    text: `The impressions spike${anomaly.changeDate ? ` from ${anomaly.changeDate}` : ''} is mostly in ${found.label}, whose impressions look automated: ${segmentLines(found)}. Without them, average daily impressions went from ${daily(previous.impressions, before)} to ${daily(current.impressions, after)} and average daily clicks from ${daily(previous.clicks, before)} to ${daily(current.clicks, after)}. Since it looks automated, it is not checked against Google updates; the clicks row stands on its own.`,
  }
}

/** A reader whose requests leave the flagged segments out. */
export function withoutSegments(
  read: SearchAnalyticsQuery,
  segments: FlaggedSegment[],
): SearchAnalyticsQuery {
  if (!segments.length) return read
  const group = {
    groupType: 'and' as const,
    filters: segments.map((segment) => ({
      dimension: segment.dimension,
      operator: 'notEquals' as const,
      expression: segment.value,
    })),
  }
  return (site, body, opts) =>
    read(
      site,
      {
        ...body,
        dimensionFilterGroups: [...(body.dimensionFilterGroups ?? []), group],
      },
      opts,
    )
}
