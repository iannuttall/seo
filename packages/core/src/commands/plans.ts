// Which usage plan fits an account: the rough monthly usage its sites, AI
// questions and research take, for the plan guide the agent reads
// (seo_account's plan option) and the plan picker on seoskill.dev/pricing.
// The rates are a heuristic from what subscribers' accounts used, not a
// quote: every research result says what it actually used.
import { AI_ANSWER_QUESTION_USAGE_USD } from './ai-answers.js'
import { CRAWL_PAGES, CRAWL_USD_PER_1000_PAGES } from './types.js'
import { PLAN_PRICES, RECOMMENDED_PLAN } from './usage.js'

const WEEKS_A_MONTH = 52 / 12

// Usage a month, in US dollars.
export const PLAN_RATES = {
  // One site in the weekly audit: its default crawl, its default 10 AI
  // questions and the competitor check, which used about $0.80 a month a
  // site once its first run was done.
  site:
    (CRAWL_PAGES.default / 1000) * CRAWL_USD_PER_1000_PAGES * WEEKS_A_MONTH +
    10 * AI_ANSWER_QUESTION_USAGE_USD * WEEKS_A_MONTH +
    0.8,
  // Each weekly AI question past a site's first 10, up to 30 a site.
  question: AI_ANSWER_QUESTION_USAGE_USD * WEEKS_A_MONTH,
  // Each 1,000 pages crawled weekly past the default 5,000.
  pages: CRAWL_USD_PER_1000_PAGES * WEEKS_A_MONTH,
  // One research call, on average.
  research: 0.1,
} as const

// Who each plan fits, at PLAN_RATES, for the plan cards on seoskill.dev.
export const PLAN_FITS: Readonly<Record<number, string>> = {
  10: 'One or two small sites with light research',
  20: 'Up to about 6 sites, or 30 AI questions a week on a site with regular research',
  50: 'Up to about 20 sites, or heavy research',
  100: 'Agencies with up to about 45 sites',
  200: 'Agencies with up to about 90 sites',
}

const usd = (value: number) => `$${value.toFixed(2)}`

// The plan guide the agent follows before it suggests a plan.
export const PLAN_GUIDE = `To suggest a plan, ask the person how many sites they want in the weekly site audit, how many AI questions they want tracked each week and how much research they expect. As a rough guide, each site in the audit uses about ${usd(PLAN_RATES.site)} of usage a month with its first 10 weekly AI questions. Each further weekly AI question uses about ${usd(PLAN_RATES.question)} a month, up to 30 a site. Each 1,000 pages crawled weekly past ${CRAWL_PAGES.default.toLocaleString('en-US')} uses about ${usd(PLAN_RATES.pages)} a month, and a research call about ${usd(PLAN_RATES.research)}. Add it up and suggest the smallest plan that covers it, from ${PLAN_PRICES.map((price) => `$${price}`).join(', ')} a month. Most people start on $${RECOMMENDED_PLAN}. $${PLAN_PRICES[0]} fits one or two small sites with light research. A new site's first week uses more. The picker at https://seoskill.dev/pricing#plan-picker does the same sum.`
