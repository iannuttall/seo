import { ClickyError, clickyStats } from '../clicky/api.js'
import { runAnalyticsReport } from '../google/api.js'
import {
  SimpleAnalyticsError,
  simpleAnalyticsStats,
} from '../simple-analytics/api.js'
import { findProperty } from './analytics-site.js'
import { clickySites, pickClickySite } from './clicky.js'
import { headingLines } from './context.js'
import { simpleAnalyticsHosts, simpleAnalyticsKey } from './simple-analytics.js'
import type { CommandDeps, DateRange } from './types.js'

// Conversions, such as sign-ups, from each analytics tool the site has
// connected, in that tool's own terms: Google Analytics key events or
// named events, Clicky goals, Simple Analytics events. One count per tool,
// never added together, because each tool counts visits and conversions
// its own way. A tool that cannot answer gives a note, never a zero.

export const CONVERSION_TOOLS = {
  google_analytics: 'Google Analytics',
  clicky: 'Clicky',
  simple_analytics: 'Simple Analytics',
} as const
export type ConversionTool = keyof typeof CONVERSION_TOOLS

// The events or goals that count, per tool, from the business context.
export type ConversionNames = Partial<Record<ConversionTool, string[]>>

export type ConversionCount = {
  tool: ConversionTool
  // What the tool counted, in its own words, such as "key events" or
  // "sign_up events".
  counted: string
  // Which visits: Google Analytics counts those from Organic Search;
  // Clicky and Simple Analytics count every visit here.
  visits: 'organic_search' | 'all_visits'
  // null when the tool could not say; note says why.
  count: number | null
  previous?: number | null
  // Names the context gives that the tool had none of in these dates: a
  // typo, or an event that did not happen.
  missing?: string[]
  note?: string
}

const MAX_NAMES = 10
const ALIASES: Record<string, ConversionTool> = {
  google_analytics: 'google_analytics',
  'google analytics': 'google_analytics',
  ga: 'google_analytics',
  ga4: 'google_analytics',
  clicky: 'clicky',
  simple_analytics: 'simple_analytics',
  'simple analytics': 'simple_analytics',
}

