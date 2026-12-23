import { aiQueriesReport } from '../analyze/ai-queries.js'
import { ctrUnderperformersReportWith } from '../analyze/ctr-underperformers-report.js'
import { highCtrReport } from '../analyze/high-ctr.js'
import {
  automatedSpike,
  withoutAutomated,
} from '../analyze/likely-not-human.js'
import { labelShapes } from '../analyze/query-shape.js'
import { secondPageWith } from '../analyze/second-page-report.js'
import { cannibalReportWith } from '../analyze/site-diagnostics/cannibal-report.js'
import { decayingReportWith } from '../analyze/site-diagnostics/decaying-report.js'
import { quickWinsReportWith } from '../analyze/site-diagnostics/quick-wins-report.js'
import { strikingDistanceWith } from '../analyze/striking-distance-report.js'
import { changeWindow } from '../analyze/traffic-anomaly-analysis.js'
import { trafficAnomalyWith } from '../analyze/traffic-anomaly-report.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import {
  isPlatformProperty,
  notForProfile,
  propertyLabel,
  propertyOf,
} from '../gsc/property.js'
import {
  analyticsBeside,
  organicPages,
  weighByKeyEvents,
} from './analytics-site.js'
import { AUDIT_SECTION, auditPreview, runAuditReport } from './audit.js'
import {
  type BingSource,
  bingFor,
  bingOverview,
  bingOverviewText,
  bingSection,
  bingTotals,
  enginesText,
  NO_BING_HERE,
} from './bing.js'
import { splitsBeside } from './brand-split.js'
import {
  CITED_PAGES_SECTION,
  CITED_PAGES_SECTION_TEXT,
  runCitedPages,
} from './cited-pages.js'
import { brandNames } from './context.js'
import {
  HISTORY_SECTION,
  HISTORY_SECTION_TEXT,
  recordHistory,
  runHistory,
} from './history.js'
import { latestHours } from './hourly.js'
import { imageChecksText, imageSearchReport } from './image-search.js'
import {
  ISSUES_SECTION,
  ISSUES_SECTION_TEXT,
  issuesPreview,
  keptIssues,
  type MarkName,
  runIssues,
} from './issues.js'
import { markIssues } from './issues-mark.js'
import { overviewText, siteOverview } from './overview.js'
import {
  type RedirectLoop,
  redirectLoops,
  redirectLoopText,
  temporaryRedirectNote,
} from './page-facts.js'
import { type Detail, presentReport, preview, table } from './present.js'
import {
  PROGRESS_SECTION,
  PROGRESS_SECTION_TEXT,
  recordWeek,
  runProgress,
} from './progress.js'
import { PRUNE_SECTION, PRUNE_SECTION_TEXT, runPrune } from './prune.js'
import {
  type DateInput,
  dateWindow,
  earlierRange,
  FACTS_ONLY,
  factsOnly,
  googleUpdates,
  listOfUpdates,
  originOf,
  sharedReader,
  UPDATE_PADDING_DAYS,
} from './shared.js'
import { surfacesLine } from './surfaces.js'
import {
  runTeardown,
  TEARDOWN_SECTION,
  TEARDOWN_SECTION_TEXT,
} from './teardown.js'
import {
  type Caller,
  type CommandDeps,
  CommandError,
  type CommandResult,
  type DateRange,
  depsFor,
  type PageFacts,
} from './types.js'
import { runUpdates, UPDATES_SECTION, UPDATES_SECTION_TEXT } from './updates.js'

// The main report: one overview plus sections, each from the same report
// code. Without a section it shows every section's count and top rows; with
// a section it shows that section's rows and checks its top pages live.

