// Turns the hosted server's AI Overviews and AI Mode breakdown into the
// AI traffic checker's story: one section per finding, each with a title
// that states it, a sentence on what it means and the rows behind it, then
// the pages to fix. Pure, so the page script only draws. A window Google sent no rows for stays null and is
// worded as missing, never as zero.
import type { AiAction, AiBreakdown } from '@seo/core/commands'
import { countryName } from './countries'

type Totals = { clicks: number; impressions: number }

export const whole = (value: number) =>
  Math.round(value).toLocaleString('en-GB')
// A count with its noun, singular for exactly 1.
export const count = (value: number, one: string, many = `${one}s`) =>
  `${whole(value)} ${Math.round(value) === 1 ? one : many}`
const percent = (part: number, of: number) => {
  if (of <= 0) return null
  const share = (part / of) * 100
  if (share > 0 && share < 1) return 'under 1%'
  return `${share < 10 ? share.toFixed(1).replace(/\.0$/, '') : Math.round(share)}%`
}
const ctr = (totals: Totals | null) =>
  totals && totals.impressions > 0
    ? (totals.clicks / totals.impressions) * 100
    : null
const rate = (value: number | null) =>
  value === null
    ? 'none'
    : `${value < 10 ? value.toFixed(1) : Math.round(value)}%`

export const propertyLabel = (property: string) =>
  property.replace(/^sc-domain:/, '').replace(/^sc-creator-profile:/, '')

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

export const dates = (range: { startDate: string; endDate: string }) =>
  `${day(range.startDate)} to ${day(range.endDate)}`

// A page by its path, since every page is on the property's own host. A
// URL that does not parse shows whole.
export const pagePath = (page: string) => {
  try {
    const url = new URL(page)
    return `${url.pathname}${url.search}`
  } catch {
    return page
  }
}

// Signed percentage change, or null when there is nothing to compare.
export const moved = (now: number, before: number | undefined) =>
  before ? Math.round(((now - before) / before) * 100) : null
export const upDown = (change: number) =>
  change === 0 ? 'level' : `${change > 0 ? 'up' : 'down'} ${Math.abs(change)}%`

export type Row = {
  title: string
  text?: string
  value?: string
  href?: string
}

export type Section = {
  key: string
  title: string
  text: string
  rows: Row[]
  // The daily line goes under this section.
  chart?: boolean
}

const FIX: Record<
  AiAction['kind'],
  { title: (n: number) => string; text: (n: number) => string }
> = {
  low_ctr: {
    title: (n) =>
      n === 1
        ? '1 page gets seen in AI answers but rarely clicked'
        : `${n} pages get seen in AI answers but rarely clicked`,
    text: (n) =>
      `The AI answer may already tell people enough. Give ${n === 1 ? 'this page' : 'these pages'} a reason to visit, such as your own data, a tool or a worked example.`,
  },
  falling: {
    title: (n) =>
      n === 1
        ? '1 page is showing up less in AI answers'
        : `${n} pages are showing up less in AI answers`,
    text: (n) =>
      `Check whether ${n === 1 ? 'the page' : 'each page'} changed, and which pages AI answers show now instead.`,
  },
  missing: {
    title: (n) =>
      n === 1
        ? "1 of your top search pages doesn't show up in AI answers"
        : `${n} of your top search pages don't show up in AI answers`,
    text: (n) =>
      `Google reported no AI impressions for ${n === 1 ? 'it' : 'them'} in the last 28 days. Check what AI answers say for the same questions, and which pages they show instead.`,
  },
}

export function actionNumbers(action: AiAction): string {
  const ai = action.ai
  const web = action.web
  if (action.kind === 'low_ctr' && ai && web) {
    return `Seen ${count(ai.impressions, 'time')} in AI answers and clicked ${rate(ctr(ai))} of the time. From normal search results it's ${rate(ctr(web))}.`
  }
  if (action.kind === 'falling' && action.aiBefore) {
    return ai
      ? `AI impressions fell from ${whole(action.aiBefore.impressions)} to ${whole(ai.impressions)}.`
      : `${count(action.aiBefore.impressions, 'AI impression')} in the 28 days before, and Google reported none in the last 28.`
  }
  return `${count(web?.impressions ?? 0, 'search impression')}, and Google reported no AI impressions.`
}

