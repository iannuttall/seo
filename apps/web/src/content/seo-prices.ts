import sources from './seo-price-sources.json'

export const priceProviders = sources.providers
export const seoPriceStudy = {
  checkedOn: sources.checkedOn,
  providersReviewed: priceProviders.length,
  providersWithMonthlyPrice: priceProviders.filter((p) => p.plans.length)
    .length,
}

export type PriceRow = [
  cheapest: number,
  middle: number,
  top: number,
  from: 0 | 1,
]

// The calculator and every research chart use these same source-linked plans.
// A website contributes once per service and currency, regardless of how many
// pages repeat its prices. Distinct prices, not repeated plans, set its midpoint.
export const seoPrices: Record<string, PriceRow[]> = {}
for (const provider of priceProviders) {
  const keys = new Set(provider.plans.map((p) => `${p.service}|${p.currency}`))
  for (const key of keys) {
    const plans = provider.plans.filter(
      (p) => `${p.service}|${p.currency}` === key,
    )
    const prices = [...new Set(plans.map((p) => p.price))].sort((a, b) => a - b)
    const mid = Math.floor(prices.length / 2)
    const middle =
      prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2
    seoPrices[key] ??= []
    seoPrices[key].push([
      prices[0],
      middle,
      prices[prices.length - 1],
      plans.some((p) => p.from) ? 1 : 0,
    ])
  }
}