export const SECTIONS = {
  overview:
    'Site totals (clicks, impressions, CTR, position) against the previous period, by device, with the top pages and queries and their change, Google Analytics sessions for the same dates from the property whose web stream matches the site, clicks and impressions from image search, video search, the News tab, Discover, Google News and Google Lens and Circle to Search, Google’s own clicks and impressions from AI Overviews and AI Mode with their share of web search impressions, and brand against not brand by the saved brand names and by Google’s own classification, and each market group saved in the business context. Devices and countries whose impressions look automated (many impressions at page-one positions, almost no clicks) are named with the totals without them, and quick-wins, low-ctr, high-ctr and striking-distance leave them out.',
  'quick-wins':
    'Query and page pairs at average positions 4 to 10 with a click-through rate below the site’s own curve for that position.',
  'low-ctr':
    'Query and page pairs at average positions 1 to 4 with a click-through rate below the site’s own curve: titles and snippets to review with the person.',
  'high-ctr':
    'Pages whose page-one searches get at least 1.25 times the clicks the site’s own CTR curve expects at their positions, with their top search: the site’s own examples to learn from before rewriting low-CTR pages.',
  'striking-distance':
    'Queries just outside the top positions, with impressions, for pages that already rank.',
  'second-page':
    'Pages with an average position of 11 to 20 and their queries.',
  'content-decay':
    'Query and page pairs that lost clicks against the previous period.',
  cannibalization:
    'Queries where more than one page of the site gets impressions, with each page’s share.',
  'traffic-drop':
    'Daily clicks and impressions checked for a sudden change that lasted, with the date it started (else the last 7 days against the days before), and Google updates within 3 days of that date. Overlap is timing only, not cause.',
  'ai-queries':
    'Queries with the shape of AI conversations and agent searches (replies such as "yes go on", follow-ups, agent prompts, search operators, a pronoun with nothing named, chat phrasing, ten or more words), with rewordings grouped into one question and its top page, impressions, clicks and position, and follow-up trails: follow-ups that reached one page on one day. A heuristic: Google’s generative AI data has pages but no queries, so it cannot say which of these came from AI Mode.',
  'image-search':
    'Pages that show in Google Images, most image impressions first, with their clicks against the previous period; the top 20 are checked live for alt text, file names, background images and og:image.',
  bing: 'Bing’s top queries from Bing Webmaster Tools with Google’s clicks, impressions and position for the same query beside them, and the same for pages; how many distinct queries each engine shows, and pages one engine shows that the other does not.',
} as const

export type SectionId = keyof typeof SECTIONS
export const SECTION_IDS = Object.keys(SECTIONS) as [SectionId, ...SectionId[]]
// Every section seo report takes by name, with the ones that run on their
// own. The weekly-audit section is added where the audit runs.
export const REPORT_SECTIONS = [
  ...SECTION_IDS,
  ISSUES_SECTION,
  UPDATES_SECTION,
  PROGRESS_SECTION,
  CITED_PAGES_SECTION,
  PRUNE_SECTION,
  HISTORY_SECTION,
  TEARDOWN_SECTION,
] as const

// What each section in REPORT_SECTIONS returns, for the tool description.
export const REPORT_SECTION_TEXTS: Record<
  (typeof REPORT_SECTIONS)[number],
  string
> = {
  ...SECTIONS,
  [ISSUES_SECTION]: ISSUES_SECTION_TEXT,
  [UPDATES_SECTION]: UPDATES_SECTION_TEXT,
  [PROGRESS_SECTION]: PROGRESS_SECTION_TEXT,
  [CITED_PAGES_SECTION]: CITED_PAGES_SECTION_TEXT,
  [PRUNE_SECTION]: PRUNE_SECTION_TEXT,
  [HISTORY_SECTION]: HISTORY_SECTION_TEXT,
  [TEARDOWN_SECTION]: TEARDOWN_SECTION_TEXT,
}

// Sections whose top URLs are checked live. Same-site redirects found there
// are merged into their targets and the section runs again.
const PAGE_CHECKS = new Set<SectionId>([
  'quick-wins',
  'low-ctr',
  'high-ctr',
  'striking-distance',
  'second-page',
  'content-decay',
  'cannibalization',
  'image-search',
])

// Sections that judge a page by its average position or click-through rate
// so its title and snippet can be rewritten. A social profile skips them:
// nobody goes back and edits a post, and a post's position averages only
// the times someone saw it, often in a row of posts. The issues list and
// the teardown are built from them, so a profile skips those too.
const TITLE_SECTIONS = new Set<string>([
  'quick-wins',
  'low-ctr',
  'high-ctr',
  'striking-distance',
  'second-page',
  ISSUES_SECTION,
  TEARDOWN_SECTION,
])

const forPosts = (site: string, call: Caller) =>
  `${propertyLabel(propertyOf(site))} is a social profile, so the report leaves out quick-wins, low-ctr, high-ctr, striking-distance, second-page, issues and teardown: they rank pages by average position and click-through rate so their titles can be rewritten, and nobody goes back and edits a post. A post's average position counts only the times someone saw it, often in a row of posts, so it is not where the post ranks. For what to post next, run ${call('next', { site })}.`

// Page sections whose rows put the pages that convert first, from Google
// Analytics key events for the same dates.
const MONEY = new Set<SectionId>([
  'quick-wins',
  'low-ctr',
  'striking-distance',
  'second-page',
])

