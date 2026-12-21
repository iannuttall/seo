// The results page (/results): one entry per site, each with one or more
// before-and-after results from the site's own tools: Google Search Console
// (clicks from searches that don't mention the site, total clicks, Google AI
// Overviews and AI Mode clicks or impressions, or one changed page over 28
// days), Bing Webmaster Tools (weekly clicks or impressions), Clicky
// analytics (weekly visits from ChatGPT), and SEO Skill's live four-engine
// AI answer checks once a second run gives a before-and-after change. Ian's
// own sites come first, including sites kept anonymous. A customer's results
// go in `customerWins` only after Ian approves them, with only the parts
// that person agreed to show, at /results/<slug>. Never a client's site.
// Links to a named customer's site open in a new tab as plain links
// (target="_blank" rel="noreferrer"); an anonymous site gets no link, no
// domain and no identifying path.
//
// Weekly series run Monday to Sunday and stop at the last full week of final
// data. Each win has a category so the top grid can show multiple results
// per site across Google search, Google AI, ChatGPT, Bing, live AI answers,
// and single changed pages.

export type ResultCategory =
  | 'search'
  | 'ai'
  | 'chatgpt'
  | 'bing'
  | 'answers'
  | 'page'

export const resultCategoryLabel: Record<ResultCategory, string> = {
  search: 'Google search',
  ai: 'Google AI',
  chatgpt: 'ChatGPT',
  bing: 'Bing',
  answers: 'AI answers',
  page: 'One page, 28 days',
}

export type ResultMarker = {
  // The day the change went live, YYYY-MM-DD.
  date: string
  text: string
}

export type WeeklyWin = {
  kind: 'weekly'
  // Stable anchor suffix inside the site's section, such as "search" or "ai".
  id: string
  category: ResultCategory
  // Short heading for the chart inside the site's section.
  title: string
  // What each week counts, such as "Google clicks a week".
  metric: string
  // Unit for tooltips and screen-reader tables, such as "clicks" or "impressions".
  unit: string
  // True when each value is a share in per cent, such as 24 for 24%.
  percent?: boolean
  // The Monday of the first week, then one value per week.
  start: string
  values: number[]
  // The Mondays of the two weeks the sentence compares.
  from: string
  to: string
  // One plain sentence with both compared numbers in it.
  sentence: string
  markers: ResultMarker[]
  // What else happened in the same weeks, and what the chart can't say.
  context: string
}

export type PageWin = {
  kind: 'page'
  id: string
  category: 'page'
  title: string
  metric: string
  unit: string
  // Only for named sites; anonymous sites omit both so no URL reveals the site.
  pageLabel?: string
  pageUrl?: string
  // The day the change went live, YYYY-MM-DD.
  changedOn: string
  // Equal 28-day windows immediately before and starting from changedOn.
  before: { start: string; end: string; value: number }
  after: { start: string; end: string; value: number }
  // Monday of the first week, then weekly totals across both windows and after.
  start: string
  values: number[]
  sentence: string
  markers: ResultMarker[]
  context: string
}

export type EngineShare = {
  engine: string
  // Answers on this engine that cited or mentioned the site.
  matched: number
  // Subset of matched answers that linked directly to the site.
  cited: number
  total: number
  // Optional earlier run on the same locked question set once a second check runs.
  previous?: number
}

export type CompetitorShare = {
  name: string
  matched: number
  total: number
  isSelf?: boolean
}

export type AnswersWin = {
  kind: 'answers'
  id: string
  category: 'answers'
  title: string
  metric: string
  checkedOn: string
  previousOn?: string
  country: string
  questions: number
  marginPoints: number
  engines: EngineShare[]
  competitors?: CompetitorShare[]
  sentence: string
  context: string
}

export type ResultWin = WeeklyWin | PageWin | AnswersWin

export type ResultSite = {
  // Anchor on /results, or URL segment for /results/<slug>.
  slug: string
  // The site as people say it, or a neutral label when `anonymous` is true.
  name: string
  // Omitted when `anonymous` is true.
  url?: string
  // True when the site is kept anonymous: no domain, URL or identifying text.
  anonymous?: boolean
  // What kind of product an anonymous site is, such as "B2B property compliance tool".
  type?: string
  // Section heading on /results.
  heading: string
  // Short line under the section heading introducing the charts for this site.
  summary: string
  // Strongest result first; each item gets its own chart in the site's section.
  wins: ResultWin[]
}

