import { z } from 'zod'
import { liveDay } from './issues-mark.js'
import { table } from './present.js'
import { originOf } from './shared.js'
import {
  type CommandDeps,
  CommandError,
  type CommandResult,
  type PageFacts,
} from './types.js'

// The history section of the report: the day each page was published and
// each redirect went live, kept with the account for every site, so later
// checks can measure from those days. The agent records what it ships; the
// hosted weekly crawl adds what it sees (apps/mcp/src/audit/history.ts).
// The day a fix went live is kept on its issue (live_on in issues.ts).

export const HISTORY_SECTION = 'history'

export const HISTORY_SECTION_TEXT =
  'Pages published and redirects, each with its day and where that day came from: agent (the day the agent recorded it went live), page (the published date the page itself states, in its structured data or article meta tag) or crawl (the weekly site audit first found it that day, and the complete crawl before it, on the day shown as after, did not). Kept with the account for every site. To record a page the agent published, add published with its URLs; for a redirect it set up, redirects with "<old URL> -> <new URL>"; with live_on for a day before today. Each is checked live first. The day a fix went live is kept on its issue instead, set with live_on when marking it.'

export const HISTORY_KINDS = ['published', 'redirect'] as const
export type HistoryKind = (typeof HISTORY_KINDS)[number]
export const HISTORY_SOURCES = ['agent', 'page', 'crawl'] as const
export type HistorySource = (typeof HISTORY_SOURCES)[number]

export type HistoryRecord = {
  kind: HistoryKind
  url: string
  // A redirect's destination; null for a published page.
  to: string | null
  // The redirect's status code, or null when it was not checked.
  status: number | null
  // YYYY-MM-DD.
  day: string
  // Crawl only: the day of the complete crawl before, which did not find
  // it, so it appeared between after and day.
  after: string | null
  source: HistorySource
  recorded_at: string
}

// Where a surface keeps each site's history: the hosted account, directly
// or through a linked machine. A surface without an account keeps none.
export type HistoryStore = {
  // Newest day first, at most limit from offset, and how many the site has.
  read: (
    site: string,
    offset: number,
    limit: number,
  ) => Promise<{ records: HistoryRecord[]; total: number }>
  // Adds records the site does not have. The agent's own replace its
  // earlier record of the same page or redirect, so a wrong day can be
  // corrected; the others never change. At most HISTORY_MAX a site: returns
  // how many were left out because the site has no room.
  add: (site: string, records: HistoryRecord[]) => Promise<number>
}

// The bounds, set before any work: records a site keeps, records the agent
// adds in one call (one live check each) and records a weekly crawl adds.
export const HISTORY_MAX = 20_000
export const HISTORY_PER_CALL = 20
export const HISTORY_PER_CRAWL = 1_000
export const HISTORY_URL_MAX = 2_000
const PAGE_SIZE = 50

// seo_report's inputs for the day a change went live (with a mark, too)
// and for recording pages and redirects.
export const HISTORY_INPUTS = {
  live_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      'Optional, with mark fixed or started, published or redirects: the day the change went live, YYYY-MM-DD, such as the day it deployed, when that was before today. Fix results are measured from it. A change marked started with live_on keeps it when later marked fixed.',
    ),
  fixed_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('The old name for live_on.'),
  published: z
    .string()
    .min(1)
    .max(HISTORY_PER_CALL * HISTORY_URL_MAX)
    .optional()
    .describe(
      'Optional, with site and no mark: page URLs you published, comma-separated, to record with live_on (today when left out) in the history section. Each must answer 200 live.',
    ),
  redirects: z
    .string()
    .min(1)
    .max(HISTORY_PER_CALL * HISTORY_URL_MAX * 2)
    .optional()
    .describe(
      'Optional, with site and no mark: redirects you set up as "<old URL> -> <new URL>", comma-separated, to record with live_on (today when left out) in the history section. Each old URL must redirect to its new one live.',
    ),
}

const NO_STORE =
  'SEO Skill keeps these dates with the seoskill.dev account. This machine is not linked to one, so nothing was recorded: run `seo login` to link it.'

const httpUrl = (value: string): string | null => {
  const url = URL.parse(value.trim())
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    return null
  }
  url.hash = ''
  return url.href.length <= HISTORY_URL_MAX ? url.href : null
}

const REDIRECT = /^(\S+)\s*->\s*(\S+)$/