const DEFAULT_DAYS: Record<SectionId, number> = {
  overview: 28,
  'quick-wins': 28,
  'low-ctr': 28,
  'high-ctr': 28,
  'striking-distance': 28,
  'second-page': 28,
  'content-decay': 28,
  cannibalization: 28,
  'traffic-drop': 90,
  'ai-queries': 90,
  'image-search': 28,
  bing: 28,
}

// What to run next when it helps. Agents follow these; nothing else.
function nextFor(section: SectionId, call: Caller): string {
  const section_ = (id: SectionId) => `section "${id}"`
  return {
    overview: `Next: ${call('compare')} with a change date, or ${call('page')} for one page that moved.`,
    'quick-wins': `Next: ${call('page')} for one page’s queries and live facts; ${section_('low-ctr')} for the top positions.`,
    'low-ctr': `Next: ${section_('high-ctr')} for the site's pages that beat the curve, to learn from first; ${call('page')} for one page; ${call('research')} serp to see who else ranks.`,
    'high-ctr': `Next: ${call('page')} on the top pages to read their titles, descriptions and the related questions they answer; ${section_('low-ctr')} for the pages to apply that to.`,
    'striking-distance': `Next: ${section_('second-page')} to see the same pages by page; ${call('research')} keyword_metrics for search volume.`,
    'second-page': `Next: ${call('page')} for one page’s queries and live facts.`,
    'content-decay': `Next: ${call('index')} for pages that lost most of their clicks; ${call('page')} to see which queries moved.`,
    cannibalization: `Next: ${call('page')} on each competing URL to see Google’s chosen canonical.`,
    'traffic-drop': `Next: ${call('compare')} with the date the drop started, for the pages and queries that moved; ${call('index')} for pages that lost almost all their clicks and their index status.`,
    'ai-queries': `Next: ${call('page')} for a page that gets many of these questions, to see whether it answers them; ${call('research')} ai_answers with the site as target checks whether AI answers cite it for the top 10 askable questions here (about $0.07 of DataForSEO credit), so show the person those questions and ask first.`,
    'image-search': `Next: ${call('data', { search_type: 'image', dimensions: 'query', page: '<url>' })} for the image searches one page shows for, to write its alt text from.`,
    bing: `Next: ${call('data', { source: 'bing' })} for every Bing row; ${call('page')} for one page.`,
  }[section]
}

// The brand names the person confirmed in the site's business context.
async function brandOf(deps: CommandDeps, site: string): Promise<string[]> {
  const context = deps.context ? await deps.context.read(site) : null
  return context ? brandNames(context.text) : []
}

function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined
  return () => {
    made ??= make()
    return made
  }
}

// Google and Bing totals for the overview's dates. A Bing failure is named
// and never stops the report.
async function enginesLine(
  overview: Record<string, unknown>,
  bing: () => Promise<BingSource>,
): Promise<string> {
  const summary = overview.summary as {
    clicks: number
    previousClicks: number
    impressions: number
  }
  try {
    return enginesText(
      summary,
      await bingTotals(
        await bing(),
        overview.range as DateRange,
        overview.comparisonRange as DateRange,
      ),
    )
  } catch (error) {
    return `Bing: could not be read. ${error instanceof Error ? error.message : String(error)}`
  }
}

// When Bing sends more clicks than Google for the same dates, Bing's own
// overview follows, so a site that lives on Bing gets the same picture.
async function bingLead(
  overview: Record<string, unknown>,
  bing: () => Promise<BingSource>,
  origin: string,
  rowsPerList: number,
): Promise<{ text: string; data: Record<string, unknown> } | null> {
  const range = overview.range as DateRange
  const before = overview.comparisonRange as DateRange
  const google = (overview.summary as { clicks: number }).clicks
  try {
    const source = await bing()
    if (!source.call) return null
    const totals = await bingTotals(source, range, before)
    if ('missing' in totals || totals.current.clicks <= google) return null
    const report = await bingOverview(source, range, before)
    return {
      text: `## Bing\n${bingOverviewText(report, `Bing sends more clicks than Google here, so here is Bing's overview of ${totals.site}`, origin, rowsPerList)}`,
      data: report,
    }
  } catch {
    return null
  }
}

// Sections whose query rows get a shape label (question, comparison or an AI
// query kind) and a line counting them, so agents see which opportunities
// are questions or comparisons without filtering for them.
const SHAPED = new Set<SectionId>([
  'quick-wins',
  'low-ctr',
  'high-ctr',
  'striking-distance',
  'second-page',
  'ai-queries',
])

