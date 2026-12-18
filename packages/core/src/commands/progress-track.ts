import { registrableDomain } from '../brand.js'
import { MARGIN_NOTE, runAiAnswers } from './ai-answers.js'
import type { PageCheck } from './cited-pages.js'
import { type QueueInbox, readTasks, sendTasks } from './dataforseo-queue.js'
import type { Detail } from './present.js'
import { contextDefinition } from './progress.js'
import {
  AI_ANSWER_REUSE_DAYS,
  type AnswersData,
  answerRun,
  answerShares,
  questionSet,
  recentAnswerRun,
  setOf,
  sharePct,
} from './progress-answers.js'
import type { ProgressDefinition } from './progress-data.js'
import {
  aiMentions,
  MENTION_SITES,
  type MentionRow,
  mentionSites,
  mentionsNote,
} from './research-ai-mentions.js'
import {
  dataForSeoKeys,
  dataForSeoLanguage,
  dataForSeoMarket,
  type ResearchDevice,
} from './research-providers.js'
import { CHECKED_SERP, dataForSeoSerp } from './research-serp.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import type { ToolSurface } from './tools.js'
import { type CommandDeps, CommandError, type CommandResult } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage, READBACK_HEADER } from './usage.js'

// A site's tracking runs: the live Google positions of its tracked searches
// and the AI answers to its questions, for the site and its competitors,
// kept on each check so they can be charted from the first on (progress.ts).

// The first day Google served poisoned results pages to automated searches
// (DataForSEO, 2026-10-23).
const POISONED_SINCE = '2026-09-26'

// Results read per tracked keyword.
export const TRACK_DEPTH = 30
// Runs kept per site and kind: five years of weekly checks.
export const TRACK_RUNS = 260

const fail = (message: string) => new CommandError('INVALID_INPUT', message)
const now = (deps: CommandDeps) => deps.now?.() ?? new Date()

export type AnswerResult = string

export type KeywordRun = {
  kind: 'keywords'
  country: string
  device: ResearchDevice
  depth: number
  cost_usd: number | null
  // Read with DataForSEO's check against poisoned results (CHECKED_SERP)
  // and goto links followed. Runs from before it lack the field.
  checked?: true
  results: {
    keyword: string
    // The site's best organic position, null when it is not in the top
    // depth results; competitors' the same way, by domain.
    position: number | null
    url: string | null
    competitors: Record<string, number | null>
  }[]
  // Keywords the provider failed on or had no results for: unknown, not
  // "not ranking".
  missed: string[]
  // Searches still on DataForSEO's standard queue, by keyword, read back at
  // no cost by the next check. Runs from before the queue lack the field.
  tasks?: Record<string, string>
}

export type AnswerRun = {
  kind: 'ai_answers'
  country: string
  cost_usd: number
  // The questions asked, in order. Only runs that asked the same set in
  // the same country are compared. Runs from before it was kept lack the
  // field; their answers' questions are the set.
  questions?: string[]
  answers: {
    question: string
    engine: string
    // The result for the site, then each competitor by domain.
    result: AnswerResult
    // Whether the answer's text mentions the site, cited or not. Runs
    // from before it was kept, and answers not read, lack the field.
    mentioned?: boolean
    // The old name of mentioned, kept with the same value until 1.0.0.
    named?: boolean
    cited_url: string | null
    competitors: Record<string, AnswerResult>
    // The pages on other sites the answer cites. Runs from before they
    // were kept lack the field.
    sources?: string[]
    // The web searches the engine ran for the answer (ChatGPT only): []
    // when it answered without searching, null when it was not read or
    // the engine does not report them. Runs from before they were kept
    // lack the field.
    searches?: string[] | null
    // A queued answer not read yet, as an ai_answers task.
    task: string | null
  }[]
  // The cited pages read live for whether they mention the site, by the
  // cited-pages section. Checks from before it was kept lack the field.
  page_checks?: PageCheck[]
}

// How many answers in DataForSEO's LLM mentions database cite the site
// and its competitors, kept monthly: the database has today's counts only.
export type MentionsRun = {
  kind: 'ai_mentions'
  country: string
  cost_usd: number
  rows: MentionRow[]
  // Engines DataForSEO failed for: not counted, not zero.
  missed: string[]
}

export type ProgressRun = { id: string; ran_at: string } & (
  | KeywordRun
  | AnswerRun
  | MentionsRun
)

// Track

const ownDomain = (site: string) => {
  const domain = registrableDomain(site)?.domain
  if (!domain) throw fail(`${site} has no domain to track.`)
  return domain
}

const onDomain = (host: string, domain: string) => {
  const bare = host.toLowerCase().replace(/^www\./, '')
  return bare === domain || bare.endsWith(`.${domain}`)
}

