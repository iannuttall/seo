// Pure parsing of the Google Search Status incident feed, shared by the
// local client and the hosted MCP.

import { RANKING_HISTORY } from './ranking-history.js'

// Days either side of the checked dates that still count as overlap.
export const UPDATE_PADDING_DAYS = 3

export interface SearchStatusIncident {
  id: string
  begin: string
  end?: string
  external_desc: string
  service_name: string
  status_impact: string
  severity: string
  uri: string
  // Google's posts on the incident, such as "Preannounced the December 2026
  // core update" or "Released the November 2026 core update".
  updates?: { when: string; text: string }[]
}

export interface SearchUpdate {
  id: string
  name: string
  type:
    | 'core'
    | 'spam'
    | 'discover'
    | 'ranking'
    | 'indexing'
    | 'serving'
    | 'other'
  product: string
  start: string
  end?: string
  // announced: Google said it is coming and has not released it yet. Its
  // start is the announcement, not a rollout, so nothing treats it as live.
  status: 'complete' | 'rolling-out' | 'incident' | 'announced'
  // When Google preannounced it, for an update it posted ahead of release.
  announced?: string
  sourceUrl: string
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

// Midnight on a US/Pacific calendar day, as an ISO time in UTC.
function pacificMidnight(year: number, month: number, day: number) {
  const guess = Date.UTC(year, month, day)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(new Date(guess))
      .map((part) => [part.type, part.value]),
  )
  const shown = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  )
  return `${new Date(guess + (guess - shown)).toISOString().slice(0, 19)}+00:00`
}

// Google sometimes posts a release days after it happened: "Released the
// December 2026 core update on December 2, 2026", posted on 16 December.
// The date in the text wins over the time of the post.
function releaseStart(post: { when: string; text: string }) {
  const match = post.text.match(/\bon (\w+) (\d{1,2}), (\d{4})/)
  const month = match ? MONTHS.indexOf(match[1]?.toLowerCase() ?? '') : -1
  if (!match || month < 0) return post.when
  return pacificMidnight(Number(match[3]), month, Number(match[2]))
}

// Google posts "Preannounced the ..." ahead of a release and "Released the
// ..." when it starts.
function released(incident: SearchStatusIncident) {
  const posts = incident.updates ?? []
  const preannounced = posts
    .filter((post) => /^pre-?announced\b/i.test(post.text.trim()))
    .sort((a, b) => a.when.localeCompare(b.when))[0]
  if (!preannounced) return { start: incident.begin }
  const release = posts
    .filter((post) => /^released\b/i.test(post.text.trim()))
    .sort((a, b) => a.when.localeCompare(b.when))[0]
  return {
    announced: preannounced.when,
    start: release ? releaseStart(release) : undefined,
  }
}

function classifyUpdate(name: string, product: string): SearchUpdate['type'] {
  const lower = `${name} ${product}`.toLowerCase()
  if (lower.includes('core')) return 'core'
  if (lower.includes('spam')) return 'spam'
  if (lower.includes('discover')) return 'discover'
  if (lower.includes('ranking')) return 'ranking'
  if (lower.includes('index')) return 'indexing'
  if (lower.includes('serving')) return 'serving'
  return 'other'
}

export function searchUpdatesFromIncidents(
  incidents: SearchStatusIncident[],
  input: { product?: string; limit?: number } = {},
): SearchUpdate[] {
  const product = input.product?.toLowerCase()

  return incidents
    .filter(
      (incident) => !product || incident.service_name.toLowerCase() === product,
    )
    .map((incident): SearchUpdate => {
      const { start, announced } = released(incident)
      const status: SearchUpdate['status'] = !start
        ? 'announced'
        : incident.end
          ? 'complete'
          : incident.status_impact === 'SERVICE_INFORMATION'
            ? 'rolling-out'
            : 'incident'

      return {
        id: incident.id,
        name: incident.external_desc,
        type: classifyUpdate(incident.external_desc, incident.service_name),
        product: incident.service_name,
        start: start ?? incident.begin,
        ...(start ? { end: incident.end } : {}),
        status,
        ...(announced ? { announced } : {}),
        sourceUrl: `https://status.search.google.com/${incident.uri}`,
      }
    })
    .slice(0, input.limit ?? 25)
}

// The live feed keeps only Google's latest few incidents. This adds every
// earlier Ranking update from the saved history, newest first. A live
// incident wins over its saved copy, so a rollout that has since ended shows
// its end.
export function withRankingHistory(
  live: SearchStatusIncident[],
): SearchStatusIncident[] {
  const byId = new Map<string, SearchStatusIncident>()
  for (const saved of RANKING_HISTORY) {
    byId.set(saved.id, {
      ...saved,
      service_name: 'Ranking',
      status_impact: 'SERVICE_INFORMATION',
      severity: 'low',
      uri: `incidents/${saved.id}`,
    })
  }
  for (const incident of live) byId.set(incident.id, incident)
  return [...byId.values()].sort(
    (left, right) =>
      Date.parse(right.begin) - Date.parse(left.begin) ||
      (left.id < right.id ? -1 : 1),
  )
}

export function findOverlappingSearchUpdates(input: {
  updates: SearchUpdate[]
  startDate: string
  endDate: string
  paddingDays?: number
}): SearchUpdate[] {
  const paddingMs = (input.paddingDays ?? 3) * 86_400_000
  const windowStart = new Date(input.startDate).getTime() - paddingMs
  const windowEnd = new Date(input.endDate).getTime() + paddingMs

  return input.updates.filter((update) => {
    if (update.status === 'announced') return false
    const updateStart = new Date(update.start).getTime()
    const updateEnd = update.end ? new Date(update.end).getTime() : Date.now()
    return updateStart <= windowEnd && updateEnd >= windowStart
  })
}
