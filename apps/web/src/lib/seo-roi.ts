// The SEO ROI calculator's forecast. It runs in the browser: searches with
// their monthly volume and a target position in, visits, sign-ups,
// customers, revenue, cost and the payback month out, for a low, likely
// and high case. Every input is the visitor's to change.

// Share of non-brand searches that click the result at each position:
// Advanced Web Ranking's CTR study, Google US, all devices. Ian's post on
// CTR by position compares his own sites with these same figures.
export const ROI_CTR: Record<number, number> = {
  1: 0.1938,
  2: 0.0964,
  3: 0.0602,
  4: 0.0388,
  5: 0.0268,
  6: 0.0186,
  7: 0.0137,
  8: 0.011,
  9: 0.0094,
  10: 0.0081,
}

export const CTR_STUDY = 'https://www.advancedwebranking.com/seo/organic-ctr'

// How much lower the click-through rate is at each position when Google
// shows an AI Overview: Ahrefs' study of 300,000 keywords, December 2025
// against December 2023.
export const AI_OVERVIEW_CUT: Record<number, number> = {
  1: 0.58,
  2: 0.508,
  3: 0.464,
  4: 0.388,
  5: 0.326,
  6: 0.305,
  7: 0.297,
  8: 0.288,
  9: 0.297,
  10: 0.194,
}

export const AI_OVERVIEW_STUDY =
  'https://ahrefs.com/blog/ai-overviews-reduce-clicks-update'

// The low and high cases scale visits only, so the gap between cases is
// easy to read: half the likely traffic, and half as much again.
export const ROI_CASES = { low: 0.5, likely: 1, high: 1.5 } as const
export type RoiCase = keyof typeof ROI_CASES

export const ROI_MONTHS = 24

// A starting target position from keyword difficulty (0 to 100). A guess
// the visitor can change on each row.
export const positionFromDifficulty = (difficulty: number | null) => {
  if (difficulty === null) return 5
  if (difficulty < 15) return 3
  if (difficulty < 30) return 5
  if (difficulty < 50) return 7
  return 10
}

export type RoiRow = {
  keyword: string
  // Monthly searches, or null when no figure is known.
  volume: number | null
  position: number
  aiOverview: boolean
}

export type RoiInput = {
  rows: RoiRow[]
  // Visits that sign up, and sign-ups that become paying customers, 0 to 1.
  signupRate: number
  paidRate: number
  // Revenue a paying customer brings a month, and how many months they stay.
  revenue: number
  lifetime: number
  // Months until the target positions are reached.
  ramp: number
  // What the SEO work costs a month.
  cost: number
}

export type RoiMonth = {
  month: number
  visits: number
  signups: number
  newCustomers: number
  customers: number
  revenue: number
  totalRevenue: number
  totalCost: number
}

export type RoiCaseResult = {
  months: RoiMonth[]
  // First month total revenue covers total cost, or null within 24 months.
  payback: number | null
  // (revenue - cost) / cost over the 24 months.
  roi: number
}

export const clickRate = (position: number, aiOverview: boolean) => {
  const at = Math.min(10, Math.max(1, Math.round(position)))
  return ROI_CTR[at] * (aiOverview ? 1 - AI_OVERVIEW_CUT[at] : 1)
}

// Visits a month for one search once its target position is reached.
export const rowVisits = (row: RoiRow) =>
  row.volume === null ? 0 : row.volume * clickRate(row.position, row.aiOverview)

function runCase(input: RoiInput, scale: number): RoiCaseResult {
  const fullVisits =
    input.rows.reduce((sum, row) => sum + rowVisits(row), 0) * scale
  const ramp = Math.max(1, input.ramp)
  // Each month a customer stays with 1 / lifetime chance of leaving.
  const keep = input.lifetime > 0 ? 1 - 1 / input.lifetime : 0
  const months: RoiMonth[] = []
  let customers = 0
  let totalRevenue = 0
  let payback: number | null = null
  for (let month = 1; month <= ROI_MONTHS; month++) {
    const visits = fullVisits * Math.min(1, month / ramp)
    const signups = visits * input.signupRate
    const newCustomers = signups * input.paidRate
    customers = customers * keep + newCustomers
    const revenue = customers * input.revenue
    totalRevenue += revenue
    const totalCost = input.cost * month
    if (payback === null && totalCost > 0 && totalRevenue >= totalCost) {
      payback = month
    }
    months.push({
      month,
      visits,
      signups,
      newCustomers,
      customers,
      revenue,
      totalRevenue,
      totalCost,
    })
  }
  const last = months[months.length - 1]
  return {
    months,
    payback,
    roi:
      last.totalCost > 0
        ? (last.totalRevenue - last.totalCost) / last.totalCost
        : 0,
  }
}

export function forecastRoi(input: RoiInput) {
  return {
    low: runCase(input, ROI_CASES.low),
    likely: runCase(input, ROI_CASES.likely),
    high: runCase(input, ROI_CASES.high),
  } satisfies Record<RoiCase, RoiCaseResult>
}

// "crm for startups, 480" gives the volume; a line with no figure after a
// comma or tab needs the lookup. A number inside a search, such as
// "seo tools 2027", stays part of it.
export function parseSearches(text: string): RoiRow[] {
  const seen = new Set<string>()
  const rows: RoiRow[] = []
  for (const line of text.split(/\r?\n/u)) {
    const match = line.trim().match(/^(.*?)\s*[,\t|]\s*(\d[\d,]*)$/u)
    const keyword = (match ? match[1] : line)
      .trim()
      .replace(/[,;]+$/u, '')
      .replace(/\s+/gu, ' ')
      .toLowerCase()
    if (!keyword || keyword.length > 80 || seen.has(keyword)) continue
    seen.add(keyword)
    const volume = match ? Number(match[2].replace(/,/gu, '')) : null
    rows.push({
      keyword,
      volume: volume !== null && Number.isFinite(volume) ? volume : null,
      position: 5,
      aiOverview: false,
    })
  }
  return rows
}