// Checks the site's tracked searches in Google (serp) or its AI questions
// (ai_answers) for the site and its competitors, and keeps the run beside
// its progress points. seo research runs it when asked for serp or
// ai_answers on a site whose business context lists them. Answers the last
// run was still waiting for are read back first, at no cost, and nothing
// new is asked until they are in. One run of each kind is kept a day; a
// check of the AI questions in the same country from the last
// AI_ANSWER_REUSE_DAYS, by anything on the account, is read back with its
// answers instead of paid for again, unless refresh asks to pay.
export async function trackProgress(
  input: {
    site: string
    kind: ProgressRun['kind']
    definition: ProgressDefinition
    country: string
    device?: ResearchDevice
    refresh?: boolean
    // How the AI answers' rows are shown, and how to ask for the next page.
    detail?: Detail
    offset?: number
    more?: (offset: number) => string
  },
  deps: CommandDeps,
  headers: Headers,
  queue: { inbox?: QueueInbox | null; waitMs?: number } = {},
): Promise<CommandResult> {
  const { site, kind, definition, country } = input
  const store = deps.siteProgress
  if (!store) throw fail('Progress is not kept on this surface.')
  const runs = await store.runs(site)
  const ranAt = now(deps).toISOString()
  const today = ranAt.slice(0, 10)
  const all = runs.filter((run) => run.kind === kind)
  // AI answers: only the checks of the pinned questions, so a check of
  // other questions the agent asked today neither blocks nor is read back
  // here.
  const pinned = kind === 'ai_answers' ? setOf(definition.questions ?? []) : ''
  const mine = all.filter(
    (run) => run.kind !== 'ai_answers' || questionSet(run) === pinned,
  )
  const last = mine.at(-1)
  // costUsd is what this call spent on DataForSEO: reading answers back or
  // a check already kept today spends nothing.
  // answered: the AI answer check whose rows are shown, by question and
  // engine.
  const show = (
    lines: string[],
    all: ProgressRun[],
    saved: ProgressRun[],
    costUsd = 0,
    answered?: ProgressRun,
  ) => ({
    text: [
      ...lines,
      '',
      ...runsText(definition, all, kind),
      ...(answered?.kind === 'ai_answers'
        ? ['', answerRowsText(answered, definition, input)]
        : []),
    ].join('\n'),
    data: {
      site,
      kind,
      runs: saved,
      costUsd,
      ...(answered?.kind === 'ai_answers'
        ? { reused: !saved.length, answers: answered }
        : {}),
    },
  })

  if (last?.kind === 'ai_answers' && last.answers.some((a) => a.task)) {
    const queued = last.answers.filter((a) => a.task)
    const read = await askAnswers(site, definition, country, headers, deps, {
      tasks: queued.map((a) => a.task as string),
    })
    const byKey = new Map(
      read.answers.map((a) => [`${a.question}|${a.engine}`, a]),
    )
    const run: ProgressRun = {
      ...last,
      answers: last.answers.map((a) =>
        a.task ? (byKey.get(`${a.question}|${a.engine}`) ?? a) : a,
      ),
    }
    await store.saveRun(site, run)
    const left =
      run.kind === 'ai_answers' ? run.answers.filter((a) => a.task).length : 0
    return show(
      [
        `Read back the ${queued.length} AI answers the check of ${last.ran_at.slice(0, 10)} was still waiting for, at no cost.${left ? ` ${left} still not ready; ask again in a minute.` : ''}`,
      ],
      [...runs.filter((r) => r.id !== run.id), run],
      [run],
      0,
      run,
    )
  }
  if (last?.kind === 'keywords' && Object.keys(last.tasks ?? {}).length) {
    const run: ProgressRun = {
      ...last,
      ...(await readKeywords(last, site, definition, headers, queue)),
    }
    await store.saveRun(site, run)
    const left = Object.keys(
      (run.kind === 'keywords' && run.tasks) || {},
    ).length
    return show(
      [
        `Read back the tracked searches the check of ${last.ran_at.slice(0, 10)} queued, at no cost.${left ? ` ${left} still on DataForSEO's queue; ask again in a few minutes.` : ''}`,
      ],
      [...runs.filter((r) => r.id !== run.id), run],
      [run],
    )
  }
  const recent =
    kind === 'ai_answers' && !input.refresh
      ? recentAnswerRun(runs, definition.questions ?? [], country, now(deps))
      : null
  if (recent) {
    const days = Math.floor(
      (Date.parse(ranAt) - Date.parse(recent.ran_at)) / 86_400_000,
    )
    const late = recent.answers.filter((a) => a.result === 'pending').length
    return show(
      [
        `These are stored answers, not new ones: the check of these ${recent.questions?.length ?? new Set(recent.answers.map((a) => a.question)).size} AI questions in ${country.toUpperCase()} on ${recent.ran_at.slice(0, 16).replace('T', ' ')} UTC (${days ? `${days} ${days === 1 ? 'day' : 'days'} ago` : 'today'}), read back at no cost. A check of the same questions and country is reused for ${AI_ANSWER_REUSE_DAYS} days, whatever asked it (the weekly site audit, a scheduled report or an agent), so it is never paid for twice in a week. Pass refresh to ask again and pay.${late ? ` ${late} of its answers were not ready when it ran and are not in it.` : ''}`,
      ],
      runs,
      [],
      0,
      recent,
    )
  }
  if (kind !== 'ai_answers' && last?.ran_at.slice(0, 10) === today) {
    return show(
      [
        `${kind === 'keywords' ? 'Tracked searches were' : kind === 'ai_mentions' ? 'AI answer counts were' : 'AI questions were'} already checked today; one check a day is kept, so nothing was spent again.`,
      ],
      runs,
      [],
    )
  }
  // A call with no usage for a new check only reads back what was paid for.
  if (headers.get(READBACK_HEADER) === '1') {
    throw new CommandError(
      'USAGE_LIMIT',
      'No usage left for a new check of the tracked searches or AI questions; nothing is waiting to be read back.',
    )
  }
  if (all.length >= TRACK_RUNS) {
    throw fail(
      `${site} already keeps ${TRACK_RUNS} checks of this kind, the most it keeps.`,
    )
  }
  const counted =
    kind === 'ai_mentions'
      ? await countMentions(site, definition, country, headers)
      : null
  const body = counted
    ? counted.run
    : kind === 'keywords'
      ? await trackKeywords(
          site,
          definition,
          country,
          input.device ?? 'desktop',
          headers,
          queue,
        )
      : await askAnswers(site, definition, country, headers, deps, {
          questions: definition.questions,
          refresh: input.refresh,
        })
  const run = { id: `${kind}-${ranAt}`, ran_at: ranAt, ...body } as ProgressRun
  await store.saveRun(site, run)
  const costUsd = Math.round((run.cost_usd ?? 0) * 10_000) / 10_000
  const queued = Object.keys(
    (run.kind === 'keywords' && run.tasks) || {},
  ).length
  return show(
    [
      ...(counted?.lines ?? []),
      `Kept this check for ${site} on ${today}, beside its progress. ${onIncludedUsage(headers) ? INCLUDED_NOTE : `DataForSEO cost: $${costUsd}.`}${queued ? ` ${queued} of the searches are still on DataForSEO's standard queue, about 5 minutes on average and up to 45: run the same check again later to read them, at no cost.` : ''}`,
    ],
    [...runs, run],
    [run],
    costUsd,
    run,
  )
}

