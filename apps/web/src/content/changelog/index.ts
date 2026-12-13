import { entries as m2026_06 } from './2026-06.ts'
import { entries as m2026_07 } from './2026-07.ts'
import { entries as m2026_08 } from './2026-08.ts'
import { entries as m2026_09 } from './2026-09.ts'
import { entries as m2026_10 } from './2026-10.ts'
import { entries as m2026_11 } from './2026-11.ts'
import { entries as m2026_12 } from './2026-12.ts'
import { entries as m2026_12_01 } from './2026-12-01.ts'

// The /changelog page. Entries live in one file per month, such as
// 2026-11.ts, newest first; a new month gets a new file, imported below.
// The thread that ships a pull request adds its entry in the same pull
// request; the rules are in the root AGENTS.md under "Changelog". Backticks
// mark the rare command an entry has to name.

export type ChangeKind = 'New' | 'Improved' | 'Fixed'

export type ChangelogEntry = {
  // The day the pull request merged, YYYY-MM-DD.
  date: string
  kind: ChangeKind
  title: string
  // One or two sentences, about 220 characters.
  text: string
  // At most two, each a separate thing a person notices.
  points?: string[]
  link?: { href: string; label: string }
}

export const changelog: ChangelogEntry[] = [
  ...m2026_12,
  ...m2026_12_01,
  ...m2026_11,
  ...m2026_10,
  ...m2026_09,
  ...m2026_08,
  ...m2026_07,
  ...m2026_06,
]

export type ChangelogMonth = { key: string; entries: ChangelogEntry[] }

// Months newest first, each with its entries newest first. The sort is
// stable, so entries on one day keep the order they are written in.
export function changelogMonths(): ChangelogMonth[] {
  const months: ChangelogMonth[] = []
  for (const entry of [...changelog].sort((a, b) =>
    b.date.localeCompare(a.date),
  )) {
    const key = entry.date.slice(0, 7)
    const month = months.at(-1)
    if (month?.key === key) month.entries.push(entry)
    else months.push({ key, entries: [entry] })
  }
  return months
}

// /changelog shows the newest month, and the month before while the newest
// has fewer than 10 entries. Each older month has its own page, which
// /changelog loads in as the reader scrolls.
export function changelogPages(): {
  front: ChangelogMonth[]
  archive: ChangelogMonth[]
} {
  const months = changelogMonths()
  const front = (months[0]?.entries.length ?? 0) < 10 ? 2 : 1
  return { front: months.slice(0, front), archive: months.slice(front) }
}

export const changelogMonthPath = (key: string) => `/changelog/${key}`

// "November 2026" for "2026-11".
export const monthName = (key: string) =>
  new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

export const changelogPaths = () => [
  '/changelog',
  ...changelogPages().archive.map((month) => changelogMonthPath(month.key)),
]
