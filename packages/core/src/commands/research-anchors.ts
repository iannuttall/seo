import { z } from 'zod'
import type { Detail } from './present.js'
import { dataForSeoKeys, dataForSeoTask } from './research-providers.js'
import { rowsText } from './rows.js'
import { CommandError, type CommandResult } from './types.js'

// backlinks with anchors: the link text other sites use for the target,
// from DataForSEO's backlink index, by referring domains. A repeated anchor
// such as "Edit with Example" shows a loop; link sellers' anchors are
// marked so they are not read as earned links.

export const ANCHOR_ROWS = 100

export const ANCHORS_INPUT = {
  anchors: z
    .boolean()
    .optional()
    .describe(
      'backlinks only, DataForSEO: the link text other sites use for the target, with referring domains and when each was first seen, instead of the linking domains. About $0.03.',
    ),
}

// Anchors that sell links or name a Telegram shop: a heuristic, not a
// verdict on the sites behind them.
const SPAM =
  /t\.me\/|telegram|\btg @|backlinks?\b|black-?links?|link indexing|traffic boost|seo links|seo[ _]?cartel|aged domains|hacked sites|niche edits?|casino|betting|porn|viagra/i

export async function runAnchors(
  input: {
    target: string
    provider?: string
    offset?: number
    detail?: Detail
  },
  headers: Headers,
): Promise<CommandResult> {
  if (input.provider && input.provider !== 'dataforseo') {
    throw new CommandError('INVALID_INPUT', 'anchors uses dataforseo.')
  }
  const target = input.target
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
  if (!target?.includes('.')) {
    throw new CommandError('INVALID_INPUT', 'anchors needs a domain.')
  }
  const done = await dataForSeoTask(
    dataForSeoKeys(headers),
    'v3/backlinks/anchors/live',
    {
      target,
      limit: ANCHOR_ROWS,
      order_by: ['referring_domains,desc'],
    },
  )
  const items = (done.result?.items as Record<string, unknown>[]) ?? []
  const total = Number(done.result?.total_count ?? items.length)
  const rows = items.map((item) => {
    const anchor = typeof item.anchor === 'string' ? item.anchor : null
    return {
      anchor: anchor ?? '(no text, such as an image link)',
      referring_domains: Number(item.referring_domains ?? 0),
      backlinks: Number(item.backlinks ?? 0),
      first_seen:
        typeof item.first_seen === 'string'
          ? item.first_seen.slice(0, 10)
          : null,
      likely_spam: anchor ? SPAM.test(anchor) : false,
    }
  })
  const spam = rows.filter((row) => row.likely_spam)
  const cost = Math.round(done.cost * 10_000) / 10_000
  const offset = input.offset ?? 0
  const notes = [
    `Link text pointing at ${target}, by referring domains, from DataForSEO's backlink index (all countries). ${total > rows.length ? `Capped: ${total.toLocaleString('en-US')} anchors in all; these are the ${rows.length} on the most domains.` : ''}`,
    `likely_spam marks ${spam.length} anchor${spam.length === 1 ? '' : 's'} that advertise links or a Telegram shop, by a word list, a heuristic. They count toward totals but are not links the site earned.`,
    'The anchors used across many domains show how sites describe the target, and a repeated product phrase, such as a "Made with" badge, shows a loop that builds links on its own.',
    `DataForSEO cost: $${cost}.`,
  ]
  const size = input.detail === 'full' ? rows.length : 25
  return {
    text: rowsText({
      title: `dataforseo backlinks anchors for ${target}.`,
      rows,
      offset,
      limit: size,
      detail: input.detail ?? 'summary',
      notes,
    }),
    data: {
      provider: 'dataforseo',
      action: 'backlinks',
      anchors: true,
      target,
      costUsd: cost,
      available: total,
      total: rows.length,
      offset,
      rows: rows.slice(offset, offset + size),
    },
  }
}
