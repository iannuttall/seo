import { shiftIsoDate } from '../gsc/dates.js'
import {
  asFile,
  clip,
  DECIDED_MARKS,
  EARLIER_MARKS,
  ISSUES_SECTION,
  issueId,
  issueMark,
  issuesSaveText,
  issuesTable,
  MARK_NAMES,
  MAX_ISSUES,
  type MarkName,
  NOTE_MAX,
  type StoredIssue,
  SUBJECT_MAX,
  SUGGESTION_KIND,
  sortIssues,
  startingList,
} from './issues.js'
import { originOf } from './shared.js'
import { type CommandDeps, CommandError, type CommandResult } from './types.js'

// Marking the issues list: what the person decided about issues, or about
// a suggestion of the agent's own, kept with the list in issues.ts.

// When a check kept as suggestions under prefix is next due: days after
// its newest mark, or today when it has none.
export function nextCheck(
  issues: StoredIssue[],
  prefix: string,
  days: number,
  now: Date,
): { due: boolean; nextOn: string } {
  const last = issues
    .filter(
      (issue) =>
        issue.kind === SUGGESTION_KIND && issue.subject.startsWith(prefix),
    )
    .map((issue) => issue.marked_at?.slice(0, 10) ?? '')
    .filter(Boolean)
    .sort()
    .at(-1)
  const today = now.toISOString().slice(0, 10)
  const nextOn = last ? shiftIsoDate(last, days) : today
  return { due: nextOn <= today, nextOn }
}

// Earlier marks shown with the call that puts each back; data has all.
const REPLACED_SHOWN = 10

