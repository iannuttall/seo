import { fetchCruxFieldData } from '../analyze/performance-crux.js'

// Core Web Vitals for seo page: Chrome UX Report field data, from real
// Chrome users on phones over the last 28 days, for the URL or, when it has
// too few visits, its origin. Never a lab score, and an origin's numbers are
// never presented as the page's own.

export type WebVitals = Awaited<ReturnType<typeof fetchCruxFieldData>>

const NAMES = {
  largestContentfulPaint: 'LCP',
  interactionToNextPaint: 'INP',
  cumulativeLayoutShift: 'CLS',
} as const

const RATING = {
  good: 'good',
  'needs-work': 'needs improvement',
  poor: 'poor',
} as const

export const webVitals = (url: string, key: string): Promise<WebVitals> =>
  fetchCruxFieldData({ url, apiKey: key, strategy: 'mobile' })

export function webVitalsText(result: WebVitals | null): string {
  if (!result) {
    return 'Core Web Vitals: not checked here (no Chrome UX Report key on this server).'
  }
  const field = result.fieldData
  if (!field) {
    return result.status.status === 'unavailable_no_coverage'
      ? 'Core Web Vitals: Chrome UX Report has too few phone visits for this page or its origin, so there is no field data. This is missing data, not a pass.'
      : `Core Web Vitals: not available. ${result.status.reason}`
  }
  const metrics = Object.entries(NAMES)
    .map(([id, name]) => {
      const metric = field.metrics[id as keyof typeof NAMES]
      if (!metric) return `${name} no data`
      const value =
        metric.unit === 'score'
          ? metric.p75.toFixed(2)
          : `${Math.round(metric.p75)} ms`
      return `${name} ${value} (${RATING[metric.rating]})`
    })
    .join(', ')
  const period = field.collectionPeriod
  const scope =
    field.scope === 'url'
      ? 'this page'
      : `the whole origin ${field.origin ?? ''}, because this page has too few visits on its own; not this page's own numbers`
  return `Core Web Vitals from Chrome UX Report (real Chrome users on phones, 75th percentile${period?.firstDate && period.lastDate ? `, ${period.firstDate} to ${period.lastDate}` : ''}), for ${scope}: ${metrics}.`
}
