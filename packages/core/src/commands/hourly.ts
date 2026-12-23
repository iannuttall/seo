import type {
  SearchAnalyticsQuery,
  SearchAnalyticsResult,
} from '../gsc/client/types.js'
import { gscToday, shiftIsoDate } from '../gsc/dates.js'
import type { GscRow } from '../types.js'
import { type DateInput, dateWindow, mergeRows } from './shared.js'
import { CommandError, type DateRange } from './types.js'

// Search Console's hourly rows (dimension hour, dataState hourly_all). Google
// keeps about 10 days of them, in Pacific time, and the newest hours are
// still being counted: its metadata names the first unfinished one.

export const HOURLY_DAYS = 10
// Hours compare with the same hours a week earlier, since search has a daily
// and a weekly rhythm.
const WEEK_HOURS = 7 * 24
const HOUR_MS = 3_600_000

export const HOURLY_NOTE = `Hours are Pacific time, and Google keeps only the last ${HOURLY_DAYS} days of them.`

const hourMs = (hour: string) => Date.parse(`${hour}Z`)

// An hour such as 2026-12-22T18:00, moved by a number of hours.
export const shiftHour = (hour: string, hours: number) =>
  new Date(hourMs(hour) + hours * HOUR_MS).toISOString().slice(0, 16)

export const weekBefore = (hour: string) => shiftHour(hour, -WEEK_HOURS)
export const weekAfter = (hour: string) => shiftHour(hour, WEEK_HOURS)

// The dates asked for, kept to the days Google still has hours for, or
// yesterday and today.
export function hourlyWindow(
  input: DateInput,
  now?: Date,
): { range: DateRange; previous: DateRange; keptFrom: string; cut: boolean } {
  const today = gscToday(now)
  const keptFrom = shiftIsoDate(today, 1 - HOURLY_DAYS)
  const asked = dateWindow(
    {
      startDate: input.startDate,
      endDate: input.endDate ?? today,
    },
    2,
  )
  if (asked.endDate < keptFrom) {
    throw new CommandError(
      'INVALID_INPUT',
      `Google keeps hourly Search Console data only for the last ${HOURLY_DAYS} days, from ${keptFrom}. Ask for later dates, or use the date dimension.`,
    )
  }
  const cut = asked.startDate < keptFrom
  const range = {
    startDate: cut ? keptFrom : asked.startDate,
    endDate: asked.endDate,
  }
  return {
    range,
    previous: {
      startDate: shiftIsoDate(range.startDate, -7),
      endDate: shiftIsoDate(range.endDate, -7),
    },
    keptFrom,
    cut,
  }
}

// Rows keyed by the clock hour, such as 2026-12-22T18:00. The hour that
// repeats when the clocks go back becomes one row.
export function clockHours(rows: GscRow[], hourAt: number): GscRow[] {
  return mergeRows(
    rows.map((row) => ({
      ...row,
      keys: row.keys.map((key, at) => (at === hourAt ? key.slice(0, 16) : key)),
    })),
  )
}

// The first hour Google has not finished counting. Google leaves it out when
// every hour asked for is finished, and when it has no rows for the newest
// ones, so recent dates without it stop after the last hour returned.
export function firstUnfinishedHour(
  result: SearchAnalyticsResult,
  hours: string[],
  range: DateRange,
  now?: Date,
): string {
  if (result.firstIncompleteHour) return result.firstIncompleteHour.slice(0, 16)
  if (range.endDate < shiftIsoDate(gscToday(now), -2)) {
    return `${shiftIsoDate(range.endDate, 1)}T00:00`
  }
  const last = [...hours].sort().at(-1)
  return last ? shiftHour(last, 1) : `${range.startDate}T00:00`
}

const change = (now: number, before: number) =>
  before > 0
    ? `${now >= before ? '+' : ''}${Math.round(((now - before) / before) * 100)}%`
    : 'no change to show, since the week before had none'

// The last 24 finished hours against the same hours a week earlier, and the
// days after the last final day: what the reports, which stop at final data,
// do not show yet.
export async function latestHours(
  read: SearchAnalyticsQuery,
  site: string,
  finalDate: string,
  now?: Date,
): Promise<{ text: string; data: Record<string, unknown> }> {
  const today = gscToday(now)
  const range = {
    startDate: shiftIsoDate(today, -HOURLY_DAYS),
    endDate: today,
  }
  const result = await read(site, {
    ...range,
    dimensions: ['hour'],
    type: 'web',
    dataState: 'hourly_all',
  })
  const rows = clockHours(result.rows, 0)
  if (!rows.length) {
    return {
      text: 'Latest hours: Google returned no hourly rows for the last 10 days, which is not a measured zero.',
      data: { rows: 0 },
    }
  }
  const byHour = new Map(rows.map((row) => [row.keys[0] ?? '', row]))
  const end = firstUnfinishedHour(result, [...byHour.keys()], range, now)
  const start = shiftHour(end, -24)
  const sum = (from: string, to: string) => {
    const total = { clicks: 0, impressions: 0 }
    for (const [hour, row] of byHour) {
      if (hour < from || hour >= to) continue
      total.clicks += row.clicks
      total.impressions += row.impressions
    }
    return total
  }
  const last24 = sum(start, end)
  // Google drops the oldest hours through the day, so a week earlier is
  // compared only when its rows go back that far.
  const [first = end] = [...byHour.keys()].sort()
  const kept = first <= weekBefore(start)
  const before = kept ? sum(weekBefore(start), weekBefore(end)) : null
  const days: Record<string, unknown>[] = []
  for (
    let date = shiftIsoDate(finalDate, 1);
    date <= today;
    date = shiftIsoDate(date, 1)
  ) {
    const from = `${date}T00:00`
    if (from >= end) break
    const to = shiftHour(from, 24)
    const [until = end] = [to, end].sort()
    days.push({
      date,
      ...sum(from, until),
      finishedHours: (hourMs(until) - hourMs(from)) / HOUR_MS,
    })
  }
  const label = (hour: string) => hour.replace('T', ' ')
  return {
    text: [
      `Latest hours (the rest of this report stops at ${finalDate}, its last day of final data). The last 24 finished hours, ${label(start)} to ${label(end)} Pacific time: clicks ${last24.clicks}, impressions ${last24.impressions}.`,
      before
        ? `The same hours a week earlier: clicks ${before.clicks} (${change(last24.clicks, before.clicks)}), impressions ${before.impressions} (${change(last24.impressions, before.impressions)}). One day against one day swings a lot on a small site, so this is an early sign, not a finding.`
        : "Google's hourly rows don't go back to the same hours a week earlier, so there is no comparison.",
      days.length
        ? `Each day since: ${days.map((day) => `${day.date} clicks ${day.clicks}, impressions ${day.impressions}${day.finishedHours === 24 ? '' : ` (first ${day.finishedHours} hours only)`}`).join('; ')}. These aren't final and may still change.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    data: {
      last24: { start, end, ...last24 },
      weekEarlier: before,
      firstUnfinishedHour: end,
      // By date, not a list, so the report's own rows stay its main table.
      days: Object.fromEntries(days.map(({ date, ...day }) => [date, day])),
    },
  }
}