// Records the person's decision on some issues, or on one suggestion of the
// agent's own, which it adds to the list. Runs no checks.
export async function markIssues(
  input: {
    site: string
    mark: MarkName
    ids?: string[]
    // An idea that no check found, such as a search for a new page or a
    // link target, kept by its text.
    suggestion?: string
    note?: string
    // With fixed or started: the day the change went live, YYYY-MM-DD.
    liveOn?: string
    saved?: string
  },
  deps: CommandDeps,
): Promise<CommandResult> {
  const { site } = input
  const mark = issueMark(input.mark)
  if (!mark) {
    throw new CommandError(
      'INVALID_INPUT',
      `mark is one of ${MARK_NAMES.join(', ')}. Nothing was marked.`,
    )
  }
  const ids = [...new Set((input.ids ?? []).map((id) => id.trim()))].filter(
    Boolean,
  )
  const suggestion = input.suggestion?.trim().replace(/\s+/g, ' ')
  if (!ids.length === !suggestion) {
    throw new CommandError(
      'INVALID_INPUT',
      'mark needs issue ids as issues, or one suggestion, not both. Nothing was marked.',
    )
  }
  const note = input.note?.trim() ? clip(input.note.trim(), NOTE_MAX) : null
  if (DECIDED_MARKS.includes(mark) && !note) {
    throw new CommandError(
      'INVALID_INPUT',
      mark === 'dismissed'
        ? 'dismissed needs the reason as note, such as the project rule it breaks. Nothing was marked.'
        : 'superseded needs note: what replaced it and why. Nothing was marked.',
    )
  }
  const start = await startingList(site, input.saved, deps)
  if (!start.stored && !input.saved) {
    throw new CommandError(
      'INVALID_INPUT',
      `This server is not storing the issues list for ${site}, so mark needs the list saved from the issues section, passed as saved. Nothing was marked.`,
    )
  }
  const clock = (deps.now ?? (() => new Date()))()
  if (input.liveOn !== undefined && mark !== 'fixed' && mark !== 'started') {
    throw new CommandError(
      'INVALID_INPUT',
      'live_on goes with mark fixed or started only. Nothing was marked.',
    )
  }
  const given = input.liveOn === undefined ? null : liveDay(input.liveOn, clock)
  let issues = start.issues
  if (suggestion) {
    const id = issueId(SUGGESTION_KIND, suggestion.toLowerCase())
    const kept = issues.find((issue) => issue.id === id)
    if (mark === 'open') {
      // Undo: an open suggestion is not tracked, so it leaves the list.
      if (!kept) {
        throw new CommandError(
          'INVALID_INPUT',
          `No suggestion "${suggestion}" is in the list for ${site}. Nothing was marked.`,
        )
      }
      issues = issues.filter((issue) => issue.id !== id)
    } else if (!kept) {
      if (issues.length >= MAX_ISSUES) {
        throw new CommandError(
          'INVALID_INPUT',
          `The list for ${site} already keeps ${MAX_ISSUES}. Nothing was marked.`,
        )
      }
      issues.push({
        id,
        kind: SUGGESTION_KIND,
        subject: clip(suggestion, SUBJECT_MAX),
        evidence: '',
        mark: 'open',
        marked_at: null,
        note: null,
        first_found: clock.toISOString(),
        last_found: null,
        seen: 'not-checked',
        checked_at: null,
      })
    }
    ids.push(id)
  }
  const byId = new Map(issues.map((issue) => [issue.id, issue]))
  const unknown = ids.filter((id) => !byId.has(id) && !suggestion)
  if (unknown.length) {
    throw new CommandError(
      'INVALID_INPUT',
      `No issue with id ${unknown.join(', ')} is in the list for ${site}. ${deps.call('report', { site, section: ISSUES_SECTION })} lists the ids. Nothing was marked.`,
    )
  }
  // What the new mark replaces, so it can be put back: a decided mark's
  // date and note are not kept anywhere else.
  const before = new Map(start.issues.map((issue) => [issue.id, issue]))
  const replaced = ids
    .map((id) => before.get(id))
    .filter(
      (issue): issue is StoredIssue =>
        issue !== undefined && issue.mark !== 'open',
    )
    .map((issue) => ({
      id: issue.id,
      subject: issue.subject,
      mark: issue.mark,
      marked_at: issue.marked_at,
      note: issue.note,
      live_on: issue.live_on ?? null,
    }))
  for (const id of ids) {
    const issue = byId.get(id)
    if (!issue) continue
    // A change marked started with its live day keeps that day when it is
    // marked fixed without one.
    const live =
      given ??
      (mark === 'fixed' && issue.mark === 'started' ? issue.live_on : null) ??
      null
    // A decided mark is kept as an earlier one before the new mark replaces it.
    if (issue.mark !== 'open') {
      issue.earlier = [
        {
          mark: issue.mark,
          marked_at: issue.marked_at,
          note: issue.note,
          ...(issue.live_on ? { live_on: issue.live_on } : {}),
        },
        ...(issue.earlier ?? []),
      ].slice(0, EARLIER_MARKS)
    }
    issue.mark = mark
    issue.marked_at = mark === 'open' ? null : markedAt(live, clock)
    issue.note = mark === 'open' ? null : note
    if (live) issue.live_on = live
    else delete issue.live_on
    // A new mark starts a new before and after.
    delete issue.measures
  }
  const sorted = sortIssues(issues)
  if (start.stored) await deps.issues?.write(site, sorted)
  const changed = sorted.filter((issue) => ids.includes(issue.id))
  const what = suggestion
    ? `the suggestion "${suggestion}"`
    : `${changed.length} ${changed.length === 1 ? 'issue' : 'issues'}`
  return {
    text: [
      suggestion && mark === 'open'
        ? `Removed the suggestion "${suggestion}" from the list for ${site}.`
        : `Marked ${what} ${mark} for ${site}.`,
      DECIDED_MARKS.includes(mark)
        ? `It is not suggested again for ${site}. Mark it "open" only when the person asks for it back.`
        : null,
      replaced.length
        ? `${suggestion && mark === 'open' ? 'This replaced, and the suggestion leaves the list, so this is the only record of it' : `This replaced, kept with the issue as an earlier mark (up to ${EARLIER_MARKS}, shown as "before" in the issues section)`}:\n${replaced
            .slice(0, REPLACED_SHOWN)
            .map(
              (issue) =>
                `- ${issue.id} was ${issue.mark}${issue.marked_at ? ` on ${issue.marked_at.slice(0, 10)}` : ''}${issue.live_on ? `, live ${issue.live_on}` : ''}${issue.note ? ` (${issue.note})` : ''}. To put it back: ${deps.call(
                  'report',
                  {
                    site,
                    mark: issue.mark,
                    ...(suggestion
                      ? { suggestion: issue.subject }
                      : { issues: issue.id }),
                    note: issue.note ?? undefined,
                    live_on:
                      issue.live_on ??
                      (issue.mark === 'fixed' && issue.marked_at
                        ? issue.marked_at.slice(0, 10)
                        : undefined),
                  },
                )}`,
            )
            .join(
              '\n',
            )}${replaced.length > REPLACED_SHOWN ? `\nAnd ${replaced.length - REPLACED_SHOWN} more, in data.replaced.` : ''}`
        : null,
      changed.length ? issuesTable(changed, originOf(site)) : null,
      `${deps.call('report', { site, section: ISSUES_SECTION })} checks again and shows whether each is still found.`,
      start.stored ? null : issuesSaveText(site, sorted, deps.call),
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: {
      site,
      mark,
      issues: changed,
      replaced,
      stored: start.stored,
      ...(start.stored ? {} : { save: asFile(site, sorted) }),
    },
  }
}

// The day a change went live, YYYY-MM-DD and not after today, or today
// (UTC) when none was given.
export function liveDay(value: string | undefined, now: Date): string {
  const today = now.toISOString().slice(0, 10)
  if (value === undefined) return today
  const at = new Date(`${value}T12:00:00.000Z`)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(at.getTime()) ||
    at.toISOString().slice(0, 10) !== value
  ) {
    throw new CommandError(
      'INVALID_INPUT',
      `live_on is a day as YYYY-MM-DD, not ${value}. Nothing was changed.`,
    )
  }
  if (value > today) {
    throw new CommandError(
      'INVALID_INPUT',
      `live_on ${value} is after today. Nothing was changed.`,
    )
  }
  return value
}

// When the mark counts from: now, or with a live day, noon UTC on that day
// (or now, when that is earlier), which is the same Search Console day.
function markedAt(liveOn: string | null, now: Date): string {
  if (liveOn === null) return now.toISOString()
  const at = new Date(`${liveOn}T12:00:00.000Z`)
  return at < now ? at.toISOString() : now.toISOString()
}
