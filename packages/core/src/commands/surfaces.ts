import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { latestFinalGscDate, shiftIsoDate } from '../gsc/dates.js'
import {
  AI_DATA_FROM,
  SEARCH_TYPE_NAMES,
  SEARCH_TYPES,
  type SearchType,
} from './rows.js'
import type { Caller, DateRange } from './types.js'

// Share of web search impressions at which another surface is raised.
const RAISE_SHARE = 0.1

const count = (value: number) => Math.round(value).toLocaleString('en-US')

// The question the agent puts to the person, with their numbers.
const SURFACE_QUESTION: Partial<
  Record<SearchType, (impressions: number, clicks: number) => string>
> = {
  image: (i, c) =>
    `Google Images showed your pages ${count(i)} times in these dates and sent ${count(c)} clicks. Do visits from image search matter to you? I can look at the pages behind them.`,
  video: (i, c) =>
    `Google's Videos tab showed your pages ${count(i)} times and sent ${count(c)} clicks. Does video matter to you? I can look at the pages behind them.`,
  news: (i, c) =>
    `Google's News tab showed your pages ${count(i)} times and sent ${count(c)} clicks. Do you publish news? I can look at the pages behind them.`,
  discover: (i, c) =>
    `Google Discover showed your pages ${count(i)} times and sent ${count(c)} clicks. Does Discover matter to you? I can look at the pages behind them.`,
  google_news: (i, c) =>
    `Google News showed your pages ${count(i)} times and sent ${count(c)} clicks. Do you publish news? I can look at the pages behind them.`,
  multimodal: (i, c) =>
    `Google Lens and Circle to Search showed your pages ${count(i)} times when people searched with a photo or screenshot, and sent ${count(c)} clicks. Do those visits matter to you? I can look at the pages behind them.`,
}

// Google's other surfaces for the overview's dates, each its own count, and
// a call for the pages behind the biggest. A failed read is named and
// never stops the report.
export async function surfacesLine(
  read: SearchAnalyticsQuery,
  site: string,
  overview: Record<string, unknown>,
  call: Caller,
): Promise<{ text: string; data: Record<string, unknown>[] }> {
  const range = overview.range as DateRange
  const before = overview.comparisonRange as DateRange
  const web = overview.summary as { clicks: number; impressions: number }
  const types = (Object.keys(SEARCH_TYPES) as SearchType[]).filter(
    (type) => type !== 'web',
  )
  const total = async (type: SearchType, window: DateRange) =>
    (
      await read(site, {
        ...window,
        dimensions: [],
        type: SEARCH_TYPES[type],
        dataState: 'final',
        maxRows: 1,
      })
    ).rows[0] ?? { clicks: 0, impressions: 0 }
  type Surface =
    | {
        surface: SearchType
        clicks: number
        previousClicks: number
        impressions: number
        previousImpressions: number
      }
    | { surface: SearchType; error: string }
  // Google's AI features, read beside the other surfaces.
  const aiRead = aiFeatureTotals(read, site, range, before).catch(
    (error: unknown) =>
      error instanceof Error ? error : new Error(String(error)),
  )
  const data = await Promise.all(
    types.map(async (type): Promise<Surface> => {
      try {
        const [now, then] = await Promise.all([
          total(type, range),
          total(type, before),
        ])
        return {
          surface: type,
          clicks: now.clicks,
          previousClicks: then.clicks,
          impressions: now.impressions,
          previousImpressions: then.impressions,
        }
      } catch (error) {
        return {
          surface: type,
          error: error instanceof Error ? error.message : String(error),
        }
      }
    }),
  )
  const parts = data.map((row) => {
    const name = SEARCH_TYPE_NAMES[row.surface]
    if ('error' in row) return `${name}: could not be read (${row.error})`
    if (!row.impressions && !row.previousImpressions) {
      return `${name}: no impressions recorded${row.surface === 'discover' ? ' (Search Console reports Discover only above a minimum number of impressions)' : ''}`
    }
    return `${name}: clicks ${row.clicks} (was ${row.previousClicks}), impressions ${row.impressions} (was ${row.previousImpressions})`
  })
  const shown = data
    .flatMap((row) =>
      'impressions' in row && row.impressions > 0 ? [row] : [],
    )
    .sort(
      (a, b) =>
        b.impressions - a.impressions || a.surface.localeCompare(b.surface),
    )
  const lines = [
    `Other Google surfaces, same dates, each counted apart from web search: ${parts.join('; ')}.`,
  ]
  const ai = await aiRead
  lines.push(aiFeaturesText(ai, web, site, call))
  // A surface is raised only when it is a real share of the site's
  // impressions; below that it is numbers only.
  const top = shown[0]
  if (
    top &&
    web.impressions > 0 &&
    top.impressions >= web.impressions * RAISE_SHARE
  ) {
    const share = (part: number, whole: number) => {
      if (whole <= 0) return 'n/a'
      const percent = (part / whole) * 100
      return part > 0 && percent < 1 ? 'under 1%' : `${Math.round(percent)}%`
    }
    const name = SEARCH_TYPE_NAMES[top.surface]
    lines.push(
      `${name[0]?.toUpperCase()}${name.slice(1)} has ${share(top.impressions, web.impressions)} as many impressions as web search and ${share(top.clicks, web.clicks)} as many clicks. Ask the person, in your words: "${SURFACE_QUESTION[top.surface]?.(top.impressions, top.clicks)}" If yes: ${top.surface === 'image' ? call('report', { site, section: 'image-search' }) : call('data', { site, search_type: top.surface, dimensions: 'page' })}.`,
    )
  }
  return {
    text: lines.join(' '),
    data: [
      ...data,
      ai instanceof Error
        ? { surface: 'ai_features', error: ai.message }
        : { surface: 'ai_features', ...ai },
    ],
  }
}