// An AI answer check's answers, one row per question and engine, with the
// pages each cites.
function answerRowsText(
  run: ProgressRun & AnswerRun,
  definition: ProgressDefinition,
  shown: {
    detail?: Detail
    offset?: number
    more?: (offset: number) => string
  },
): string {
  const detail = shown.detail ?? 'summary'
  const rivals = (definition.competitors?.length ?? 0) > 0
  const rows = run.answers.map((a) => ({
    question: a.question,
    engine: a.engine,
    result: a.result,
    cited_url: a.cited_url,
    ...(rivals
      ? {
          competitors:
            Object.entries(a.competitors)
              .filter(([, r]) => r === 'cited' || r === 'mentioned')
              .map(([domain, r]) => `${domain} ${r}`)
              .join(', ') || null,
        }
      : {}),
    sources:
      detail === 'full' ? (a.sources ?? []) : (a.sources ?? []).join(', '),
    searches:
      a.searches === undefined || a.searches === null
        ? null
        : a.searches.join('; ') || 'none returned',
  }))
  return rowsText({
    title: `Answers by question and engine, from the check of ${run.ran_at.slice(0, 10)} in ${run.country.toUpperCase()}. cited_url is the page on this site the answer cites; sources are the pages on other sites it cites.`,
    rows,
    offset: shown.offset ?? 0,
    limit: PAGE_SIZE,
    detail,
    more: shown.more,
  })
}

// The site and the first competitors in its business context, counted in
// DataForSEO's LLM mentions database.
async function countMentions(
  site: string,
  definition: ProgressDefinition,
  country: string,
  headers: Headers,
): Promise<{ run: MentionsRun; lines: string[] }> {
  const sites = mentionSites(
    ownDomain(site),
    (definition.competitors ?? [])
      .map((c) => c.domain)
      .slice(0, MENTION_SITES - 1),
  )
  const found = await aiMentions(sites, country, headers)
  return {
    run: {
      kind: 'ai_mentions',
      country,
      cost_usd: found.cost,
      rows: found.rows,
      missed: found.failed,
    },
    lines: [
      mentionsNote(country, sites.length),
      ...(found.beside.length
        ? [
            `Sites the same answers cite most; the ones beside a competitor and not beside ${sites[0]} are the pages and sites to get onto: ${found.beside.join(' ')}`,
          ]
        : []),
    ],
  }
}

