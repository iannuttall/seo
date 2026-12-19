// Google's core updates from the saved Search Status Dashboard history, with
// the figures the core update post quotes. Computed at build time, so a new
// update changes the numbers without anyone editing the post.

import {
  searchUpdatesFromIncidents,
  withRankingHistory,
} from '@seo/core/updates/browser'
import { type DescribedUpdate, formatDay } from '@/lib/google-updates'

const DAY = 86_400_000

// What the latest core update card says: an announced update that hasn't
// started, then the newest one that has, rolling out or finished.
export function latestCoreLines(
  updates: DescribedUpdate[],
  now: number,
): { title: string; text: string; url: string }[] {
  const core = updates.filter((update) => update.kind === 'core')
  const announced = core.find((update) => update.announced)
  const latest = core.find((update) => !update.announced)
  const lines = []
  if (announced) {
    lines.push({
      title: `The ${announced.name} is announced`,
      text: `Google announced it on ${announced.announced} and hasn’t started it yet.`,
      url: announced.url,
    })
  }
  if (latest) {
    const day = Math.max(1, Math.ceil((now - Date.parse(latest.start)) / DAY))
    lines.push(
      latest.end
        ? {
            title: `The ${latest.name} finished on ${latest.finished}`,
            text: `It started on ${latest.started} and took ${latest.rollout}.`,
            url: latest.url,
          }
        : {
            title: `The ${latest.name} is rolling out`,
            text: `It started on ${latest.started}, ${day} ${day === 1 ? 'day' : 'days'} ago. Wait until it finishes before you compare your traffic.`,
            url: latest.url,
          },
    )
  }
  return lines
}

export type CoreUpdate = {
  name: string
  start: string
  end: string
  days: number
  started: string
  finished: string
  url: string
}

// Oldest first, finished rollouts only.
export const coreUpdates: CoreUpdate[] = searchUpdatesFromIncidents(
  withRankingHistory([]),
  { product: 'Ranking', limit: Number.POSITIVE_INFINITY },
)
  .filter((update) => update.type === 'core' && update.end)
  .map((update) => ({
    name: update.name,
    start: update.start,
    end: update.end as string,
    days:
      Math.round(
        ((Date.parse(update.end as string) - Date.parse(update.start)) / DAY) *
          10,
      ) / 10,
    started: formatDay(update.start),
    finished: formatDay(update.end as string),
    url: update.sourceUrl,
  }))
  .sort(
    (a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name),
  )

const byLength = [...coreUpdates].sort(
  (a, b) => a.days - b.days || a.start.localeCompare(b.start),
)
const middle = byLength.length / 2
const median =
  byLength.length % 2
    ? (byLength[Math.floor(middle)]?.days ?? 0)
    : ((byLength[middle - 1]?.days ?? 0) + (byLength[middle]?.days ?? 0)) / 2

// Calendar years with at least one core update, first and last included.
const years = coreUpdates.map((update) => Number(update.started.slice(-4)))
const fullYears = [...new Set(years)].filter(
  (year) => year > (years[0] ?? 0) && year < (years.at(-1) ?? 0),
)
const perYear = fullYears.map((year) => years.filter((y) => y === year).length)

export const coreStats = {
  count: coreUpdates.length,
  first: coreUpdates[0],
  latest: coreUpdates.at(-1),
  median: Math.round(median * 10) / 10,
  shortest: byLength[0],
  longest: byLength.at(-1),
  withinThreeWeeks: coreUpdates.filter((update) => update.days <= 21).length,
  // Fewest and most core updates in a full calendar year.
  fewestPerYear: Math.min(...perYear),
  mostPerYear: Math.max(...perYear),
}
