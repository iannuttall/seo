import { COMPARISON } from '../analyze/query-shape.js'
import { registrableDomain } from '../brand.js'
import { propertyOf } from '../gsc/property.js'
import {
  AI_ANSWER_MAX_QUESTIONS,
  AI_ANSWER_QUESTION_USAGE_USD,
  AI_ANSWER_QUESTION_USD,
} from './ai-answers.js'
import { AI_QUESTION_MIN, aiQuestionsGuide } from './ai-questions.js'
import {
  type OrganicPages,
  organicPages,
  weighByKeyEvents,
} from './analytics-site.js'
import { autopilotAsk, autopilotGuide, autopilotState } from './autopilot.js'
import { CITED_PAGES_SECTION } from './cited-pages.js'
import { CONTENT_TYPES_SECTION } from './content-types.js'
import {
  BUYING_SEARCHES,
  BUYING_WORDS,
  buyingRegex,
  CONTEXT_DAYS,
  type ConversionPath,
  contextGuide,
  contextHistory,
  contextIsStale,
  contextReviewOn,
  contextText,
  conversionPaths,
  headingLines,
  missingHeadings,
  onConversionPage,
  type SiteContext,
  saveContext,
  subjectUrl,
  WHY_CHOOSE,
  withAiQuestions,
} from './context.js'
import {
  DISMISS_TEXT,
  ISSUES_SECTION,
  type IssuesFile,
  isDecided,
  issuesSaveText,
  keptIssues,
  nextCheck,
  parseSaved,
  type StoredIssue,
  SUGGESTION_KIND,
  searchConsoleDate,
} from './issues.js'
import { OUTLINE_TOP } from './page-outline.js'
import { profileNext } from './profile-next.js'
import { contextDefinition, PROGRESS_SECTION, recordWeek } from './progress.js'
import {
  type CompetitorGaps,
  competitorGaps,
  competitorGapsText,
  type FanOuts,
  fanOutKey,
  fanOuts,
  recurs,
} from './progress-track.js'
import { PRUNE_PREFIX, pruneSection, pruneState } from './prune.js'
import { runReport } from './report.js'
import { OUTREACH_GUIDE } from './research-link-targets.js'
import { dateWindow, originOf, sharedReader } from './shared.js'
import {
  type Caller,
  type CommandDeps,
  CommandError,
  type CommandResult,
  type DateRange,
  depsFor,
} from './types.js'
import { UPDATES_SECTION } from './updates.js'
import { usageNextSteps } from './usage.js'

// seo next: where a site is in the SEO loop and the one step that is due.
// The loop is know the business, unblock pages, improve the pages that
// rank, then find new pages; each step is due only when the one before has
// nothing left. New pages and earning links also come once a month beside
// improve, so money pages and mentions don't wait for an empty list. It
// reads the business context, the issues list and the Google Analytics key
// events from Organic Search by landing page, runs the issues checks when
// the list is more than a day old, and returns the due step's instructions
// and its first jobs: pages with key events first, then conversion pages.

export const NEXT_STEPS = [
  'context',
  'unblock',
  'improve',
  'new-pages',
] as const
export type NextStep = (typeof NEXT_STEPS)[number]

export const NEXT_TEXT =
  'Where the site is in the SEO loop and the one step that is due, with its instructions, its first jobs (pages with Google Analytics key events from Organic Search first, then the conversion pages in the business context, then comparison searches such as vs and alternatives) and the call that marks each done. The steps: write the business context (when there is none, or it is more than 90 days old), unblock pages (crawl and Google index problems), improve the pages that rank (quick wins, low click-through rates, striking distance; jobs on a page changed in the last 28 days come last, with the day it changed), then find new pages for buying searches and earn links, which also come once a month beside improving the pages that rank, ordered by the goals in the business context. It runs the issues checks when the list is more than a day old. For a social profile in Search Console (X, YouTube, Instagram or TikTok) it returns the profile loop instead: the posts Google shows in AI Overviews and AI Mode with their AI share and searches, posts with web demand and little AI reach, searches to post about next, AI reach that moved, and which kind of post AI shows.'

// Jobs shown for the due step.
const JOBS_SHOWN = 5
// Started jobs shown, oldest first.
const STARTED_SHOWN = 10
// Dismissed and superseded ones shown, newest first.
const DECIDED_SHOWN = 20
// The issues list is checked again when its last check is older than this.
const FRESH_MS = 86_400_000
// Days of Google Analytics key events that order the jobs, the same days the
// report's page sections use.
const KEY_EVENT_DAYS = 28

const SEARCH_KINDS = [
  'low-ctr',
  'quick-wins',
  'striking-distance',
  'content-decay',
]

export type NextInput = {
  site: string
  // The business context to save first, as Markdown.
  context?: string
  // With context: the person agreed to a save that loses part of the
  // saved context (contextLosses).
  confirm?: boolean
  // Reads instead: true for the saved context and its kept versions, or a
  // version's id for its full text.
  history?: true | number
  // Puts a kept version back, keeping the one it replaces.
  restore?: number
  // AI questions the person approved, saved under "## AI questions" after
  // the ones already there.
  questions?: string[]
  // An issues list saved in the person's project, carried over once.
  saved?: string
  // Return the autopilot setup steps instead of the due step.
  autopilot?: boolean
  // A research key of the person's own is set on this surface, so research
  // does not use the account's paid usage.
  researchKey?: boolean
}

type Job = {
  id: string
  kind: string
  subject: string
  evidence: string
  conversion_page: boolean
  // The job's search is someone comparing options, such as
  // "<brand> vs <competitor>", "<competitor> alternatives" or "best <x>".
  comparison: boolean
  // Google Analytics key events from Organic Search on the job's page in the
  // last KEY_EVENT_DAYS; null when Google Analytics cannot say.
  key_events: number | null
  // Improve jobs only: the page's change in the last SETTLE_DAYS, or null.
  page_changed?: PageChange | null
}

// Days a changed page's search results take to show its first result, the
// same 28 days the issues list measures a fix over. Only a recommendation:
// seo next still lists jobs on a recently changed page.
const SETTLE_DAYS = 28

type PageChange = {
  // The Search Console day the change went live, or its pull request opened.
  on: string
  live: boolean
  // SETTLE_DAYS after on.
  results_on: string
}