async function trackKeywords(
  site: string,
  definition: ProgressDefinition,
  country: string,
  device: ResearchDevice,
  headers: Headers,
  queue: { inbox?: QueueInbox | null; waitMs?: number },
): Promise<KeywordRun> {
  const keywords = definition.searches ?? []
  const keys = dataForSeoKeys(headers)
  const market = await dataForSeoMarket(
    keys,
    country,
    dataForSeoLanguage(country),
  )
  const sent = await sendTasks(
    keys,
    'organic',
    keywords.map((keyword) => ({
      keyword,
      depth: TRACK_DEPTH,
      device,
      ...market,
      ...CHECKED_SERP,
      resolve_goto_urls: true,
    })),
    { mode: 'standard', inbox: queue.inbox, waitMs: 0 },
  )
  const tasks: Record<string, string> = {}
  const missed: string[] = []
  keywords.forEach((keyword, index) => {
    const ref = sent.refs[index]
    if (ref) tasks[keyword] = ref
    else missed.push(keyword)
  })
  const run: KeywordRun = {
    kind: 'keywords',
    country,
    device,
    depth: TRACK_DEPTH,
    checked: true,
    cost_usd: sent.cost,
    missed,
    results: [],
    tasks,
  }
  return {
    ...run,
    ...(await readKeywords(run, site, definition, headers, {
      ...queue,
      postedAt: Date.now(),
    })),
  }
}

// Reads a run's queued searches and adds the ones that are back to its
// results, in the tracked searches' order.
async function readKeywords(
  run: KeywordRun,
  site: string,
  definition: ProgressDefinition,
  headers: Headers,
  queue: { inbox?: QueueInbox | null; waitMs?: number; postedAt?: number },
): Promise<Pick<KeywordRun, 'results' | 'missed' | 'tasks'>> {
  const tasks = { ...(run.tasks ?? {}) }
  const read = await readTasks(dataForSeoKeys(headers), Object.values(tasks), {
    inbox: queue.inbox,
    waitMs: queue.waitMs ?? 20_000,
    ...(queue.postedAt ? { postedAt: queue.postedAt } : {}),
  })
  const domain = ownDomain(site)
  const competitors = (definition.competitors ?? []).map((c) => c.domain)
  const missed = [...run.missed]
  const found = new Map(run.results.map((result) => [result.keyword, result]))
  for (const [keyword, ref] of Object.entries(tasks)) {
    const task = read.ready.get(ref)
    if (!task) continue
    delete tasks[keyword]
    if (task.status_code >= 40000) {
      missed.push(keyword)
      continue
    }
    const items =
      (task.result?.items as Record<string, unknown>[] | undefined) ?? []
    const rows = dataForSeoSerp(keyword, items).rows
    const best = (target: string) =>
      rows
        .filter(
          (row) =>
            typeof row.position === 'number' &&
            Number(row.position) <= TRACK_DEPTH &&
            onDomain(String(row.domain ?? ''), target),
        )
        .sort((a, b) => Number(a.position) - Number(b.position))[0]
    const own = best(domain)
    found.set(keyword, {
      keyword,
      position: own ? Number(own.position) : null,
      url: own ? (own.url as string | null) : null,
      competitors: Object.fromEntries(
        competitors.map((c) => {
          const row = best(c)
          return [c, row ? Number(row.position) : null]
        }),
      ),
    })
  }
  const order = definition.searches ?? []
  return {
    results: order
      .filter((keyword) => found.has(keyword))
      .map((keyword) => found.get(keyword) as KeywordRun['results'][number]),
    missed: order.filter((keyword) => missed.includes(keyword)),
    tasks,
  }
}

async function askAnswers(
  site: string,
  definition: ProgressDefinition,
  country: string,
  headers: Headers,
  deps: CommandDeps,
  ask: { questions?: string[]; tasks?: string[]; refresh?: boolean },
): Promise<AnswerRun> {
  const result = await runAiAnswers(
    {
      site: ownDomain(site),
      country,
      detail: 'full',
      offset: 0,
      questions: ask.questions,
      tasks: ask.tasks,
      refresh: ask.refresh,
      brand: [],
      others: definition.competitors,
      allRows: true,
    },
    headers,
    deps,
    () => '',
  )
  return answerRun(country, result.data as AnswersData)
}

// Where competitors beat the site on the tracked searches, from the latest
// keywords check: the searches a competitor ranks for in the top depth and
// the site does not, and the ones a competitor moved ahead of the site
// since the check before it. Overtaken is judged only against a check with
// the same country, device and depth that was read with the poisoned
// results check (or before Google started poisoning), and only for
// searches both checks read.
export type CompetitorGaps = {
  checked_at: string
  previous_at: string | null
  // Why overtaken was not judged, when it was not.
  no_compare: string | null
  // Competitors best first, then by domain.
  gaps: {
    keyword: string
    competitors: { domain: string; position: number }[]
  }[]
  overtaken: {
    keyword: string
    domain: string
    // Positions then and now; null is not in the top depth.
    site_before: number | null
    competitor_before: number | null
    site_now: number | null
    competitor_now: number
  }[]
}

const ahead = (competitor: number | null, site: number | null) =>
  competitor !== null && (site === null || competitor < site)