export type AiFeatureTotals = {
  // Null when Google returned no rows for the dates, which it does when it
  // has no generative AI impressions to report.
  current: { clicks: number; impressions: number } | null
  previous: { clicks: number; impressions: number } | null
  // True when the earlier dates start before Google's AI data does, so
  // previous is missing days, not a real comparison.
  previousIncomplete: boolean
}

// Google's own totals for AI Overviews and AI Mode in web search
// (scope generativeAi), for two date ranges. Dates before AI_DATA_FROM
// are not asked for, so an empty answer never stands in for them.
export async function aiFeatureTotals(
  read: SearchAnalyticsQuery,
  site: string,
  range: DateRange,
  before: DateRange,
): Promise<AiFeatureTotals> {
  const total = async (window: DateRange) => {
    if (window.endDate < AI_DATA_FROM) return null
    // ISO dates compare as text; Google's data starts on AI_DATA_FROM.
    const startDate = [window.startDate, AI_DATA_FROM].sort()[1] ?? AI_DATA_FROM
    const row = (
      await read(site, {
        startDate,
        endDate: window.endDate,
        dimensions: [],
        type: 'web',
        scope: 'generativeAi',
        dataState: 'final',
        maxRows: 1,
      })
    ).rows[0]
    return row ? { clicks: row.clicks, impressions: row.impressions } : null
  }
  const [current, previous] = await Promise.all([total(range), total(before)])
  return {
    current,
    previous,
    previousIncomplete: before.startDate < AI_DATA_FROM,
  }
}

function aiFeaturesText(
  ai: AiFeatureTotals | Error,
  web: { clicks: number; impressions: number },
  site: string,
  call: Caller,
): string {
  const name = 'AI Overviews and AI Mode, from Google’s generative AI data'
  if (ai instanceof Error) return `${name}: could not be read (${ai.message}).`
  const { current, previous } = ai
  if (!current) {
    return `${name}: Google returned no rows for these dates${ai.previousIncomplete ? ` (its data starts ${AI_DATA_FROM})` : ''}, which it does when it has no AI impressions to report for the site. That is not a measured zero. If the person expects some, ask them to check Search Console's Settings, Generative AI in Search: a site turned off there is left out of these features.`
  }
  const was = (value: number | undefined) =>
    ai.previousIncomplete
      ? `was partial, Google's data starts ${AI_DATA_FROM}`
      : value === undefined
        ? 'none reported before'
        : `was ${value}`
  const share =
    web.impressions > 0
      ? ` Their impressions are ${current.impressions > 0 && current.impressions < web.impressions / 100 ? 'under 1%' : `${Math.round((current.impressions / web.impressions) * 100)}%`} of web search impressions.`
      : ''
  return `${name}: clicks ${current.clicks} (${was(previous?.clicks)}), impressions ${current.impressions} (${was(previous?.impressions)}). These already count inside web search, so never add them to it.${share} Google gives no queries or positions for them. By page: ${call('data', { site, generative_ai: true, dimensions: 'page' })}.`
}

