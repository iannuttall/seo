import { dataForSeoKeys, dataForSeoTask } from './research-providers.js'
import { HISTORY_MONTHS } from './research-ranked.js'
import { rowsText } from './rows.js'
import { CommandError, type CommandResult } from './types.js'

// backlinks with history: the target's referring domains and backlinks at
// the end of each of the last HISTORY_MONTHS months, from DataForSEO's
// backlink index, with the domains gained and lost each month. The trend
// shows when a site started earning links; it is not today's live count.

export async function runLinkHistory(
  input: { target: string; provider?: string },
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
    'v3/backlinks/history/live',
    { target, date_from: from.toISOString().slice(0, 10) },
  )
  const items = (done.result?.items as Record<string, unknown>[]) ?? []
  const count = (value: unknown) => Number(value ?? 0)
  const rows = items
    .map((item) => ({
      month: String(item.date ?? '').slice(0, 7),
      referring_domains: count(item.referring_domains),
      new_referring_domains: count(item.new_referring_domains),
      lost_referring_domains: count(item.lost_referring_domains),
      backlinks: count(item.backlinks),
    }))
    .filter((row) => row.month)
    .sort((a, b) => b.month.localeCompare(a.month))
  const latest = rows[0]
  const first = rows.at(-1)
  const best = [...rows].sort(
    (a, b) =>
      b.new_referring_domains - a.new_referring_domains ||
      a.month.localeCompare(b.month),
  )[0]
  const cost = Math.round(done.cost * 10_000) / 10_000
  const notes = [
    `Referring domains and backlinks pointing at ${target} at the end of each month, from DataForSEO's backlink index (all countries), with the domains that started and stopped linking that month. The trend shows when the site began to earn links. Each month is DataForSEO's count then, so the latest month can differ from a referring domains list read today: give one of them for a site, never both.`,
    ...(latest && first && best
      ? [
          `${first.month}: ${first.referring_domains.toLocaleString('en-US')} referring domains. ${latest.month}: ${latest.referring_domains.toLocaleString('en-US')}. Most gained in one month: ${best.new_referring_domains.toLocaleString('en-US')} in ${best.month}. A jump that lines up with a launch is timing, not cause, until the linking pages show why.`,
        ]
      : ['No rows: DataForSEO has no link history for this domain.']),
    `DataForSEO cost: $${cost}.`,
  ]
  return {
    text: rowsText({
      title: `dataforseo backlinks history for ${target}, ${rows.length} months.`,
      rows,
      offset: 0,
      limit: rows.length,
      detail: 'rows',
      notes,
    }),
    data: {
      provider: 'dataforseo',
      action: 'backlinks',
      history: true,
      target,
      costUsd: cost,
      total: rows.length,
      rows,
    },
  }
}