// The story, in reading order: what AI answers sent, how often people
// click, whether AI moved apart from search, which pages and countries it
// comes from, then the pages to fix. A section with nothing to say is
// left out.
export function story(data: AiBreakdown): Section[] {
  const ai = data.current.ai
  if (!ai) return []
  const web = data.current.web
  const before = data.previous?.ai ?? null
  const webBefore = data.previous?.web ?? null
  const name = propertyLabel(data.property)
  const sections: Section[] = []

  const clicksMoved = data.before ? moved(ai.clicks, before?.clicks) : null
  const share = web ? percent(ai.impressions, web.impressions) : null
  const shareBefore =
    before && webBefore
      ? percent(before.impressions, webBefore.impressions)
      : null
  sections.push({
    key: 'overview',
    title: `AI Overviews and AI Mode sent ${name} ${count(ai.clicks, 'click')} in the last 28 days`,
    text: `${clicksMoved === null ? `Google's AI data starts ${day(data.dataFrom)}, so there are no earlier 28 days to compare yet.` : clicksMoved === 0 ? 'That is the same as the 28 days before.' : `That is ${upDown(clicksMoved)} on the 28 days before.`} Google showed your pages ${count(ai.impressions, 'time')} in these AI answers from ${dates(data.range)}${share ? `. That is ${share} of all the times it showed them in search${shareBefore ? `, against ${shareBefore} the 28 days before` : ''}` : ''}. These clicks also count in your normal Search Console totals.`,
    rows: [
      {
        title: 'AI clicks',
        value: whole(ai.clicks),
        text: before ? `${whole(before.clicks)} the 28 days before` : undefined,
      },
      {
        title: 'AI impressions',
        value: whole(ai.impressions),
        text: before
          ? `${whole(before.impressions)} the 28 days before`
          : undefined,
      },
    ],
    chart: data.days.length > 1,
  })

  const aiRate = ctr(ai)
  const webRate = ctr(web)
  if (aiRate !== null && webRate !== null && webRate > 0) {
    const ratio = aiRate / webRate
    sections.push({
      key: 'ctr',
      title:
        ratio > 1.25
          ? 'People click your pages more often in AI answers than in search results'
          : ratio < 0.8
            ? 'People click your pages less often in AI answers than in search results'
            : 'People click your pages about as often in AI answers as in search results',
      text:
        ratio > 1.25
          ? `When an AI answer shows one of your pages, ${rate(aiRate)} of people click it. In search results overall, ${rate(webRate)} do. Each time an AI answer shows you is worth more clicks than a normal result.`
          : ratio < 0.8
            ? `When an AI answer shows one of your pages, ${rate(aiRate)} of people click it. In search results overall, ${rate(webRate)} do. The AI answer often tells people enough, so they don't need to visit.`
            : `When an AI answer shows one of your pages, ${rate(aiRate)} of people click it. In search results overall, ${rate(webRate)} do.`,
      rows: [
        { title: 'Clicked from AI answers', value: rate(aiRate) },
        { title: 'Clicked from all search results', value: rate(webRate) },
      ],
    })
  }

  const aiMoved = before ? moved(ai.impressions, before.impressions) : null
  const webMoved =
    web && webBefore ? moved(web.impressions, webBefore.impressions) : null
  if (
    aiMoved !== null &&
    webMoved !== null &&
    Math.abs(aiMoved - webMoved) >= 10
  ) {
    const faster = aiMoved > webMoved
    sections.push({
      key: 'apart',
      title: faster
        ? 'AI answers are growing faster than your search traffic'
        : 'AI answers are falling behind your search traffic',
      text: faster
        ? `Your AI impressions went ${upDown(aiMoved)} on the 28 days before. Your search impressions went ${upDown(webMoved)}. What AI answers say about you matters more each month.`
        : `Your AI impressions went ${upDown(aiMoved)} on the 28 days before. Your search impressions went ${upDown(webMoved)}. Google is showing your pages in AI answers less often.`,
      rows: [
        {
          title: 'AI impressions',
          value: upDown(aiMoved),
          text: `${whole(before?.impressions ?? 0)} to ${whole(ai.impressions)}`,
        },
        {
          title: 'Search impressions',
          value: upDown(webMoved),
          text: `${whole(webBefore?.impressions ?? 0)} to ${whole(web?.impressions ?? 0)}`,
        },
        ...(before?.clicks && webBefore?.clicks && web
          ? [
              {
                title: 'AI clicks',
                value: upDown(moved(ai.clicks, before.clicks) ?? 0),
                text: `${whole(before.clicks)} to ${whole(ai.clicks)}, ${rate(ctr(before))} to ${rate(ctr(ai))} clicked`,
              },
              {
                title: 'Search clicks',
                value: upDown(moved(web.clicks, webBefore.clicks) ?? 0),
                text: `${whole(webBefore.clicks)} to ${whole(web.clicks)}, ${rate(ctr(webBefore))} to ${rate(ctr(web))} clicked`,
              },
            ]
          : []),
      ],
    })
  }

  if (data.pages.length && ai.clicks > 0) {
    const topShare = (data.pages[0]?.clicks ?? 0) / ai.clicks
    const tenShare =
      data.pages.reduce((sum, page) => sum + page.clicks, 0) / ai.clicks
    const n = data.pages.length
    const many = n >= 10 && tenShare < 0.5
    // A home page that leads is expected: AI answers often link it when
    // someone asks about the brand by name.
    const home = pagePath(data.pages[0]?.page ?? '') === '/'
    const rest = n > 1 ? percent(tenShare - topShare, 1) : null
    sections.push({
      key: 'pages',
      title: many
        ? 'Your AI clicks are spread across many pages'
        : home && topShare >= 0.3
          ? `Your home page gets ${topShare >= 0.5 ? 'most' : 'a big share'} of your AI clicks`
          : topShare >= 0.3
            ? 'One page gets a big share of your AI clicks'
            : 'A handful of pages get most of your AI clicks',
      text: many
        ? `Your top page gets ${percent(topShare, 1)} of your AI clicks. Your top ${n} together get ${percent(tenShare, 1)}. No single page matters much on its own, so changes that apply to many pages at once will help most.`
        : home && topShare >= 0.3
          ? `Your home page gets ${percent(topShare, 1)} of your AI clicks, which is normal for a brand.${rest ? ` Your next ${n - 1} ${n - 1 === 1 ? 'page gets' : 'pages get'} ${rest}, and that's where you can grow.` : ''}`
          : `Your top page gets ${percent(topShare, 1)} of your AI clicks.${n > 1 ? ` Your top ${n} together get ${percent(tenShare, 1)}.` : ''} Improving ${n === 1 ? 'this page' : 'these pages'} will help your AI clicks the most.`,
      rows: data.pages.map((page) => ({
        title: pagePath(page.page),
        href: page.page,
        value: count(page.clicks, 'click'),
        text: `${count(page.impressions, 'AI impression')}, ${rate(ctr(page))} clicked`,
      })),
    })
  }

  const country = data.countries[0]
  if (country && ai.impressions > 0) {
    const lead = country.impressions / ai.impressions
    const place = countryName(country.country)
    sections.push({
      key: 'countries',
      title:
        lead >= 0.8
          ? 'Almost all your AI impressions come from one country'
          : 'Your AI impressions come from several countries',
      text: `${percent(country.impressions, ai.impressions)} of your AI impressions come from ${place}. AI answers differ by country, so check the ones you care about.`,
      rows: data.countries.slice(0, 5).map((row) => ({
        title: countryName(row.country),
        value: count(row.clicks, 'click'),
        text: `${count(row.impressions, 'AI impression')} (${percent(row.impressions, ai.impressions)} of the total), ${rate(ctr(row))} clicked`,
      })),
    })
  }

  for (const kind of ['low_ctr', 'falling', 'missing'] as const) {
    const actions = data.actions.filter((action) => action.kind === kind)
    if (!actions.length) continue
    sections.push({
      key: `fix-${kind}`,
      title: FIX[kind].title(actions.length),
      text: FIX[kind].text(actions.length),
      rows: actions.map((action) => ({
        title: pagePath(action.page),
        href: action.page,
        text: actionNumbers(action),
      })),
    })
  }
  return sections
}