// One way to run each section: minimums and the comparison period are
// automatic and shown in the output. Brand terms are the brand names in the
// site's business context, or else a guess from the domain and its queries.
async function build(
  read: SearchAnalyticsQuery,
  site: string,
  section: SectionId,
  range: DateRange,
  now: () => Date,
  bing: () => Promise<BingSource>,
  brand: string[],
): Promise<Record<string, unknown>> {
  const dependencies = { searchAnalytics: read, now }
  const brandTerms = brand.length ? brand : undefined
  const common = { site, limit: 100, includeBrand: false, brandTerms, ...range }
  const ctr = (make: (deps: typeof dependencies) => Promise<object>) =>
    withoutAutomated(dependencies, site, range, earlierRange(range), make)
  const run = {
    overview: () => siteOverview(read, site, range, earlierRange(range)),
    'quick-wins': () =>
      ctr((deps) =>
        quickWinsReportWith({ ...common, verifyContent: false }, deps),
      ),
    'low-ctr': () => ctr((deps) => ctrUnderperformersReportWith(common, deps)),
    'high-ctr': () =>
      ctr((deps) => highCtrReport(common, deps.searchAnalytics)),
    'striking-distance': () =>
      ctr((deps) =>
        strikingDistanceWith({ ...common, verifyContent: false }, deps),
      ),
    'second-page': () =>
      secondPageWith({ ...common, verifyContent: false }, dependencies),
    'content-decay': () =>
      decayingReportWith(
        { ...common, comparison: 'previous-period' },
        dependencies,
      ),
    cannibalization: async () => {
      const result = (await cannibalReportWith(
        common,
        dependencies,
      )) as unknown as Record<string, unknown>
      // The competing URLs and the page with the most clicks, in each row.
      const items =
        (result.items as Record<string, unknown>[] | undefined) ?? []
      return {
        ...result,
        items: items.map((item) => {
          const pages =
            (item.pages as { url: string; impressionShare: number }[]) ?? []
          return {
            ...item,
            urls: pages
              .map(
                (page) =>
                  `${page.url} (${Math.round(page.impressionShare * 100)}%)`,
              )
              .join(' ; '),
            topPage: item.suggestedOwnerUrl,
          }
        }),
      }
    },
    'traffic-drop': async () => {
      const result = await trafficAnomalyWith(
        { site, ...range, recentDays: 7 },
        dependencies,
      )
      const spike = await automatedSpike(read, site, result.anomalies)
      // A step change is checked at its own date, so an update that starts
      // weeks later is not reported as overlapping it. An impressions spike
      // that looks automated is not checked against updates.
      const window = changeWindow(
        result.anomalies.filter((anomaly) => anomaly !== spike?.anomaly),
      )
      return {
        ...result,
        ...(spike ? { finding: spike.text, likelyNotHuman: spike.found } : {}),
        updateWindow: window && { ...window, paddingDays: UPDATE_PADDING_DAYS },
        googleUpdates: await googleUpdates(window),
      }
    },
    'ai-queries': () => aiQueriesReport({ site, brandTerms, ...range }, read),
    'image-search': () => imageSearchReport(site, range, read),
    bing: async () => bingSection(await bing(), read, site, range),
  }[section]
  const report = factsOnly(await run()) as Record<string, unknown>
  if (SHAPED.has(section)) labelShapes(report, section !== 'ai-queries')
  return report
}

function brandNote(report: Record<string, unknown>): string | null {
  const brand = report.brand as
    | { terms?: string[]; excluded?: { term: string }[] }
    | undefined
  if (!brand?.terms) return null
  return `Brand terms left out: ${brand.terms.join(', ') || 'none'}${
    brand.excluded?.length
      ? `. Not treated as brand: ${brand.excluded.map((item) => item.term).join(', ')}`
      : ''
  }.`
}

// URLs in a report's main rows, in order, at most 20.
export function reportUrls(rows: unknown[], origin: string): string[] {
  const found: string[] = []
  const visit = (value: unknown, key = '') => {
    if (found.length >= 20) return
    if (typeof value === 'string') {
      if (/^(url|page|finalUrl|targetUrl)$/i.test(key)) {
        const url = value.startsWith('/') ? `${origin}${value}` : value
        if (/^https?:\/\//.test(url) && !found.includes(url)) found.push(url)
      }
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key)
    } else if (value && typeof value === 'object') {
      for (const [child, item] of Object.entries(value)) visit(item, child)
    }
  }
  for (const row of rows) visit(row)
  return found
}

