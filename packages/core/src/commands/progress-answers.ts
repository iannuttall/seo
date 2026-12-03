import { MARGIN_NOTE, marginPoints } from './ai-answers.js'
import type { ProgressStore } from './progress.js'
import {
  type AnswerResult,
  type AnswerRun,
  type ProgressRun,
  TRACK_RUNS,
} from './progress-track.js'

// AI answer checks over time: the share of answers that cite or mention the
// site by engine, compared only within one question set and country, and
// the keeper that adds every check to the site's history.

const READ = new Set(['cited', 'mentioned', 'neither', 'no_answer'])

// The rows ai_answers returns with detail full, as far as a run keeps them.
export type AnswersData = {
  costUsd: number
  questions?: string[]
  rows: {
    question: string
    engine: string
    result: AnswerResult
    mentioned_at?: number | null
    cited_url: string | null
    others?: Record<string, AnswerResult>
    source_urls?: string[]
    searches?: string[] | null
    task: string | null
  }[]
}

// An ai_answers result as a tracking run, so the weekly audit's answers
// join the same trend as the ones seo research checks.
export function answerRun(country: string, data: AnswersData): AnswerRun {
  return {
    kind: 'ai_answers',
    country,
    cost_usd: data.costUsd,
    questions: data.questions ?? [...new Set(data.rows.map((r) => r.question))],
    answers: data.rows.map((row) => ({
      question: row.question,
      engine: row.engine,
      result: row.result,
      ...(row.mentioned_at === undefined
        ? {}
        : {
            mentioned: row.mentioned_at !== null,
            named: row.mentioned_at !== null,
          }),
      cited_url: row.cited_url,
      competitors: row.others ?? {},
      sources: row.source_urls ?? [],
      searches: row.searches ?? null,
      task: row.task,
    })),
  }
}

// A kept run as read back. Answers kept before mentioned was added say
// only named; until 1.0.0 each answer that has either carries both.
export function withMentioned(run: ProgressRun): ProgressRun {
  if (run.kind !== 'ai_answers') return run
  return {
    ...run,
    answers: run.answers.map((a) => {
      const mentioned = a.mentioned ?? a.named
      return mentioned === undefined ? a : { ...a, mentioned, named: mentioned }
    }),
  }
}

// One engine's answers in one run: read (cited, mentioned, neither or no
// answer shown) and how many of them cite or mention the site. Pending and
// unavailable answers are left out, never counted as not mentioned.
// questions: the different questions read, which sets the margin of error.
export type EngineShare = {
  read: number
  cited_or_mentioned: number
  // The old name of cited_or_mentioned, kept with the same value until 1.0.0.
  named: number
  cited: number
  questions: number
}

export type AnswerShares = {
  // The first check of the latest check's question set and country with an
  // answer read, and the latest check.
  baseline: ProgressRun & AnswerRun
  latest: ProgressRun & AnswerRun
  // Every check of the latest check's question set and country, oldest
  // first.
  runs: (ProgressRun & AnswerRun)[]
  // Checks of another question set or country, left out of the comparison.
  skipped: number
  engines: {
    engine: string
    baseline: EngineShare | null
    latest: EngineShare | null
  }[]
}

// A run's question set, trimmed and sorted, and the set with its country:
// runs are compared only within one.
export const setOf = (questions: string[]) =>
  JSON.stringify(
    [...new Set(questions.map((q) => q.trim()).filter(Boolean))].sort(),
  )
export const questionSet = (run: AnswerRun) =>
  setOf(run.questions ?? run.answers.map((a) => a.question))
const askKey = (run: AnswerRun) => `${run.country}|${questionSet(run)}`

// A check of a question set and country is read back instead of paid for
// again for this many days, by whatever asks it next: the weekly audit, a
// scheduled report or the agent. Under a week, so a weekly check still
// pays once a week.
export const AI_ANSWER_REUSE_DAYS = 6
const DAY_MS = 86_400_000

// The latest check of these questions in this country from the last
// AI_ANSWER_REUSE_DAYS with an answer that was asked, or null.
export function recentAnswerRun(
  runs: ProgressRun[],
  questions: string[],
  country: string,
  now: Date,
): (ProgressRun & AnswerRun) | null {
  const wanted = setOf(questions)
  const since = now.getTime() - AI_ANSWER_REUSE_DAYS * DAY_MS
  return (
    runs
      .filter(
        (run): run is ProgressRun & AnswerRun =>
          run.kind === 'ai_answers' &&
          run.country === country &&
          questionSet(run) === wanted &&
          Date.parse(run.ran_at) > since &&
          run.answers.some((a) => a.result !== 'unavailable'),
      )
      .sort(
        (a, b) => a.ran_at.localeCompare(b.ran_at) || a.id.localeCompare(b.id),
      )
      .at(-1) ?? null
  )
}

export const sharePct = (s: EngineShare | null) =>
  s?.read
    ? `${Math.round((s.cited_or_mentioned / s.read) * 100)}% ±${marginPoints(s.questions)} points (${s.cited_or_mentioned} of ${s.read})`
    : 'none read'