// What the agent prompt gets in place of its placeholder: the pages to
// fix with their numbers, or nothing to keep the general wording.
export function promptPages(data: AiBreakdown): string {
  return data.actions.length
    ? `these pages from my Search Console AI data: ${data.actions
        .map(
          (action) =>
            `${action.page} (${actionNumbers(action)
              .replace(/\.$/, '')
              .replace(/^Shown/, 'shown')})`,
        )
        .join('; ')}`
    : ''
}

// The daily AI line as an SVG string. A day Google sent no row for breaks
// the line instead of dropping to zero.
export function dailyChart(
  data: AiBreakdown,
  metric: 'clicks' | 'impressions',
  width: number,
  height = 220,
): string {
  const left = 44
  const right = 8
  const top = 10
  const bottom = 24
  const days = data.days
  if (days.length < 2) return ''
  const values = days.map((item) => item.ai?.[metric] ?? null)
  const max = Math.max(1, ...values.map((value) => value ?? 0))
  const x = (index: number) =>
    left + (index / (days.length - 1)) * (width - left - right)
  const y = (value: number) => top + (1 - value / max) * (height - top - bottom)
  let path = ''
  let open = false
  values.forEach((value, index) => {
    if (value === null) {
      open = false
      return
    }
    path += `${open ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`
    open = true
  })
  const ticks = [0, max / 2, max].map(
    (value) =>
      `<line x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}" stroke="var(--border)" stroke-width="1"/><text x="${left - 6}" y="${y(value) + 4}" text-anchor="end" font-size="11" fill="var(--foreground-muted)">${whole(value)}</text>`,
  )
  const months: string[] = []
  days.forEach((item, index) => {
    if (!item.date.endsWith('-01')) return
    const label = new Date(`${item.date}T12:00:00Z`).toLocaleDateString(
      'en-GB',
      { month: 'short', timeZone: 'UTC' },
    )
    months.push(
      `<text x="${x(index)}" y="${height - 6}" text-anchor="middle" font-size="11" fill="var(--foreground-muted)">${label}</text>`,
    )
  })
  const range = days.findIndex((item) => item.date >= data.range.startDate)
  const shade =
    range > 0
      ? `<rect x="${x(range)}" y="${top}" width="${width - right - x(range)}" height="${height - top - bottom}" fill="var(--primary)" opacity="0.06"/>`
      : ''
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${shade}${ticks.join('')}${months.join('')}<path d="${path}" fill="none" stroke="var(--primary)" stroke-width="1.75" stroke-linejoin="round"/></svg>`
}