export function competitorGaps(runs: ProgressRun[]): CompetitorGaps | null {
  const checks = runs.filter(
    (run): run is ProgressRun & KeywordRun => run.kind === 'keywords',
  )
  const last = checks.at(-1)
  if (!last) return null
  const before = checks.at(-2) ?? null
  const comparable = (run: KeywordRun) =>
    run.country === last.country &&
    run.device === last.device &&
    run.depth === last.depth
  const no_compare = !before
    ? 'This is the first check, so there is nothing to compare with.'
    : !comparable(before)
      ? `The check of ${(before as ProgressRun).ran_at.slice(0, 10)} used another country, device or depth.`
      : !before.checked && (before as ProgressRun).ran_at >= POISONED_SINCE
        ? `The check of ${(before as ProgressRun).ran_at.slice(0, 10)} was read before SEO Skill checked Google's results against its Web tab, so its positions may be wrong.`
        : null
  const was = new Map(
    (no_compare ? [] : (before?.results ?? [])).map((r) => [r.keyword, r]),
  )
  const byKeyword = (a: { keyword: string }, b: { keyword: string }) =>
    a.keyword.localeCompare(b.keyword)
  const gaps = last.results
    .filter((r) => r.position === null)
    .map((r) => ({
      keyword: r.keyword,
      competitors: Object.entries(r.competitors)
        .flatMap(([domain, position]) =>
          position === null ? [] : [{ domain, position }],
        )
        .sort(
          (a, b) => a.position - b.position || a.domain.localeCompare(b.domain),
        ),
    }))
    .filter((r) => r.competitors.length)
    .sort(
      (a, b) =>
        (a.competitors[0]?.position ?? 0) - (b.competitors[0]?.position ?? 0) ||
        byKeyword(a, b),
    )
  const overtaken = last.results
    .flatMap((r) => {
      const then = was.get(r.keyword)
      if (!then) return []
      return Object.entries(r.competitors).flatMap(([domain, now]) => {
        const old = then.competitors[domain] ?? null
        return now !== null &&
          ahead(now, r.position) &&
          then.position !== null &&
          !ahead(old, then.position) &&
          domain in then.competitors
          ? [
              {
                keyword: r.keyword,
                domain,
                site_before: then.position,
                competitor_before: old,
                site_now: r.position,
                competitor_now: now,
              },
            ]
          : []
      })
    })
    .sort((a, b) => byKeyword(a, b) || a.domain.localeCompare(b.domain))
  return {
    checked_at: last.ran_at,
    previous_at: no_compare ? null : (before as ProgressRun).ran_at,
    no_compare,
    gaps,
    overtaken,
  }
}

// The gaps as lines; none when no competitor beats the site.
export function competitorGapsText(found: CompetitorGaps): string[] {
  const out = (p: number | null) => (p === null ? 'out' : String(p))
  return [
    found.gaps.length
      ? `Competitors rank and the site does not, ${found.checked_at.slice(0, 10)} (${found.gaps.length} ${found.gaps.length === 1 ? 'search' : 'searches'}):`
      : `On ${found.checked_at.slice(0, 10)} no tracked search had a competitor ranking without the site.`,
    ...found.gaps.map(
      (g) =>
        `- ${g.keyword}: ${g.competitors.map((c) => `${c.domain} ${c.position}`).join(', ')}`,
    ),
    found.no_compare
      ? `Overtaken is not judged: ${found.no_compare}`
      : found.overtaken.length
        ? `Competitors that moved ahead of the site since ${found.previous_at?.slice(0, 10)} (competitor, then the site; out is not in the top results):`
        : `No competitor moved ahead of the site since ${found.previous_at?.slice(0, 10)}.`,
    ...found.overtaken.map(
      (o) =>
        `- ${o.keyword}: ${o.domain} ${out(o.competitor_before)} → ${o.competitor_now}, site ${out(o.site_before)} → ${out(o.site_now)}`,
    ),
    'Each check is one live results page, so a move of a place or two can be noise; act on a gap that holds for two checks.',
  ]
}

