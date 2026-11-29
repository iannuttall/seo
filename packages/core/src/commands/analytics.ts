import {
  type GoogleFetch,
  listAnalyticsAccounts,
  runAnalyticsReport,
} from '../google/api.js'
import type { Detail } from './present.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import { dateWindow } from './shared.js'
import type { GoogleAccount } from './sites.js'
import { CommandError, type CommandResult } from './types.js'

// The sign-in that can read a Google Analytics property.
export async function analyticsSignIn(
  accounts: GoogleAccount[],
  property: string,
  signIn: string,
): Promise<GoogleFetch> {
  const only = accounts.length === 1 ? accounts[0] : undefined
  if (only) return only.google
  const found = await Promise.all(
    accounts.map(async (account) => {
      const summaries = await listAnalyticsAccounts(account.google, {
        signIn,
      }).catch(() => [])
      return summaries.some((summary) =>
        summary.propertySummaries.some(
          (item) => item.property === `properties/${property}`,
        ),
      )
        ? account
        : null
    }),
  )
  const account = found.find(Boolean)
  if (account) return account.google
  throw new CommandError(
    'NO_ACCESS',
    `No connected Google account can read Google Analytics property ${property}. Call seo_sites to list the properties.`,
  )
}

// Landing pages for visits from search, from Google Analytics, or with
// siteSearch the terms people searched for on the site itself. Metric names
// stay Google Analytics' own: sessions, users, engaged sessions, key events,
// event count.

export type AnalyticsRowsInput = {
  // The numeric Google Analytics property id.
  property: string
  // The site's own search terms instead of search landing pages.
  siteSearch?: boolean
  startDate?: string
  endDate?: string
  detail?: Detail
  offset?: number
}

type ReportRows = {
  rows?: {
    dimensionValues: { value: string }[]
    metricValues: { value: string }[]
  }[]
  rowCount?: number
  metadata?: { subjectToThresholding?: boolean; dataLossFromOtherRow?: boolean }
}

export async function runAnalyticsRows(
  input: AnalyticsRowsInput,
  google: GoogleFetch,
  options: { signIn: string; call: (offset: number) => string },
): Promise<CommandResult> {
  const range = dateWindow(input, 28)
  const offset = input.offset ?? 0
  const limit = Math.min(1000, offset + PAGE_SIZE)
  if (input.siteSearch) {
    return siteSearchRows(input, google, options, range, offset, limit)
  }
  const data = await runAnalyticsReport<ReportRows>(
    google,
    input.property,
    {
      dateRanges: [range],
      dimensions: [{ name: 'landingPage' }],
      metrics: [
        { name: 'sessions' },
        { name: 'totalUsers' },
        { name: 'engagedSessions' },
        { name: 'keyEvents' },
      ],
      dimensionFilter: {
        filter: {
          fieldName: 'sessionDefaultChannelGroup',
          stringFilter: { value: 'Organic Search' },
        },
      },
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      limit,
    },
    options,
  )
  const notes = ['Sessions in the Organic Search default channel group.']
  if (data.metadata?.subjectToThresholding) {
    notes.push(
      'Google Analytics applied thresholding; small rows can be hidden.',
    )
  }
  if (data.metadata?.dataLossFromOtherRow) {
    notes.push('Some rows were grouped into (other) by Google Analytics.')
  }
  if ((data.rowCount ?? 0) > limit) {
    notes.push(`${data.rowCount} landing pages in total; ${limit} read.`)
  }
  const rows = (data.rows ?? []).map((row) => ({
    page: row.dimensionValues[0]?.value ?? '',
    sessions: Number(row.metricValues[0]?.value ?? 0),
    users: Number(row.metricValues[1]?.value ?? 0),
    engaged_sessions: Number(row.metricValues[2]?.value ?? 0),
    key_events: Number(row.metricValues[3]?.value ?? 0),
  }))
  return {
    text: rowsText({
      title: `Google Analytics property ${input.property}: search landing pages, ${range.startDate} to ${range.endDate}.`,
      rows,
      offset,
      limit: PAGE_SIZE,
      detail: input.detail ?? 'summary',
      notes,
      more: options.call,
    }),
    data: {
      range,
      total: rows.length,
      offset,
      rows: rows.slice(offset, offset + PAGE_SIZE),
    },
  }
}

// The terms people searched for on the site, from the view_search_results
// events Google Analytics' enhanced measurement records, on every channel.
async function siteSearchRows(
  input: AnalyticsRowsInput,
  google: GoogleFetch,
  options: { signIn: string; call: (offset: number) => string },
  range: { startDate: string; endDate: string },
  offset: number,
  limit: number,
): Promise<CommandResult> {
  const data = await runAnalyticsReport<ReportRows>(
    google,
    input.property,
    {
      dateRanges: [range],
      dimensions: [{ name: 'searchTerm' }],
      metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
      dimensionFilter: {
        filter: {
          fieldName: 'eventName',
          stringFilter: { value: 'view_search_results' },
        },
      },
      orderBys: [
        { metric: { metricName: 'eventCount' }, desc: true },
        { dimension: { dimensionName: 'searchTerm' } },
      ],
      limit,
    },
    options,
  )
  const rows = (data.rows ?? [])
    .map((row) => ({
      term: row.dimensionValues[0]?.value ?? '',
      searches: Number(row.metricValues[0]?.value ?? 0),
      users: Number(row.metricValues[1]?.value ?? 0),
    }))
    .filter((row) => row.term && row.term !== '(not set)')
  const notes = [
    'Searches are view_search_results events on every channel; users are Google Analytics users.',
  ]
  if (!rows.length) {
    notes.push(
      "No site search terms. Either nobody searched, or the site's search is not measured: Google Analytics records it only when enhanced measurement's site search is on and the results page URL has a search parameter such as q or s. Treat it as unknown, not as no demand.",
    )
  } else {
    notes.push(
      'A term with searches and no page that answers it is an idea for a new page; check its search volume with the keyword_metrics research action before planning one.',
    )
  }
  if (data.metadata?.subjectToThresholding) {
    notes.push(
      'Google Analytics applied thresholding; small rows can be hidden.',
    )
  }
  if ((data.rowCount ?? 0) > limit) {
    notes.push(`${data.rowCount} search terms in total; ${limit} read.`)
  }
  return {
    text: rowsText({
      title: `Google Analytics property ${input.property}: site search terms, ${range.startDate} to ${range.endDate}.`,
      rows,
      offset,
      limit: PAGE_SIZE,
      detail: input.detail ?? 'summary',
      notes,
      more: options.call,
    }),
    data: {
      range,
      total: rows.length,
      offset,
      rows: rows.slice(offset, offset + PAGE_SIZE),
    },
  }
}