// Records pages the agent published and redirects it set up, each checked
// live: a page must answer 200, a redirect must send its old URL to the new
// one. Runs no report.
export async function recordHistory(
  input: {
    site: string
    published?: string[]
    redirects?: string[]
    liveOn?: string
  },
  deps: CommandDeps,
): Promise<CommandResult> {
  const { site } = input
  const now = (deps.now ?? (() => new Date()))()
  const day = liveDay(input.liveOn, now)
  const published = (input.published ?? []).map((item) => item.trim())
  const redirects = (input.redirects ?? []).map((item) => item.trim())
  const asked = [...published, ...redirects].filter(Boolean)
  if (!asked.length) {
    throw new CommandError(
      'INVALID_INPUT',
      'Send published with page URLs or redirects with "<old URL> -> <new URL>" pairs. Nothing was recorded.',
    )
  }
  if (asked.length > HISTORY_PER_CALL) {
    throw new CommandError(
      'INVALID_INPUT',
      `Send at most ${HISTORY_PER_CALL} pages and redirects at a time. Nothing was recorded.`,
    )
  }
  if (!deps.history) throw new CommandError('INVALID_INPUT', NO_STORE)
  const wanted: { kind: HistoryKind; url: string; to: string | null }[] = []
  const bad: string[] = []
  for (const item of published.filter(Boolean)) {
    const url = httpUrl(item)
    if (url) wanted.push({ kind: 'published', url, to: null })
    else bad.push(`${item}: not an http or https URL`)
  }
  for (const item of redirects.filter(Boolean)) {
    const pair = REDIRECT.exec(item)
    const url = pair ? httpUrl(pair[1] as string) : null
    const to = pair ? httpUrl(pair[2] as string) : null
    if (url && to && url !== to) wanted.push({ kind: 'redirect', url, to })
    else bad.push(`${item}: not "<old URL> -> <new URL>"`)
  }
  if (bad.length) {
    throw new CommandError(
      'INVALID_INPUT',
      `${bad.join('. ')}. Nothing was recorded.`,
    )
  }
  const facts = deps.checkPages
    ? new Map(
        (await deps.checkPages([...new Set(wanted.map((w) => w.url))])).map(
          (page) => [page.url, page],
        ),
      )
    : null
  const records: HistoryRecord[] = []
  const skipped: string[] = []
  const recordedAt = now.toISOString()
  for (const item of wanted) {
    const live = facts?.get(item.url)
    const why = facts ? notLive(item, live) : null
    if (why) {
      skipped.push(`${item.url}: ${why}`)
      continue
    }
    records.push({
      ...item,
      status: item.kind === 'redirect' ? (live?.status ?? null) : null,
      day,
      after: null,
      source: 'agent',
      recorded_at: recordedAt,
    })
  }
  const left = records.length ? await deps.history.add(site, records) : 0
  return {
    text: [
      records.length
        ? `Recorded ${plural(records.filter((r) => r.kind === 'published').length, 'published page')} and ${plural(records.filter((r) => r.kind === 'redirect').length, 'redirect')} for ${site}, live on ${day}.${facts ? '' : ' They were not checked live, because this property has no website to check.'}`
        : `Nothing was recorded for ${site}.`,
      left
        ? `The history for ${site} already keeps ${HISTORY_MAX}, so ${left} of them were not kept.`
        : null,
      skipped.length
        ? `Not recorded, because the live page does not show it yet. Record each again once it is live:\n${skipped.map((line) => `- ${line}`).join('\n')}`
        : null,
      records.length
        ? `${deps.call('report', { site, section: HISTORY_SECTION })} lists them. To measure one later, compare equal periods before and after its day with ${deps.call('compare', { site, date: day, pages: '<URL>' })}; for a redirect, the old URL's clicks before against the new URL's after.`
        : null,
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: {
      site,
      day,
      recorded: records.slice(0, records.length - left),
      not_recorded: skipped,
    },
  }
}

// Why the live page does not show what the agent says went live, or null.
function notLive(
  item: { kind: HistoryKind; url: string; to: string | null },
  live: PageFacts | undefined,
): string | null {
  if (!live || live.error || live.status === null) {
    return `could not be read${live?.error ? ` (${live.error})` : ''}`
  }
  if (item.kind === 'published') {
    return live.status === 200
      ? null
      : `answers ${live.status}${live.redirects_to ? ` and redirects to ${live.redirects_to}` : ''}`
  }
  if (live.status < 300 || live.status > 399 || !live.redirects_to) {
    return `answers ${live.status}, not a redirect`
  }
  const target = URL.parse(live.redirects_to, item.url)?.href
  return target === item.to ? null : `redirects to ${live.redirects_to}`
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// The history section: newest day first, 50 at a time.
export async function runHistory(
  input: { site: string; offset?: number },
  deps: CommandDeps,
): Promise<CommandResult> {
  const { site } = input
  if (!deps.history) {
    return {
      text: NO_STORE.replace(', so nothing was recorded', ''),
      data: { site, section: HISTORY_SECTION, rows: null },
    }
  }
  const offset = Math.max(0, input.offset ?? 0)
  const { records, total } = await deps.history.read(site, offset, PAGE_SIZE)
  const record = `${deps.call('report', { site, published: '<URL>', live_on: '<the day it went live>' })} or ${deps.call('report', { site, redirects: '<old URL> -> <new URL>', live_on: '<the day it went live>' })}`
  if (!total) {
    return {
      text: `Nothing is recorded for ${site} yet. When you publish a page or set up a redirect, record it with ${record}. The weekly site audit also records the published date pages state, and pages and redirects it finds for the first time.`,
      data: { site, section: HISTORY_SECTION, total: 0, rows: [] },
    }
  }
  const more = offset + records.length < total
  return {
    text: [
      `${total} ${total === 1 ? 'record' : 'records'} for ${site}, newest first${offset || more ? `, ${offset + 1} to ${offset + records.length}` : ''}. ${HISTORY_SECTION_TEXT.split('. Kept')[0]}.`,
      table(
        records.map((r) => ({
          day: r.day,
          kind: r.kind,
          url: r.url,
          to: r.to ?? '',
          status: r.status ?? '',
          source: r.source,
          after: r.after ?? '',
        })),
        ['day', 'kind', 'url', 'to', 'status', 'source', 'after'],
        originOf(site),
        200,
      ),
      more
        ? `Next: ${deps.call('report', { site, section: HISTORY_SECTION, offset: offset + records.length })}.`
        : null,
      `Record a page or redirect you ship with ${record}.`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: { site, section: HISTORY_SECTION, total, offset, rows: records },
  }
}