// What the runs show, first run against the latest.
export function runsText(
  definition: ProgressDefinition,
  runs: ProgressRun[],
  only?: ProgressRun['kind'],
): string[] {
  const lines: string[] = []
  const keywordRuns = runs.filter(
    (run): run is ProgressRun & KeywordRun =>
      run.kind === 'keywords' && (!only || only === 'keywords'),
  )
  // A run from the poisoned weeks that was read without the check is not a
  // fair baseline: compare from the first checked run once there is one.
  const doubtful = keywordRuns.filter(
    (run) => !run.checked && run.ran_at >= POISONED_SINCE,
  )
  const first =
    keywordRuns[0] && doubtful.includes(keywordRuns[0])
      ? (keywordRuns.find((run) => run.checked) ?? keywordRuns[0])
      : keywordRuns[0]
  const last = keywordRuns.at(-1)
  if (first && last) {
    const several = first !== last
    const was = new Map(first.results.map((r) => [r.keyword, r]))
    const top = (run: KeywordRun, depth: number) =>
      run.results.filter((r) => r.position !== null && r.position <= depth)
        .length
    lines.push(
      several
        ? `Google positions, ${first.ran_at.slice(0, 10)} → ${last.ran_at.slice(0, 10)} (${last.country}, ${last.device}, top ${last.depth}; out is not in the top ${last.depth}):`
        : `Google positions on ${last.ran_at.slice(0, 10)} (${last.country}, ${last.device}, top ${last.depth}; out is not in the top ${last.depth}):`,
      `In the top 3: ${several ? `${top(first, 3)} → ` : ''}${top(last, 3)}. Top 10: ${several ? `${top(first, 10)} → ` : ''}${top(last, 10)}. Top ${last.depth}: ${several ? `${top(first, last.depth)} → ` : ''}${top(last, last.depth)}, of ${last.results.length}.`,
      ...last.results.map((r) => {
        const before = was.get(r.keyword)
        const competitors = Object.entries(r.competitors)
          .filter(([, p]) => p !== null)
          .map(([domain, p]) => `${domain} ${p}`)
        return `- ${r.keyword}: ${several ? `${before ? (before.position ?? 'out') : 'not checked'} → ` : ''}${r.position ?? 'out'}${r.url ? ` (${r.url})` : ''}${competitors.length ? `; ${competitors.join(', ')}` : ''}`
      }),
      ...(doubtful.length
        ? [
            `May be poisoned: ${doubtful.length} of ${keywordRuns.length} checks (${doubtful[0]?.ran_at.slice(0, 10)}${doubtful.length > 1 ? ` to ${doubtful.at(-1)?.ran_at.slice(0, 10)}` : ''}) were read before SEO Skill checked Google's results against its Web tab. Since late September 2026 Google often shows automated searches unrelated sites, so those positions may be wrong.${first !== keywordRuns[0] ? ` The comparison starts at ${first.ran_at.slice(0, 10)}, the first checked run.` : ''}`,
          ]
        : []),
      ...(last.missed.length
        ? [
            `No result read for ${last.missed.join(', ')}: unknown, not "not ranking".`,
          ]
        : []),
    )
    const gaps = competitorGaps(keywordRuns)
    if (gaps && (definition.competitors?.length ?? 0) > 0) {
      lines.push('', ...competitorGapsText(gaps))
    }
  }
  const answerRuns = runs.filter(
    (run): run is ProgressRun & AnswerRun =>
      run.kind === 'ai_answers' && (!only || only === 'ai_answers'),
  )
  const shares = answerShares(answerRuns, definition.questions)
  const a1 = shares?.baseline
  const a2 = shares?.latest
  if (shares && a1 && a2) {
    const domains = (definition.competitors ?? []).map((c) => c.domain)
    const counts = (run: AnswerRun) => appearances(run, domains)
    const before = counts(a1)
    const after = counts(a2)
    const several = a1 !== a2
    if (lines.length) lines.push('')
    lines.push(
      several
        ? `AI answers citing or mentioning each site, ${a1.ran_at.slice(0, 10)} → ${a2.ran_at.slice(0, 10)}:`
        : `AI answers citing or mentioning each site on ${a2.ran_at.slice(0, 10)}:`,
      ...after.map((row, i) => {
        const was = before[i]
        return `- ${row.domain}: ${several && was ? `${was.appeared} of ${was.read} → ` : ''}${row.appeared} of ${row.read} (cited ${row.cited})`
      }),
      `By engine, share of answers read that cite or mention this site${several ? `, ${a1.ran_at.slice(0, 10)} → ${a2.ran_at.slice(0, 10)}` : ''}:`,
      ...shares.engines.map(
        (e) =>
          `- ${e.engine}: ${several ? `${sharePct(e.baseline)} → ` : ''}${sharePct(e.latest)}`,
      ),
      ...(shares.skipped
        ? [
            `${shares.skipped} other ${shares.skipped === 1 ? 'check' : 'checks'} asked another set of questions or another country, so the comparison starts at ${a1.ran_at.slice(0, 10)}, the first check of this set.`,
          ]
        : []),
      MARGIN_NOTE,
      'Each answer is one sample and changes from run to run, so read the trend across runs, not one answer.',
    )
    const latest = citedPages(a2)
    if (latest.length) {
      const prior = shares.runs.at(-2)
      const before = prior ? new Map(citedPages(prior)) : null
      lines.push(
        '',
        `Pages on other sites the AI answers cite most on ${a2.ran_at.slice(0, 10)}${before ? `, against ${prior?.ran_at.slice(0, 10)}` : ''}. Pages cited again and again are the ones to get the site onto, such as a list to be added to or a thread to answer:`,
        ...latest
          .slice(0, CITED_PAGES_SHOWN)
          .map(
            ([url, n]) =>
              `- ${url}: ${before ? `${before.get(url) ?? 0} → ` : ''}${n} ${n === 1 ? 'answer' : 'answers'}`,
          ),
        `The report's cited-pages section lists all ${latest.length}, each with its type, whether it mentions the site and the next step, and the questions competitors win with their pages to compare with the site's.`,
      )
    }
    const searched = fanOuts(answerRuns)
    if (searched) lines.push('', ...fanOutsText(searched))
  }
  const mentionRuns = runs.filter(
    (run): run is ProgressRun & MentionsRun =>
      run.kind === 'ai_mentions' && (!only || only === 'ai_mentions'),
  )
  if (mentionRuns.length)
    lines.push(...(lines.length ? [''] : []), ...mentionsText(mentionRuns))
  return lines
}

