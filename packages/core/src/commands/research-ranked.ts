import { z } from 'zod'
import { dataForSeoMarket } from './research-location.js'
import {
  dataForSeoKeys,
  dataForSeoTask,
  type ResearchProvider,
  type SiteTotal,
} from './research-providers.js'
import { rowsText } from './rows.js'
import { CommandError, type CommandResult } from './types.js'

// ranked_keywords with ai_overview: the searches whose Google AI Overview
// cites the target, from DataForSEO's ai_overview_reference rows, instead
// of the target's organic rankings. Same endpoint, same price.

// ranked_keywords with history: months of DataForSEO's monthly record.
export const HISTORY_MONTHS = 24

export const AI_OVERVIEW_INPUT = {
  ai_overview: z
    .boolean()
    .optional()
    .describe(
      'ranked_keywords only, DataForSEO: the searches whose Google AI Overview cites the target, with the cited page and passage, instead of organic rankings.',
    ),
  history: z
    .boolean()
    .optional()
    .describe(
      `ranked_keywords only, DataForSEO: the target's estimated organic traffic and ranking searches for each of the last ${HISTORY_MONTHS} months, instead of today's rows. About $0.14.`,
    ),
}

export function checkAiOverview(
  input: { action: string; ai_overview?: boolean; history?: boolean },
  provider: string,
): void {
  if (input.history && input.ai_overview) {
    throw new CommandError(
      'INVALID_INPUT',
      'history and ai_overview are separate calls.',
    )
  }
  if (input.history && input.action !== 'ranked_keywords') {
    throw new CommandError(
      'INVALID_INPUT',
      'history works with ranked_keywords only.',
    )
  }
  if (!input.ai_overview) return
  if (input.action !== 'ranked_keywords') {
    throw new CommandError(
      'INVALID_INPUT',
      'ai_overview works with ranked_keywords only.',
    )
  }
  if (provider !== 'dataforseo') {
    throw new CommandError('INVALID_INPUT', 'ai_overview uses dataforseo.')
  }
}

// DataForSEO's fields for each citation row.
export const AI_OVERVIEW_FIELDS = {
  keyword: 'keyword_data.keyword',
  // The target's place among the AI Overview's sources.
  source_position: 'ranked_serp_element.serp_item.rank_absolute',
  url: 'ranked_serp_element.serp_item.url',
  title: 'ranked_serp_element.serp_item.title',
  // The passage Google shows beside the source, cut short.
  text: 'ranked_serp_element.serp_item.text',
  search_volume: 'keyword_data.keyword_info.search_volume',
  etv: 'ranked_serp_element.serp_item.etv',
  keyword_difficulty: 'keyword_data.keyword_properties.keyword_difficulty',
  main_intent: 'keyword_data.search_intent_info.main_intent',
}

// DataForSEO's fields for each organic ranking row.
export const RANKED_FIELDS = {
  keyword: 'keyword_data.keyword',
  // Organic links only; rank_absolute also counts AI Overviews, People
  // Also Ask, videos and other blocks above the link.
  position: 'ranked_serp_element.serp_item.rank_group',
  rank_absolute: 'ranked_serp_element.serp_item.rank_absolute',
  type: 'ranked_serp_element.serp_item.type',
  url: 'ranked_serp_element.serp_item.url',
  search_volume: 'keyword_data.keyword_info.search_volume',
  etv: 'ranked_serp_element.serp_item.etv',
  keyword_difficulty: 'keyword_data.keyword_properties.keyword_difficulty',
  main_intent: 'keyword_data.search_intent_info.main_intent',
}

// What position means in serp and ranked_keywords rows, or what a citation
// row is with ai_overview.
export function positionNote(provider: string, aiOverview?: boolean): string {
  if (aiOverview) {
    return "Each row is a search whose Google AI Overview cites the target, from DataForSEO's last record of that results page. source_position is the target's place among the Overview's sources; text is the passage Google shows beside it, cut short; etv is DataForSEO's traffic estimate for the citation, not measured clicks."
  }
  if (provider !== 'dataforseo' && provider !== 'ahrefs') {
    return `position is the organic position the ${provider} package reports (its rankGroup); rank_absolute is its rank among every block on the page, and type is featured_snippet for a featured snippet, which has no organic position.`
  }
  return provider === 'dataforseo'
    ? 'position is the organic position: the nth organic link (DataForSEO rank_group). rank_absolute counts every block on the page from the top, AI Overviews, People Also Ask, videos and images included, so it is higher. A featured snippet has type featured_snippet and no organic position.'
    : "position is the organic position: the nth row Ahrefs marks organic. ahrefs_position is Ahrefs' own position field, and type lists what each row is."
}

