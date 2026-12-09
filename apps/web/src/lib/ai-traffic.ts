// Turns the hosted server's AI Overviews and AI Mode breakdown into the
// numbers and sentences the AI traffic checker shows. Pure, so the page
// script only draws. A window Google sent no rows for stays null and is
// worded as missing, never as zero.
import type { AiAction, AiBreakdown } from '@seo/core/commands'
import { countryName } from './countries'

type Totals = { clicks: number; impressions: number }

export type Stat = {
  label: string
  value: string
  // The previous 28 days, or why there is no comparison.
  note: string
}

const whole = (value: number) => Math.round(value).toLocaleString('en-GB')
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

function change(
  now: number,
  before: number | undefined,
  data: AiBreakdown,
): string {
  if (!data.before)
    return `No earlier 28 days yet. Google's data starts ${day(data.dataFrom)}.`
  if (before === undefined) return 'Google reported none in the 28 days before.'
  if (before === 0)
    return now === 0
      ? 'Also 0 in the 28 days before.'
      : 'Up from 0 in the 28 days before.'
  const moved = Math.round(((now - before) / before) * 100)
  if (moved === 0) return `Level with the 28 days before (${whole(before)}).`
  return `${moved > 0 ? '+' : ''}${moved}% against the 28 days before (${whole(before)}).`
}

export function stats(data: AiBreakdown): Stat[] {
  const ai = data.current.ai
  const web = data.current.web
  if (!ai) return []
  const before = data.previous?.ai ?? undefined
  const share = web ? percent(ai.impressions, web.impressions) : null
  const shareBefore =
    data.previous?.ai && data.previous.web
      ? percent(data.previous.ai.impressions, data.previous.web.impressions)
      : null
  return [
    {
      label: 'AI clicks',
      value: whole(ai.clicks),
      note: change(ai.clicks, before?.clicks, data),
    },
    {
      label: 'AI impressions',
      value: whole(ai.impressions),
      note: change(ai.impressions, before?.impressions, data),
    },
    {
      label: 'Share of web search impressions',
      value: share ?? 'Not known',
      note: share
        ? shareBefore
          ? `${shareBefore} in the 28 days before.`
          : 'Of every time Google showed your pages in web search.'
        : 'Google sent no web search totals for these dates.',
    },
    {
      label: 'AI click-through rate',
      value: rate(ctr(ai)),
      note: web
        ? `Against ${rate(ctr(web))} for all of web search.`
        : 'Google sent no web search totals to compare.',
    },
  ]
}

// The few things worth knowing, in plain sentences, from the same numbers.
export function insights(data: AiBreakdown): string[] {
  const ai = data.current.ai
  const web = data.current.web
  if (!ai) return []
  const lines: string[] = []
  const share = web ? percent(ai.impressions, web.impressions) : null
  if (share) {
    lines.push(
      `AI Overviews and AI Mode showed your pages ${whole(ai.impressions)} times in the last 28 days. That is ${share} of your web search impressions. AI impressions already count inside that total.`,
    )
  }
  const aiRate = ctr(ai)
  const webRate = ctr(web)
  if (aiRate !== null && webRate !== null && webRate > 0) {
    const ratio = aiRate / webRate
    lines.push(
      ratio < 0.8
        ? `People click your pages less often from AI answers (${rate(aiRate)}) than from web search overall (${rate(webRate)}). An AI answer often settles the question on the page.`
        : ratio > 1.25
          ? `People click your pages more often from AI answers (${rate(aiRate)}) than from web search overall (${rate(webRate)}). Being cited there pays off for you.`
          : `People click your pages from AI answers at about the same rate (${rate(aiRate)}) as from web search overall (${rate(webRate)}).`,
    )
  }
  const before = data.previous?.ai
  if (data.before && before && before.impressions > 0) {
    const moved = Math.round(
      ((ai.impressions - before.impressions) / before.impressions) * 100,
    )
    const webBefore = data.previous?.web
    const webMoved =
      web && webBefore && webBefore.impressions > 0
        ? Math.round(
            ((web.impressions - webBefore.impressions) /
              webBefore.impressions) *
              100,
          )
        : null
    if (Math.abs(moved) >= 10) {
      lines.push(
        `AI impressions ${moved > 0 ? 'rose' : 'fell'} ${Math.abs(moved)}% against the 28 days before${
          webMoved === null
            ? '.'
            : Math.abs(moved - webMoved) >= 10
              ? `. Web search impressions ${webMoved === 0 ? 'held level' : `${webMoved > 0 ? 'rose' : 'fell'} ${Math.abs(webMoved)}%`} over the same days. Your AI numbers are moving apart from your search traffic.`
              : `. Web search impressions moved ${webMoved >= 0 ? '+' : ''}${webMoved}% over the same days.`
        }`,
      )
    }
  }
  const top = data.pages[0]
  if (top && ai.clicks > 0 && top.clicks > 0) {
    const topShare = percent(top.clicks, ai.clicks)
    lines.push(
      `Your top page earned ${topShare} of your AI clicks.${
        data.pages.length > 1
          ? ` The top ${data.pages.length} pages earned ${percent(
              data.pages.reduce((sum, page) => sum + page.clicks, 0),
              ai.clicks,
            )}.`
          : ''
      }`,
    )
  }
  const country = data.countries[0]
  if (country && ai.impressions > 0) {
    lines.push(
      `${countryName(country.country)} brings ${percent(country.impressions, ai.impressions)} of your AI impressions.`,
    )
  }
  return lines
}