// The mentions database counts, first month against the latest, by engine.
function mentionsText(runs: (ProgressRun & MentionsRun)[]): string[] {
  const first = runs[0]
  const last = runs.at(-1)
  if (!first || !last) return []
  const several = first !== last
  const key = (row: MentionRow) => `${row.engine} ${row.site}`
  const was = new Map(first.rows.map((row) => [key(row), row]))
  const count = (row: MentionRow) =>
    `${row.mentions.toLocaleString('en-US')}${row.share_pct === null ? '' : ` (${row.share_pct}%)`}`
  return [
    several
      ? `AI answers citing each site in DataForSEO's mentions database, ${first.ran_at.slice(0, 10)} → ${last.ran_at.slice(0, 10)}. These are counts from its sample of questions, separate from the live AI question checks; compare within one engine and never add them up:`
      : `AI answers citing each site in DataForSEO's mentions database on ${last.ran_at.slice(0, 10)}. These are counts from its sample of questions, separate from the live AI question checks; compare within one engine and never add them up:`,
    ...last.rows.map((row) => {
      const before = was.get(key(row))
      return `- ${row.engine}, ${row.site}: ${several ? `${before ? count(before) : 'not counted'} → ` : ''}${count(row)}`
    }),
    ...(last.missed.length
      ? [
          `Not counted on ${last.missed.join(' and ')}: DataForSEO failed, so unknown, not zero.`,
        ]
      : []),
  ]
}

const CITED_PAGES_SHOWN = 10