// Lines under "## What counts as a conversion" such as
// "google_analytics: sign_up, trial_started". Prose lines are left alone.
export function conversionNames(text: string): ConversionNames {
  const names: ConversionNames = {}
  for (const line of headingLines(text, 'what counts as a conversion')) {
    const match = /^([A-Za-z0-9_ ]+?)\s*:\s*(.+)$/.exec(
      line.replace(/[`*]/g, ''),
    )
    const tool = ALIASES[match?.[1]?.trim().toLowerCase() ?? '']
    if (!tool || names[tool]) continue
    const list = [
      ...new Set(
        (match?.[2] ?? '')
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean),
      ),
    ].slice(0, MAX_NAMES)
    if (list.length) names[tool] = list
  }
  return names
}

type Ranges = { now: DateRange; before?: DateRange }
type Access = Pick<CommandDeps, 'analytics' | 'analyticsKeys'>

// Every connected tool's count for the site, Google Analytics first. A tool
// that is not connected for the site is left out.
export async function readConversions(
  site: string,
  ranges: Ranges,
  names: ConversionNames,
  access: Access,
): Promise<ConversionCount[]> {
  const keys = await access.analyticsKeys?.().catch(() => undefined)
  const counts = await Promise.all([
    googleAnalytics(site, ranges, names.google_analytics, access),
    keys ? clicky(site, ranges, names.clicky, keys) : null,
    keys ? simpleAnalytics(site, ranges, names.simple_analytics, keys) : null,
  ])
  return counts.filter((count): count is ConversionCount => count !== null)
}

const failed = (error: unknown) =>
  `could not be read: ${error instanceof Error ? error.message : String(error)}`

type GaRows = {
  dimensionHeaders?: { name: string }[]
  rows?: {
    dimensionValues?: { value?: string }[]
    metricValues?: { value?: string }[]
  }[]
}

// Key events, or the named events, from Organic Search. Both are read for
// every channel too, so a property that counts none at all says so rather
// than showing zero sign-ups.
async function googleAnalytics(
  site: string,
  ranges: Ranges,
  names: string[] | undefined,
  access: Access,
): Promise<ConversionCount | null> {
  const analytics = access.analytics
  if (!analytics) return null
  const counted = names ? `${names.join(', ')} events` : 'key events'
  const base = {
    tool: 'google_analytics' as const,
    counted,
    visits: 'organic_search' as const,
  }
  try {
    const found = await findProperty(analytics, site)
    if (typeof found === 'string') return null
    const dateRanges = [
      { ...ranges.now, name: 'now' },
      ...(ranges.before ? [{ ...ranges.before, name: 'before' }] : []),
    ]
    const read = await Promise.all(
      found.map(async (property) => {
        const data = await runAnalyticsReport<GaRows>(
          property.google,
          property.property,
          {
            dateRanges,
            dimensions: [
              { name: 'sessionDefaultChannelGroup' },
              ...(names ? [{ name: 'eventName' }] : []),
            ],
            metrics: [{ name: names ? 'eventCount' : 'keyEvents' }],
            ...(names
              ? {
                  dimensionFilter: {
                    filter: {
                      fieldName: 'eventName',
                      inListFilter: { values: names },
                    },
                  },
                }
              : {}),
            limit: 1000,
          },
          { signIn: analytics.signIn },
        )
        const headers = data.dimensionHeaders?.map((h) => h.name) ?? []
        const at = (name: string) => headers.indexOf(name)
        const totals = { now: 0, before: 0, everyNow: 0, everyBefore: 0 }
        const seen = new Set<string>()
        for (const row of data.rows ?? []) {
          const values = row.dimensionValues ?? []
          const value = Number(row.metricValues?.[0]?.value ?? 0)
          const before = values[at('dateRange')]?.value === 'before'
          const organic =
            values[at('sessionDefaultChannelGroup')]?.value === 'Organic Search'
          if (names && value) seen.add(values[at('eventName')]?.value ?? '')
          if (before) totals.everyBefore += value
          else totals.everyNow += value
          if (organic) {
            if (before) totals.before += value
            else totals.now += value
          }
        }
        return { property, totals, seen }
      }),
    )
    const best = [...read].sort(
      (a, b) =>
        b.totals.everyNow - a.totals.everyNow ||
        a.property.property.localeCompare(b.property.property),
    )[0]
    if (!best) return null
    const { totals, seen } = best
    const label = `property ${best.property.name} (${best.property.property})`
    if (!totals.everyNow && !totals.everyBefore) {
      return {
        ...base,
        count: null,
        note: names
          ? `Its ${label} recorded none of these events from any visit in these dates. Check the names under "## What counts as a conversion".`
          : `Its ${label} counted no key events from any visit in these dates, so it may not mark sign-ups as key events. Mark the sign-up event as a key event, or name it under "## What counts as a conversion" as google_analytics: <event name>.`,
      }
    }
    const missing = names?.filter((name) => !seen.has(name)) ?? []
    return {
      ...base,
      count: totals.now,
      ...(ranges.before ? { previous: totals.before } : {}),
      ...(missing.length ? { missing } : {}),
      note: label,
    }
  } catch (error) {
    return { ...base, count: null, note: failed(error) }
  }
}

// Clicky sends goal names HTML-escaped.
const fromHtml = (value: string) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#0?39;/g, "'")

// Goal completions from every visit. Goals are a Clicky Pro feature.
async function clicky(
  site: string,
  ranges: Ranges,
  names: string[] | undefined,
  keys: Headers,
): Promise<ConversionCount | null> {
  const saved = clickySites(keys)
  if (!saved.length) return null
  const found = await pickClickySite(saved, site, '').catch(() => null)
  if (!found) return null
  const base = {
    tool: 'clicky' as const,
    counted: names ? `${names.join(', ')} goals` : 'goals',
    visits: 'all_visits' as const,
  }
  try {
    // One period after the other: Clicky takes one request at a time for a
    // site.
    const goals = async (range: DateRange) => {
      const { goals: items = [] } = await clickyStats(found, ['goals'], {
        date: `${range.startDate},${range.endDate}`,
      })
      const byName = new Map<string, number>()
      for (const item of items) {
        const name = fromHtml(String(item.title ?? ''))
        const value = Number(item.value)
        if (!name || !Number.isFinite(value) || value < 0) continue
        byName.set(name, (byName.get(name) ?? 0) + value)
      }
      return byName
    }
    const now = await goals(ranges.now)
    const before = ranges.before ? await goals(ranges.before) : null
    const total = (byName: Map<string, number>) =>
      [...byName].reduce(
        (sum, [name, value]) =>
          !names || names.includes(name) ? sum + value : sum,
        0,
      )
    if (!now.size && !before?.size) {
      return {
        ...base,
        count: null,
        note: 'Clicky recorded no goal completions in these dates: the site may have no goals set up, or none were completed. Goals need Clicky Pro.',
      }
    }
    const missing = names?.filter((name) => !now.has(name)) ?? []
    return {
      ...base,
      count: total(now),
      ...(before ? { previous: total(before) } : {}),
      ...(missing.length ? { missing } : {}),
      note: `site ${found.siteId}`,
    }
  } catch (error) {
    return {
      ...base,
      count: null,
      note:
        error instanceof ClickyError
          ? `could not be read: ${error.message}`
          : failed(error),
    }
  }
}

// Named events from every visit. Simple Analytics keeps no visit across
// pages, so it cannot say which events came from search.
async function simpleAnalytics(
  site: string,
  ranges: Ranges,
  names: string[] | undefined,
  keys: Headers,
): Promise<ConversionCount | null> {
  const key = simpleAnalyticsKey(keys, site)
  if (!key) return null
  const base = {
    tool: 'simple_analytics' as const,
    counted: names ? `${names.join(', ')} events` : 'events',
    visits: 'all_visits' as const,
  }
  try {
    for (const hostname of simpleAnalyticsHosts(site)) {
      // Every event and its total; a named event Simple Analytics never
      // saw is missing from the list, not zero.
      const events = (range: DateRange) =>
        simpleAnalyticsStats(key, hostname, range, ['pageviews'], {
          events: '*',
        }).then((stats) => new Map(stats.events.map((e) => [e.name, e.total])))
      let now: Map<string, number>
      try {
        now = await events(ranges.now)
      } catch (error) {
        if (error instanceof SimpleAnalyticsError && error.code === 'not_found')
          continue
        throw error
      }
      // Read first so a site Simple Analytics does not have is left out.
      if (!names) {
        return {
          ...base,
          count: null,
          note: 'Simple Analytics events mix sign-ups with clicks and downloads, so name the ones that count under "## What counts as a conversion" as simple_analytics: <event name>.',
        }
      }
      const before = ranges.before ? await events(ranges.before) : null
      const total = (byName: Map<string, number>) =>
        names.reduce((sum, name) => sum + (byName.get(name) ?? 0), 0)
      const missing = names.filter((name) => !now.get(name))
      return {
        ...base,
        count: total(now),
        ...(before ? { previous: total(before) } : {}),
        ...(missing.length ? { missing } : {}),
        note: hostname,
      }
    }
    return null
  } catch (error) {
    return { ...base, count: null, note: failed(error) }
  }
}

const VISITS = {
  organic_search: 'from Organic Search',
  all_visits: 'from every visit',
}

// The same as a sentence, for the email, such as "12 key events from
// Organic Search in Google Analytics, was 8."
export function conversionSentence(count: ConversionCount): string {
  const tool = CONVERSION_TOOLS[count.tool]
  if (count.count === null) {
    return `${tool} couldn’t count ${count.counted} ${VISITS[count.visits]}.${count.note ? ` ${count.note}` : ''}`
  }
  const was =
    count.previous === undefined || count.previous === null
      ? ''
      : `, was ${count.previous.toLocaleString('en-US')}`
  const missing = count.missing?.length
    ? ` None of ${count.missing.map((m) => `"${m}"`).join(', ')} happened in these dates, so check the name.`
    : ''
  return `${count.count.toLocaleString('en-US')} ${count.counted} ${VISITS[count.visits]} in ${tool}${was}${count.note ? ` (${count.note})` : ''}.${missing}`
}

// One line per tool, such as "Google Analytics, key events from Organic
// Search: 12 (was 8)".
export function conversionLine(count: ConversionCount): string {
  const name = `${CONVERSION_TOOLS[count.tool]}, ${count.counted} ${VISITS[count.visits]}`
  if (count.count === null) return `${name}: unknown. ${count.note ?? ''}`
  const was =
    count.previous === undefined || count.previous === null
      ? ''
      : ` (was ${count.previous.toLocaleString('en-US')})`
  const missing = count.missing?.length
    ? ` None of ${count.missing.map((m) => `"${m}"`).join(', ')} in these dates: check the name, or it did not happen.`
    : ''
  return `${name}: ${count.count.toLocaleString('en-US')}${was}${count.note ? `, ${count.note}` : ''}.${missing}`
}
