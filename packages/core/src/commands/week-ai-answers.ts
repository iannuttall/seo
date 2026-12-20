import type { WeekSite } from './week.js'
import {
  count,
  dayLabel,
  list,
  pageLink,
  plural,
  sentence,
} from './week-text.js'

// The weekly summary's AI answer lines.

const MAX_FAN_OUTS_SHOWN = 5
const ENGINE_NAMES: Record<string, string> = {
  chatgpt: 'ChatGPT search',
  gemini: 'Gemini',
  google_ai_mode: 'Google AI Mode',
  google_ai_overview: 'AI Overviews',
}
export const MAX_AI_CHANGES = 10
const MAX_CITED_SHOWN = 5
const QUESTION_CHARS = 100

// A question on one line, cut short when long, such as a quiz with its
// answers pasted into Google.
const quoted = (question: string) => {
  const text = question.replace(/\s+/g, ' ').trim()
  return `"${text.length > QUESTION_CHARS ? `${text.slice(0, QUESTION_CHARS - 1).trimEnd()}…` : text}"`
}

// What a changed answer now does for the site, in plain words: "cited"
// is a link to the site, "mentioned" mentions it without one.
const AI_CHANGE: Record<string, Record<string, string>> = {
  cited: {
    mentioned: 'Still mentions you but stopped linking to you',
    neither: 'Stopped linking to you',
    no_answer: 'No AI answer now (it linked to you before)',
  },
  mentioned: {
    cited: 'Now links to you',
    neither: 'Stopped mentioning you',
    no_answer: 'No AI answer now (it mentioned you before)',
  },
  neither: {
    cited: 'Now links to you',
    mentioned: 'Now mentions you',
    no_answer: 'No AI answer now',
  },
  no_answer: {
    cited: 'New AI answer that links to you',
    mentioned: 'New AI answer that mentions you',
    neither: 'New AI answer that doesn’t mention you',
  },
}

// The AI answer lines: how often the answers link to or name the site,
// the answers that changed since the check before and the sites linked
// instead. Each answer is one sample, so a change is reported as what the
// answer said, never as a trend.
export function aiAnswerLines(site: WeekSite, brief: boolean): string[] {
  const found = site.ai_answers
  if (!found) return []
  if (found.blocked) return [`- AI answers: ${sentence(found.blocked)}`]
  if (!found.checked_at) return []
  const day = (ms: number) => dayLabel(new Date(ms).toISOString().slice(0, 10))
  const { counts } = found
  const answers = Object.values(counts).reduce((sum, n) => sum + n, 0)
  const engines = list(Object.values(ENGINE_NAMES))
  const source = found.pinned
    ? 'from your business context'
    : 'people search Google with'
  const results = [
    `${count(counts.cited)} linked to your site`,
    counts.mentioned
      ? `${count(counts.mentioned)} mentioned it without a link`
      : '',
    `${count(counts.neither)} didn’t mention it`,
    counts.no_answer ? `${count(counts.no_answer)} showed no AI answer` : '',
    counts.unavailable ? `${count(counts.unavailable)} couldn’t be read` : '',
    counts.pending ? `${count(counts.pending)} aren’t ready yet` : '',
  ].filter(Boolean)
  if (brief) {
    const unread = counts.unavailable + counts.pending
    const lines = [
      `- On ${day(found.checked_at)}, ${count(counts.cited)} of ${plural(answers, 'AI answer')} linked to your site${counts.mentioned ? ` and ${count(counts.mentioned)} mentioned it without a link` : ''}.${unread ? ` ${count(unread)} couldn’t be read yet.` : ''}`,
    ]
    const rank = (result: string) =>
      result === 'cited' ? 2 : result === 'mentioned' ? 1 : 0
    const better = found.changes.filter((c) => rank(c.to) > rank(c.from))
    const worse = found.changes.filter((c) => rank(c.to) < rank(c.from))
    if (found.previous_checked_at && (better.length || worse.length)) {
      lines.push(
        `  - Since ${day(found.previous_checked_at)}, ${list(
          [
            better.length
              ? `${plural(better.length, 'answer')} started linking to or mentioning you`
              : '',
            worse.length ? `${count(worse.length)} stopped` : '',
          ].filter(Boolean),
        )}.`,
      )
    }
    return lines
  }
  const lines = [
    `- AI answers: on ${day(found.checked_at)} we asked ${engines} ${plural(found.questions.length, 'question')} ${source}. Of the ${plural(answers, 'answer')}, ${list(results)}.`,
  ]
  if (found.previous_checked_at) {
    const shown = found.changes.slice(0, MAX_AI_CHANGES)
    lines.push(
      shown.length
        ? `  - Answers that changed since ${day(found.previous_checked_at)}:`
        : `  - No answer changed since ${day(found.previous_checked_at)}${counts.unavailable || counts.pending ? ' among the ones we could read both weeks' : ''}.`,
      ...shown.map(
        (change) =>
          `    - ${AI_CHANGE[change.from]?.[change.to] ?? `${change.from.replace('_', ' ')}, now ${change.to.replace('_', ' ')}`}: ${quoted(change.question)} in ${ENGINE_NAMES[change.engine] ?? change.engine}${change.cited_url ? ` (${change.cited_url})` : ''}.`,
      ),
      ...(found.changes.length > shown.length
        ? [
            `    - And ${plural(found.changes.length - shown.length, 'more', 'more')}.`,
          ]
        : []),
    )
  } else {
    lines.push(
      '  - This is the first time we asked these questions, so there’s nothing to compare yet.',
    )
  }
  if (found.share_of_voice?.length) {
    lines.push(
      `  - How often each site comes up in the same answers, linked or named: ${found.share_of_voice
        .map(
          (v) =>
            `${v.domain} in ${count(v.cited + v.mentioned)} of ${count(v.read)} (${count(v.cited)} with a link)`,
        )
        .join(', ')}.`,
    )
  }
  if (found.cited_sites.length) {
    const shown = found.cited_sites.slice(0, MAX_CITED_SHOWN)
    lines.push(
      '  - Sites the answers link to instead, with how many answers link to each:',
      ...shown.map((item) => {
        const urls = item.urls ?? []
        const more = (item.pages ?? urls.length) - urls.length
        return `    - ${item.host} (${item.answers})${urls.length ? `: ${list([...urls.map(pageLink), ...(more > 0 ? [plural(more, 'more page')] : [])])}` : ''}.`
      }),
      ...(found.cited_sites.length > shown.length
        ? [
            `    - And ${plural(found.cited_sites.length - shown.length, 'more site')}.`,
          ]
        : []),
    )
  }
  const fan = found.fan_outs
  if (fan?.read) {
    const shown = fan.searches.slice(0, MAX_FAN_OUTS_SHOWN)
    lines.push(
      fan.searched
        ? `  - What ChatGPT searched the web for before it answered (${fan.searched} of its ${plural(fan.read, 'answer')}${fan.checks > 1 ? ` over ${count(fan.checks)} weeks` : ''}), most repeated first:`
        : `  - ChatGPT answered all ${plural(fan.read, 'question')} without searching the web.`,
      ...shown.map(
        (s) =>
          `    - ${quoted(s.query)}: ${plural(s.answers, 'answer')}${fan.checks > 1 ? ` in ${plural(s.checks, 'week')}` : ''}.`,
      ),
      ...(fan.searches.length > shown.length
        ? [
            `    - And ${plural(fan.searches.length - shown.length, 'more', 'more')}.`,
          ]
        : []),
    )
  }
  lines.push(
    '  - AI answers can change each time you ask, so one week’s change isn’t a trend yet.',
  )
  return lines
}
