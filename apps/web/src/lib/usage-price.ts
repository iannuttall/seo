import {
  CRAWL_PAGES,
  crawlUsd,
  PLAN_PRICES,
  USAGE_MARKUP,
} from '@seo/core/commands'

// Prices on the site, worked out from what each piece of research costs at
// DataForSEO and the usage multiplier, so a change to the multiplier
// updates every page. Pages quote only the usage, never the data cost or
// the multiplier.

// The usage research that costs this many US dollars at DataForSEO takes.
export const usageUsd = (costUsd: number) => costUsd * USAGE_MARKUP

// The same, as "$0.18".
export const usage = (costUsd: number) => {
  const value = usageUsd(costUsd)
  return `$${value > 0 && value < 0.01 ? value.toPrecision(2) : value.toFixed(2)}`
}

// A count for "about N", rounded down so the page never promises more.
export const about = (count: number) => {
  const step = count < 20 ? 1 : count < 1000 ? 5 : 100
  return (Math.floor(count / step) * step).toLocaleString('en-US')
}

// What a plan's usage buys of something that costs this much at DataForSEO.
export const buys = (usageUsdAvailable: number, costUsd: number) =>
  about(usageUsdAvailable / usageUsd(costUsd))

// DataForSEO costs the pages quote, in US dollars.
export const COST = {
  // One keyword clustered into pages (serp_overlap), on DataForSEO's queue.
  clusterKeyword: 0.0012,
  // One question asked of the four AI answer engines.
  aiQuestion: 0.0096,
  // A domain overview: four research requests.
  domainOverview: 0.1,
  // One Google Business Profile.
  businessProfile: 0.0054,
  // One Google Maps search on a rank grid.
  mapsSearch: 0.0006,
  // Search volumes for up to 700 keywords in one city.
  cityVolumes: 0.09,
  // The reverse-engineer brief, and its three examples, which read twice
  // as many searches and questions.
  reverseEngineer: 0.48,
  // A backlink gap for a site and 3 competitors.
  backlinkGap: 0.24,
  // A mentions run, at most.
  mentions: 0.1,
  // One 1,000-row read of ranked keywords.
  rankedKeywords1000: 0.13,
  // The local SEO audit in the guide: a 5 by 5 grid, four profiles, one
  // search and 26 city volumes.
  localAudit: 0.16,
  // A Google Business Profile audit with three competitors, plus the
  // search from the business's town.
  profileAudit: 0.035,
  // Keyword metrics for up to 700 queries, ranked keywords, keyword ideas
  // a seed, competitors, backlinks history and link text.
  keywordMetrics: 0.1,
  rankedKeywords: 0.02,
  trafficHistory: 0.14,
  linkText: 0.03,
  keywordIdeas: 0.02,
  competitors: 0.025,
  deadPages: 0.03,
  outlineKeyword: 0.0012,
  // LLM mentions database counts.
  aiCounts: 0.2,
} as const

// Domain overviews a plan covers in a month, after the weekly crawl of
// this many sites.
export const domainOverviews = (plan: number, sites = 1) =>
  buys(
    plan - sites * crawlUsd(CRAWL_PAGES.default) * (52 / 12),
    COST.domainOverview,
  )

export const planList = PLAN_PRICES.map((price) => `$${price}`).join(', ')