// The site's organic traffic by month, newest first, from DataForSEO's
// historical rank overview, with each month's change.
export async function runHistory(
  input: { target: string; country: string; provider?: string },
  headers: Headers,
): Promise<CommandResult> {
  if (input.provider && input.provider !== 'dataforseo') {
    throw new CommandError('INVALID_INPUT', 'history uses dataforseo.')
  }
  const target = input.target
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
  if (!target?.includes('.')) {
    throw new CommandError('INVALID_INPUT', 'history needs a domain.')
  }
  const now = new Date()
  const from = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - HISTORY_MONTHS + 1, 1),
  )
  const done = await dataForSeoTask(
    dataForSeoKeys(headers),
    'v3/dataforseo_labs/google/historical_rank_overview/live',
    {
      target,
      ...dataForSeoMarket(input.country, null),
      date_from: from.toISOString().slice(0, 10),
    },
  )
  const items = (done.result?.items as Record<string, unknown>[]) ?? []
  const months = items
    .map((item) => {
      const o = ((item.metrics as Record<string, unknown>)?.organic ??
        {}) as Record<string, number | null>
      const p = ((item.metrics as Record<string, unknown>)?.paid ??
        {}) as Record<string, number | null>
      return {
        month: `${item.year}-${String(item.month).padStart(2, '0')}`,
        etv: Math.round(o.etv ?? 0),
        keywords: o.count ?? 0,
        top_3: (o.pos_1 ?? 0) + (o.pos_2_3 ?? 0),
        new: o.is_new ?? 0,
        lost: o.is_lost ?? 0,
        paid_etv: Math.round(p?.etv ?? 0),
      }
    })
    .sort((a, b) => b.month.localeCompare(a.month))
  const rows = months.map((row, index) => {
    const before = months[index + 1]?.etv
    return {
      ...row,
      change_pct: before
        ? Math.round(((row.etv - before) / before) * 100)
        : null,
    }
  })
  const peak = [...rows].sort(
    (a, b) => b.etv - a.etv || a.month.localeCompare(b.month),
  )[0]
  const cost = Math.round(done.cost * 10_000) / 10_000
  const notes = [
    `DataForSEO etv by month: each month's ranking searches times their volume and DataForSEO's click-through rate, for ${input.country}. An estimate of the trend, not measured visits. keywords is how many searches ranked that month; new and lost are searches that started or stopped ranking.`,
    ...(peak && rows[0]
      ? [
          `Peak: ${peak.month} at ${peak.etv.toLocaleString('en-US')}. Latest: ${rows[0].month} at ${rows[0].etv.toLocaleString('en-US')}. A change that lines up with a date is timing, not cause, until the pages that moved show why.`,
        ]
      : []),
    `DataForSEO cost: $${cost}.`,
  ]
  return {
    text: rowsText({
      title: `dataforseo ranked_keywords history for ${target}, ${input.country}, ${rows.length} months.`,
      rows,
      offset: 0,
      limit: rows.length,
      detail: 'rows',
      notes,
    }),
    data: {
      provider: 'dataforseo',
      action: 'ranked_keywords',
      history: true,
      target,
      country: input.country,
      costUsd: cost,
      total: rows.length,
      rows,
    },
  }
}

// ranked_keywords rows grouped by section: the subdomain, or the first
// folder of the path, with how many pages, searches and how much estimated
// traffic each holds among the rows read, most traffic first.
export function sections(
  rows: Record<string, unknown>[],
  target: string,
): {
  section: string
  pages: number
  keywords: number
  etv: number
  example: string
}[] {
  const host = target.replace(/^www\./, '').split('/')[0] ?? ''
  const groups = new Map<
    string,
    {
      pages: Set<string>
      keywords: number
      etv: number
      best: [string, number]
    }
  >()
  for (const row of rows) {
    const url = String(row.url ?? '')
    const match = url.match(/^https?:\/\/(?:www\.)?([^/?#]+)(\/[^?#]*)?/)
    if (!match) continue
    // A folder when the path goes deeper than its first part; pages that
    // sit straight under the root share one group.
    const parts = (match[2] ?? '/').split('/').filter(Boolean)
    const section =
      match[1] !== host
        ? (match[1] ?? '')
        : !parts.length
          ? 'home page'
          : parts.length > 1
            ? `/${parts[0]}/`
            : 'pages at the root'
    const etv = Number(row.etv ?? 0)
    const group = groups.get(section) ?? {
      pages: new Set<string>(),
      keywords: 0,
      etv: 0,
      best: ['', -1] as [string, number],
    }
    group.pages.add(url)
    group.keywords += 1
    group.etv += etv
    if (etv > group.best[1]) group.best = [url, etv]
    groups.set(section, group)
  }
  return [...groups.entries()]
    .map(([section, g]) => ({
      section,
      pages: g.pages.size,
      keywords: g.keywords,
      etv: Math.round(g.etv),
      example: g.best[0],
    }))
    .sort((a, b) => b.etv - a.etv || a.section.localeCompare(b.section))
}

// How each provider estimates organic traffic, so totals from two providers
// are never read as the same measure.
export const TRAFFIC_MODEL: Record<ResearchProvider, string> = {
  dataforseo:
    "DataForSEO etv (estimated traffic volume): each keyword's monthly search volume times DataForSEO's click-through rate for the ranking position, summed over the keywords in DataForSEO's database for this country",
  ahrefs:
    "Ahrefs organic traffic (sum_traffic, org_traffic): Ahrefs' estimate of monthly organic visits from its own keyword database, volumes and click-through model, for this country",
}

const PROVIDERS_DIFFER =
  'Providers track different keywords and use different click models, so their traffic for the same site or page can differ tenfold or more. Compare a site with itself in one provider, not across providers.'

// The provider's traffic total for the whole target, named in its own
// metric and model, beside the rows.
export function siteTotalNote(
  provider: ResearchProvider,
  total: SiteTotal,
  shown: number,
): string {
  const keywords =
    total.keywords !== null
      ? ` from ${total.keywords.toLocaleString('en-US')} keywords`
      : ''
  return `Total for the whole target: ${total.metric} ${total.traffic.toLocaleString('en-US')} a month${keywords} (the rows below are ${shown.toLocaleString('en-US')} of them). Model: ${TRAFFIC_MODEL[provider]}. ${PROVIDERS_DIFFER}`
}
