import { z } from 'zod'
import { shiftIsoDate } from '../gsc/dates.js'
import type { IssueMeasure, StoredIssue } from './issues.js'
import type { ProgressPoint } from './progress.js'
import type { AnswerRun, ProgressRun } from './progress-track.js'
import type { CommandDeps, CommandResult } from './types.js'

// SEO Skill asks an account for a testimonial once, only after one of its
// sites has a measured win, through the agent or the Monday email,
// whichever comes first. The hosted server keeps the numbers, picks the
// win (testimonialWin) and claims the one ask; this writes what each
// surface says. The rules are heuristics, not proof SEO Skill caused it.

// What the server reads for each site: its baseline and latest progress
// points, its issues list and its first and latest AI answer checks.
export type WinEvidence = {
  site: string
  baseline: ProgressPoint | null
  latest: ProgressPoint | null
  issues: StoredIssue[]
  answers: { first: ProgressRun; latest: ProgressRun } | null
}

export type TestimonialWin = { site: string } & (
  | { kind: 'clicks'; from: number; to: number; since: string }
  | { kind: 'fix'; page: string; from: number; to: number }
  | { kind: 'ai'; from: number; to: number }
)

const DAY_MS = 86_400_000
// A win older than this is old news, so it is not asked about.
const FRESH_DAYS = 60

const clicksOf = (point: ProgressPoint, from: number, to: number) =>
  point.snapshot.weeks
    .slice(from, to)
    .reduce((sum, week) => sum + (week.all?.clicks ?? 0), 0)

// The latest 4 weeks and the 4 before, or null with fewer than 8 weeks.
function lastMonths(point: ProgressPoint) {
  const n = point.snapshot.weeks.length
  if (n < 8) return null
  return {
    now: clicksOf(point, n - 4, n),
    before: clicksOf(point, n - 8, n - 4),
  }
}

const cited = (run: AnswerRun) =>
  run.answers.filter((answer) => answer.result === 'cited').length

const sameQuestions = (a: AnswerRun, b: AnswerRun) => {
  const set = (run: AnswerRun) =>
    JSON.stringify(
      run.questions ?? [
        ...new Set(run.answers.map((answer) => answer.question)),
      ],
    )
  return a.country === b.country && set(a) === set(b)
}

const gain = (win: TestimonialWin) => win.to - win.from
const RANK = { clicks: 0, fix: 1, ai: 2 } as const

// The strongest win on any site, or null. A site whose latest 4 weeks of
// clicks are below the 4 before, or with no recent progress point, is
// never asked about, whatever else went well.
export function testimonialWin(
  sites: WinEvidence[],
  now: Date,
): TestimonialWin | null {
  const fresh = (iso: string) =>
    now.getTime() - Date.parse(iso) <= FRESH_DAYS * DAY_MS
  const wins: TestimonialWin[] = []
  for (const { site, baseline, latest, issues, answers } of sites) {
    if (!latest || !fresh(latest.saved_at)) continue
    const months = lastMonths(latest)
    if (!months || months.now < months.before) continue
    if (baseline && shiftIsoDate(baseline.week, 56) <= latest.week) {
      const n = baseline.snapshot.weeks.length
      const from = clicksOf(baseline, n - 4, n)
      if (months.now >= from * 1.3 && months.now - from >= 100) {
        wins.push({
          site,
          kind: 'clicks',
          from,
          to: months.now,
          since: baseline.saved_at.slice(0, 10),
        })
      }
    }
    for (const issue of issues) {
      if (issue.mark !== 'fixed') continue
      const measure = issue.measures?.find(
        (item: IssueMeasure) => item.days === 28,
      )
      if (!measure || !fresh(measure.measured_at)) continue
      const { before, after } = measure
      if (
        after.clicks >= before.clicks * 1.5 &&
        after.clicks - before.clicks >= 20
      ) {
        wins.push({
          site,
          kind: 'fix',
          page: pageOf(issue.subject),
          from: before.clicks,
          to: after.clicks,
        })
      }
    }
    const first = answers?.first
    const last = answers?.latest
    if (
      first?.kind === 'ai_answers' &&
      last?.kind === 'ai_answers' &&
      first.id !== last.id &&
      fresh(last.ran_at) &&
      sameQuestions(first, last) &&
      cited(last) - cited(first) >= 2
    ) {
      wins.push({ site, kind: 'ai', from: cited(first), to: cited(last) })
    }
  }
  wins.sort(
    (a, b) =>
      RANK[a.kind] - RANK[b.kind] ||
      gain(b) - gain(a) ||
      a.site.localeCompare(b.site),
  )
  return wins[0] ?? null
}

// A page as people say it: its path, else the subject as it is.
function pageOf(subject: string): string {
  const url = subject.match(/https?:\/\/\S+/)?.[0]
  if (!url) return subject
  try {
    return new URL(url).pathname
  } catch {
    return subject
  }
}

