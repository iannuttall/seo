import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { landingPage, type OrganicPages } from './analytics-site.js'
import { type ContextStore, headingLines } from './context.js'
import type { DateRange } from './types.js'

// Page types: named groups of URL path patterns the person saved under
// "## Page types" in the business context, such as
// "Comparison: /vs/*, /blog/*-vs-*". A report groups its pages' clicks, and
// Google Analytics key events where it has them, by type, so the person
// sees which kinds of page bring customers. The first type whose pattern
// matches a page wins; the rest are Other. Patterns only, never a guess.

export type PageType = { name: string; patterns: string[] }

export const MAX_PAGE_TYPES = 10
const MAX_PATTERNS = 10
// Page rows read per period, the same request the overview makes, so a
// shared reader answers it from memory.
export const PAGE_ROWS = 5000
const OTHER = 'Other'
// Other's biggest folders are named when it holds more than this share of
// clicks.
const OTHER_SHARE = 0.2

export function pageTypeGroups(text: string): PageType[] {
  const found: PageType[] = []
  for (const line of headingLines(text, 'page types')) {
    const match = /^(.+?):\s*(.+)$/.exec(line.replace(/[`*]{2}/g, ''))
    const name = match?.[1]?.replace(/[`]/g, '').trim()
    const patterns = (match?.[2] ?? '')
      .split(',')
      .map((item) => item.trim().replace(/^`|`$/g, ''))
      .filter((item) => item.startsWith('/'))
    if (!name || !patterns.length || name === OTHER) continue
    if (found.some((type) => type.name === name)) continue
    found.push({ name, patterns: patterns.slice(0, MAX_PATTERNS) })
  }
  return found.slice(0, MAX_PAGE_TYPES)
}

// A page's path without a trailing slash, or null for a URL that is not
// one.
function pathOf(url: string): string | null {
  try {
    const path = new URL(url).pathname
    return path.length > 1 ? path.replace(/\/+$/, '') : '/'
  } catch {
    return null
  }
}

// "*" matches anything, "/" included; without "*" the path must match
// exactly. A trailing slash on either side is ignored, and "/docs/*" also
// matches /docs itself.
function patternRegex(pattern: string): RegExp {
  const folder = /^(.+)\/\*$/.exec(pattern)?.[1]
  if (folder) {
    return new RegExp(
      `^${folder.replace(/[\\^$.|?+()[\]{}]/g, '\\$&').replace(/\*/g, '.*')}(?:/.*)?$`,
    )
  }
  const trimmed = pattern.length > 1 ? pattern.replace(/\/+$/, '') : pattern
  const body = trimmed
    .split('*')
    .map((part) => part.replace(/[\\^$.|?+()[\]{}]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${body}$`)
}

export function pageTypeOf(
  url: string,
  types: { name: string; regexes: RegExp[] }[],
): string {
  const path = pathOf(url)
  if (!path) return OTHER
  return (
    types.find((type) => type.regexes.some((regex) => regex.test(path)))
      ?.name ?? OTHER
  )
}

type Totals = { clicks: number; impressions: number }

export type PageTypeRow = {
  name: string
  current: Totals
  previous: Totals
  // Google Analytics key events from Organic Search on the type's landing
  // pages, for the current dates; null without Google Analytics.
  keyEvents: number | null
  // Some pages of the type were not in Google Analytics' list, so
  // keyEvents may be low.
  keyEventsPartial?: boolean
  // Google Analytics sessions that AI assistants sent to the type's landing
  // pages, for the current dates; null without Google Analytics.
  aiSessions: number | null
}

export type PageTypeTotals = {
  rows: PageTypeRow[]
  // Other's biggest folders by clicks, when Other is a large share.
  otherFolders: { folder: string; clicks: number }[]
  // A period reached PAGE_ROWS, so the smallest pages are missing.
  capped: boolean
  // Why key events are missing, when Google Analytics could not say.
  keyEventsNote?: string
  // Google Analytics hid or left out some AI landing pages, so aiSessions
  // may be low.
  aiCapped?: boolean
}

const folderOf = (url: string) => {
  const path = pathOf(url) ?? '/'
  const first = path.split('/')[1]
  return first ? `/${first}/` : '/'
}

export async function pageTypeTotals(
  read: SearchAnalyticsQuery,
  site: string,
  types: PageType[],
  current: DateRange,
  previous: DateRange,
  landing?: OrganicPages | string | null,
  // Sessions AI assistants sent, by landing page, for the current dates.
  ai?: OrganicPages | string | null,
): Promise<PageTypeTotals> {
  const rows = (range: DateRange) =>
    read(site, {
      ...range,
      dimensions: ['page'],
      type: 'web',
      dataState: 'final',
      maxRows: PAGE_ROWS,
    }).then((result) => result.rows)
  const [now, then] = await Promise.all([rows(current), rows(previous)])
  const compiled = types.map((type) => ({
    name: type.name,
    regexes: type.patterns.map(patternRegex),
  }))
  const found = landing && typeof landing !== 'string' ? landing : null
  // A property that counts no key events would read as zero sign-ups.
  const anyKeyEvents = found
    ? [...found.pages.values()].some((page) => page.keyEvents > 0)
    : false
  const ga = anyKeyEvents ? found : null
  const byName = new Map<string, PageTypeRow>(
    [...types.map((type) => type.name), OTHER].map((name) => [
      name,
      {
        name,
        current: { clicks: 0, impressions: 0 },
        previous: { clicks: 0, impressions: 0 },
        keyEvents: ga ? 0 : null,
        aiSessions: ai && typeof ai !== 'string' ? 0 : null,
      },
    ]),
  )
  const folders = new Map<string, number>()
  for (const row of now) {
    const url = row.keys[0] ?? ''
    const name = pageTypeOf(url, compiled)
    const entry = byName.get(name) as PageTypeRow
    entry.current.clicks += row.clicks
    entry.current.impressions += row.impressions
    if (name === OTHER) {
      folders.set(folderOf(url), (folders.get(folderOf(url)) ?? 0) + row.clicks)
    }
    if (ga && entry.keyEvents !== null) {
      const known = landingPage(ga, url)
      if (known) entry.keyEvents += known.keyEvents
      else entry.keyEventsPartial = true
    }
  }
  // AI landing pages are read on their own, so a page with AI visits and no
  // Search Console row still counts.
  if (ai && typeof ai !== 'string') {
    for (const [path, page] of ai.pages) {
      const entry = byName.get(
        pageTypeOf(`https://${ai.host}${path}`, compiled),
      ) as PageTypeRow
      entry.aiSessions = (entry.aiSessions ?? 0) + page.sessions
    }
  }
  for (const row of then) {
    const entry = byName.get(
      pageTypeOf(row.keys[0] ?? '', compiled),
    ) as PageTypeRow
    entry.previous.clicks += row.clicks
    entry.previous.impressions += row.impressions
  }
  const all = [...byName.values()]
  const clicks = all.reduce((sum, row) => sum + row.current.clicks, 0)
  const other = byName.get(OTHER) as PageTypeRow
  return {
    rows: all.filter(
      (row) =>
        row.name !== OTHER ||
        row.current.clicks ||
        row.current.impressions ||
        row.previous.clicks ||
        row.aiSessions,
    ),
    otherFolders:
      clicks && other.current.clicks / clicks > OTHER_SHARE
        ? [...folders]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, 3)
            .map(([folder, clicks]) => ({ folder, clicks }))
        : [],
    capped: now.length >= PAGE_ROWS || then.length >= PAGE_ROWS,
    ...(ai && typeof ai !== 'string' && ai.capped ? { aiCapped: true } : {}),
    ...(typeof landing === 'string'
      ? { keyEventsNote: landing }
      : found && !anyKeyEvents
        ? {
            keyEventsNote: `Google Analytics (property ${found.propertyName}, ${found.property}) counted no key events from Organic Search in these dates, so it may not mark sign-ups as key events.`,
          }
        : {}),
  }
}