type Totals = { clicks: number; impressions: number }
type Ranked<K extends string> = Record<K, string> & Totals

export type AiBreakdown = {
  property: string
  // The first day of Google's generative AI data.
  dataFrom: string
  // The last 28 days of final data, and the 28 before, or null when those
  // start before Google's AI data does.
  range: DateRange
  before: DateRange | null
  // Each window's totals. ai is null when Google returned no generative AI
  // rows for it, which it does when it has none to report; never a zero.
  current: { ai: Totals | null; web: Totals | null }
  previous: { ai: Totals | null; web: Totals | null } | null
  // Every day from the start of Google's AI data (at most 16 months), with
  // null where Google returned no row for that day.
  days: { date: string; ai: Totals | null; web: Totals | null }[]
  // The pages and countries with the most AI clicks in range, at most 10.
  pages: Ranked<'page'>[]
  countries: Ranked<'country'>[]
  // Pages worth a look, from the AI rows beside the web search rows, at
  // most 3 of each kind: shown in AI answers but clicked far less than in
  // web search, losing AI impressions, or among the biggest web search
  // pages with no AI row while the AI rows are complete. A heuristic.
  actions: AiAction[]
}

export type AiAction = {
  kind: 'low_ctr' | 'falling' | 'missing'
  page: string
  // Null where Google sent no row for the page.
  ai: Totals | null
  aiBefore: Totals | null
  web: Totals | null
}

const BREAKDOWN_DAYS = 28
const BREAKDOWN_TOP = 10
// One Search Console call each. AI rows below this many are complete.
const PAGE_ROWS = 1000
const ACTION_EACH = 3
// Impressions a page needs before its rates or change mean anything.
const ACTION_MIN = 100
const MISSING_MIN = 500
// Search Console keeps 16 months.
const BREAKDOWN_MAX_DAYS = 480

// A free look at one property's AI Overviews and AI Mode traffic: six
// Search Console reads (AI and web search by day and by page, AI by page
// for the 28 days before, AI by country), all final data.
export async function aiBreakdown(
  read: SearchAnalyticsQuery,
  property: string,
  now = new Date(),
): Promise<AiBreakdown> {
  const endDate = latestFinalGscDate(now)
  const range = {
    startDate: shiftIsoDate(endDate, 1 - BREAKDOWN_DAYS),
    endDate,
  }
  const earlier = {
    startDate: shiftIsoDate(endDate, 1 - 2 * BREAKDOWN_DAYS),
    endDate: shiftIsoDate(endDate, -BREAKDOWN_DAYS),
  }
  const before = earlier.startDate < AI_DATA_FROM ? null : earlier
  const from = [AI_DATA_FROM, shiftIsoDate(endDate, 1 - BREAKDOWN_MAX_DAYS)]
    .sort()
    .at(-1) as string
  const span =
    Math.round((Date.parse(endDate) - Date.parse(from)) / 86_400_000) + 1
  const ask = (
    dimensions: string[],
    scope: 'overall' | 'generativeAi',
    dates: DateRange,
    maxRows: number,
  ) =>
    read(property, {
      ...dates,
      dimensions,
      type: 'web',
      ...(scope === 'generativeAi' ? { scope } : {}),
      dataState: 'final',
      maxRows,
    }).then((result) => result.rows)
  const daily = { startDate: from, endDate }
  const [aiDays, webDays, pageRows, pageBefore, webPages, countryRows] =
    await Promise.all([
      ask(['date'], 'generativeAi', daily, span + 10),
      ask(['date'], 'overall', daily, span + 10),
      ask(['page'], 'generativeAi', range, PAGE_ROWS),
      before
        ? ask(['page'], 'generativeAi', before, PAGE_ROWS)
        : Promise.resolve([]),
      ask(['page'], 'overall', range, PAGE_ROWS),
      ask(['country'], 'generativeAi', range, 300),
    ])
  const byDate = (rows: typeof aiDays) =>
    new Map(
      rows.map((row) => [
        row.keys[0] ?? '',
        { clicks: row.clicks, impressions: row.impressions },
      ]),
    )
  const ai = byDate(aiDays)
  const web = byDate(webDays)
  const days = Array.from({ length: span }, (_, index) => {
    const date = shiftIsoDate(from, index)
    return { date, ai: ai.get(date) ?? null, web: web.get(date) ?? null }
  })
  // A window's total, or null when Google returned no row on any of its
  // days.
  const total = (map: Map<string, Totals>, dates: DateRange) => {
    let found: Totals | null = null
    for (const [date, value] of map) {
      if (date < dates.startDate || date > dates.endDate) continue
      found ??= { clicks: 0, impressions: 0 }
      found.clicks += value.clicks
      found.impressions += value.impressions
    }
    return found
  }
  const top = <K extends string>(rows: typeof aiDays, key: K) =>
    rows
      .map(
        (row) =>
          ({
            [key]: row.keys[0] ?? '',
            clicks: row.clicks,
            impressions: row.impressions,
          }) as Ranked<K>,
      )
      .filter((row) => row[key])
      .sort(
        (a, b) =>
          b.clicks - a.clicks ||
          b.impressions - a.impressions ||
          a[key].localeCompare(b[key]),
      )
      .slice(0, BREAKDOWN_TOP)
  return {
    property,
    dataFrom: AI_DATA_FROM,
    range,
    before,
    current: { ai: total(ai, range), web: total(web, range) },
    previous: before
      ? { ai: total(ai, before), web: total(web, before) }
      : null,
    days,
    pages: top(pageRows, 'page'),
    countries: top(countryRows, 'country'),
    actions: aiActions(pageRows, pageBefore, webPages),
  }
}