// The pages a run's answers cite, with how many answers cite each, most
// first. Runs from before sources were kept give none.
function citedPages(run: AnswerRun): [string, number][] {
  const counts = new Map<string, number>()
  for (const answer of run.answers) {
    for (const url of new Set(answer.sources ?? [])) {
      counts.set(url, (counts.get(url) ?? 0) + 1)
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

// The searches ChatGPT ran before answering the AI questions (fan-out),
// across every run that kept them.
export type FanOut = {
  // The latest wording.
  query: string
  // ChatGPT answers that ran it, and the checks it came up in.
  answers: number
  checks: number
  first_seen: string
  last_seen: string
  // The questions whose answers ran it.
  questions: string[]
  // The domain a site: search looks inside, or null.
  site: string | null
}

export type FanOuts = {
  checks: number
  from: string
  to: string
  // ChatGPT answers read with their searches kept, and how many of them
  // searched the web at all.
  read: number
  searched: number
  searches: FanOut[]
}

const YEAR = /^(19|20)\d\d$/

// Searches with the same words in any order, years left out, are one
// search: ChatGPT rewords and re-dates them from run to run. A heuristic.
export function fanOutKey(query: string): string {
  const words = query
    .toLowerCase()
    .split(/[\s"“”‘’'`,;()!?]+/)
    .map((word) => word.replace(/^[.:-]+|[.:-]+$/g, ''))
    .filter((word) => word && !YEAR.test(word))
  return [...new Set(words)].sort().join(' ')
}

const siteOf = (query: string) =>
  /(?:^|\s)site:(\S+)/i
    .exec(query)?.[1]
    ?.toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0] || null

// Whether a search came back: in two or more checks, or for two or more
// questions.
export const recurs = (search: FanOut) =>
  search.checks >= 2 || search.questions.length >= 2

// ChatGPT's searches across the runs, most checks first, then most
// answers. Null when no run kept them.
export function fanOuts(runs: ProgressRun[]): FanOuts | null {
  const kept = runs.filter(
    (run): run is ProgressRun & AnswerRun =>
      run.kind === 'ai_answers' &&
      run.answers.some((a) => Array.isArray(a.searches)),
  )
  const first = kept[0]
  const last = kept.at(-1)
  if (!first || !last) return null
  const found = new Map<
    string,
    Omit<FanOut, 'checks' | 'questions'> & {
      checks: Set<string>
      questions: Set<string>
    }
  >()
  let read = 0
  let searched = 0
  for (const run of kept) {
    const day = run.ran_at.slice(0, 10)
    for (const answer of run.answers) {
      if (!Array.isArray(answer.searches)) continue
      read += 1
      if (answer.searches.length) searched += 1
      const seen = new Set<string>()
      for (const query of answer.searches) {
        const key = fanOutKey(query)
        if (!key) continue
        const item = found.get(key) ?? {
          query,
          answers: 0,
          checks: new Set<string>(),
          first_seen: day,
          last_seen: day,
          questions: new Set<string>(),
          site: siteOf(query),
        }
        if (!seen.has(key)) item.answers += 1
        seen.add(key)
        item.query = query
        item.last_seen = day
        item.checks.add(run.id)
        item.questions.add(answer.question)
        found.set(key, item)
      }
    }
  }
  return {
    checks: kept.length,
    from: first.ran_at.slice(0, 10),
    to: last.ran_at.slice(0, 10),
    read,
    searched,
    searches: [...found.values()]
      .map((item) => ({
        ...item,
        checks: item.checks.size,
        questions: [...item.questions].sort(),
      }))
      .sort(
        (a, b) =>
          b.checks - a.checks ||
          b.answers - a.answers ||
          b.last_seen.localeCompare(a.last_seen) ||
          a.query.localeCompare(b.query),
      ),
  }
}

const FAN_OUTS_SHOWN = 15

export function fanOutsText(found: FanOuts): string[] {
  const when =
    found.checks > 1
      ? `across ${found.checks} checks, ${found.from} → ${found.to}`
      : `on ${found.to}`
  if (!found.searched) {
    return [
      `Searches ChatGPT ran before answering (fan-out), ${when}: none of its ${found.read} answers searched the web; it answered from what it knew.`,
    ]
  }
  const shown = found.searches.slice(0, FAN_OUTS_SHOWN)
  const times = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
  return [
    `Searches ChatGPT ran before answering (fan-out), ${when}: ${found.searched === found.read ? `all ${found.read} of its answers searched the web` : `${found.searched} of its ${found.read} answers searched the web, the rest answered from what it knew`}. Searches with the same words in any order, years left out, count as one, a heuristic, shown in their latest wording. Each with the ChatGPT answers that ran it, the checks it came up in and the questions behind it:`,
    ...shown.map(
      (s) =>
        `- "${s.query}": ${times(s.answers, 'answer')} in ${times(s.checks, 'check')} (${s.first_seen === s.last_seen ? s.last_seen : `${s.first_seen} to ${s.last_seen}`}), for ${s.questions.map((q) => `"${q}"`).join(', ')}`,
    ),
    ...(found.searches.length > shown.length
      ? [`- And ${found.searches.length - shown.length} more.`]
      : []),
    "Only ChatGPT reports its searches; Gemini, AI Mode and AI Overviews do not. A search that comes back across checks or questions is one to cover, with a section of a page or a page for a group of them; one seen once is a single sample. A site: search reads that one site's own pages, such as its prices.",
  ]
}

const READ = new Set(['cited', 'mentioned', 'neither', 'no_answer'])

// For the site and each competitor: answers read, and how many cite or
// name it.
function appearances(run: AnswerRun, competitors: string[]) {
  const read = run.answers.filter((a) => READ.has(a.result))
  const own = {
    domain: 'this site',
    read: read.length,
    cited: read.filter((a) => a.result === 'cited').length,
    appeared: read.filter(
      (a) => a.result === 'cited' || a.result === 'mentioned',
    ).length,
  }
  return [
    own,
    ...competitors.map((domain) => {
      const results = read.map((a) => a.competitors[domain])
      return {
        domain,
        read: results.filter((r) => r && READ.has(r)).length,
        cited: results.filter((r) => r === 'cited').length,
        appeared: results.filter((r) => r === 'cited' || r === 'mentioned')
          .length,
      }
    }),
  ]
}

// Whether seo research for serp or ai_answers on a site with no keywords
// checks the tracked searches (serp) or AI questions (ai_answers) its
// business context lists, which it then keeps as progress.
export async function tracksProgress(
  action: string,
  site: string,
  deps: CommandDeps,
  counts?: boolean,
): Promise<ProgressDefinition | null> {
  if (!deps.siteProgress || !deps.context) return null
  if (action !== 'serp' && action !== 'ai_answers') return null
  const context = await deps.context.read(site)
  if (!context) return null
  const { definition } = contextDefinition(site, context)
  // ai_answers counts compare the site with its competitors.
  const list =
    action === 'serp'
      ? definition.searches
      : counts
        ? definition.competitors
        : definition.questions
  return list?.length ? definition : null
}

// seo research's progress check: null when tracksProgress says no, so seo
// research runs as usual.
export async function researchProgress(
  input: {
    action: string
    target: string
    keywords: string[]
    tasks?: string[]
    // ai_answers with competitors reads cited pages instead.
    competitors?: string[]
    // ai_answers with counts: the mentions database, kept monthly.
    counts?: boolean
    country: string
    device?: ResearchDevice
    refresh?: boolean
    detail?: Detail
    offset?: number
  },
  surface: Pick<
    ToolSurface,
    'deps' | 'resolveSite' | 'keys' | 'queueInbox' | 'queueWaitMs'
  >,
  // How to ask for the next page of AI answers, free.
  more?: (offset: number) => string,
): Promise<CommandResult | null> {
  const asked = [input.keywords, input.tasks, input.competitors]
  if (!input.target || asked.some((list) => list?.length)) {
    return null
  }
  const site = await surface.resolveSite(input.target).catch(() => null)
  const deps = surface.deps
  const definition =
    site && (await tracksProgress(input.action, site, deps, input.counts))
  if (!site || !definition) return null
  const headers = await surface.keys()
  return trackProgress(
    {
      site,
      kind:
        input.action === 'serp'
          ? 'keywords'
          : input.counts
            ? 'ai_mentions'
            : 'ai_answers',
      definition,
      country: input.country,
      device: input.device,
      refresh: input.refresh,
      detail: input.detail,
      offset: input.offset,
      more,
    },
    deps,
    headers,
    { inbox: surface.queueInbox, waitMs: surface.queueWaitMs },
  )
}