export async function runNext(
  input: NextInput,
  allDeps: CommandDeps,
): Promise<CommandResult> {
  const deps = depsFor(input.site, allDeps)
  const { site, saved } = input
  const call = deps.call
  const now = (deps.now ?? (() => new Date()))()
  if (input.history !== undefined) {
    return contextHistory(site, input.history, deps)
  }
  let savedNote: string | null = null
  if (input.restore !== undefined || input.context !== undefined) {
    savedNote = await saveContext(site, input, deps, now)
  }
  if (input.questions?.length) {
    const before = deps.context ? await deps.context.read(site) : null
    if (!deps.context || !before) {
      throw new CommandError(
        'INVALID_INPUT',
        `${site} has no business context to add AI questions to. Save the context first. Nothing was saved.`,
      )
    }
    const merged = withAiQuestions(before.text, input.questions)
    // Only the questions changed, so the context keeps its review date.
    await deps.context.write(site, {
      text: contextText(merged.text),
      updated_at: before.updated_at,
    })
    const total = merged.kept + merged.added
    savedNote = [
      savedNote,
      `Saved ${total} AI questions under "## AI questions" in the business context for ${site}: ${merged.kept ? `the ${merged.kept} already there first, then ` : ''}${merged.added} new${merged.repeated ? `, leaving out ${merged.repeated} already in the set` : ''}. Every AI answers check asks these from now on.`,
    ]
      .filter(Boolean)
      .join(' ')
  }
  const context = deps.context ? await deps.context.read(site) : null
  // A social profile has posts, not pages: its own loop, from Search
  // Console only, with or without a business context.
  const property = propertyOf(site)
  if (property.kind === 'platform') {
    return profileNext(
      property,
      context,
      sharedReader(deps.searchAnalytics),
      call,
      savedNote,
    )
  }
  if (!context || contextIsStale(context, now)) {
    return contextStep(site, context, call, savedNote)
  }
  const autopilot = autopilotState(context.text)
  if (input.autopilot) {
    return {
      text: [
        savedNote,
        autopilotGuide(site, call),
        `## Business context (saved ${context.updated_at.slice(0, 10)})\n${context.text}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      data: { site, autopilot },
    }
  }

  const range = dateWindow({}, KEY_EVENT_DAYS)
  const [list, ga, week, usage, runs] = await Promise.all([
    issuesList(site, saved, deps, now),
    organicPages(deps.analytics, site, range),
    recordWeek(site, deps),
    // Research runs on the account's paid usage only without a key of the
    // person's own.
    deps.usage && !input.researchKey
      ? deps.usage().catch(() => null)
      : Promise.resolve(null),
    // The tracked searches' and AI questions' checks, for the competitor
    // gaps and ChatGPT's searches.
    deps.siteProgress?.runs(site).catch(() => []) ?? Promise.resolve([]),
  ])
  const decided = list.issues.filter(isDecided)
  const gaps = withoutDecided(competitorGaps(runs), decided)
  const included = Boolean(usage && !usage.ownKey)
  // Nothing paid is left, so steps that need research wait.
  const waits = included && usage?.empty ? usage : null
  const pages = conversionPaths(context.text)
  const tracking = trackingNote(site, context, call, !waits)
  // A search on a page decided under one search check stays decided when
  // another check finds it, such as a dismissed quick win that drops to
  // striking distance.
  const decidedSearches = new Set(
    decided
      .filter((issue) => SEARCH_KINDS.includes(issue.kind))
      .map((issue) => issue.subject),
  )
  const open = list.issues.filter(
    (issue) =>
      issue.mark === 'open' &&
      !(
        SEARCH_KINDS.includes(issue.kind) && decidedSearches.has(issue.subject)
      ),
  )
  const active = open.filter((issue) => issue.seen !== 'not-found')
  const gone = open.filter((issue) => issue.seen === 'not-found')
  const unblock = jobs(
    active.filter(
      (issue) =>
        !SEARCH_KINDS.includes(issue.kind) && issue.kind !== SUGGESTION_KIND,
    ),
    pages,
    ga,
    (kind) => (kind === 'index-drop' ? 0 : 1),
  )
  const changes = recentChanges(list.issues, now)
  // Jobs on a recently changed page keep their order after the others.
  const improve = jobs(
    active.filter((issue) => SEARCH_KINDS.includes(issue.kind)),
    pages,
    ga,
    (kind) => SEARCH_KINDS.indexOf(kind),
  )
    .map((job) => ({
      ...job,
      page_changed: changes.get(subjectUrl(job.subject) ?? '') ?? null,
    }))
    .sort(
      (a, b) =>
        Number(Boolean(a.page_changed)) - Number(Boolean(b.page_changed)),
    )
  const settling = improve.filter((job) => job.page_changed).length
  const step: NextStep = unblock.length
    ? 'unblock'
    : improve.length
      ? 'improve'
      : 'new-pages'
  const fresh = step === 'new-pages' && (await newSite(site, deps, range))
  const shown = (step === 'unblock' ? unblock : improve).slice(0, JOBS_SHOWN)
  const started = list.issues.filter((issue) => issue.mark === 'started')
  const toBuild = headingLines(context.text, 'pages to build')
  const drafted = toBuild.filter((line) => /https?:\/\//.test(line))
  // A pruned page is gone or redirected, so it has nothing to measure.
  const fixed = list.issues.filter(
    (issue) =>
      issue.mark === 'fixed' && !issue.subject.startsWith(PRUNE_PREFIX),
  )
  const measured = fixed.filter((issue) => issue.measures?.length)
  // Each fix's latest 28 or 56 day result, added up; 7-day checks are only
  // early warnings.
  const results = measured.flatMap((issue) => {
    const latest = (issue.measures ?? [])
      .filter((m) => m.days !== 7)
      .sort((a, b) => b.days - a.days)[0]
    return latest ? [latest] : []
  })
  const clicksBefore = results.reduce((sum, m) => sum + m.before.clicks, 0)
  const clicksAfter = results.reduce((sum, m) => sum + m.after.clicks, 0)
  const checked = lastCheck(list.issues)
  const due = (id: NextStep) => (id === step ? ' (due now)' : '')
  const links = internalLinks(list.issues, now)
  const prune = pruneState(list.issues, now)
  const facts = brandFacts(list.issues, now)
  const grow = nextCheck(list.issues, GROW_PREFIX, GROW_DAYS, now)
  // New pages and earn links beside improve, once a month, when research
  // can run.
  const growing = step === 'improve' && grow.due && !waits
  const growState =
    step === 'unblock'
      ? 'after the step above'
      : growing
        ? 'due now, beside improve'
        : grow.due
          ? 'due beside improve once research has usage'
          : `beside improve, next check ${grow.nextOn}`
  const favorites = favoritesMark(list.issues)

  const loop = [
    `- Business context: saved ${context.updated_at.slice(0, 10)}, checked again after ${contextReviewOn(context)}.`,
    conversionsLine(ga, range),
    `- Issues list: ${list.ranChecks ? 'checked just now' : `last checked ${checked?.slice(0, 10) ?? 'never'}`}, ${open.length} open, ${started.length} started, ${fixed.length} fixed, ${decided.length} dismissed or superseded.`,
    `- Unblock pages: ${unblock.length} open${due('unblock')}.`,
    `- Improve the pages that rank: ${improve.length} open${settling ? `, ${settling} on pages changed in the last ${SETTLE_DAYS} days` : ''}${due('improve')}.`,
    `- New pages: ${step === 'new-pages' ? 'due now' : growState}${toBuild.length ? `, ${toBuild.length - drafted.length} approved to build and ${drafted.length} drafted` : ''}.`,
    `- Internal links: ${links.due ? 'due now' : `next check ${links.nextOn}`}${links.waiting.length ? `, ${links.waiting.length} suggested and waiting` : ''}.`,
    `- Prune pages with no clicks: ${step === 'unblock' ? 'after the step above' : fresh ? 'not yet, the site is new' : waits ? 'waits for research usage, to check links' : prune.due ? 'due now' : `next check ${prune.nextOn}`}${prune.waiting ? `, ${prune.waiting} approved and waiting` : ''}.`,
    `- What AI says about the business: ${facts.due ? 'due now' : `next check ${facts.nextOn}`}${facts.wrong ? `, ${facts.wrong} wrong ${facts.wrong === 1 ? 'fact' : 'facts'} being fixed` : ''}.`,
    `- Google Favorites: ${favorites ? FAVORITES_STATE[favorites] : step === 'unblock' ? 'after the step above' : 'due now, once'}.`,
    `- Earn links: ${step === 'new-pages' ? 'due now, beside new pages' : `${growState}${growing ? '' : ', or sooner when the person asks for links'}`}.`,
    `- Autopilot: ${autopilot === 'on' ? 'on, with the rules under "## Autopilot" in the business context' : autopilot === 'off' ? 'off' : 'not set up'}.`,
    `- Results: ${measured.length} fixed ${measured.length === 1 ? 'issue' : 'issues'} measured, ${fixed.length - measured.length} waiting for 28 days of Search Console data${results.length ? `. Search Console clicks for the ${results.length === 1 ? 'fix with a 28 or 56 day result' : `${results.length} fixes with a 28 or 56 day result`} went from ${clicksBefore.toLocaleString('en')} to ${clicksAfter.toLocaleString('en')}, each over its latest result's days after the fix against the same number of days before. This shows timing, not proof the fixes caused it. Give the person this total in one line` : ''}${measured.length ? `; ${call('report', { site, section: ISSUES_SECTION })} shows each one` : ''}.`,
  ]

  return {
    text: [
      savedNote,
      week,
      tracking,
      waits && step === 'new-pages'
        ? `The next step for ${site} is to ${STEP_TITLES[step]}, which needs research, and research waits for usage. ${usageNextSteps(waits)} Until then, do only the work below that needs no research.`
        : `The next step for ${site} is to ${STEP_TITLES[step]}.`,
      RULES_FIRST,
      `The loop:\n${loop.join('\n')}`,
      decided.length ? decidedSection(site, decided) : null,
      started.length ? startedSection(site, started, call) : null,
      waits && step === 'new-pages'
        ? null
        : `## ${heading(step)}\n${fresh ? newSiteGuide(site, call, included) : stepGuide(step, site, call)}`,
      growing
        ? growSection(site, call, included, toBuild.length - drafted.length > 0)
        : null,
      (step === 'new-pages' && !fresh) || growing
        ? buyingSection(site, context.text, range, call)
        : null,
      (step === 'new-pages' && !waits) ||
      growing ||
      toBuild.length > drafted.length
        ? CONTENT_TYPES_SECTION
        : null,
      toBuild.length
        ? buildSection(
            site,
            toBuild.length - drafted.length,
            drafted.length,
            call,
            included,
          )
        : null,
      gaps ? gapsSection(site, gaps, call) : null,
      step === 'unblock'
        ? null
        : fanOutsSection(site, fanOuts(runs), decided, call, included),
      step === 'unblock' ? null : linksSection(site, links, call),
      // A new site has nothing old enough, and backlinks need research.
      step === 'unblock' || fresh || waits
        ? null
        : pruneSection(site, prune, call, included),
      step === 'unblock' || waits || !facts.due
        ? null
        : factsSection(site, call, included),
      waits ? null : localSection(context.text, call),
      step === 'unblock' || favorites ? null : favoritesSection(site, call),
      step === 'new-pages' && !waits
        ? `## Earn links\n${linksGuide(site, call, included)}`
        : null,
      shown.length
        ? `Jobs ${shown.length} of ${step === 'unblock' ? unblock.length : improve.length}, pages with key events first, then conversion pages, then comparison searches:\n${jobsTable(shown)}`
        : null,
      shown.length
        ? `When you open a pull request for a job, run ${call('report', { site, mark: 'started', issues: '<id>,<id>', note: '<pull request URL>' })}, so later sessions leave it alone while it waits for review. When a job is done and live, check the live page with ${call('page', { url: '<url>' })}: it should answer 200 without a redirect you did not mean, and show the new title, description, canonical and robots tags. Fix what broke first, then run ${call('report', { site, mark: 'fixed', issues: '<id>,<id>' })}. Mark a job "dismissed" with the reason as note, ${call('report', { site, mark: 'dismissed', issues: '<id>', note: '<reason>' })}, on your own only when it is not a real opportunity, such as a junk search, a URL that redirects or a page kept out of Google on purpose, or when it conflicts with the project's own rules or plan documents, and name the rule. When the search fits the product, ask the person first. When the person chose another way to do it, mark it "superseded" with what replaced it as note. Then ${call('next', { site })}.`
        : null,
      autopilot === 'not-set-up' ? autopilotAsk(site, call) : null,
      gone.length
        ? `${gone.length} open ${gone.length === 1 ? 'issue was' : 'issues were'} not found by the last check (${gone
            .slice(0, 10)
            .map((issue) => issue.id)
            .join(
              ', ',
            )}${gone.length > 10 ? ' and more' : ''}). If the person fixed them, mark them fixed so their results are measured.`
        : null,
      pages.length
        ? null
        : 'The business context lists no conversion pages, so jobs without key events are in the list order. Add them under "## Conversion pages" and save the context again.',
      `## Business context (saved ${context.updated_at.slice(0, 10)})\n${context.text}`,
      list.stored
        ? null
        : `${issuesSaveText(site, list.issues, call)}\nPass the same file as saved to ${call('next', { site })} too.`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: {
      site,
      step,
      ...(waits && step === 'new-pages' ? { research: 'waits_for_usage' } : {}),
      ...(fresh ? { new_site: true } : {}),
      autopilot,
      context: {
        updated_at: context.updated_at,
        review_on: contextReviewOn(context),
      },
      issues: {
        stored: list.stored,
        checked_at: list.ranChecks ? now.toISOString() : checked,
        open: open.length,
        started: started.length,
        fixed: fixed.length,
        measured: measured.length,
      },
      conversions:
        ga && typeof ga !== 'string'
          ? {
              property: ga.property,
              key_events: keyEventTotal(ga),
              ...range,
              capped: ga.capped,
            }
          : ga
            ? { error: ga }
            : null,
      counts: {
        unblock: unblock.length,
        improve: improve.length,
        improve_recently_changed: settling,
      },
      pages_to_build: {
        approved: toBuild.length - drafted.length,
        drafted: drafted.length,
      },
      jobs: shown,
      competitor_gaps: gaps,
      decided: decidedFirst(decided)
        .slice(0, DECIDED_SHOWN)
        .map((issue) => ({
          id: issue.id,
          mark: issue.mark,
          kind: issue.kind,
          subject: issue.subject,
          marked_at: issue.marked_at,
          reason: issue.note,
        })),
      started: started.slice(0, STARTED_SHOWN).map((issue) => ({
        id: issue.id,
        kind: issue.kind,
        subject: issue.subject,
        started_at: issue.marked_at,
        note: issue.note,
      })),
      ...(list.stored
        ? {}
        : { save: { version: 1, sites: { [site]: list.issues } } }),
    },
  }
}

// What the business context is missing to measure the work by buyers, and
// its lines that progress cannot read, done before the due step.
function trackingNote(
  site: string,
  context: SiteContext,
  call: Caller,
  research: boolean,
): string | null {
  const { definition, problems } = contextDefinition(site, context)
  const have = definition.questions?.length ?? 0
  const parts = [
    definition.searches?.length
      ? null
      : `The business context has no tracked searches, so the work can't be measured by what buyers search for. Before the step below, propose them to the person under "## Tracked searches". ${BUYING_SEARCHES} Check each search with ${research ? `${call('research', { action: 'keyword_metrics', keywords: '<searches>' })} and ` : ''}${call('data', { site, query: '<search>' })}. Save the context again once the person agrees.`,
    have < AI_QUESTION_MIN
      ? aiQuestionsGuide(site, call, {
          research,
          brandRegex: definition.brand_regex,
          have,
        })
      : null,
    ...missingHeadings(context.text),
    ...problems,
  ].filter(Boolean)
  return parts.length
    ? `## Fix the business context first\n${parts.map((part) => `- ${part}`).join('\n')}`
    : null
}

const STEP_TITLES: Record<NextStep, string> = {
  context: 'write the business context',
  unblock: 'unblock pages',
  improve: 'improve the pages that rank',
  'new-pages': 'find new pages for buying searches',
}

const heading = (step: NextStep) =>
  STEP_TITLES[step].charAt(0).toUpperCase() + STEP_TITLES[step].slice(1)

function contextStep(
  site: string,
  context: SiteContext | null,
  call: Caller,
  savedNote: string | null = null,
): CommandResult {
  const why = context
    ? `The business context was saved ${context.updated_at.slice(0, 10)}, more than ${CONTEXT_DAYS} days ago, so check it again. Read it below, look for what changed on the site, its prices and its competitors, and save it again with the changes, keeping the sections the person approved, such as the AI questions, word for word.`
    : `There is no business context for ${site} yet.`
  return {
    text: [
      savedNote,
      `The next step for ${site} is to ${STEP_TITLES.context}.`,
      why,
      `## ${heading('context')}\n${contextGuide(site, call)}`,
      context
        ? `## Business context (saved ${context.updated_at.slice(0, 10)})\n${context.text}`
        : null,
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: {
      site,
      step: 'context' satisfies NextStep,
      context: context
        ? {
            updated_at: context.updated_at,
            review_on: contextReviewOn(context),
          }
        : null,
    },
  }
}

// How a comparison page is built, for the improve and new pages steps.
// Facts come from each product's pages; the tradeoff comes from using them.
const COMPARISON_PAGE = `For a comparison search, such as "<brand> vs <competitor>", "<competitor> alternatives" or "best <category> for <use>", the page answers the buyer's question in its first heading and the two sentences under it, compares the options in a table of the facts buyers weigh, such as price, plans and the main features, taken from each product's own pages, with the reasons under "## ${WHY_CHOOSE}" in the business context that apply, and says plainly who the competitor is the better choice for. Its tradeoff comes from using each product, or from what customers who switched told the business, shown with its own screenshots, not from restating the products' pages.`

function stepGuide(step: NextStep, site: string, call: Caller): string {
  switch (step) {
    case 'unblock':
      return `These stop Google from crawling, reading or indexing pages. For each job, find the cause in the site's code or CMS, make the smallest change that fixes it, and open a pull request for the person to review (or push where they have said that is fine). Ask the person before you delete, redirect or noindex a page. Once the change is live, check the page with ${call('page', { url: '<url>' })}. When the live page is already fine and only Google's last reading is out of date, mark the job fixed with a note that says so; the next check shows whether Google agrees. An index-drop job for a page that redirects says where the redirect ends now and whether Google indexes that page. When Google has not indexed it, offer the person to submit it with ${call('submit', { action: 'indexmysite', urls: '<url>' })}. It shows the cost first. A deep_page job is a page more than three clicks from the home page: when it matters to the business, link to it in a sentence on a page within two clicks of the home page, such as a hub or category page, and when it doesn't, dismiss it with that reason.`
    case 'improve':
      return `These pages already rank for a search but get fewer clicks than they could, or got fewer than in the 28 days before. For each job, first judge from the business context whether the search fits what the business sells and how close the searcher is to buying. List the real searches that do not fit for the person, with why, and mark them "dismissed" with that reason once they agree. For the rest, first read the site's own pages that beat its CTR curve with ${call('report', { site, section: 'high-ctr' })}: open 2 or 3 at a similar position with ${call('page', { url: '<url>' })} and note what they do that the job's page doesn't, such as the title's wording, answering the search in the first lines and the related questions they cover. Then rewrite the title and description for that searcher in the way those pages show works on this site, and make the page answer what they came for, with what only this business knows, from "## ${WHY_CHOOSE}" in the business context. Before you write, check where each title and description comes from. When several jobs' pages get theirs from one shared template, such as every city or product page, change the template once instead of each page, and say how many pages it touches. Ask the person before you change a template that many pages share, because it moves all their clicks at once. Once it is live, mark every job it covers fixed together, so their results are measured from the same day, and compare the pages with ${call('compare', { site, date: '<the day it went live>', pages: '<the shared path>' })} 28 days later. Open one pull request for each change, and check the new copy with ${call('lint', {})}. Make every job on one page in the same change. A content-decay job is a search that brought its page fewer clicks than in the 28 days before. A drop is a sign, not a cause: before you change anything, check whether a Google update hit the site with ${call('report', { site, section: UPDATES_SECTION })}, whether the search itself fell, which shows as impressions falling at the same position, and what now ranks above the page with ${call('research', { action: 'serp', keywords: '<search>' })}. When the cause is a season, a fall in demand or an update that hit the whole site, dismiss the job with that reason. Otherwise read the page and bring it up to date: prices, plans, product names, screenshots, figures and dates that are wrong now, links that no longer work, and what the pages above it now answer that it doesn't. Change the date shown on the page only when its content changed. ${COMPARISON_PAGE} A page changed in the last ${SETTLE_DAYS} days shows the day under "page changed", and its jobs come last. Its search results haven't had time to show what that change did, and this week's numbers for it may still be moving, so it is usually better to do the other jobs first and leave that page's title, description, content and target search until its ${SETTLE_DAYS}-day result is in. This is a recommendation, not a rule: when you have a good reason to change it sooner, such as a change that broke something or the person asking, go ahead and say why in the pull request. When a page changed outside these jobs, record it with ${call('report', { site, mark: 'fixed', suggestion: '<page URL>', fixed_on: '<the day it went live>' })}, so later runs know.`
    case 'new-pages':
      return `Nothing open is blocking or holding back the pages that rank. ${newPagesGuide(site, call)}`
    default:
      return contextGuide(site, call)
  }
}

// Finding new pages for buying searches, as the due step or once a month
// beside improve. Money pages the business context names come before
// research, and the goals order the candidates before click value.
function newPagesGuide(site: string, call: Caller): string {
  return `Look for buying searches the site has no page for. Start with the money pages it lacks: for each product, plan, service, use case and main competitor in the business context, check the site has a page that sells it, and a missing one is a candidate before any research. Then run ${call('research', { action: 'ranked_keywords', target: '<competitor>', non_brand: true })} for the competitors in the business context, so their own brand searches don't fill the rows, and keep searches that fit the product and show someone comparing options or ready to buy, such as comparisons, alternatives, use cases, industries and integrations. When the site has Google Analytics, also read what visitors search for on the site with ${call('data', { source: 'google_analytics_site_search', site: '<Google Analytics property id>' })}: a term searched again and again with no page that answers it is a candidate too. Add the comparison searches people make before they buy: for each competitor, "<brand> vs <competitor>", "<competitor> alternatives" and "<competitor> pricing", with the brand names in the business context. Look for one free tool the site could build too, such as a calculator, checker, generator or template that its buyers search for: run ${call('research', { action: 'keyword_ideas', keywords: '<topic> * calculator,<topic> * checker,<topic> * template' })} with the business's own topics, where * stands for any words. Keep a tool only when the people who search for it are the business's buyers, it leads to what the business sells, and ${call('research', { action: 'serp', keywords: '<tool search>' })} shows working tools rather than articles at the top. Prefer a tool built on what the business has under "## ${WHY_CHOOSE}" in the business context, such as its own data or expertise, which a competitor can't copy. The best one joins the candidates, as a page that does the job right on it. Get the volume and CPC of every candidate in one ${call('research', { action: 'keyword_metrics', keywords: '<k1>,<k2>' })} call and rank them by "## Goals" in the business context first: searches for the products, services or customers it says to grow come first. Then rank by click value, volume × CPC: a small search advertisers pay a lot for usually beats a big one they don't. When the context has no "## Goals", ask the person what they want more of from search, roughly what a customer is worth and what to grow first, add their answer under that heading and save it. Show what a customer is worth beside each candidate when the person gave it, as their number, not an estimate of the page's revenue. Check each with ${call('research', { action: 'serp', keywords: '<keyword>' })} and ${call('report', { site, section: 'striking-distance' })} so you do not duplicate a page the site already has. Leave out the searches under "Decided for this site". Show the person at most 3, in that order, each with the search, its volume, its CPC, its type under "Content types" and the page you would build. Add each one they approve under "## Pages to build" in the business context, one line each with the search and the page's path, such as "invoice app for freelancers /invoice-app-for-freelancers", and save it. Build only those, as landing pages rather than blog posts, in the type you named. ${COMPARISON_PAGE} For each one they turn down, run ${call('report', { site, mark: 'dismissed', suggestion: '<search>', note: '<their reason>' })} so it is not proposed again.`
}

// The buying searches Search Console already shows the site for, grouped
// into topics, as improve jobs and new page candidates. Free Search Console
// rows only, so it runs while research waits for usage too.
function buyingSection(
  site: string,
  text: string,
  range: DateRange,
  call: Caller,
): string {
  const start = new Date(`${range.endDate}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() - 179)
  return `## Buying searches the site already gets
Read the searches with a buying word in them from the last 180 days with ${call('data', { site, dimensions: 'query', query_regex: buyingRegex(text), sort: 'impressions', start_date: start.toISOString().slice(0, 10), end_date: range.endDate })}. The words are ${BUYING_WORDS.join(', ')}, and the site's own under "## Buying words" in the business context. Group the searches into topics by what the searcher wants, not by shared words, and show the person each topic with its impressions, clicks, CTR (clicks divided by impressions, never an average of the rows' CTRs) and average position weighted by impressions, most impressions first. A buying word does not make a buyer: first judge each topic from the business context, and list for the person the topics that don't fit what the business sells, such as a legal term with "cost" in it or a product the business doesn't offer, with why, and leave them out. Once the person agrees, run ${call('report', { site, mark: 'dismissed', suggestion: '<topic: its top search>', note: '<why it does not fit>' })} for each, so it is not shown again, and leave out the topics under "Decided for this site". Keep searches with a brand name in their own topic: they are demand for the pages that already exist, such as the pricing page. For the top topics, find the page that shows with ${call('data', { site, dimensions: 'page', query: '<top search of the topic>' })}. A topic whose page is the right one but gets a low CTR for its position is a title and description job for that page. Many pricing or cost searches make the pricing page the first page to improve. A topic that no page sells to, or that only a blog post or the wrong page shows for, is a candidate for "## Pages to build", checked like the other candidates. Search Console leaves out rare searches, so a topic with no rows has no data, not no demand. When the person's buyers use words the list misses, or search in another language, add them under "## Buying words" and save the context.`
}

// Below this many Search Console impressions in 28 days a site is new, or
// has barely been found, so it plans its pages all at once. A heuristic.
const NEW_SITE_IMPRESSIONS = 100

async function newSite(
  site: string,
  deps: CommandDeps,
  range: DateRange,
): Promise<boolean> {
  try {
    const { rows } = await deps.searchAnalytics(site, {
      ...range,
      dimensions: [],
      type: 'web',
      dataState: 'final',
      maxRows: 1,
    })
    return (rows[0]?.impressions ?? 0) < NEW_SITE_IMPRESSIONS
  } catch {
    return false
  }
}

function newSiteGuide(site: string, call: Caller, included: boolean): string {
  return `Search Console shows fewer than ${NEW_SITE_IMPRESSIONS} impressions for ${site} in the last 28 days, so the site is new or Google has barely found it. Plan its pages all at once instead of a few at a time. List the searches its buyers make: ${call('research', { action: 'keyword_ideas', keywords: '<3 to 5 seed terms>' })}, then the same seeds with related true for the other words buyers use for the same need, and ${call('research', { action: 'ranked_keywords', target: '<competitor>' })} for the competitors in the business context. Keep the searches that fit what the business sells, then cluster them, highest search volume first, with ${call('research', { action: 'serp_overlap', target: site, keywords: '<up to 1,000 searches>' })}. ${included ? 'Tell the person first: it uses about $${(1.2 * USAGE_MARKUP).toFixed(2)} of usage for 1,000 searches.' : 'Tell the person the cost first: about $1.20 on DataForSEO for 1,000 searches.'} The searches take a few minutes on DataForSEO's queue, so call it again with the same searches to read the clusters, at no cost. Each cluster is one page and its searches are sections of it. Show the person the clusters that fit, each with its first search, its volume, its type under "Content types" and the page you would build, and add each one they approve under "## Pages to build" in the business context. For each one they turn down, run ${call('report', { site, mark: 'dismissed', suggestion: '<first search>', note: '<their reason>' })} so it is not proposed again. Build landing pages and hubs before guides, and link each page from its hub. To start a site from nothing, run \`seo site guide plan\`.`
}

// Link and listicle targets beside the competitors in the business
// context, and how to pitch them.
function linksGuide(site: string, call: Caller, included: boolean): string {
  const target = new URL(originOf(site)).hostname.replace(/^www\./, '')
  return `Find the pages that already send links and AI answers to the competitors in the business context. Start with ${call('report', { site, section: CITED_PAGES_SECTION })}, the pages the site's own AI answer check cites, which costs nothing: the ones that mention a competitor but not the site come first. Then the paid lookups. ${included ? "Tell the person first: it uses this account's research usage." : 'Tell the person the cost first, about $0.40 a competitor.'} Run ${call('research', { action: 'ai_answers', target, competitors: '<up to 3 competitors>' })} for the pages AI answers cite beside them, ${call('research', { action: 'link_gap', target, competitors: '<2 to 5 competitors>', pages: true })} for pages that link to two or more of them, ${call('research', { action: 'mentions', target })} for pages that mention the site without a link, and ${call('research', { action: 'pages_by_backlinks', target: '<competitor>', dead: true })} for competitor pages that are gone but still have links. For a dead page the site has a live page on the same thing, check it is still gone with ${call('page', { url: '<dead page>' })}, then list the pages that link to it with ${call('research', { action: 'backlinks', target: '<dead page>', pages: true })} and offer each one the site's page in place of the dead link. ${OUTREACH_GUIDE} For each page the person turns down, run ${call('report', { site, mark: 'dismissed', suggestion: '<page URL>', note: '<their reason>' })} so it is not proposed again.`
}

// New pages and earn links beside improve, checked every GROW_DAYS. A
// finished check marks GROW_DONE dismissed, so one row records it.
const GROW_PREFIX = 'New pages and links: '
const GROW_DONE = `${GROW_PREFIX}checked`
const GROW_DAYS = 30

function growSection(
  site: string,
  call: Caller,
  included: boolean,
  approvedWaiting: boolean,
): string {
  return `## New pages and links this month
Once a month, beside improving the pages that rank, look for the money pages the site lacks and the pages that send links and AI answers to its competitors, so neither waits for the improve list to empty. Do this before the improve jobs that are neither on a conversion page nor on a page with key events.
${approvedWaiting ? 'Approved pages still wait to be drafted, so propose no new pages this month: build them first, under "Build approved pages".' : newPagesGuide(site, call)}
Earn links: ${linksGuide(site, call, included)}
Once the person has seen both, run ${call('report', { site, mark: 'dismissed', suggestion: GROW_DONE, note: '<n> pages proposed, <n> link targets shown' })}, so the next check is in a month.`
}

// The search in a job's subject, "<search>" on <url>, or null.
const jobSearch = (subject: string) =>
  /^"(.*)" on \S+$/s.exec(subject)?.[1]?.toLowerCase() ?? null

// Open issues as jobs: pages with key events first, most first, then
// conversion pages, then comparison searches, then by kind, then list order.
function jobs(
  issues: StoredIssue[],
  pages: ConversionPath[],
  ga: OrganicPages | string | null,
  kindOrder: (kind: string) => number,
): Job[] {
  const sorted = issues
    .map((issue, index) => ({
      index,
      job: {
        id: issue.id,
        kind: issue.kind,
        subject: issue.subject,
        evidence: issue.evidence,
        conversion_page: onConversionPage(issue.subject, pages),
        comparison: COMPARISON.test(jobSearch(issue.subject) ?? ''),
        key_events: null as number | null,
      },
    }))
    .sort(
      (a, b) =>
        Number(b.job.conversion_page) - Number(a.job.conversion_page) ||
        Number(b.job.comparison) - Number(a.job.comparison) ||
        kindOrder(a.job.kind) - kindOrder(b.job.kind) ||
        a.index - b.index,
    )
    .map(({ job }) => job)
  if (!ga || typeof ga === 'string') return sorted
  // The report's own weighing: key events most first, keeping this order
  // otherwise, and unknown (another host, or not listed when capped) as null.
  const weighed: Record<string, unknown> = {
    items: sorted.map((job) => ({ ...job, url: subjectUrl(job.subject) })),
  }
  weighByKeyEvents(weighed, ga)
  return (weighed.items as (Job & { keyEvents: number | null })[]).map(
    ({
      id,
      kind,
      subject,
      evidence,
      conversion_page,
      comparison,
      keyEvents,
    }) => ({
      id,
      kind,
      subject,
      evidence,
      conversion_page,
      comparison,
      key_events: keyEvents,
    }),
  )
}

const keyEventTotal = (ga: OrganicPages) =>
  [...ga.pages.values()].reduce((total, page) => total + page.keyEvents, 0)

// The loop's line for conversions: Google Analytics key events from Organic
// Search, or why there are none, in which case the conversion pages in the
// business context decide the order.
function conversionsLine(
  ga: OrganicPages | string | null,
  range: DateRange,
): string {
  const days = `${range.startDate} to ${range.endDate}`
  if (!ga) {
    return '- Conversions: Google Analytics is not available here, so jobs on the conversion pages in the business context come first.'
  }
  if (typeof ga === 'string') {
    return `- Conversions from Google Analytics: ${ga.replace(/^Google Analytics: /, '')} Jobs on the conversion pages in the business context come first instead.`
  }
  const total = keyEventTotal(ga)
  const pages = [...ga.pages.values()].filter((page) => page.keyEvents).length
  if (!total) {
    return `- Conversions: no Google Analytics key events from Organic Search, ${days} (property ${ga.propertyName}, ${ga.property}). If the business tracks sign-ups or purchases, ask the person to mark them as key events in Google Analytics. Until then, jobs on the conversion pages in the business context come first.`
  }
  return `- Conversions: ${total} Google Analytics key events from Organic Search on ${pages} landing ${pages === 1 ? 'page' : 'pages'}, ${days} (property ${ga.propertyName}, ${ga.property}).${ga.capped ? ' Google Analytics did not list every landing page, so a blank key events cell is unknown, not zero.' : ''}`
}

const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ')

// The pages the person approved under "## Pages to build": the next one to
// draft, and the drafts to settle once they go live or are dropped.
function buildSection(
  site: string,
  approved: number,
  drafted: number,
  call: Caller,
  included: boolean,
): string {
  const asked = (
    3 * (included ? AI_ANSWER_QUESTION_USAGE_USD : AI_ANSWER_QUESTION_USD)
  ).toFixed(2)
  const parts = [
    approved
      ? `${approved} approved ${approved === 1 ? 'page waits' : 'pages wait'} under "## Pages to build" in the business context. Beside the due step, build the first line without a link. Before you write, put together its content brief from research: size the search and its close variants with ${call('research', { action: 'keyword_metrics', keywords: '<search and variants>' })}, or find variants with ${call('research', { action: 'keyword_ideas', keywords: '<search>' })}. Decide one page or several with ${call('research', { action: 'serp_overlap', keywords: '<search and variants>' })}: variants that share most of their top pages belong on this page. Read the results page with ${call('research', { action: 'serp', keywords: '<search>' })} for the intent the top results serve, the People Also Ask questions and the sources the AI Overview cites, and get the headings and word count of the top ${OUTLINE_TOP} pages with ${call('research', { action: 'outlines', keywords: '<search>' })}, which takes a minute or two: work on the brief while it runs and call it again for the rest. Ask the question a buyer would put to an AI assistant for this search with ${call('research', { action: 'ai_answers', target: site, keywords: '<the buyer question>', samples: 3 })}, about $${asked}${included ? ' of usage' : ' on DataForSEO'}: the searches ChatGPT ran before answering, ranked in its notes, are what it looks up to answer that buyer, and the sites it cites are the pages the new one competes with. The brief says which searches the page targets with their volumes, why one page, the intent, its type under "Content types" and what a good one of that type has, the questions to answer, ChatGPT's searches for the buyer question with how many answers ran each (the ones that fit become sections or answers on the page, never pages of their own), the sections the top pages share and what they leave out as a check on coverage rather than an outline to copy, and their word count range as a guide rather than a target, and the JSON-LD the page type uses, holding only facts the page shows. It also says what only this business can show on the page, starting from "## ${WHY_CHOOSE}" in the business context, such as its own testing, data, customer results, photos, screenshots or video, or an expert's view, and who supplies it. Before you write, show the person the brief and ask for what only they can give: their view on the topic, such as what they'd tell a buyer and when they'd send them elsewhere, and the proof they have or who has it, such as data, a test, a customer story or a screenshot. Help them get it where you can. When they can't name anything, tell them the page would restate what already ranks, which Google's guide calls commodity content, and ask whether to build it. Write the page in the site's own templates and the voice in the business context, with their view and proof, so it helps that searcher choose. Link to it from the related pages, and check its copy with ${call('lint', {})}. As you write, keep a short list of what the person should check, most important first: the claims and numbers the page rests on, what you assumed, how you used their view and proof, and the images it needs and how you'll get them. Then give the person the page, the list and the brief, and ask them to read it before it goes live. Does it say something no other page says? Would they send it to a customer? For a page in another language, suggest a native speaker reads it. Publish it the way this project ships changes, only once they say it's ready. Add a link to the page, or to where it waits for them, at the end of its line and save the context. Start the next page once the person has read this one, and propose more new pages only once every approved page has a link.`
      : null,
    drafted
      ? `${drafted} ${drafted === 1 ? 'line has' : 'lines have'} a link. When that page is live, remove its line and add its search under "## Tracked searches", if there is room, so progress follows it. When the person dropped it, remove its line.`
      : null,
  ]
  if (approved) {
    parts.unshift(
      `For the brief, find a free outline with ${call('lint', { example: 'list' })}, replacing list with the site's sector when known (saas, ecommerce, publisher, marketplace, service or local). Use a matching page ID for the outline. Append # and a label number only where a worked example helps. Request detail html only when building from markup. Use the business's own facts and design.`,
    )
  }
  return `## Build approved pages\n${parts.filter(Boolean).join(' ')}`
}

const GAPS_SHOWN = 10

// The tracked searches where a competitor ranks and the site does not, or
// moved ahead of it at the last check, as new pages or improvements to
// propose. Nothing when no competitor beats the site.
// For a business that serves a place: its Google Business Profile, then
// its Maps reach and the local pack, from "## Local business" in the
// business context. The fix order is a heuristic: a profile nobody has
// claimed cannot be edited, and categories decide which searches it can
// show for at all, before reviews and posts add weight.
function localSection(text: string, call: Caller): string | null {
  const lines = headingLines(text, 'local business')
  if (!lines.length) return null
  const field = (name: string) =>
    lines
      .find((line) => line.toLowerCase().startsWith(`${name}:`))
      ?.slice(name.length + 1)
      .trim() || null
  const cid = /cid:\s*(\d+)/i.exec(field('profile') ?? '')?.[1]
  const centre = /^-?\d{1,2}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/.test(
    field('centre') ?? field('center') ?? '',
  )
    ? (field('centre') ?? field('center'))
    : null
  const search = field('search')
  const area = field('areas')?.split(',')[0]?.trim()
  const missing = [
    cid ? null : '"Profile: cid:<id>"',
    centre ? null : '"Centre: <latitude>,<longitude>"',
    search ? null : '"Search: <its main local search>"',
  ].filter(Boolean)
  const keyword = search ?? '<its main local search>'
  return [
    '## Local search',
    `The business serves customers in a place, so beside the step above, look after its Google Business Profile, the listing behind its Maps and local pack results. Do this once a month, and tell the person what each call costs before it runs.`,
    missing.length
      ? `"## Local business" in the business context has no ${missing.join(', ')}. Find the profile's cid in the local pack of ${call('research', { action: 'serp', keywords: '<the business name>', location: area ? `${area},<region>,<country>` : '<town>,<region>,<country>' })}, read its coordinate with ${call('research', { action: 'business_profile', target: 'cid:<id>' })}, add the lines and save the context again.`
      : null,
    `1. Compare the profile with the businesses that rank for ${search ? `"${search}"` : 'its main search'}: find them with ${call('research', { action: 'maps_grid', keywords: keyword, location: centre ?? '<latitude>,<longitude>', target: cid ? `cid:${cid}` : 'cid:<id>' })}, which also shows how far the business reaches on Google Maps, then ${call('research', { action: 'business_profile', target: cid ? `cid:${cid}` : 'cid:<id>', competitors: '<up to 3 cids from the grid>' })}.`,
    '2. Fix the profile in this order: claim it if nobody has, then the primary category and the other categories that describe real services, then reviews (ask recent customers and reply to every review), then hours, photos, description and regular posts. The owner makes these changes in Google Business Profile, so write them up for the person; none of them is a change to the website.',
    `3. On the website, make sure each area it serves has a page that says what the business does there, with the same name, address and phone as the profile. A missing area page is a new page to propose under "## Pages to build". Check the local results for a search in one area with ${call('research', { action: 'serp', keywords: keyword, location: area ? `${area},<region>,<country>` : '<town>,<region>,<country>' })}.`,
    '4. Run the same grid again after four to six weeks to see whether the reach grew. Maps rankings change with the time and the searcher, so compare grids run the same way.',
  ]
    .filter(Boolean)
    .join('\n')
}

function gapsSection(
  site: string,
  found: CompetitorGaps,
  call: Caller,
): string | null {
  if (!found.gaps.length && !found.overtaken.length) return null
  const shown = {
    ...found,
    gaps: found.gaps.slice(0, GAPS_SHOWN),
    overtaken: found.overtaken.slice(0, GAPS_SHOWN),
  }
  const cut =
    found.gaps.length > GAPS_SHOWN || found.overtaken.length > GAPS_SHOWN
      ? ` The first ${GAPS_SHOWN} of each are below; ${call('report', { site, section: PROGRESS_SECTION })} lists them all.`
      : ''
  return [
    `## Competitor gaps\nFrom the check of the tracked searches on ${found.checked_at.slice(0, 10)}, without the searches dismissed or superseded for this site.${cut} For a search a competitor ranks for and the site does not, look for a page of the site that shows for it with ${call('data', { site, query: '<search>' })}. With none, it is a new page to propose to the person under "## Pages to build" when new pages are due. With one, it is a page to improve. For a search where a competitor moved ahead, compare the two pages with ${call('research', { action: 'outlines', keywords: '<search>' })} before you change anything. Check the tracked searches again with ${call('research', { action: 'serp', target: site })} no more than once a month.`,
    ...competitorGapsText(shown),
  ].join('\n')
}

const FAN_OUTS_SHOWN = 10

// ChatGPT's searches for the AI questions that came back, in two or more
// checks or for two or more questions, without the ones decided against
// for this site: sections to add or pages to propose. Nothing when none
// came back.
function fanOutsSection(
  site: string,
  found: FanOuts | null,
  decided: StoredIssue[],
  call: Caller,
  included: boolean,
): string | null {
  if (!found) return null
  const skip = new Set(
    decided.map((issue) => fanOutKey(decidedSearch(issue.subject))),
  )
  const back = found.searches.filter(
    (search) => recurs(search) && !skip.has(fanOutKey(search.query)),
  )
  if (!back.length) return null
  const shown = back.slice(0, FAN_OUTS_SHOWN)
  const own = registrableDomain(site)?.domain ?? null
  const where = (host: string | null) =>
    !host
      ? ''
      : own && (host === own || host.endsWith(`.${own}`))
        ? ' (site: search on this site)'
        : ` (site: search on ${host})`
  return [
    `## Searches AI answers run\nChatGPT ran these searches before answering the site's AI questions, and each came back in more than one check or for more than one question, from ${found.from} to ${found.to}${back.length > shown.length ? `; the first ${shown.length} of ${back.length} are below, and ${call('report', { site, section: PROGRESS_SECTION })} lists them all` : ''}. They show what ChatGPT looks up before it decides which businesses to mention. Its wording changes from run to run, so cover the need, not the exact words. For each one, find the page of the site that shows for it with ${call('data', { site, query: '<search>' })}. With one, make that page answer it plainly near the top, or add a section for it: it is a page to improve. ${aiRecheck(site, call, included)} A site: search on this site names the page ChatGPT reads for a fact, such as its prices: check that page says it in its HTML text, not in an image or loaded by JavaScript. A site: search on another site shows whom ChatGPT checks beside this business. With no page, it is a candidate when new pages are due: group it with the other candidates and close searches with ${call('research', { action: 'serp_overlap', keywords: '<searches>' })}, so one page covers a group and never one page per search, size them with ${call('research', { action: 'keyword_metrics', keywords: '<searches>' })}, and propose them under "## Pages to build". For one the person turns down, run ${call('report', { site, mark: 'dismissed', suggestion: '<search>', note: '<their reason>' })} so it is not shown again. Only ChatGPT reports its searches, so these are ChatGPT's alone.`,
    [
      '| search | answers | checks | last seen | questions |',
      '| --- | --- | --- | --- | --- |',
      ...shown.map(
        (search) =>
          `| ${cell(search.query)}${where(search.site)} | ${search.answers} | ${search.checks} | ${search.last_seen} | ${cell(search.questions.join('; '))} |`,
      ),
    ].join('\n'),
  ].join('\n')
}

// Internal links, checked every LINK_DAYS beside the improve and new pages
// steps. Each link the person approves is kept as a started suggestion,
// "Internal link: <source> -> <target>", so later runs offer the waiting
// ones first and leave their source pages alone.
const LINK_PREFIX = 'Internal link: '
const LINK_DAYS = 28
const LINKS_SHOWN = 10

type LinkState = {
  due: boolean
  nextOn: string
  waiting: StoredIssue[]
}

function internalLinks(issues: StoredIssue[], now: Date): LinkState {
  const marked = issues.filter(
    (issue) =>
      issue.kind === SUGGESTION_KIND && issue.subject.startsWith(LINK_PREFIX),
  )
  return {
    ...nextCheck(marked, LINK_PREFIX, LINK_DAYS, now),
    waiting: marked
      .filter((issue) => issue.mark === 'started')
      .sort(
        (a, b) =>
          (a.marked_at ?? '').localeCompare(b.marked_at ?? '') ||
          a.id.localeCompare(b.id),
      ),
  }
}

function linksSection(site: string, links: LinkState, call: Caller): string {
  const record = call('report', {
    site,
    mark: 'started',
    suggestion: `${LINK_PREFIX}<source URL> -> <target URL>`,
    note: '<anchor>; <pull request URL>',
  })
  const waiting = links.waiting.length
    ? `${links.waiting.length} internal ${links.waiting.length === 1 ? 'link was' : 'links were'} approved and ${links.waiting.length === 1 ? 'waits' : 'wait'} to go live${links.waiting.length > LINKS_SHOWN ? `, oldest ${LINKS_SHOWN} below` : ''}. Offer these before any new ones, and add no other new link to their source pages until they are live. When one is live, run ${call('report', { site, mark: 'fixed', suggestion: `${LINK_PREFIX}<source URL> -> <target URL>`, fixed_on: '<the day it went live>' })}. When a new check finds a better link for the same source, replace the waiting one and mark it superseded with the new link as note.\n${links.waiting
        .slice(0, LINKS_SHOWN)
        .map(
          (issue) =>
            `- ${issue.subject.slice(LINK_PREFIX.length)}${issue.note ? ` (${issue.note})` : ''}, approved ${issue.marked_at?.slice(0, 10) ?? 'earlier'}`,
        )
        .join('\n')}`
    : null
  const check = links.due
    ? `A check is due. Run ${call('internal-links', { site })}, and call it again while it crawls. Keep up to 5 links whose target is at position 4 to 15 in Google, from source pages that have no link waiting above and did not change in the last ${SETTLE_DAYS} days. Each link goes in the sentence and on the anchor the result names, both from the page's body text; write no new text. Before you change anything, show the person a table of source, anchor, target and the target's position, and add only the links they approve. Record each approved link with ${record}, so the next check knows. For each one they turn down, mark the same suggestion dismissed with their reason as note.`
    : `The next check is due on ${links.nextOn}. Until then, run no new check unless the person asks.`
  return ['## Internal links', waiting, check].filter(Boolean).join('\n')
}

// Google's Favorites button, a one-time job kept as the suggestion
// FAVORITES. Any mark but open settles it.
const FAVORITES = 'Google Favorites button'
const FAVORITES_STATE: Record<string, string> = {
  started: 'added in a change waiting for review',
  fixed: 'added',
  dismissed: 'dismissed',
  superseded: 'done another way',
}

function favoritesMark(issues: StoredIssue[]): string | undefined {
  const mark = issues.find(
    (issue) => issue.kind === SUGGESTION_KIND && issue.subject === FAVORITES,
  )?.mark
  return mark && mark !== 'open' ? mark : undefined
}

function favoritesSection(site: string, call: Caller): string {
  return `## Google Favorites
A one-time job. In Google's Favorites, which replaced Preferred Sources and follows in Discover, a person can ask Google for more of a site. For people who favorited it, its pages are more likely to show as a supporting link in AI Mode and AI Overviews, and in Top Stories, with a Favorite badge. It changes results only for those people, so never present it as a ranking boost. It suits a site people come back to, such as a blog, a newsletter, a publisher, docs or a product they use often. For a site most people use once, such as a local trade or a one-off purchase, ask the person, then run ${call('report', { site, mark: 'dismissed', suggestion: FAVORITES, note: '<their reason>' })}.
Only a whole domain or subdomain can be a favorite, not a folder, and the site must be included in Search generative AI features in Search Console (Settings, Generative AI in Search, on unless someone turned it off). Ask the person to search for the domain in Google's favorites tool, https://www.google.com/preferences/favorites, to check it is listed. Then add Google's button where readers who come back will see it, such as the end of each post, beside the newsletter signup or in the footer: \`<script async src="https://news.google.com/swg/js/v1/publisher.js"></script>\` in the head and \`<div google-add-preferred-source-btn></div>\` where the button goes. The script loads from Google, so ask the person first, and check the site's privacy and cookie pages still describe what it loads. Where the site can't run it, link to https://www.google.com/preferences/favorites?q=<domain> with the text "Add to favorites", and suggest the same link for the newsletter and social profiles. Change any old "Preferred Sources" button or link to say "Add to favorites". Open a pull request, run ${call('report', { site, mark: 'started', suggestion: FAVORITES, note: '<pull request URL>' })}, and once it is live check a page with ${call('page', { url: '<page URL>' })}, which says when it finds the button or the link, then run ${call('report', { site, mark: 'fixed', suggestion: FAVORITES })}. Google's guide: https://developers.google.com/search/docs/appearance/favorites`
}

// What AI answers say about the business itself, checked every FACTS_DAYS:
// a few questions about it by name, against its own pages. Each wrong fact
// is kept as a started suggestion, "AI facts: <what is wrong>", while the
// page that should set it straight is fixed; a check that finds nothing
// wrong marks FACTS_NONE again, so one row records it.
const FACTS_PREFIX = 'AI facts: '
const FACTS_NONE = `${FACTS_PREFIX}none wrong`
const FACTS_DAYS = 30
const FACTS_QUESTIONS = 5

function brandFacts(
  issues: StoredIssue[],
  now: Date,
): { due: boolean; nextOn: string; wrong: number } {
  const marked = issues.filter(
    (issue) =>
      issue.kind === SUGGESTION_KIND && issue.subject.startsWith(FACTS_PREFIX),
  )
  return {
    ...nextCheck(marked, FACTS_PREFIX, FACTS_DAYS, now),
    wrong: marked.filter((issue) => issue.mark === 'started').length,
  }
}

// A page change made for AI answers, measured on the questions it should
// answer days after it goes live instead of at the next monthly check.
const RECHECK_QUESTIONS = 5
const RECHECK_SAMPLES = 3

function aiRecheck(site: string, call: Caller, included: boolean): string {
  const cost = (
    RECHECK_QUESTIONS *
    RECHECK_SAMPLES *
    (included ? AI_ANSWER_QUESTION_USAGE_USD : AI_ANSWER_QUESTION_USD)
  ).toFixed(2)
  return `To see whether the change moves AI answers, pick up to ${RECHECK_QUESTIONS} AI questions the page should answer and ask them with ${call('research', { action: 'ai_answers', target: site, keywords: '<the questions>', samples: RECHECK_SAMPLES })} before it goes live, then the same questions the same way 3 days after, about $${cost}${included ? ' of usage' : ' on DataForSEO'} a check. The second check compares itself with the first by engine. Show the person, for each question, how many samples cite or mention the site and its place among the competitors, before and after. On so few questions only a large move is a result, so a small one waits for the weekly check.`
}

function factsSection(site: string, call: Caller, included: boolean): string {
  const cost = (
    FACTS_QUESTIONS *
    (included ? AI_ANSWER_QUESTION_USAGE_USD : AI_ANSWER_QUESTION_USD)
  ).toFixed(2)
  const consensus = (
    AI_ANSWER_MAX_QUESTIONS *
    (included ? AI_ANSWER_QUESTION_USAGE_USD : AI_ANSWER_QUESTION_USD)
  ).toFixed(2)
  return `## What AI says about the business
A check is due, once a month. Write up to ${FACTS_QUESTIONS} questions a buyer asks about this business by name, from the business context and the pricing and product pages, such as "How much does <brand> cost?", "Does <brand> have <feature>?" and "Who is <brand> for?". Tell the person it costs about $${cost}${included ? ' of usage' : ' on DataForSEO'}, then ask them with ${call('research', { action: 'ai_answers', target: site, keywords: '<the questions>', detail: 'full' })}. Each row's excerpt is the start of the answer. Compare every price, plan, feature, limit and description in the excerpts with the site's own pages, read live with ${call('page', { url: '<url>' })}, and show the person a table of question, engine, what the answer says, what the site says and the page that says it. Only a claim that contradicts the site counts as wrong; an answer that leaves something out is not. For each wrong fact, open the pages the answer cites (source_urls) and find where it came from. A ChatGPT row's searches show what it looked up: a site: search on the site's own domain names the page it read for the fact, so check that page first, and that it says the fact in its HTML text, not in an image or loaded by JavaScript. When another site's page says it, draft a short note for the person to send its editor: the page, the wrong fact, the right one and the site's page that shows it. When the site's own page is wrong, or another page on the site still says the old fact, the fix is on the site, never a page written for AI: make the page that should answer it say it plainly near the top, in the sentence a buyer would look for, and add a line to the business context's "## Notes". ${aiRecheck(site, call, included)} When the site's pages are already right and nothing cited says the wrong fact, the engine is repeating an old copy: do not rewrite the page. Ask the person before sending the page to Bing, which some AI answers draw on, with ${call('submit', { action: 'indexnow', urls: '<page URL>' })}, and check that robots.txt lets OAI-SearchBot, Googlebot and Bingbot crawl it. Then leave it to next month's check. In the same monthly check, when the business context lists competitors, also count how often AI answers cite the site and them with ${call('research', { action: 'ai_answers', target: site, counts: true })}, about $${included ? '0.26 of usage' : '0.20 on DataForSEO'}: it keeps this month's counts beside the site's progress and shows the change since the last month, so tell the person what moved and the sites cited beside a competitor and not beside the site. Record each one with ${call('report', { site, mark: 'started', suggestion: `${FACTS_PREFIX}<what the answers get wrong>`, note: '<page URL>; <pull request URL>' })}, and mark it fixed once the change is live. When nothing is wrong, run ${call('report', { site, mark: 'dismissed', suggestion: FACTS_NONE, note: '<n> answers checked, nothing wrong' })}, so the next check is in a month. Answers change from run to run, so a fact wrong in one answer only is worth a note, not a rewrite.

In the same monthly check, find what AI answers agree on when buyers choose. Ask the buying AI questions in the business context with ${call('research', { action: 'ai_answers', target: site, keywords: '<the AI questions>', detail: 'full' })}, about $${consensus}${included ? ' of usage' : ' on DataForSEO'} for up to ${AI_ANSWER_MAX_QUESTIONS} questions (the same questions asked again the same day read back at no cost), and read the pages cited most often across them, up to 5, with ${call('page', { url: '<url>' })}. From those answers and pages, show the person a consensus table: each brand they recommend, how many answers and pages mention it, where it usually comes in the list, and the reasons given for it. Each excerpt is only the start of an answer, so a brand named further down can be missing: count what you can read and say so. Under the table, list the buying criteria and claims that 3 or more sources repeat, and where the business is left out of them or described differently from its "## One sentence". Use it in the work: a criterion buyers weigh that no page of the site answers is a section to add or a page to propose, a comparison page answers the criteria the sources repeat, the "One sentence" covers what they say buyers look for when it is true of the business, and each outreach note starts from what the cited page already says. A claim about a competitor goes on a page only when the competitor's own pages confirm it. Add the criteria to the business context's "## Notes" in one line, so later pages use them. Under the table, also list the open questions: the buying questions where no answer you read recommends a brand, or where no brand is recommended by more than one engine. Nobody owns those answers yet, so a page that answers one directly, with a clear pick for each kind of buyer and what only this business can show, competes with no brand the answers already pick. Each one is a candidate when new pages are due, grouped with close searches like the searches AI answers run, so one page covers a group and never one page per question. The excerpts are only the start of each answer, so call it no brand in what you read, not an answer that recommends none. When there are none, say so in one line. Then list the openings the check's notes name: questions whose answers don't cite the site and lean on forum threads and social posts, with each row's weak_sources. Read one or two of those threads: a page of the site that answers the question better, with what only this business can show, is the source those answers are missing. When a page of the site should already answer it, that is an improve job for the page; otherwise it is a candidate when new pages are due, grouped like the open questions. The openings are a guess from the cited URLs, so never promise the page will be cited.

In the same monthly check, read Google's own AI numbers: the last full month's clicks, impressions and CTR from AI Overviews and AI Mode for each page with ${call('data', { site, generative_ai: true, dimensions: 'page', start_date: '<first day>', end_date: '<last day>' })}, the numbers in Search Console's Generative AI performance report. Set each page's AI impressions beside its web impressions for the same dates from ${call('data', { site, dimensions: 'page', start_date: '<first day>', end_date: '<last day>' })}, which gives its AI share, and show the pages with the highest AI click-through rate: they are the examples to learn from. Beside them, show the pages with a high click-through rate in web search from ${call('report', { site, section: 'high-ctr' })}, and the pages that earn clicks every month rather than in one spike from ${call('compare', { site, date: '<first day of the month before>' })}: read a few of each and note what they share, such as how they answer related questions, to use on the pages that get fewer clicks. Google gives no queries for AI features, so if the person's Insights report in Search Console shows a Generative AI features card of query groups, ask them to share it: a query group for a topic the business sells with an impression share of 0 to 20% is an improve job for the page that should answer it, and a group trending up with no page is a candidate when new pages are due, one page per group. When Google returns no AI rows at all, that is not a measured zero: ask the person to check Settings, Generative AI in Search, in Search Console, since the site must be included in Search generative AI features to appear in them. AI impressions already sit inside web impressions, so never add the two, and when the card is not there, say so and move on.

In the same monthly check, when the site is verified in Bing Webmaster Tools, read Microsoft's own count of AI citations, which its API does not give: ask the person to open AI Performance in Bing Webmaster Tools, pick the last 30 days, and download the grounding queries and the pages tables (with Topic Portfolio's opportunity queries too, when that tab is there) as CSV or Excel. Read the files they give you. They count how often Copilot, Bing's AI summaries and Microsoft's partners showed each page as a source, not clicks. Set each cited page's citations beside its Bing clicks for the same dates from ${call('data', { site, source: 'bing', dimensions: 'page', start_date: '<first day>', end_date: '<last day>' })}, and show the pages cited most: read a few and note what they share, to use on pages that are not cited. Grounding queries are the phrases the AI searched for when it used the site, not what people asked. A grounding query for a topic the business sells with a low citation share is an improve job for the page that should answer it, and an opportunity query that fits what the business sells and has no page is a candidate when new pages are due, grouped with close searches so one page covers a group. Microsoft samples this data and leaves out rare citations, so a page or query missing from the export is not a measured zero, and its totals can differ between tables. When the person has no export, or the site is not in Bing Webmaster Tools, say so in one line and move on.`
}

// Every step defers to the project's own rules.
const RULES_FIRST =
  "The project's own rules and plan documents, such as AGENTS.md or a client's brief, come before these steps. When a step or job conflicts with them, do not do it. Tell the person and mark it dismissed with the rule as the reason. Everything below is for this site only; do not carry decisions or memory from another project or site into it."

// Newest decision first, then by id.
const decidedFirst = (issues: StoredIssue[]) =>
  [...issues].sort(
    (a, b) =>
      (b.marked_at ?? '').localeCompare(a.marked_at ?? '') ||
      a.id.localeCompare(b.id),
  )

// What the person decided against for this site, with each reason, so the
// agent neither does it nor suggests it again.
function decidedSection(site: string, decided: StoredIssue[]): string {
  const shown = decidedFirst(decided).slice(0, DECIDED_SHOWN)
  return [
    `## Decided for this site\n${decided.length} dismissed or superseded for ${site}${decided.length > shown.length ? `, newest ${shown.length} below` : ''}. Do not suggest them again or work on them, unless the person asks for one back; then mark it "open". ${DISMISS_TEXT}`,
    [
      '| id | mark | kind | subject | reason | on |',
      '| --- | --- | --- | --- | --- | --- |',
      ...shown.map(
        (issue) =>
          `| ${issue.id} | ${issue.mark} | ${issue.kind} | ${cell(issue.subject)} | ${cell(issue.note ?? '')} | ${issue.marked_at?.slice(0, 10) ?? ''} |`,
      ),
    ].join('\n'),
  ].join('\n')
}

// The search a dismissed or superseded issue or suggestion stands for:
// the query of a query on a page, else its text.
const decidedSearch = (subject: string) =>
  (/^"(.*)" on \S+$/s.exec(subject)?.[1] ?? subject).trim().toLowerCase()

// Competitor gaps without the searches decided against for this site.
function withoutDecided(
  found: CompetitorGaps | null,
  decided: StoredIssue[],
): CompetitorGaps | null {
  if (!found || !decided.length) return found
  const skip = new Set(decided.map((issue) => decidedSearch(issue.subject)))
  const keep = (keyword: string) => !skip.has(keyword.trim().toLowerCase())
  return {
    ...found,
    gaps: found.gaps.filter((gap) => keep(gap.keyword)),
    overtaken: found.overtaken.filter((row) => keep(row.keyword)),
  }
}

// Jobs that went into a change waiting for review, for the agent to settle
// before new work: fixed from the day the change went live, or open again.
function startedSection(
  site: string,
  started: StoredIssue[],
  call: Caller,
): string {
  const oldest = [...started]
    .sort(
      (a, b) =>
        (a.marked_at ?? '').localeCompare(b.marked_at ?? '') ||
        a.id.localeCompare(b.id),
    )
    .slice(0, STARTED_SHOWN)
  return [
    `## Started jobs\n${started.length} ${started.length === 1 ? 'job went' : 'jobs went'} into a change that waits for review${started.length > oldest.length ? `, oldest ${oldest.length} below` : ''}. Before new work, check each one's pull request. When it merged and the change is live, check the live page with ${call('page', { url: '<url>' })}, then run ${call('report', { site, mark: 'fixed', issues: '<id>,<id>', fixed_on: '<the day it merged>' })}. When it was closed without merging, run ${call('report', { site, mark: 'open', issues: '<id>' })} so it comes back as a job. Leave the ones still waiting.`,
    [
      '| id | kind | subject | started | pull request |',
      '| --- | --- | --- | --- | --- |',
      ...oldest.map(
        (issue) =>
          `| ${issue.id} | ${issue.kind} | ${cell(issue.subject)} | ${issue.marked_at?.slice(0, 10) ?? ''} | ${cell(issue.note ?? '')} |`,
      ),
    ].join('\n'),
  ].join('\n')
}

function jobsTable(shown: Job[]): string {
  const changes = shown.some((job) => job.page_changed !== undefined)
  return [
    `| id | kind | subject | evidence | key events | conversion page | comparison |${changes ? ' page changed |' : ''}`,
    `| --- | --- | --- | --- | --- | --- | --- |${changes ? ' --- |' : ''}`,
    ...shown.map(
      (job) =>
        `| ${job.id} | ${job.kind} | ${cell(job.subject)} | ${cell(job.evidence)} | ${job.key_events ?? ''} | ${job.conversion_page ? 'yes' : ''} | ${job.comparison ? 'yes' : ''} |${changes ? ` ${changedCell(job.page_changed)} |` : ''}`,
    ),
  ].join('\n')
}

const changedCell = (change: PageChange | null | undefined) =>
  !change
    ? ''
    : change.live
      ? `${change.on}, ${SETTLE_DAYS}-day result due ${change.results_on}`
      : `pull request open since ${change.on}`

const plusDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10)

// The newest change to each page in the last SETTLE_DAYS, from the list's
// started marks (a pull request opened) and fixed marks (the change went
// live), including a page marked fixed by its URL as a suggestion.
function recentChanges(
  issues: StoredIssue[],
  now: Date,
): Map<string, PageChange> {
  const today = searchConsoleDate(now.toISOString())
  const changes = new Map<string, PageChange>()
  for (const issue of issues) {
    if (issue.mark !== 'fixed' && issue.mark !== 'started') continue
    // Copy changes only; an unblock fix leaves the title and content alone.
    if (!SEARCH_KINDS.includes(issue.kind) && issue.kind !== SUGGESTION_KIND)
      continue
    const url = subjectUrl(issue.subject)
    if (!url || !issue.marked_at) continue
    const on = searchConsoleDate(issue.marked_at)
    const results_on = plusDays(on, SETTLE_DAYS)
    if (results_on <= today) continue
    const kept = changes.get(url)
    if (kept && (kept.on > on || (kept.on === on && kept.live))) continue
    changes.set(url, { on, live: issue.mark === 'fixed', results_on })
  }
  return changes
}

function lastCheck(issues: StoredIssue[]): string | null {
  let last: string | null = null
  for (const issue of issues) {
    if (issue.checked_at && (!last || issue.checked_at > last)) {
      last = issue.checked_at
    }
  }
  return last
}

// The site's issues list: kept by the surface, or saved by the agent. The
// checks run again when the list is empty or more than a day old; an empty
// list carries no date, so a site with nothing found is checked each time.
async function issuesList(
  site: string,
  saved: string | undefined,
  deps: CommandDeps,
  now: Date,
): Promise<{ issues: StoredIssue[]; stored: boolean; ranChecks: boolean }> {
  const kept = await keptIssues(deps, site)
  const stored = kept !== null
  const issues = kept ?? (saved ? parseSaved(saved, site) : [])
  const last = lastCheck(issues)
  if (last && now.getTime() - Date.parse(last) < FRESH_MS) {
    return { issues, stored, ranChecks: false }
  }
  const result = await runReport(
    { site, section: ISSUES_SECTION, detail: 'full', saved },
    deps,
  )
  const file = result.data as IssuesFile
  return { issues: file.sites[site] ?? [], stored, ranChecks: true }
}