const count = (n: number) => Math.round(n).toLocaleString('en-US')

function trend(now: number, before: number): string {
  if (before <= 0) return `from ${count(before)}`
  const pct = Math.round(((now - before) / before) * 100)
  return pct === 0
    ? `level with ${count(before)}`
    : `${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% on ${count(before)}`
}

// One line per type, the same wherever it shows.
export function pageTypeLines(totals: PageTypeTotals): string {
  const lines = totals.rows.map((row) => {
    const keyEvents =
      row.keyEvents === null
        ? ''
        : `; Google Analytics key events from Organic Search ${count(row.keyEvents)}${row.keyEventsPartial ? ' or more (some pages were not in its list)' : ''}`
    const ai =
      row.aiSessions === null
        ? ''
        : `; sessions from AI assistants ${count(row.aiSessions)}${totals.aiCapped ? ' or more' : ''}`
    return `- ${row.name}: clicks ${count(row.current.clicks)}, ${trend(row.current.clicks, row.previous.clicks)}; impressions ${count(row.current.impressions)}, ${trend(row.current.impressions, row.previous.impressions)}${keyEvents}${ai}`
  })
  return [
    'Page types from the business context (each page counts once, in the first type whose pattern matches):',
    ...lines,
    totals.otherFolders.length
      ? `Other's biggest folders by clicks: ${totals.otherFolders.map((f) => `${f.folder} ${count(f.clicks)}`).join(', ')}. A pattern under "## Page types" would put them in a type.`
      : null,
    totals.capped
      ? `These cover the top ${count(PAGE_ROWS)} pages in each period, so the smallest pages are left out.`
      : null,
    totals.keyEventsNote
      ? `No key events by type: ${totals.keyEventsNote}`
      : null,
    totals.rows.some((row) => row.aiSessions !== null)
      ? `Sessions from AI assistants are Google Analytics sessions whose source is ChatGPT, Perplexity, Claude, Gemini, Copilot or another assistant, on any channel, for the current dates only. They are a floor: assistants that send no referrer show as direct visits.${totals.aiCapped ? ' Google Analytics hid or left out some landing pages, so they may be higher.' : ''} They show which kinds of page AI sends people to, not why.`
      : null,
  ]
    .filter(Boolean)
    .join('\n')
}

// The page types saved in the site's business context, grouped for two
// date ranges; null without types, or when the context or Search Console
// could not be read, so a report never stops for them.
export async function savedPageTypes(
  store: ContextStore | undefined,
  read: SearchAnalyticsQuery,
  site: string,
  current: DateRange,
  previous: DateRange,
  landing?: OrganicPages | string | null,
  // Read only when the site has page types.
  ai?: () => Promise<OrganicPages | string | null>,
): Promise<PageTypeTotals | null> {
  const context = store ? await store.read(site).catch(() => null) : null
  const types = context ? pageTypeGroups(context.text) : []
  if (!types.length) return null
  const aiPages = ai ? await ai().catch(() => null) : null
  return pageTypeTotals(
    read,
    site,
    types,
    current,
    previous,
    landing,
    aiPages,
  ).catch(() => null)
}