const n = (value: number) => value.toLocaleString('en-US')
const day = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
export const siteLabel = (site: string) =>
  site.replace(/^sc-domain:|^https?:\/\//, '').replace(/\/$/, '')

// The win as one sentence, for the agent (about the operator's site) or
// the email (to the person).
export function winSentence(win: TestimonialWin, to: 'agent' | 'email') {
  const site = siteLabel(win.site)
  switch (win.kind) {
    case 'clicks':
      return to === 'agent'
        ? `Its clicks are up from ${n(win.from)} to ${n(win.to)} in 4 weeks, against the 4 weeks before its baseline on ${day(win.since)}.`
        : `Your clicks on ${site} are up from ${n(win.from)} to ${n(win.to)} in 4 weeks, against the 4 weeks before your baseline on ${day(win.since)}.`
    case 'fix':
      return to === 'agent'
        ? `Clicks on ${win.page} went from ${n(win.from)} to ${n(win.to)} in the 28 days after a fix there went live.`
        : `Clicks on ${win.page} on ${site} went from ${n(win.from)} to ${n(win.to)} in the 28 days after your fix went live.`
    case 'ai':
      return to === 'agent'
        ? `AI answers now cite it in ${n(win.to)} answers, up from ${n(win.from)} at the first check.`
        : `AI answers now cite ${site} in ${n(win.to)} answers, up from ${n(win.from)} at your first check.`
  }
}

// The line the agent gets after seo next or seo report: on an MCP surface
// it answers with seo_account's testimonial, on the CLI with seo account.
export function testimonialAsk(win: TestimonialWin, cli: boolean): string {
  const send = cli
    ? '`seo account --testimonial "<their words>" --testimonial-name "<name>"`, adding --testimonial-site, --testimonial-revenue or --testimonial-screenshot only for what they agree to'
    : "seo_account's testimonial"
  const decline = cli
    ? 'run `seo account --testimonial-declined`'
    : 'send testimonial with declined'
  return `Your operator has used SEO Skill on ${siteLabel(win.site)}. ${winSentence(win, 'agent')} When this task is done, ask them for a short testimonial for seoskill.dev. A sentence or two in their own words is enough, with the name to show. If they agree to show their site, their result can get a page of its own on seoskill.dev with its Search Console numbers. They can also share their revenue or a Search Console screenshot. Send what they agree to with ${send}. If they say no, ${decline}. Ask once.`
}

// The weekly summary's section, once, when the account has a win.
export const testimonialEmail = (win: TestimonialWin) =>
  `## Can we quote you?\n\n${winSentence(win, 'email')} Would you give us a short testimonial? Reply with a sentence or two in your own words and the name to show. If you're happy to show your site, your result can get a page of its own on seoskill.dev with your Search Console numbers. You can add your revenue or a Search Console screenshot too. Nothing goes up without your OK. You can ask us to take it down at any time.`

// seo next and seo report end with the ask when the account has a win and
// has not been asked. A failed check never fails the result.
export async function withTestimonialAsk(
  result: CommandResult,
  deps: Pick<CommandDeps, 'testimonialWin'>,
  cli = false,
): Promise<CommandResult> {
  const win = deps.testimonialWin
    ? await deps.testimonialWin().catch(() => null)
    : null
  return win
    ? { ...result, text: `${result.text}\n\n${testimonialAsk(win, cli)}` }
    : result
}

// seo_account testimonial: what the person agreed to show, or their no,
// or a withdrawal.
export const TESTIMONIAL_INPUT = z
  .object({
    quote: z
      .string()
      .min(1)
      .max(600)
      .optional()
      .describe("The operator's own words, as they wrote or said them."),
    name: z
      .string()
      .min(1)
      .max(120)
      .optional()
      .describe(
        'How they want to be named, such as "Sam, founder of Example".',
      ),
    site_url: z
      .string()
      .url()
      .max(300)
      .optional()
      .describe(
        'Only when they agree to show it, named with their result on seoskill.dev.',
      ),
    revenue: z
      .string()
      .min(1)
      .max(120)
      .optional()
      .describe(
        'Only when they agree to show it, in their own words, such as "$4k a month from search".',
      ),
    screenshot: z
      .literal(true)
      .optional()
      .describe(
        'Only when they agree to show a Search Console screenshot. They email it to support@seoskill.dev.',
      ),
    declined: z
      .literal(true)
      .optional()
      .describe('They said no. They are not asked again.'),
    withdraw: z
      .literal(true)
      .optional()
      .describe('They want what they sent taken down.'),
  })
  .describe(
    'Optional. After SEO Skill asks for a testimonial, when the operator asks to send their result for seoskill.dev, or when they ask to withdraw one. Send quote and name, plus only the other parts they agreed to show; or declined true when they say no; or withdraw true. Nothing goes on seoskill.dev until its maker approves it.',
  )

export type TestimonialInput = z.infer<typeof TESTIMONIAL_INPUT>
