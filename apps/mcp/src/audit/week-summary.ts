import {
  dateWindow,
  earlierRange,
  type SearchAnalyticsQuery,
  type WeekSite,
} from '@seo/core/commands'
import type { Meter } from './meter.ts'

// Crawl and index-check summary for one week window, read from the DO.
export function weekSummary(
  meter: Meter,
  start: number,
  end: number,
  maxDroppedPages: number,
): Pick<WeekSite, 'crawl' | 'index'> {
  const run = meter.one<{
    id: string
    finished_at: number
    status: string
    summary: string
  }>(
    'SELECT id, finished_at, status, summary FROM runs WHERE finished_at < ? ORDER BY finished_at DESC, id LIMIT 1',
    end,
  )
  const error = run
    ? (meter.one<{ error: string | null }>(
        'SELECT error FROM run WHERE id = ?',
        run.id,
      )?.error ?? null)
    : null
  const rules = meter.all<{ rule: string; n: number }>(
    `SELECT rule, count(*) AS n FROM findings
     WHERE (first_seen_at >= ? AND first_seen_at < ?) OR (reopened_at >= ? AND reopened_at < ?)
     GROUP BY rule ORDER BY n DESC, rule`,
    start,
    end,
    start,
    end,
  )
  const counts = meter.one<{
    checked: number
    dropped: number
    returned: number
  }>(
    `SELECT count(*) FILTER (WHERE checked_at >= ? AND checked_at < ?) AS checked,
       count(*) FILTER (WHERE transition = 'dropped' AND transition_at >= ? AND transition_at < ?) AS dropped,
       count(*) FILTER (WHERE transition = 'returned' AND transition_at >= ? AND transition_at < ?) AS returned
     FROM checks`,
    start,
    end,
    start,
    end,
    start,
    end,
  )
  const dropped = meter.all<{ url: string; coverage: string | null }>(
    `SELECT url, coverage FROM checks
     WHERE transition = 'dropped' AND transition_at >= ? AND transition_at < ?
     ORDER BY top DESC, prev_clicks + clicks DESC, url LIMIT ?`,
    start,
    end,
    maxDroppedPages,
  )
  return {
    crawl: run
      ? {
          finished_at: run.finished_at,
          status: run.status === 'failed' ? 'failed' : 'done',
          error,
          pages: (JSON.parse(run.summary) as { pages: { fetched: number } })
            .pages.fetched,
          new_issues: rules.reduce((sum, row) => sum + row.n, 0),
          top_rule: rules[0]?.rule ?? null,
        }
      : null,
    index:
      counts && (counts.checked || counts.dropped || counts.returned)
        ? {
            checked: counts.checked,
            dropped: counts.dropped,
            returned: counts.returned,
            dropped_pages: dropped,
          }
        : null,
  }
}

// Search clicks and impressions in the latest 7 final days and the 7
// before, for the weekly summary.
export async function weekClicks(
  read: SearchAnalyticsQuery,
  property: string,
): Promise<NonNullable<WeekSite['clicks']>> {
  const range = dateWindow({}, 7)
  const total = async (window: typeof range) =>
    (
      await read(property, {
        ...window,
        dimensions: [],
        type: 'web',
        maxRows: 1,
      })
    ).rows[0] ?? { clicks: 0, impressions: 0 }
  const [now, before] = await Promise.all([
    total(range),
    total(earlierRange(range)),
  ])
  return {
    start: range.startDate,
    end: range.endDate,
    clicks: now.clicks,
    previous: before.clicks,
    impressions: now.impressions,
    previous_impressions: before.impressions,
  }
}