type Row = { keys: string[]; clicks: number; impressions: number }

function aiActions(aiNow: Row[], aiBefore: Row[], webNow: Row[]): AiAction[] {
  const map = (rows: Row[]) =>
    new Map(
      rows
        .filter((row) => row.keys[0])
        .map((row) => [
          row.keys[0] as string,
          { clicks: row.clicks, impressions: row.impressions },
        ]),
    )
  const now = map(aiNow)
  const was = map(aiBefore)
  const web = map(webNow)
  // A capped list cannot show that a page has no AI row.
  const complete = aiNow.length < PAGE_ROWS
  const rate = (totals: Totals) =>
    totals.impressions > 0 ? totals.clicks / totals.impressions : 0
  const action = (kind: AiAction['kind'], page: string): AiAction => ({
    kind,
    page,
    ai: now.get(page) ?? null,
    aiBefore: was.get(page) ?? null,
    web: web.get(page) ?? null,
  })
  const pick = (scored: [string, number][]) =>
    scored
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, ACTION_EACH)
      .map(([page]) => page)
  const lowCtr = pick(
    [...now].flatMap(([page, ai]): [string, number][] => {
      const w = web.get(page)
      return w &&
        ai.impressions >= ACTION_MIN &&
        rate(w) >= 0.01 &&
        rate(ai) < rate(w) / 2
        ? [[page, (rate(w) - rate(ai)) * ai.impressions]]
        : []
    }),
  )
  const falling = pick(
    [...was].flatMap(([page, before]): [string, number][] => {
      if (before.impressions < ACTION_MIN || lowCtr.includes(page)) return []
      const current = now.get(page)
      if (!current) return complete ? [[page, before.impressions]] : []
      return current.impressions < before.impressions * 0.7
        ? [[page, before.impressions - current.impressions]]
        : []
    }),
  )
  const missing = complete
    ? pick(
        [...web]
          .sort((a, b) => b[1].impressions - a[1].impressions)
          .slice(0, 20)
          .flatMap(([page, w]): [string, number][] =>
            now.size && !now.has(page) && w.impressions >= MISSING_MIN
              ? [[page, w.impressions]]
              : [],
          ),
      )
    : []
  return [
    ...lowCtr.map((page) => action('low_ctr', page)),
    ...falling.map((page) => action('falling', page)),
    ...missing.map((page) => action('missing', page)),
  ]
}
