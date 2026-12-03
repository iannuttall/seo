import { resolveReportBrandTerms } from '../brand-evidence.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import type { GscRow } from '../types.js'
import {
  CTR_MIN_IMPRESSIONS_SCALE,
  resolveMinImpressionsPolicy,
} from './min-impressions-policy.js'
import {
  createSiteCtrCurve,
  prepareQueryPageRows,
  SITE_CTR_CURVE_METHOD,
  selectSiteCtrCurveRows,
} from './site-ctr-curve.js'

// Pages whose page-one searches get more clicks than the site's own CTR
// curve expects for their positions: the site's examples to learn from
// before rewriting the pages that get fewer (low-ctr, quick-wins). The
// curve is the one those reports use, and each row is measured against the
// curve without its own page.

/** A page is listed when its clicks are at least this many times expected. */
export const HIGH_CTR_RATIO = 1.25
/** Fewer expected clicks than this is too few to tell a high CTR from luck. */
export const HIGH_CTR_MIN_EXPECTED_CLICKS = 10
const MAX_GSC_ROWS = 100_000
const MAX_LIMIT = 100

export type HighCtrPage = {
  url: string
  /** The page's search with the most clicks among the rows checked. */
  query: string
  queries: number
  position: number
  impressions: number
  clicks: number
  ctr: number
  expectedCtr: number
  expectedClicks: number
  extraClicks: number
  /** Clicks divided by expected clicks. */
  ratio: number
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

type PageTotals = {
  url: string
  rows: GscRow[]
  impressions: number
  clicks: number
  expectedClicks: number
  weightedPosition: number
}

export function analyzeHighCtrFromRows(input: {
  rows: GscRow[]
  site: string
  brandTerms?: string[]
  includeBrand?: boolean
  limit?: number
}) {
  const limit = Math.min(MAX_LIMIT, Math.max(1, input.limit ?? MAX_LIMIT))
  const brand = resolveReportBrandTerms({
    siteUrl: input.site,
    rows: input.rows,
    brandTerms: input.brandTerms,
    includeBrand: input.includeBrand,
  })
  const prepared = prepareQueryPageRows(input.rows)
  const curveRows = selectSiteCtrCurveRows({
    rows: prepared.rows,
    site: input.site,
    brandTerms: brand.terms,
    includeBrand: input.includeBrand,
  })
  const curve = createSiteCtrCurve(curveRows.rows)
  const policy = resolveMinImpressionsPolicy({
    explicit: undefined,
    rows: input.rows,
    scale: CTR_MIN_IMPRESSIONS_SCALE,
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  // Every page-one row counts toward its page, however small: most of a
  // page's searches are seen a few times each. The minimums apply to the
  // page's totals.
  const pages = new Map<string, PageTotals>()
  for (const row of curveRows.rows) {
    const url = row.keys[1] ?? ''
    const page = pages.get(url) ?? {
      url,
      rows: [],
      impressions: 0,
      clicks: 0,
      expectedClicks: 0,
      weightedPosition: 0,
    }
    page.rows.push(row)
    page.impressions += row.impressions
    page.clicks += row.clicks
    page.expectedClicks += curve.forUrl(row).ctr * row.impressions
    page.weightedPosition += row.position * row.impressions
    pages.set(url, page)
  }
  const judged = [...pages.values()].filter(
    (page) =>
      page.impressions >= policy.effective &&
      page.expectedClicks >= HIGH_CTR_MIN_EXPECTED_CLICKS,
  )
  const above = judged
    .filter((page) => page.clicks >= page.expectedClicks * HIGH_CTR_RATIO)
    .map((page): HighCtrPage => {
      const top = [...page.rows].sort(
        (a, b) =>
          b.clicks - a.clicks ||
          b.impressions - a.impressions ||
          compareText(a.keys[0] ?? '', b.keys[0] ?? ''),
      )[0]
      return {
        url: page.url,
        query: top?.keys[0] ?? '',
        queries: page.rows.length,
        position: Number((page.weightedPosition / page.impressions).toFixed(1)),
        impressions: page.impressions,
        clicks: page.clicks,
        ctr: page.clicks / page.impressions,
        expectedCtr: page.expectedClicks / page.impressions,
        expectedClicks: page.expectedClicks,
        extraClicks: page.clicks - page.expectedClicks,
        ratio: page.clicks / page.expectedClicks,
      }
    })
    .sort(
      (a, b) =>
        b.extraClicks - a.extraClicks ||
        b.ratio - a.ratio ||
        compareText(a.url, b.url),
    )
  return {
    items: above.slice(0, limit),
    pagesChecked: judged.length,
    pagesTooSmall: pages.size - judged.length,
    pagesAbove: above.length,
    rowsChecked: curveRows.rows.length,
    brandRows: curveRows.brandRows,
    invalidRows: prepared.invalidRows,
    minImpressionsPolicy: policy,
    brand,
  }
}

export async function highCtrReport(
  input: {
    site: string
    startDate: string
    endDate: string
    brandTerms?: string[]
    includeBrand?: boolean
    limit?: number
  },
  read: SearchAnalyticsQuery,
) {
  const range = { startDate: input.startDate, endDate: input.endDate }
  const source = await read(input.site, {
    ...range,
    dimensions: ['query', 'page'],
    type: 'web',
    dataState: 'final',
    maxRows: MAX_GSC_ROWS,
  })
  const result = analyzeHighCtrFromRows({ ...input, rows: source.rows })
  const capped = source.rowsFetched >= MAX_GSC_ROWS
  const dataStatus =
    source.rows.length === 0
      ? ('empty' as const)
      : capped || result.invalidRows > 0
        ? ('partial' as const)
        : result.pagesAbove === 0
          ? ('filtered' as const)
          : ('complete' as const)
  const top = result.items[0]
  return {
    site: input.site,
    range,
    dataStatus,
    finding: top
      ? `${result.pagesAbove} of ${result.pagesChecked} pages checked get at least ${HIGH_CTR_RATIO}× the clicks the site's CTR curve expects at their positions. Read the top ones before rewriting a low-CTR page: their titles, how they answer the search first, and the related questions they cover.`
      : `None of ${result.pagesChecked} pages checked gets ${HIGH_CTR_RATIO}× the clicks the site's CTR curve expects at its positions.`,
    items: result.items,
    brand: result.brand,
    method: {
      rule: `page clicks at least ${HIGH_CTR_RATIO} × expected clicks, summed over its page-one, non-brand query rows`,
      benchmark: SITE_CTR_CURVE_METHOD.method,
      heuristic: true,
    },
    caveats: [
      `Date window: ${range.startDate} to ${range.endDate}, final Search Console data, web search.`,
      'Only query rows at average position 1 to 10 count, with brand and low-actionability searches left out. Expected clicks use the same site CTR curve as low-ctr and quick-wins, built without the page itself.',
      `A page is checked when its page-one rows add up to at least ${result.minImpressionsPolicy.effective} impressions and ${HIGH_CTR_MIN_EXPECTED_CLICKS} expected clicks; ${result.pagesTooSmall} ${result.pagesTooSmall === 1 ? 'page was' : 'pages were'} smaller. The impressions minimum scales with the site and is a heuristic.`,
      'A high CTR shows what searchers chose, not why. Rich results, brand familiarity and the other results on the page can all raise it.',
      ...(capped
        ? [
            `The ${MAX_GSC_ROWS.toLocaleString('en-US')}-row limit was reached, so some rows are missing and this list may be incomplete.`,
          ]
        : []),
      ...(result.invalidRows
        ? [`${result.invalidRows} invalid rows were left out.`]
        : []),
    ],
  }
}