// A page by its path, since every page is on the property's own host. A
// URL that does not parse shows whole.
const pagePath = (page: string) => {
  try {
    const url = new URL(page)
    return `${url.pathname}${url.search}`
  } catch {
    return page
  }
}

export type Finding = {
  label: string
  page: string
  href: string
  numbers: string
  advice: string
}

const LABELS: Record<AiAction['kind'], string> = {
  low_ctr: 'Shown in AI answers, rarely clicked',
  falling: 'Losing AI impressions',
  missing: 'Big in web search, no AI impressions reported',
}
const ADVICE: Record<AiAction['kind'], string> = {
  low_ctr:
    "The AI answer may settle the question before anyone clicks. Give people a reason to visit that a summary can't give, such as your own data, a tool or a worked example.",
  falling:
    'Check whether the page changed, and which pages AI answers cite now for the same question.',
  missing:
    'Check what AI answers say for its main question and which pages they cite instead.',
}

function actionNumbers(action: AiAction): string {
  const ai = action.ai
  const web = action.web
  if (action.kind === 'low_ctr' && ai && web) {
    return `Shown ${whole(ai.impressions)} times in AI answers and clicked ${rate(ctr(ai))} of the time, against ${rate(ctr(web))} in web search.`
  }
  if (action.kind === 'falling' && action.aiBefore) {
    return ai
      ? `AI impressions fell from ${whole(action.aiBefore.impressions)} to ${whole(ai.impressions)} against the 28 days before.`
      : `${whole(action.aiBefore.impressions)} AI impressions in the 28 days before. Google reported none in the last 28.`
  }
  return `${whole(web?.impressions ?? 0)} web search impressions in the last 28 days. Google reported no AI impressions for it.`
}

// The pages to work on first, the headline over them and the text the
// agent prompt gets in place of its placeholder.
export function findings(data: AiBreakdown): {
  headline: string
  subline: string
  items: Finding[]
  prompt: string
} {
  const items = data.actions.map((action) => ({
    label: LABELS[action.kind],
    page: pagePath(action.page),
    href: action.page,
    numbers: actionNumbers(action),
    advice: ADVICE[action.kind],
  }))
  const first = data.actions[0]
  const count = (kind: AiAction['kind']) =>
    data.actions.filter((action) => action.kind === kind).length
  const n = first ? count(first.kind) : 0
  const headline = !first
    ? 'No page stands out yet'
    : first.kind === 'low_ctr'
      ? `${n === 1 ? '1 page shows in AI answers but rarely gets' : `${n} pages show in AI answers but rarely get`} the click`
      : first.kind === 'falling'
        ? `${n === 1 ? '1 page is' : `${n} pages are`} losing AI impressions`
        : `${n === 1 ? '1 of your biggest pages has' : `${n} of your biggest pages have`} no AI impressions reported`
  const subline = first
    ? "Picked from Google's AI rows next to your web search rows for the same 28 days. They are leads to check before you change anything."
    : 'No page has a much lower click rate in AI answers than in web search, a drop in AI impressions, or big web search numbers with no AI impressions. Your agent can still check what AI answers say about your top pages.'
  const prompt = data.actions.length
    ? `these pages from my Search Console AI data: ${data.actions
        .map(
          (action) =>
            `${action.page} (${actionNumbers(action)
              .replace(/\.$/, '')
              .replace(/^Shown/, 'shown')})`,
        )
        .join('; ')}`
    : ''
  return { headline, subline, items, prompt }
}

// Rows for the two top lists, with each row's share of the AI total.
export function topRows(
  data: AiBreakdown,
  kind: 'pages' | 'countries',
): {
  name: string
  href?: string
  clicks: string
  impressions: string
  share: string
}[] {
  const total = data.current.ai?.impressions ?? 0
  return kind === 'pages'
    ? data.pages.map((row) => ({
        name: pagePath(row.page),
        href: row.page,
        clicks: whole(row.clicks),
        impressions: whole(row.impressions),
        share: percent(row.impressions, total) ?? '',
      }))
    : data.countries.map((row) => ({
        name: countryName(row.country),
        clicks: whole(row.clicks),
        impressions: whole(row.impressions),
        share: percent(row.impressions, total) ?? '',
      }))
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