export function pageFactsTable(
  checked: PageFacts[],
  origin: string | null,
): string {
  // An empty tag reads "(empty)"; a missing one stays blank.
  const shown = checked.map((page) => {
    const row: Record<string, unknown> = { ...page }
    for (const key of ['title', 'description', 'h1'] as const) {
      if (page[key] === '') row[key] = '(empty)'
    }
    return row
  })
  const rows = table(
    shown,
    [
      'url',
      'status',
      'redirects_to',
      'title',
      'description',
      'h1',
      'canonical',
      'robots',
      ...(checked.some((page) => page.error) ? ['error'] : []),
    ],
    origin,
    320,
  )
  const note = temporaryRedirectNote(checked)
  return note ? `${rows}\n${note}` : rows
}

export type ReportInput = DateInput & {
  site: string
  section?: (typeof REPORT_SECTIONS)[number] | typeof AUDIT_SECTION
  detail?: Detail
  offset?: number
  // Marks these issue ids, or this suggestion, instead of running a report.
  mark?: MarkName
  issues?: string[]
  suggestion?: string
  note?: string
  // With mark fixed or started, published or redirects: the day the change
  // went live.
  liveOn?: string
  // Pages published and "<old URL> -> <new URL>" redirects to record
  // instead of running a report.
  published?: string[]
  redirects?: string[]
  // The issues list the agent saved, where the server keeps none.
  saved?: string
}

const PAGE_SIZE = 50

async function allSections(
  input: ReportInput,
  deps: CommandDeps,
): Promise<CommandResult> {
  const now = deps.now ?? (() => new Date())
  const read = sharedReader(deps.searchAnalytics)
  const origin = originOf(input.site)
  const bing = once(() => bingFor(deps, input.site))
  const confirmed = await brandOf(deps, input.site)
  const profile = isPlatformProperty(input.site)
  // A surface without Bing leaves the bing section out.
  const ids = SECTION_IDS.filter(
    (id) =>
      (id !== 'bing' || deps.bing) && !(profile && TITLE_SECTIONS.has(id)),
  )
  const range = dateWindow(input, DEFAULT_DAYS.overview)
  const analytics = analyticsBeside(
    deps.analytics,
    input.site,
    range,
    earlierRange(range),
  )
  // Every money section uses the same default dates.
  const landing = organicPages(
    deps.analytics,
    input.site,
    dateWindow(input, DEFAULT_DAYS['quick-wins']),
  )
  // This week's progress point, saved beside the report.
  const week = recordWeek(input.site, deps)
  const runs = await Promise.all(
    ids.map((id) =>
      build(
        read,
        input.site,
        id,
        dateWindow(input, DEFAULT_DAYS[id]),
        now,
        bing,
        confirmed,
      ).catch((error: unknown) =>
        error instanceof Error ? error : new Error(String(error)),
      ),
    ),
  )
  const [overview, ...rest] = runs
  if (!overview || overview instanceof Error) {
    throw overview ?? new Error('The overview did not run.')
  }
  const [ga, engines, surfaces, splits] = await Promise.all([
    analytics,
    deps.bing ? enginesLine(overview, bing) : NO_BING_HERE,
    surfacesLine(read, input.site, overview, deps.call),
    splitsBeside(
      deps.context,
      read,
      input.site,
      overview.range as DateRange,
      overview.comparisonRange as DateRange,
      confirmed,
      deps.call,
      landing,
      () => organicPages(deps.analytics, input.site, range, 'ai'),
    ),
  ])
  const parts = [overviewText(overview, `Report on ${input.site}`, origin, 5)]
  // A site that lives on Bing's results hears that before Google's numbers.
  if (ga?.lead) parts.unshift(ga.lead)
  parts.push(engines, surfaces.text)
  Object.assign(overview, splits.data)
  if (splits.text) parts.push(splits.text)
  const bingFirst = deps.bing ? await bingLead(overview, bing, origin, 5) : null
  if (bingFirst) parts.push(bingFirst.text)
  if (ga) parts.push(ga.text)
  const audit = deps.audit
    ? auditPreview(await deps.audit.snapshot(input.site))
    : null
  const brand = rest.find(
    (run): run is Record<string, unknown> =>
      !(run instanceof Error) && brandNote(run) !== null,
  )
  if (brand) parts.push(brandNote(brand) as string)
  const sections: Record<string, unknown> = {}
  const pages = await landing
  if (pages && typeof pages !== 'string') {
    parts.push(
      `Page sections (${[...MONEY].join(', ')}) put pages with Google Analytics key events from Organic Search first.`,
    )
  }
  ids.slice(1).forEach((id, index) => {
    const run = rest[index]
    if (pages && MONEY.has(id) && run && !(run instanceof Error)) {
      weighByKeyEvents(run, pages)
    }
    if (!run || run instanceof Error) {
      const message = run?.message ?? 'did not run'
      parts.push(`## ${id}\nNot available: ${message}`)
      sections[id] = { error: message }
      return
    }
    const shown = preview(run, origin, 3)
    sections[id] = { total: shown.total }
    parts.push(
      [
        `## ${id}: ${shown.total} ${shown.total === 1 ? 'row' : 'rows'}`,
        SECTIONS[id],
        typeof run.queryShapes === 'string' ? run.queryShapes : null,
        typeof run.finding === 'string' ? run.finding : null,
        shown.text,
        id === 'traffic-drop'
          ? listOfUpdates(run.googleUpdates, run.updateWindow)
          : null,
      ]
        .filter(Boolean)
        .join('\n'),
    )
  })
  if (deps.audit) {
    parts.push(
      `## ${AUDIT_SECTION}\n${audit ?? 'This site is not in the weekly site audit.'}`,
    )
    sections[AUDIT_SECTION] = { line: audit }
  }
  if (profile) {
    parts.push(forPosts(input.site, deps.call))
  } else {
    // null: this surface keeps no list for the site.
    const kept = await keptIssues(deps, input.site)
    parts.push(
      `## ${ISSUES_SECTION}\n${issuesPreview(kept, deps.call, input.site)}`,
    )
    sections[ISSUES_SECTION] = { total: kept?.length ?? null, stored: !!kept }
  }
  const saved = await week
  if (deps.siteProgress) {
    parts.push(
      `## ${PROGRESS_SECTION}\n${saved ?? `Progress since the baseline, measured as the business context says: ${deps.call('report', { site: input.site, section: PROGRESS_SECTION })}.`}`,
    )
  }
  const names = [
    ...ids,
    ...(deps.audit ? [AUDIT_SECTION] : []),
    ...(profile ? [] : [ISSUES_SECTION]),
    UPDATES_SECTION,
    ...(profile ? [] : [PRUNE_SECTION]),
    ...(deps.history ? [HISTORY_SECTION] : []),
    ...(deps.siteProgress ? [PROGRESS_SECTION, CITED_PAGES_SECTION] : []),
  ]
  parts.push(
    `More: ${deps.call('report', { site: input.site, section: '<section>' })} for its rows (${names.join(', ')}). Page sections also check their top 20 URLs live and merge same-site redirects.`,
  )
  return {
    text: `${parts.join('\n\n')}\n\n${FACTS_ONLY}`,
    data: {
      site: input.site,
      overview: { ...overview, surfaces: surfaces.data },
      ...(ga ? { analytics: ga.data } : {}),
      ...(bingFirst ? { bingOverview: bingFirst.data } : {}),
      sections,
    },
  }
}

