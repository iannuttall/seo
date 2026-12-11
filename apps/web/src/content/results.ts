// The results page (/results): one win per entry, each with its Google
// numbers week by week from the site's own Search Console and the days a
// change went live. Ian's own sites come first. A customer's win goes in
// `customerWins` only after Ian approves it, with only the parts that person
// agreed to show, and gets its own page at /results/<slug>. Never a client's
// site. Links to a customer's site are always nofollow.
//
// Weeks run Monday to Sunday on Search Console's own calendar and stop at
// the last full week of final data. To add a win, give the Monday of its
// first week, every week's value from there, the weeks the sentence compares
// and the day each change went live.

export type ResultMarker = {
  // The day the change went live, YYYY-MM-DD.
  date: string
  text: string
}

export type ResultEntry = {
  // The site as people say it, such as "keep.md".
  name: string
  url: string
  // What each week counts, such as "Google clicks a week".
  metric: string
  // The Monday of the first week, then one value per week.
  start: string
  values: number[]
  // The Mondays of the two weeks the sentence compares.
  from: string
  to: string
  // One plain sentence with both numbers in it.
  sentence: string
  markers: ResultMarker[]
  // What else happened in the same weeks, and what the chart can't say.
  context: string
}

export type CustomerWin = ResultEntry & {
  // The page is /results/<slug>.
  slug: string
  // How they asked to be named, such as "Sam, founder of Example".
  person: string
  // Their own words, only when they agreed to show them.
  quote?: string
}

const DAY_MS = 86_400_000
const label = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
const mondayOf = (iso: string) => {
  const day = new Date(`${iso}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day.toISOString().slice(0, 10)
}
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

// The chart's columns and markers, the two numbers the sentence compares and
// the dates they cover. A sentence without both numbers, or a week or marker
// outside the data, fails the build.
export function readResult(entry: ResultEntry) {
  const weeks = entry.values.map((value, index) => {
    const week = addDays(entry.start, index * 7)
    return { week, label: label(week), value }
  })
  const at = (iso: string) => {
    const found = weeks.find((week) => week.week === mondayOf(iso))
    if (!found)
      throw new Error(
        `${entry.name}: ${iso} is outside the weeks in results.ts`,
      )
    return found
  }
  const from = at(entry.from)
  const to = at(entry.to)
  const n = (value: number) => value.toLocaleString('en-US')
  for (const value of [from.value, to.value]) {
    if (!entry.sentence.includes(n(value)))
      throw new Error(`${entry.name}: the sentence needs ${n(value)}`)
  }
  const year = to.week.slice(0, 4)
  const marked = new Set(entry.markers.map((marker) => at(marker.date).week))
  return {
    // The card's small chart: the two weeks compared stand out, and the
    // weeks with a change are marked.
    spark: weeks.map((week) => ({
      value: week.value,
      marked: marked.has(week.week),
      compared: week.week === from.week || week.week === to.week,
    })),
    columns: weeks.map(({ label, value }) => ({ label, value })),
    markers: entry.markers.map((marker) => ({
      at: at(marker.date).label,
      day: label(marker.date),
      text: marker.text,
    })),
    from: n(from.value),
    to: n(to.value),
    range: `${label(from.week)} to ${label(addDays(to.week, 6))} ${year}`,
  }
}

export const ownWins: ResultEntry[] = [
  {
    name: 'keep.md',
    url: 'https://keep.md',
    metric: 'Google clicks a week',
    start: '2026-06-01',
    values: [
      946, 1370, 2117, 3256, 3021, 3068, 2886, 2596, 2085, 2595, 224, 187, 217,
      261, 287, 375, 487, 449, 536, 608, 603, 586, 587, 2205, 10274, 11656,
      16709,
    ],
    from: '2026-11-02',
    to: '2026-11-30',
    sentence:
      'keep.md got 16,709 Google clicks in the week of 30 November, up from 587 in the week before its X tools came back from ilo.so.',
    markers: [
      {
        date: '2026-08-04',
        text: 'The X tools moved from keep.md to ilo.so as a test, with redirects to their new addresses.',
      },
      {
        date: '2026-11-13',
        text: 'The X tools came back to keep.md at their old addresses, with six more from ilo.so.',
      },
    ],
    context:
      'The tools had their own clicks on ilo.so from August, so the chart shows where that traffic landed as much as how much new traffic the move made. Google’s November core update ran from 10 to 24 November, the same weeks, and can explain part of the rise.',
  },
  {
    name: 'seoskill.dev',
    url: 'https://seoskill.dev',
    metric: 'Google clicks a week from searches that don’t mention it',
    start: '2026-07-13',
    values: [
      1, 5, 1, 2, 8, 12, 13, 10, 29, 26, 93, 43, 25, 33, 78, 64, 98, 150, 134,
      112, 203,
    ],
    from: '2026-10-12',
    to: '2026-11-30',
    sentence:
      'seoskill.dev got 203 Google clicks in the week of 30 November from searches that don’t mention it, up from 33 in the week before five more free tools went live on 21 October.',
    markers: [
      {
        date: '2026-08-08',
        text: 'The first free SEO tool pages went live, including the llms.txt generator.',
      },
      {
        date: '2026-10-21',
        text: 'Five more free tools went live, including the backlink checker and the Open Graph checker.',
      },
      {
        date: '2026-11-03',
        text: 'Pages comparing SEO Skill with other SEO tools went live.',
      },
      {
        date: '2026-11-21',
        text: 'Free AI visibility, AI Overview, query fan-out and keyword clustering tools went live.',
      },
      {
        date: '2026-11-30',
        text: 'New titles on the algorithm update checker and the GSC Wizard alternatives page.',
      },
    ],
    context:
      'These are Google’s own count of searches that don’t mention the site, so searches for SEO Skill are left out. No change is marked in the week of 21 September, and its spike came back down the week after. Google’s November core update ran from 10 to 24 November.',
  },
  {
    name: 'indexmysite.app',
    url: 'https://indexmysite.app',
    metric: 'Google clicks a week',
    start: '2026-09-21',
    values: [18, 32, 7, 5, 5, 12, 6, 19, 33, 35, 41],
    from: '2026-10-26',
    to: '2026-11-30',
    sentence:
      'indexmysite.app got 41 Google clicks in the week of 30 November, up from 12 in the week before its indexing guides went live on 4 November.',
    markers: [
      {
        date: '2026-11-04',
        text: 'Pages for Search Console’s indexing statuses and the indexing API, and a free Google index checker, went live.',
      },
      {
        date: '2026-11-15',
        text: 'Pages on Bing, IndexNow and indexing for AI search, and a free AI crawler checker, went live.',
      },
      {
        date: '2026-11-23',
        text: 'A new home page title and description for searches like “index your website”.',
      },
      {
        date: '2026-11-30',
        text: 'Pages on website indexers and the best URL indexers went live.',
      },
    ],
    context:
      'Impressions went from 352 to 2,208 a week over the same weeks. 41 clicks is still a small number, so one good or bad week moves the line a lot. Its first weeks in September got more clicks than October, with no change marked against them.',
  },
]

// Approved customer wins. Empty until Ian approves one.
export const customerWins: CustomerWin[] = []

export const resultPaths = () => [
  '/results',
  ...customerWins.map((win) => `/results/${win.slug}`),
]
