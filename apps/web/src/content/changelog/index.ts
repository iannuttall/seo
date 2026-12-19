import { entries as m2026_06 } from './2026-06.ts'
import { entries as m2026_07 } from './2026-07.ts'
import { entries as m2026_08 } from './2026-08.ts'
import { entries as m2026_09 } from './2026-09.ts'
import { entries as m2026_10 } from './2026-10.ts'
import { entries as m2026_11 } from './2026-11.ts'
import { entries as m2026_12 } from './2026-12.ts'
import { entries as m2026_12_01 } from './2026-12-01.ts'

// The changelog. Entries live in one file per month, such as 2026-11.ts,
// newest first; a new month gets a new file, imported below. Each entry gets
// its own page, and /changelog lists them all, 30 to a page.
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

// Every entry newest first. The sort is stable, so entries on one day keep
// the order they are written in.
export const changelogEntries = (): ChangelogEntry[] =>
  [...changelog].sort((a, b) => b.date.localeCompare(a.date))

// Entries grouped by month, newest first.
export function groupByMonth(entries: ChangelogEntry[]): ChangelogMonth[] {
  const months: ChangelogMonth[] = []
  for (const entry of entries) {
    const key = entry.date.slice(0, 7)
    const month = months.at(-1)
    if (month?.key === key) month.entries.push(entry)
    else months.push({ key, entries: [entry] })
  }
  return months
}

export const changelogMonths = () => groupByMonth(changelogEntries())

const plain = (text: string) => text.replace(/`/g, '')

// Each entry has its own page, such as
// /changelog/2026-12-19-free-tools-go-up-to-100-checks-a-day-on-a-plan, from
// its date and title, with apostrophes dropped. Changing a shipped entry's
// title changes its address.
export const entrySlug = (entry: ChangelogEntry) =>
  `${entry.date}-${plain(entry.title)
    .toLowerCase()
    // "crawler's" becomes "crawlers", not "crawler-s".
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`

export const entryPath = (entry: ChangelogEntry) =>
  `/changelog/${entrySlug(entry)}`

// The list is paged by count, newest first: /changelog, then
// /changelog/page/2 and on. A month can hold over a hundred entries, so
// pages by count keep each one far under seo lint's 200,000 characters.
export const changelogPageSize = 30

export const listPath = (page: number) =>
  page === 1 ? '/changelog' : `/changelog/page/${page}`

export function changelogListPages(): ChangelogEntry[][] {
  const entries = changelogEntries()
  const pages: ChangelogEntry[][] = []
  for (let index = 0; index < entries.length; index += changelogPageSize) {
    pages.push(entries.slice(index, index + changelogPageSize))
  }
  return pages
}

// Months used to have their own pages, such as /changelog/2026-10. Each
// now goes to the list page where that month starts, rebuilt on each deploy.
export function changelogMonthRedirects(): [string, string][] {
  const seen = new Set<string>()
  const rules: [string, string][] = []
  changelogListPages().forEach((entries, index) => {
    for (const entry of entries) {
      const key = entry.date.slice(0, 7)
      if (seen.has(key)) continue
      seen.add(key)
      rules.push([`/changelog/${key}`, `${listPath(index + 1)}#m-${key}`])
    }
  })
  return rules
}

// "November 2026" for "2026-11".
export const monthName = (key: string) =>
  new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

export function changelogPaths() {
  const entries = changelogEntries().map(entryPath)
  const duplicate = entries.find(
    (path, index) => entries.indexOf(path) !== index,
  )
  if (duplicate) throw new Error(`Two changelog entries share ${duplicate}`)
  return [
    ...changelogListPages().map((_, index) => listPath(index + 1)),
    ...entries,
  ]
}
