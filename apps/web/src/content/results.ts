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
    for (const value of [from.value, to.value]) {
      if (!win.sentence.includes(formatCount(value))) {
        throw new Error(
          `${site.name} (${win.title}): the sentence needs ${formatCount(value)}`,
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
      from: formatCount(from.value),
      to: formatCount(to.value),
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

export const ownSites: ResultSite[] = [
  {
    slug: 'seoskill-dev',
    name: 'seoskill.dev',
    url: 'https://seoskill.dev',
    heading: 'seoskill.dev grew after its free tools went live',
    summary:
      'Clicks from Google searches that don’t mention seoskill.dev reached 203 a week, Google AI Overviews and AI Mode impressions rose to 788, and Clicky visits from ChatGPT grew from 2 to 29 a week.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-07-13',
        values: [
          1, 5, 1, 2, 8, 12, 13, 10, 29, 26, 93, 43, 25, 33, 78, 64, 98, 150,
          134, 112, 203,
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
        kind: 'weekly',
        id: 'chatgpt',
        category: 'chatgpt',
        title: 'Visits from ChatGPT',
        metric: 'Clicky visits a week from ChatGPT',
        unit: 'visits',
        start: '2026-08-03',
        values: [6, 0, 1, 1, 2, 1, 1, 3, 0, 0, 2, 3, 40, 12, 18, 10, 17, 29],
        from: '2026-10-12',
        to: '2026-11-30',
        sentence:
          'seoskill.dev got 29 Clicky visits from ChatGPT in the week of 30 November, up from 2 in the week before five more free tools went live on 21 October.',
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
          'Measured as visits from chatgpt.com in seoskill.dev’s own Clicky analytics, Monday to Sunday. Visits spiked to 40 in the week of 26 October after the new tools went live, stayed between 10 and 18 through November, and reached 29 in the week of 30 November. Clicky counts people who click a link in ChatGPT and send a referrer, not answers read without clicking.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Impressions in Google AI Overviews and AI Mode',
        metric: 'Impressions a week in Google AI Overviews and AI Mode',
        unit: 'impressions',
        start: '2026-07-13',
        values: [
          0, 0, 2, 5, 27, 12, 41, 37, 62, 81, 154, 123, 72, 111, 239, 226, 431,
          590, 697, 604, 788,
        ],
        from: '2026-10-12',
        to: '2026-11-30',
        sentence:
          'seoskill.dev got 788 impressions in Google AI Overviews and AI Mode in the week of 30 November, up from 111 in the week before five more free tools went live on 21 October.',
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
          'Clicks from Google AI Overviews and AI Mode went from 1 to 25 a week over the same weeks. Google counts these inside web search, so they are not added on top of the clicks above. Impressions fell to 604 in the week of 23 November before climbing again, and Google’s November core update ran from 10 to 24 November.',
      },
    ],
  },
  {
    slug: 'keep-md',
    name: 'keep.md',
    url: 'https://keep.md',
    heading: 'keep.md’s clicks came back with its X tools',
    summary:
      'After its X tools moved to ilo.so in August and came back in November, Google clicks from searches that don’t mention keep.md reached 16,632 a week, Google AI clicks reached 1,814, Clicky visits from ChatGPT rose from 266 to 816, and Bing clicks climbed from 23 to 60 after peaking at 113.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-06-01',
        values: [
          924, 1331, 2070, 3219, 2946, 2985, 2767, 2464, 2009, 2509, 174, 172,
          203, 232, 266, 356, 471, 429, 528, 586, 581, 571, 570, 2178, 10222,
          11587, 16632,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 16,632 Google clicks in the week of 30 November from searches that don’t mention it, up from 570 in the week before its X tools came back from ilo.so.',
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
          'These are Google’s own count of searches that don’t mention keep.md (16,709 total Google clicks in the week of 30 November). The tools had their own clicks on ilo.so from August, so the chart shows where that traffic landed as much as how much new traffic the move made. Google’s November core update ran from 10 to 24 November, the same weeks, and can explain part of the rise.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Clicks from Google AI Overviews and AI Mode',
        metric: 'Clicks a week from Google AI Overviews and AI Mode',
        unit: 'clicks',
        start: '2026-06-01',
        values: [
          201, 237, 306, 404, 342, 519, 418, 339, 241, 378, 61, 56, 93, 107,
          111, 149, 167, 187, 208, 211, 206, 167, 144, 324, 1381, 1303, 1814,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 1,814 clicks from Google AI Overviews and AI Mode in the week of 30 November, up from 144 in the week before its X tools came back from ilo.so.',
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
          'Impressions in Google AI Overviews and AI Mode went from 7,191 to 61,595 a week over the same weeks. Google counts these inside web search (16,709 total Google clicks that week), so they are not added on top of the clicks above. The jump came the same week the X tools returned from ilo.so on 13 November, and those tools had their own clicks on ilo.so from August, so the chart shows where that traffic landed as much as how much new traffic the move made. Google’s November core update ran from 10 to 24 November, the same weeks, and can explain part of the rise.',
      },
      {
        kind: 'weekly',
        id: 'chatgpt',
        category: 'chatgpt',
        title: 'Visits from ChatGPT',
        metric: 'Clicky visits a week from ChatGPT',
        unit: 'visits',
        start: '2026-06-01',
        values: [
          266, 459, 603, 270, 382, 241, 164, 121, 110, 72, 51, 61, 73, 120, 112,
          162, 102, 128, 104, 58, 251, 389, 266, 402, 686, 794, 816,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 816 Clicky visits from ChatGPT in the week of 30 November, up from 266 in the week before its X tools came back from ilo.so and above its earlier June high of 603.',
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
          'Measured as visits from chatgpt.com in keep.md’s own Clicky analytics, Monday to Sunday (827 total Clicky AI visits that week including 9 from Gemini and 1 from Perplexity). Visits had already climbed from 58 in mid-October to 389 in late October before the X tools returned on 13 November, and moved past the June high of 603 afterward. Clicky counts people who click a link in ChatGPT and send a referrer, not answers read without clicking.',
      },
      {
        kind: 'weekly',
        id: 'bing',
        category: 'bing',
        title: 'Bing clicks a week',
        metric: 'Bing clicks a week',
        unit: 'clicks',
        start: '2026-10-19',
        values: [12, 14, 23, 8, 73, 113, 60],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 60 Bing clicks in the week of 30 November, after peaking at 113 the week before, up from 23 in the week before its X tools came back from ilo.so.',
        markers: [
          {
            date: '2026-11-13',
            text: 'The X tools came back to keep.md at their old addresses, with six more from ilo.so.',
          },
        ],
        context:
          'Bing impressions rose from 1,808 to 3,083 a week over the same weeks, peaking at 4,724 in the week of 23 November. Bing Webmaster Tools lists only its top pages, grouped by week, so pages missing from Bing’s list are unknown rather than zero. Most of the Bing clicks went to the X tools moved back from ilo.so on 13 November.',
      },
    ],
  },
  {
    slug: 'indexmysite-app',
    name: 'indexmysite.app',
    url: 'https://indexmysite.app',
    heading: 'indexmysite.app’s clicks after its indexing guides went live',
    summary:
      'Weekly Google clicks climbed from 12 to 41 after its indexing guides and free tools went live, Google AI impressions rose from 12 to 68, and Bing impressions reached 134 a week.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Google clicks a week',
        metric: 'Google clicks a week',
        unit: 'clicks',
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
          'Impressions went from 352 to 2,208 a week over the same weeks. Google does not yet separate searches that mention this site from searches that don’t, so that split is missing here rather than zero. 41 clicks is still a small number, so one good or bad week moves the line a lot. Its first weeks in September got more clicks than October, with no change marked against them, and Google’s November core update ran from 10 to 24 November.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Impressions in Google AI Overviews and AI Mode',
        metric: 'Impressions a week in Google AI Overviews and AI Mode',
        unit: 'impressions',
        start: '2026-09-21',
        values: [1, 35, 10, 6, 4, 12, 10, 17, 44, 50, 68],
        from: '2026-10-26',
        to: '2026-11-30',
        sentence:
          'indexmysite.app got 68 impressions in Google AI Overviews and AI Mode in the week of 30 November, up from 12 in the week before its indexing guides went live on 4 November.',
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
          'Clicks from Google AI Overviews and AI Mode stayed between 0 and 5 a week, which is too few to judge yet, so this chart shows impressions instead. Google counts these inside web search, so they are already included in the total above, and Google’s November core update ran from 10 to 24 November.',
      },
      {
        kind: 'weekly',
        id: 'bing',
        category: 'bing',
        title: 'Bing impressions a week',
        metric: 'Bing impressions a week',
        unit: 'impressions',
        start: '2026-10-19',
        values: [0, 8, 3, 31, 50, 96, 134],
        from: '2026-10-26',
        to: '2026-11-30',
        sentence:
          'indexmysite.app got 134 Bing impressions in the week of 30 November, up from 8 in the week before its indexing guides went live on 4 November.',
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
          'Clicks from Bing stayed between 0 and 4 a week across these seven weeks, which is too few to judge yet, so this chart shows impressions instead. Bing Webmaster Tools lists only its top pages, grouped by week; pages missing from Bing’s list are unknown, not zero.',
      },
    ],
  },
  {
    slug: 'site-a',
    name: 'Site A',
    anonymous: true,
    type: 'B2C healthcare tool',
    heading: 'Site A’s clicks jumped after its main pages were rebuilt',
    summary:
      'A healthcare tool I run, kept anonymous here. Clicks from searches that don’t mention it reached 1,809 a week, and 797 of its 1,823 Google clicks that week came from Google AI Overviews and AI Mode.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          5, 1, 3, 0, 0, 0, 1, 36, 155, 140, 180, 191, 179, 166, 213, 372, 1471,
          1809,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'Site A got 1,809 Google clicks in the week of 30 November from searches that don’t mention it, up from 166 in the week of 2 November.',
        markers: [
          {
            date: '2026-11-21',
            text: 'The main pages were rebuilt, new tool pages went live and titles and short answers were rewritten.',
          },
          {
            date: '2026-11-26',
            text: 'New pages went live for topics competing sites ranked for.',
          },
        ],
        context:
          'These are Google’s own count of searches that don’t mention the site (1,823 total Google clicks in the week of 30 November). Clicks had already risen from 1 to 191 a week in late September with no change marked on those dates, and Google’s November core update ran from 10 to 24 November alongside the 21 November rebuild.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Clicks from Google AI Overviews and AI Mode',
        metric: 'Clicks a week from Google AI Overviews and AI Mode',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          0, 1, 0, 0, 0, 0, 0, 10, 37, 24, 39, 46, 49, 40, 72, 129, 501, 797,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'Site A got 797 clicks from Google AI Overviews and AI Mode in the week of 30 November, up from 40 in the week of 2 November.',
        markers: [
          {
            date: '2026-11-21',
            text: 'The main pages were rebuilt, new tool pages went live and titles and short answers were rewritten.',
          },
          {
            date: '2026-11-26',
            text: 'New pages went live for topics competing sites ranked for.',
          },
        ],
        context:
          'Impressions in Google AI Overviews and AI Mode rose from 3,087 to 26,528 a week over the same weeks, and AI features accounted for 44% of its 1,823 Google clicks in the week of 30 November. Google counts these inside web search, so they are not added on top of the clicks above, and Google’s November core update ran from 10 to 24 November.',
      },
    ],
  },
  {
    slug: 'site-b',
    name: 'Site B',
    anonymous: true,
    type: 'B2B property compliance tool',
    heading: 'Site B’s clicks climbed after new pages went live',
    summary:
      'A property compliance tool I run for landlords and letting agents, kept anonymous here. Clicks from searches that don’t mention it rose from 85 to 368 a week, and 208 of its 370 Google clicks that week came from Google AI Overviews and AI Mode.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          106, 81, 115, 100, 90, 135, 128, 135, 145, 76, 94, 85, 176, 201, 207,
          324, 289, 368,
        ],
        from: '2026-10-19',
        to: '2026-11-30',
        sentence:
          'Site B got 368 Google clicks in the week of 30 November from searches that don’t mention it, up from 85 in the week of 19 October.',
        markers: [
          {
            date: '2026-09-02',
            text: 'New pages went live and the page layout was updated.',
          },
          {
            date: '2026-10-19',
            text: 'New guide pages went live and site checks were added.',
          },
          {
            date: '2026-11-19',
            text: 'Page copy was updated and a new feature went live.',
          },
        ],
        context:
          'These are Google’s own count of searches that don’t mention the site (370 total Google clicks in the week of 30 November). Clicks fell in early October and again in the week of 23 November before reaching 368. Google’s November core update ran from 10 to 24 November.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Clicks from Google AI Overviews and AI Mode',
        metric: 'Clicks a week from Google AI Overviews and AI Mode',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          27, 20, 24, 19, 20, 55, 33, 56, 41, 20, 33, 26, 93, 112, 114, 180,
          170, 208,
        ],
        from: '2026-10-19',
        to: '2026-11-30',
        sentence:
          'Site B got 208 clicks from Google AI Overviews and AI Mode in the week of 30 November, up from 26 in the week of 19 October.',
        markers: [
          {
            date: '2026-09-02',
            text: 'New pages went live and the page layout was updated.',
          },
          {
            date: '2026-10-19',
            text: 'New guide pages went live and site checks were added.',
          },
          {
            date: '2026-11-19',
            text: 'Page copy was updated and a new feature went live.',
          },
        ],
        context:
          'Impressions in Google AI Overviews and AI Mode rose from 787 to 4,156 a week over the same weeks, and AI features accounted for 56% of its 370 Google clicks in the week of 30 November. Google counts these inside web search, so they are not added on top of the clicks above, and Google’s November core update ran from 10 to 24 November.',
      },
    ],
  },
]

// Approved customer wins. Empty until Ian approves one.
export const customerWins: CustomerWin[] = []

export const resultPaths = () => [
  '/results',
  ...customerWins.map((win) => `/results/${win.slug}`),
]
