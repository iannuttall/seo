import assert from 'node:assert/strict'
import test from 'node:test'
import {
  findOverlappingSearchUpdates,
  type SearchStatusIncident,
  type SearchUpdate,
  searchUpdatesFromIncidents,
  withRankingHistory,
} from './search-status.js'

const updates: SearchUpdate[] = [
  {
    id: 'core',
    name: 'Core update',
    type: 'core',
    product: 'Ranking',
    start: '2026-03-27T09:00:00+00:00',
    end: '2026-04-08T13:00:00+00:00',
    status: 'complete',
    sourceUrl: 'https://status.search.google.com/incidents/core',
  },
  {
    id: 'spam',
    name: 'Spam update',
    type: 'spam',
    product: 'Ranking',
    start: '2026-01-01T09:00:00+00:00',
    end: '2026-01-02T09:00:00+00:00',
    status: 'complete',
    sourceUrl: 'https://status.search.google.com/incidents/spam',
  },
]

test('findOverlappingSearchUpdates returns updates inside the padded window', () => {
  const result = findOverlappingSearchUpdates({
    updates,
    startDate: '2026-04-09',
    endDate: '2026-04-10',
    paddingDays: 2,
  })

  assert.deepEqual(
    result.map((update) => update.id),
    ['core'],
  )
})

test('updates before the live feed come from the saved Ranking history, and the live feed wins', () => {
  // Google's feed keeps only its latest incidents, so a window in July 2025
  // found nothing before the history was added.
  const live: SearchStatusIncident[] = [
    {
      id: 'riq1AuqETW46NfBCe5NT',
      begin: '2025-06-30T14:30:00+00:00',
      external_desc: 'June 2025 core update',
      service_name: 'Ranking',
      status_impact: 'SERVICE_INFORMATION',
      severity: 'low',
      uri: 'incidents/riq1AuqETW46NfBCe5NT',
    },
  ]
  const overlapping = (incidents: SearchStatusIncident[]) =>
    findOverlappingSearchUpdates({
      updates: searchUpdatesFromIncidents(withRankingHistory(incidents), {
        product: 'Ranking',
        limit: Number.POSITIVE_INFINITY,
      }),
      startDate: '2025-07-20',
      endDate: '2025-07-20',
      paddingDays: 3,
    }).map((update) => [update.name, update.end?.slice(0, 10)])

  assert.deepEqual(overlapping([]), [['June 2025 core update', '2025-07-17']])
  assert.deepEqual(overlapping(live), [['June 2025 core update', undefined]])
})

test('a preannounced update is announced, not rolling out, until Google releases it', () => {
  // Google posted the December 2026 core update on 24 Nov as a
  // preannouncement, which was shown as rolling out from that day.
  const preannounced: SearchStatusIncident = {
    id: 'AXrqxXXdtSjj3672ux7X',
    begin: '2026-11-24T15:02:00+00:00',
    external_desc: 'December 2026 core update',
    service_name: 'Ranking',
    status_impact: 'SERVICE_INFORMATION',
    severity: 'low',
    uri: 'incidents/AXrqxXXdtSjj3672ux7X',
    updates: [
      {
        when: '2026-11-24T15:03:11+00:00',
        text: 'Preannounced the December 2026 core update. This update is scheduled to be released in December 2026.',
      },
    ],
  }
  const [announced] = searchUpdatesFromIncidents([preannounced])
  assert.equal(announced?.status, 'announced')
  assert.equal(announced?.announced, '2026-11-24T15:03:11+00:00')
  assert.deepEqual(
    findOverlappingSearchUpdates({
      updates: announced ? [announced] : [],
      startDate: '2026-11-25',
      endDate: '2026-12-08',
    }),
    [],
  )

  const [live] = searchUpdatesFromIncidents([
    {
      ...preannounced,
      updates: [
        ...(preannounced.updates ?? []),
        {
          when: '2026-12-15T16:00:00+00:00',
          text: 'Released the December 2026 core update. The rollout may take up to 3 weeks to complete.',
        },
      ],
    },
  ])
  assert.equal(live?.status, 'rolling-out')
  assert.equal(live?.start, '2026-12-15T16:00:00+00:00')
})

test('a release posted late starts on the date Google gives, not the day it posted', () => {
  // Google posted on 16 December that it had released the December 2026 core
  // update on 2 December, so a drop on 3 December found no update.
  const [update] = searchUpdatesFromIncidents([
    {
      id: 'AXrqxXXdtSjj3672ux7X',
      begin: '2026-11-24T15:02:00+00:00',
      end: '2026-12-18T10:10:00+00:00',
      external_desc: 'December 2026 core update',
      service_name: 'Ranking',
      status_impact: 'SERVICE_INFORMATION',
      severity: 'low',
      uri: 'incidents/AXrqxXXdtSjj3672ux7X',
      updates: [
        {
          when: '2026-12-18T10:09:53+00:00',
          text: 'The rollout was complete as of December 18, 2026.',
        },
        {
          when: '2026-12-16T16:35:47+00:00',
          text: 'Released the December 2026 core update on December 2, 2026. The rollout may take up to 3 weeks to complete.',
        },
        {
          when: '2026-11-24T15:03:11+00:00',
          text: 'Preannounced the December 2026 core update. This update is scheduled to be released in December 2026.',
        },
      ],
    },
  ])
  // Midnight on 2 December in US/Pacific, where Google's dates are.
  assert.equal(update?.start, '2026-12-02T08:00:00+00:00')
  assert.equal(update?.status, 'complete')
  assert.deepEqual(
    findOverlappingSearchUpdates({
      updates: update ? [update] : [],
      startDate: '2026-12-03',
      endDate: '2026-12-03',
      paddingDays: 0,
    }).map((found) => found.name),
    ['December 2026 core update'],
  )
})
