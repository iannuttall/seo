import { type PriceRow, seoPrices } from '@/content/seo-prices'

export const SEO_COST_MARKETS = [
  { value: 'USD', label: 'US dollars', symbol: '$' },
  { value: 'GBP', label: 'Pounds sterling', symbol: '£' },
  { value: 'CAD', label: 'Canadian dollars', symbol: 'C$' },
  { value: 'AUD', label: 'Australian dollars', symbol: 'A$' },
] as const

export const SEO_COST_SERVICES = [
  { value: 'general', label: 'General SEO' },
  { value: 'local', label: 'Local SEO' },
  { value: 'aeo', label: 'AEO and AI search' },
] as const

// Below this many providers a median says more about the few than the market.
export const SEO_COST_MIN_PROVIDERS = 10

export const SEO_COST_PLANS = [
  { value: 0, label: 'Cheapest plan' },
  { value: 1, label: 'Middle price' },
  { value: 2, label: 'Top plan' },
] as const

export type SeoCostMarket = (typeof SEO_COST_MARKETS)[number]['value']
export type SeoCostService = (typeof SEO_COST_SERVICES)[number]['value']
export type SeoCostPlan = 0 | 1 | 2

// Linear interpolation between the closest ranks, so the result does not
// depend on the order the rows were collected in.
const quantile = (sorted: number[], q: number) => {
  if (sorted.length === 0) return 0
  const at = (sorted.length - 1) * q
  const low = Math.floor(at)
  const high = Math.ceil(at)
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low)
}

export function seoCostSummary(
  market: SeoCostMarket,
  service: SeoCostService,
  plan: SeoCostPlan,
) {
  const rows: PriceRow[] = seoPrices[`${service}|${market}`] ?? []
  const values = rows.map((row) => row[plan]).sort((a, b) => a - b)
  return {
    providers: rows.length,
    median: quantile(values, 0.5),
    low: quantile(values, 0.25),
    high: quantile(values, 0.75),
    fromShare: rows.length
      ? rows.filter((row) => row[3] === 1).length / rows.length
      : 0,
    values,
  }
}

// Price bands for the chart, the same in every currency so they compare.
export const SEO_COST_BANDS = [
  { min: 0, max: 500, label: 'Under 500' },
  { min: 500, max: 1000, label: '500 to 999' },
  { min: 1000, max: 2000, label: '1,000 to 1,999' },
  { min: 2000, max: 3000, label: '2,000 to 2,999' },
  { min: 3000, max: 5000, label: '3,000 to 4,999' },
  { min: 5000, max: Number.POSITIVE_INFINITY, label: '5,000 or more' },
]

export const seoCostBands = (values: number[]) =>
  SEO_COST_BANDS.map((band) => ({
    ...band,
    count: values.filter((v) => v >= band.min && v < band.max).length,
  }))

export const formatPrice = (market: SeoCostMarket, value: number) =>
  `${SEO_COST_MARKETS.find((m) => m.value === market)?.symbol ?? ''}${value.toLocaleString('en-GB', { maximumFractionDigits: 2 })}`