// The share of answers that cite or mention the site, by engine, first check
// against the latest, for a dated before → after chart. Only checks that
// asked the latest check's questions in its country are compared, so a
// changed question set or country starts the comparison again.
// With prefer, the latest check is the latest that asked those questions,
// such as the business context's pinned ones, when there is one.
export function answerShares(
  runs: (ProgressRun & AnswerRun)[],
  prefer?: string[],
): AnswerShares | null {
  const wanted = prefer?.length ? setOf(prefer) : null
  const latest =
    (wanted && runs.filter((r) => questionSet(r) === wanted).at(-1)) ||
    runs.at(-1)
  if (!latest) return null
  const key = askKey(latest)
  const same = runs.filter((r) => askKey(r) === key)
  const baseline =
    same.find((r) => r.answers.some((a) => READ.has(a.result))) ?? latest
  const share = (run: AnswerRun, engine: string): EngineShare | null => {
    const read = run.answers.filter(
      (a) => a.engine === engine && READ.has(a.result),
    )
    if (!read.length) return null
    const citedOrMentioned = read.filter(
      (a) => a.result === 'cited' || a.result === 'mentioned',
    ).length
    return {
      read: read.length,
      cited_or_mentioned: citedOrMentioned,
      named: citedOrMentioned,
      cited: read.filter((a) => a.result === 'cited').length,
      questions: new Set(read.map((a) => a.question)).size,
    }
  }
  const engines = [
    ...new Set([...baseline.answers, ...latest.answers].map((a) => a.engine)),
  ].sort()
  return {
    baseline,
    latest,
    runs: same,
    skipped: runs.length - same.length,
    engines: engines.map((engine) => ({
      engine,
      baseline: share(baseline, engine),
      latest: share(latest, engine),
    })),
  }
}

// Keeps an ai_answers check in the site's history whatever chose its
// questions: the agent, Search Console or a read-back of tasks. Returns
// lines for the result that say how it compares with the checks before.
export type AnswerKeep = (check: {
  country: string
  // The questions asked; empty when only tasks were read back.
  questions: string[]
  costUsd: number
  // Every row, with the task it was queued as (ref), read or not.
  rows: (AnswersData['rows'][number] & { ref: string | null })[]
  // The tasks this call read back instead of asking.
  tasks: string[]
}) => Promise<{
  lines: string[]
  kept: { id: string; ran_at: string; checks: number; since: string } | null
}>

export function answerKeeper(
  site: string,
  store: ProgressStore,
  clock: () => Date = () => new Date(),
): AnswerKeep {
  return async (check) => {
    const answerRuns = (await store.runs(site)).filter(
      (run): run is ProgressRun & AnswerRun => run.kind === 'ai_answers',
    )
    const fresh = answerRun(check.country, {
      costUsd: check.costUsd,
      questions: check.questions,
      rows: check.rows,
    })
    let run: ProgressRun & AnswerRun
    if (check.tasks.length) {
      // A read-back fills in the run that queued these answers.
      const refs = new Set(check.tasks)
      const earlier = [...answerRuns]
        .reverse()
        .find((r) => r.answers.some((a) => a.task && refs.has(a.task)))
      if (!earlier) return { lines: [], kept: null }
      const read = new Map(
        check.rows.flatMap((row, i) =>
          row.ref && row.result !== 'pending' && fresh.answers[i]
            ? [[row.ref, fresh.answers[i]] as const]
            : [],
        ),
      )
      run = {
        ...earlier,
        answers: earlier.answers.map((a) => (a.task && read.get(a.task)) || a),
      }
    } else {
      if (!check.questions.length) return { lines: [], kept: null }
      const ranAt = clock().toISOString()
      // One check of a question set and country a day: a second one
      // replaces it.
      const today = answerRuns.find(
        (r) =>
          r.ran_at.slice(0, 10) === ranAt.slice(0, 10) &&
          askKey(r) === askKey(fresh),
      )
      if (!today && answerRuns.length >= TRACK_RUNS) {
        return {
          lines: [
            `Not kept in ${site}'s AI answers history: it already keeps ${TRACK_RUNS} checks, the most it keeps.`,
          ],
          kept: null,
        }
      }
      run = { ...fresh, id: today?.id ?? `ai_answers-${ranAt}`, ran_at: ranAt }
    }
    await store.saveRun(site, run)
    const all = [...answerRuns.filter((r) => r.id !== run.id), run].sort(
      (a, b) => a.ran_at.localeCompare(b.ran_at) || a.id.localeCompare(b.id),
    )
    const same = all.filter((r) => askKey(r) === askKey(run))
    const since = (same[0] ?? run).ran_at
    const count = run.questions?.length ?? 0
    const lines = [
      `Kept in ${site}'s AI answers history: check ${same.length} of ${count === 1 ? 'this question' : `these ${count} questions`} in ${run.country.toUpperCase()}${same.length > 1 ? `, since ${since.slice(0, 10)}` : ''}.`,
    ]
    const before = all.filter((r) => r.ran_at < run.ran_at).at(-1)
    if (!check.tasks.length && before && askKey(before) !== askKey(run)) {
      lines.push(
        `The check before this one, on ${before.ran_at.slice(0, 10)}, asked ${questionSet(before) === questionSet(run) ? 'in another country' : 'another set of questions'}, so the two are not compared. To follow a trend, ask the same questions in the same country each time, or pin them under "## AI questions" in the site's business context.`,
      )
    }
    const shares = same.length > 1 ? answerShares(same) : null
    if (shares && shares.baseline !== shares.latest) {
      lines.push(
        `By engine, share of answers read that cite or mention the site, ${shares.baseline.ran_at.slice(0, 10)} → ${shares.latest.ran_at.slice(0, 10)}: ${shares.engines.map((e) => `${e.engine} ${sharePct(e.baseline)} → ${sharePct(e.latest)}`).join('; ')}.`,
        MARGIN_NOTE,
      )
    }
    return {
      lines,
      kept: { id: run.id, ran_at: run.ran_at, checks: same.length, since },
    }
  }
}
