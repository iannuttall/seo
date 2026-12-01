import { z } from 'zod'
import { bareDomain } from './domain-rating.js'
import { dataForSeoMarket } from './research-location.js'
import { dataForSeoKeys, dataForSeoTask } from './research-providers.js'
import { rowsText } from './rows.js'
import { CommandError, type CommandResult } from './types.js'

// ai_answers with counts: how many AI answers in DataForSEO's LLM mentions
// database cite the site and each competitor, for ChatGPT and Google AI
// Overviews, and the sites those answers cite beside each one. One
// cross_aggregated_metrics call per engine. These are database counts,
// kept apart from the live answers ai_answers asks for.

export const MENTION_SITES = 5

export const COUNTS_INPUT = {
  counts: z
    .boolean()
    .optional()
    .describe(
      `ai_answers only, DataForSEO: how many AI answers in DataForSEO's LLM mentions database cite the target and up to ${MENTION_SITES - 1} competitors (default: the business context's), on ChatGPT and Google AI Overviews, each one's share, and the sites cited beside each, instead of asking questions live. About $0.20.`,
    ),
}

// ai_answers asks its questions live unless it has competitors (cited
// pages) or counts (this database).
export const asksLive = (input: {
  action: string
  competitors?: string[]
  counts?: boolean
}) =>
  input.action === 'ai_answers' && !input.competitors?.length && !input.counts

const ENGINES = [
  ['chat_gpt', 'ChatGPT'],
  ['google', 'AI Overviews'],
] as const

// Sites cited beside each one, per engine, in the notes.
const BESIDE = 5

type Group = { key?: string; mentions?: number; ai_search_volume?: number }

export type MentionRow = {
  engine: string
  site: string
  mentions: number
  share_pct: number | null
  ai_search_volume: number
}

// The target first, then the competitors, as bare domains.
export function mentionSites(target: string, competitors: string[]) {
  const sites = [
    ...new Set(
      [target, ...competitors]
        .map((site) => bareDomain(site))
        .filter((site) => site.includes('.')),
    ),
  ]
  if (!sites.length || bareDomain(target) !== sites[0]) {
    throw new CommandError('INVALID_INPUT', 'counts needs a domain as target.')
  }
  if (sites.length > MENTION_SITES) {
    throw new CommandError(
      'INVALID_INPUT',
      `counts compares the target with up to ${MENTION_SITES - 1} competitors.`,
    )
  }
  return sites
}

// One cross_aggregated_metrics call per engine: each site's count and
// share, and the sites cited beside each. An engine that fails is listed
// in failed and has no rows.
export async function aiMentions(
  sites: string[],
  country: string,
  headers: Headers,
): Promise<{
  rows: MentionRow[]
  beside: string[]
  failed: string[]
  cost: number
}> {
  const keys = dataForSeoKeys(headers)
  const market = dataForSeoMarket(country, null)
  const own = (domain: string) =>
    sites.some((site) => domain === site || domain.endsWith(`.${site}`))
  const rows: MentionRow[] = []
  const beside: string[] = []
  const failed: string[] = []
  let cost = 0
  for (const [platform, engine] of ENGINES) {
    try {
      const done = await dataForSeoTask(
        keys,
        'v3/ai_optimization/llm_mentions/cross_aggregated_metrics/live',
        {
          targets: sites.map((site) => ({
            aggregation_key: site,
            target: [{ domain: site, include_subdomains: true }],
          })),
          location_name: market.location_name,
          language_code: market.language_code,
          platform,
        },
      )
      cost += done.cost
      const items = (done.result?.items ?? []) as {
        key?: string
        platform?: Group[]
        sources_domain?: Group[] | null
      }[]
      const counts = sites.map((site) => {
        const item = items.find((entry) => entry.key === site)
        return {
          site,
          mentions: item?.platform?.[0]?.mentions ?? 0,
          ai_search_volume: item?.platform?.[0]?.ai_search_volume ?? 0,
          sources: item?.sources_domain,
        }
      })
      const all = counts.reduce((sum, row) => sum + row.mentions, 0)
      for (const row of counts) {
        rows.push({
          engine,
          site: row.site,
          mentions: row.mentions,
          share_pct: all ? Math.round((row.mentions / all) * 100) : null,
          ai_search_volume: row.ai_search_volume,
        })
        // The sites the same answers cite, leaving out the ones compared
        // here, whose own counts are in the rows.
        const others = (row.sources ?? [])
          .map((group) => ({
            domain: bareDomain(group.key ?? ''),
            mentions: group.mentions ?? 0,
          }))
          .filter((group) => group.domain && !own(group.domain))
          .sort(
            (a, b) =>
              b.mentions - a.mentions || a.domain.localeCompare(b.domain),
          )
          .slice(0, BESIDE)
        if (others.length) {
          beside.push(
            `${engine}, beside ${row.site}: ${others.map((group) => `${group.domain} ${group.mentions.toLocaleString('en-US')}`).join(', ')}.`,
          )
        }
      }
    } catch (error) {
      cost += (error as { cost?: number }).cost ?? 0
      failed.push(engine)
    }
  }
  return { rows, beside, failed, cost: Math.round(cost * 10_000) / 10_000 }
}

// What the counts mean, for any result that shows them.
export const mentionsNote = (country: string, sites: number) =>
  `Answers in DataForSEO's LLM mentions database for ${country} that cite each site, by engine: a count from DataForSEO's sample of questions, not every answer ever given, and not the live answers ai_answers asks for. share_pct is each site's part of the answers counted for these ${sites} sites on that engine. ai_search_volume is DataForSEO's estimate of how often those questions are asked. Compare sites within one engine; never add the engines together.`

export async function runAiMentions(
  input: { target: string; competitors: string[]; country: string },
  headers: Headers,
): Promise<CommandResult> {
  const sites = mentionSites(input.target, input.competitors)
  const { rows, beside, failed, cost } = await aiMentions(
    sites,
    input.country,
    headers,
  )
  const notes = [
    mentionsNote(input.country, sites.length),
    ...(beside.length
      ? [
          `Sites the same answers cite most, with their counts in those answers; the ones cited beside a competitor and not beside ${sites[0]} are the pages and sites to get onto: ${beside.join(' ')}`,
        ]
      : []),
    ...(failed.length
      ? [
          `Partial: DataForSEO failed for ${failed.join(' and ')}, so that engine has no rows. Ask again.`,
        ]
      : []),
    `DataForSEO cost: $${cost}.`,
  ]
  return {
    text: rowsText({
      title: `dataforseo ai_answers counts for ${sites[0]}${sites.length > 1 ? ` and ${sites.length - 1} competitor${sites.length === 2 ? '' : 's'}` : ''}, ${input.country}.`,
      rows,
      offset: 0,
      limit: rows.length,
      detail: 'rows',
      notes,
    }),
    data: {
      provider: 'dataforseo',
      action: 'ai_answers',
      counts: true,
      target: sites[0],
      competitors: sites.slice(1),
      country: input.country,
      costUsd: cost,
      partial: failed.length > 0,
      total: rows.length,
      rows,
      beside,
    },
  }
}