async function oneSection(
  input: ReportInput & { section: SectionId },
  deps: CommandDeps,
): Promise<CommandResult> {
  const now = deps.now ?? (() => new Date())
  const { site, section } = input
  const detail = input.detail ?? 'summary'
  const range = dateWindow(input, DEFAULT_DAYS[section])
  const origin = originOf(site)
  const bing = once(() => bingFor(deps, site))
  const ga = MONEY.has(section)
    ? organicPages(deps.analytics, site, range)
    : null
  const confirmed = await brandOf(deps, site)
  const read = sharedReader(deps.searchAnalytics)
  let report = await build(read, site, section, range, now, bing, confirmed)
  let money = ''
  const weigh = async () => {
    const found = await ga
    if (found) money = weighByKeyEvents(report, found)
  }
  await weigh()
  const next = nextFor(section, deps.call)
  if (section === 'overview') {
    const [surfaces, splits, ga, bingFirst] = await Promise.all([
      surfacesLine(read, site, report, deps.call),
      splitsBeside(
        deps.context,
        read,
        site,
        report.range as DateRange,
        report.comparisonRange as DateRange,
        confirmed,
        deps.call,
        null,
        () => organicPages(deps.analytics, site, range, 'ai'),
      ),
      analyticsBeside(deps.analytics, site, range, earlierRange(range)),
      deps.bing ? bingLead(report, bing, origin, 10) : null,
    ])
    report.surfaces = surfaces.data
    Object.assign(report, splits.data)
    if (ga) report.analytics = ga.data
    if (bingFirst) report.bingOverview = bingFirst.data
    if (detail !== 'full') {
      return {
        text: [
          ga?.lead,
          overviewText(report, `overview of ${site}`, origin, 10),
          deps.bing ? await enginesLine(report, bing) : NO_BING_HERE,
          surfaces.text,
          splits.text,
          bingFirst?.text,
          ga?.text,
          `More: ${deps.call('report', { site, section, detail: 'full' })} for every row.`,
          next,
          FACTS_ONLY,
        ]
          .filter(Boolean)
          .join('\n\n'),
        data: report,
      }
    }
  }
  // Final data stops days back, so a drop from today or yesterday shows only
  // in the hours. A failed read never stops the report.
  let hours = ''
  if (section === 'traffic-drop' && !input.endDate) {
    try {
      const latest = await latestHours(read, site, range.endDate, now())
      report.latestHours = latest.data
      hours = `${latest.text} ${deps.call('data', { site, dimensions: 'hour' })} gives every hour, and dimensions hour,page with sort clicks_loss the pages behind a fall.`
    } catch (error) {
      hours = `Latest hours: could not be read. ${error instanceof Error ? error.message : String(error)}`
    }
  }
  let checked: PageFacts[] = []
  let loops: RedirectLoop[] = []
  const merged: string[] = []
  const checkPages = deps.checkPages
  if (PAGE_CHECKS.has(section) && checkPages) {
    const list = Object.values(report).find(
      (value) => Array.isArray(value) && value.length > 0,
    ) as unknown[] | undefined
    checked = await checkPages(
      reportUrls((report.items as unknown[] | undefined) ?? list ?? [], origin),
      { images: section === 'image-search' },
    )
    loops = await redirectLoops(checked, checkPages)
    const redirects = new Map<string, string>()
    for (const page of checked) {
      if (!page.redirects_to) continue
      if (new URL(page.redirects_to).host !== new URL(page.url).host) continue
      // A loop is a fault to fix, not one page under two URLs.
      if (loops.some((loop) => loop.url === page.url)) continue
      redirects.set(page.url, page.redirects_to.replace(/#.*$/, ''))
      merged.push(`${page.url} → ${page.redirects_to}`)
    }
    if (redirects.size) {
      report = await build(
        sharedReader(deps.searchAnalytics, redirects),
        site,
        section,
        range,
        now,
        bing,
        confirmed,
      )
      await weigh()
    }
    report.pageChecks = checked
    if (loops.length) report.redirectLoops = loops
  }
  const notes: string[] = money ? [money] : []
  if (hours) notes.push(hours)
  if (PAGE_CHECKS.has(section) && !checkPages) {
    notes.push(notForProfile(propertyOf(site), 'live page checks'))
  }
  if (typeof report.queryShapes === 'string') notes.push(report.queryShapes)
  if (typeof report.finding === 'string') notes.push(report.finding)
  const brand = brandNote(report)
  if (brand) notes.push(brand)
  const updates = listOfUpdates(report.googleUpdates, report.updateWindow)
  if (updates) notes.push(updates)
  if (checked.length) {
    notes.push(
      section === 'image-search'
        ? imageChecksText(checked, origin)
        : `Live page checks (${checked.length} URLs, fetched now, no redirects followed):\n${pageFactsTable(checked, origin)}`,
    )
  }
  if (merged.length) {
    notes.push(
      `Redirect sources merged into their targets, so each pair counts as one page here: ${merged.join('; ')}.`,
    )
  }
  const before = earlierRange(range)
  const shown = presentReport({
    report,
    headline: [
      `${section} on ${site}.`,
      redirectLoopText(loops, origin),
      typeof report.verdict === 'string' ? report.verdict : '',
    ]
      .filter(Boolean)
      .join(' '),
    label: section,
    range:
      section === 'content-decay'
        ? `${range.startDate} to ${range.endDate} against ${before.startDate} to ${before.endDate}`
        : `${range.startDate} to ${range.endDate}`,
    notes,
    origin,
    detail,
    offset: input.offset ?? 0,
    limit: PAGE_SIZE,
    more: (level, offset) =>
      deps.call('report', { site, section, detail: level, offset }),
  })
  const facts =
    section === 'bing'
      ? FACTS_ONLY.replace('Search Console', 'Search Console and Bing')
      : FACTS_ONLY
  return {
    text: `${shown.text}\n\n${next}\n\n${facts}`,
    data: shown.data,
  }
}

// The site must already be a Search Console property name, such as
// sc-domain:example.com.
export function runReport(
  input: ReportInput,
  allDeps: CommandDeps,
): Promise<CommandResult> {
  const deps = depsFor(input.site, allDeps)
  if (input.published?.length || input.redirects?.length) {
    if (input.mark || input.issues?.length || input.suggestion) {
      throw new CommandError(
        'INVALID_INPUT',
        'published and redirects go without mark: record them in one call and mark issues in another. Nothing was recorded.',
      )
    }
    return recordHistory(
      {
        site: input.site,
        published: input.published,
        redirects: input.redirects,
        liveOn: input.liveOn,
      },
      deps,
    )
  }
  if (input.mark || input.issues?.length || input.suggestion) {
    if (!input.mark || !(input.issues?.length || input.suggestion)) {
      throw new CommandError(
        'INVALID_INPUT',
        `mark goes with issues or suggestion: ${deps.call('report', { site: input.site, mark: 'fixed', issues: '<id>,<id>' })}, or ${deps.call('report', { site: input.site, mark: 'dismissed', suggestion: '<search or URL>', note: '<reason>' })}.`,
      )
    }
    if (input.section && input.section !== ISSUES_SECTION) {
      throw new CommandError(
        'INVALID_INPUT',
        'mark takes no section other than issues.',
      )
    }
    return markIssues(
      {
        site: input.site,
        mark: input.mark,
        ids: input.issues,
        suggestion: input.suggestion,
        note: input.note,
        liveOn: input.liveOn,
        saved: input.saved,
      },
      deps,
    )
  }
  if (
    input.section &&
    TITLE_SECTIONS.has(input.section) &&
    isPlatformProperty(input.site)
  ) {
    return Promise.resolve({
      text: forPosts(input.site, deps.call),
      data: { site: input.site, section: input.section, rows: null },
    })
  }
  if (input.section === ISSUES_SECTION) {
    const now = deps.now ?? (() => new Date())
    const read = sharedReader(deps.searchAnalytics)
    const bing = once(() => bingFor(deps, input.site))
    const confirmed = brandOf(deps, input.site)
    return runIssues(input, deps, async (section, range) =>
      build(read, input.site, section, range, now, bing, await confirmed),
    )
  }
  if (input.section === UPDATES_SECTION) {
    return runUpdates(input, deps)
  }
  if (input.section === TEARDOWN_SECTION) {
    const now = deps.now ?? (() => new Date())
    const read = sharedReader(deps.searchAnalytics)
    const bing = once(() => bingFor(deps, input.site))
    const confirmed = brandOf(deps, input.site)
    return runTeardown(input, deps, async (range) =>
      build(
        read,
        input.site,
        'striking-distance',
        range,
        now,
        bing,
        await confirmed,
      ),
    )
  }
  if (input.section === PROGRESS_SECTION) return runProgress(input, deps)
  if (input.section === HISTORY_SECTION) return runHistory(input, deps)
  if (input.section === CITED_PAGES_SECTION) return runCitedPages(input, deps)
  if (input.section === PRUNE_SECTION) return runPrune(input, deps)
  if (input.section === AUDIT_SECTION) {
    const audit = deps.audit
    if (!audit) {
      throw new CommandError(
        'INVALID_INPUT',
        `The ${AUDIT_SECTION} section is not available here.`,
      )
    }
    return audit
      .snapshot(input.site)
      .then((snapshot) => runAuditReport(input, snapshot, deps.call))
  }
  return input.section
    ? oneSection({ ...input, section: input.section }, deps)
    : allSections(input, deps)
}

// The report for a site that has no Search Console property but is in the
// connected Bing account: Bing's overview, with Google Analytics beside it.
export async function runBingReport(
  input: DateInput & { site: string },
  deps: CommandDeps,
): Promise<CommandResult> {
  const range = dateWindow(input, DEFAULT_DAYS.overview)
  const before = earlierRange(range)
  const source = await bingFor(deps, input.site)
  if (!source.call) throw new CommandError('NOT_CONNECTED', source.missing)
  const [report, ga] = await Promise.all([
    bingOverview(source, range, before),
    analyticsBeside(deps.analytics, source.site, range, before),
  ])
  if (ga) report.analytics = ga.data
  return {
    text: [
      bingOverviewText(
        report,
        `Bing report on ${source.site}. No Search Console property covers this site, so this report uses Bing`,
        originOf(source.site),
        10,
      ),
      ga?.text,
      `More: ${deps.call('data', { source: 'bing', site: input.site, dimensions: 'page' })} for every Bing page, or the same with query.`,
      FACTS_ONLY.replace('Search Console', 'Bing Webmaster Tools'),
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: report,
  }
}