export type CustomerWin = ResultSite & {
  // How they asked to be named, such as "Sam, founder of Example", or a neutral role when anonymous.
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

const formatCount = (value: number) => value.toLocaleString('en-US')

export const resultAnchor = (site: ResultSite, win: ResultWin) =>
  `${site.slug}-${win.id}`

export function readWin(site: ResultSite, win: ResultWin) {
  if (site.anonymous && site.url) {
    throw new Error(`${site.name}: an anonymous site must not have a url`)
  }
  if (site.anonymous && win.kind === 'page' && (win.pageUrl || win.pageLabel)) {
    throw new Error(
      `${site.name}: an anonymous page result must not include pageUrl or pageLabel`,
    )
  }

  if (win.kind === 'answers') {
    if (site.anonymous && win.competitors?.length) {
      throw new Error(
        `${site.name}: an anonymous AI answers result must not list competitors`,
      )
    }
    const matched = win.engines.reduce((sum, item) => sum + item.matched, 0)
    const cited = win.engines.reduce((sum, item) => sum + item.cited, 0)
    const total = win.engines.reduce((sum, item) => sum + item.total, 0)
    const sharePct = total > 0 ? Math.round((matched / total) * 100) : 0
    const hasPrevious =
      Boolean(win.previousOn) &&
      win.engines.every((item) => typeof item.previous === 'number')
    const previousMatched = hasPrevious
      ? win.engines.reduce((sum, item) => sum + (item.previous ?? 0), 0)
      : null
    const previousPct =
      previousMatched !== null && total > 0
        ? Math.round((previousMatched / total) * 100)
        : null
    const expected =
      previousMatched !== null
        ? [
            formatCount(previousMatched),
            formatCount(matched),
            formatCount(total),
          ]
        : [formatCount(matched), formatCount(total)]
    for (const token of expected) {
      if (!win.sentence.includes(token)) {
        throw new Error(
          `${site.name} (${win.title}): the sentence needs ${token}`,
        )
      }
    }
    const year = win.checkedOn.slice(0, 4)
    const checkedDay = `${label(win.checkedOn)} ${year}`
    const range =
      hasPrevious && win.previousOn
        ? `${label(win.previousOn)} to ${checkedDay}`
        : `${checkedDay} · ${win.questions} ${win.country} buyer questions · ±${win.marginPoints} pts`
    return {
      kind: 'answers' as const,
      matched,
      cited,
      mentioned: matched - cited,
      total,
      sharePct,
      previousMatched,
      previousPct,
      questions: win.questions,
      country: win.country,
      marginPoints: win.marginPoints,
      from: previousMatched !== null ? formatCount(previousMatched) : undefined,
      to: formatCount(matched),
      headline:
        previousMatched !== null
          ? `${formatCount(previousMatched)} → ${formatCount(matched)} of ${formatCount(total)}`
          : `${formatCount(matched)} of ${formatCount(total)}`,
      range,
      checkedDay,
      engines: win.engines.map((item) => ({
        ...item,
        pct: item.total > 0 ? Math.round((item.matched / item.total) * 100) : 0,
        previousPct:
          typeof item.previous === 'number' && item.total > 0
            ? Math.round((item.previous / item.total) * 100)
            : null,
      })),
      competitors: (win.competitors ?? []).map((item) => ({
        ...item,
        pct: item.total > 0 ? Math.round((item.matched / item.total) * 100) : 0,
      })),
    }
  }

  const weeks = win.values.map((value, index) => {
    const week = addDays(win.start, index * 7)
    return { week, label: label(week), value }
  })

  const at = (iso: string) => {
    const found = weeks.find((week) => week.week === mondayOf(iso))
    if (!found) {
      throw new Error(
        `${site.name} (${win.title}): ${iso} is outside the weeks in results.ts`,
      )
    }
    return found
  }

  const marked = new Set(win.markers.map((marker) => at(marker.date).week))
  const markers = win.markers.map((marker) => ({
    at: at(marker.date).label,
    day: label(marker.date),
    text: marker.text,
  }))
  const columns = weeks.map(({ label: weekLabel, value }) => ({
    label: weekLabel,
    value,
  }))

  const chartTitle =
    win.kind === 'page'
      ? `${site.name}: weekly ${win.unit} to ${site.anonymous || !win.pageLabel ? 'the changed page' : win.pageLabel}`
      : `${site.name}: ${/^(Google|Bing|ChatGPT|Clicky|AI)\b/.test(win.metric) ? win.metric : win.metric.charAt(0).toLowerCase() + win.metric.slice(1)}`

  if (win.kind === 'weekly') {
    const from = at(win.from)
    const to = at(win.to)
    const format = (value: number) =>
      win.percent ? `${formatCount(value)}%` : formatCount(value)
    for (const value of [from.value, to.value]) {
      if (!win.sentence.includes(format(value))) {
        throw new Error(
          `${site.name} (${win.title}): the sentence needs ${format(value)}`,
        )
      }
    }
    const year = to.week.slice(0, 4)
    return {
      kind: 'weekly' as const,
      unit: win.unit,
      chartTitle,
      spark: weeks.map((week) => ({
        value: week.value,
        marked: marked.has(week.week),
        compared: week.week === from.week || week.week === to.week,
        isFrom: week.week === from.week,
        isTo: week.week === to.week,
      })),
      columns,
      markers,
      from: format(from.value),
      to: format(to.value),
      range: `${label(from.week)} to ${label(addDays(to.week, 6))} ${year}`,
      caption:
        'Each column is a week from Monday to Sunday. The marked weeks are when a change went live.',
    }
  }

  // Page 28-day before vs after comparison.
  at(win.changedOn)
  for (const value of [win.before.value, win.after.value]) {
    if (!win.sentence.includes(formatCount(value))) {
      throw new Error(
        `${site.name} (${win.title}): the sentence needs ${formatCount(value)}`,
      )
    }
  }
  const year = win.after.end.slice(0, 4)
  const changeWeek = mondayOf(win.changedOn)
  const beforeRange = `${label(win.before.start)} to ${label(win.before.end)}`
  const afterRange = `${label(win.after.start)} to ${label(win.after.end)}`
  const changedDay = label(win.changedOn)
  return {
    kind: 'page' as const,
    unit: win.unit,
    chartTitle,
    spark: weeks.map((week) => ({
      value: week.value,
      marked: marked.has(week.week),
      compared: week.week >= changeWeek,
      isFrom: false,
      isTo: week.week === weeks[weeks.length - 1]?.week,
    })),
    columns,
    markers,
    from: formatCount(win.before.value),
    to: formatCount(win.after.value),
    beforeValue: win.before.value,
    afterValue: win.after.value,
    beforeRange,
    afterRange,
    changedDay,
    range: `${label(win.before.start)} to ${label(win.after.end)} ${year}`,
    windowNote: `28 days before (${beforeRange}) vs 28 days from ${changedDay} (${afterRange})`,
    caption:
      'Each column is a week from Monday to Sunday for this page, including the weeks after the 28-day window. The marked weeks are when a change went live.',
  }
}

export function readSite(site: ResultSite) {
  const seen = new Set<string>()
  for (const win of site.wins) {
    if (seen.has(win.id)) {
      throw new Error(`${site.name}: duplicate win id "${win.id}"`)
    }
    seen.add(win.id)
  }
  const wins = site.wins.map((win) => ({ win, data: readWin(site, win) }))
  const [lead] = wins
  if (!lead) {
    throw new Error(`${site.name}: each site needs at least one result`)
  }
  return {
    lead,
    more: site.wins.slice(1).map((win) => win.title),
    wins,
  }
}

export type HeroCard = {
  site: ResultSite
  win: ResultWin
  wide: boolean
}

// Interleaves own-site wins for the top grid so each row pairs two different
// sites and mixes Google search, Google AI and Bing cards, while wider
// breakdown cards (live AI answers or 28-day page comparisons) span two
// columns cleanly between pairs.
export function heroCards(sites: ResultSite[]): HeroCard[] {
  const bySlug = new Map(sites.map((site) => [site.slug, site]))
  const isWide = (win: ResultWin) =>
    win.kind === 'page' || win.kind === 'answers'
  const pick = (slug: string, id: string): HeroCard | null => {
    const site = bySlug.get(slug)
    const win = site?.wins.find((item) => item.id === id)
    if (!site || !win) return null
    return { site, win, wide: isWide(win) }
  }
  const planned: Array<[string, string]> = [
    ['seoskill-dev', 'search'],
    ['keep-md', 'chatgpt'],
    ['seoskill-dev', 'chatgpt'],
    ['keep-md', 'bing'],
    ['keep-md', 'ai'],
    ['site-a', 'search'],
    ['seoskill-dev', 'ai'],
    ['indexmysite-app', 'bing'],
    ['keep-md', 'search'],
    ['site-a', 'ai'],
    ['site-b', 'ai'],
    ['indexmysite-app', 'search'],
    ['site-b', 'search'],
    ['indexmysite-app', 'ai'],
    ['site-c', 'ai'],
    ['site-d', 'search'],
    ['site-c', 'search'],
    ['site-d', 'ai'],
  ]
  const used = new Set<string>()
  const cards: HeroCard[] = []
  for (const [slug, id] of planned) {
    const card = pick(slug, id)
    if (card) {
      cards.push(card)
      used.add(`${slug}:${id}`)
    }
  }
  for (const site of sites) {
    for (const win of site.wins) {
      const key = `${site.slug}:${win.id}`
      if (!used.has(key)) {
        cards.push({ site, win, wide: isWide(win) })
      }
    }
  }
  return cards
}

export { ownSites } from './results-sites.ts'

// Approved customer wins. Empty until Ian approves one.
export const customerWins: CustomerWin[] = []

export const resultPaths = () => [
  '/results',
  ...customerWins.map((win) => `/results/${win.slug}`),
]
