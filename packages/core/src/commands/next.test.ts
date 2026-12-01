import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StoredIssue } from './issues.js'
import { runNext } from './next.js'
import type { ProgressRun } from './progress-track.js'
import { runReport } from './report.js'
import type { CommandDeps } from './types.js'

const site = 'sc-domain:example.com'
const now = new Date('2026-11-30T12:00:00Z')

test('searches dismissed for a site are not suggested again by seo_next', async () => {
  const lists = new Map<string, StoredIssue[]>([
    [
      site,
      [
        {
          // Kept before dismissed existed, under its old name.
          id: '0000000a',
          kind: 'quick-wins',
          subject: '"field service app" on https://example.com/app',
          evidence: 'position 9',
          mark: 'ignored' as StoredIssue['mark'],
          marked_at: '2026-11-01T12:00:00.000Z',
          note: 'not a product the client sells',
          first_found: '2026-10-01T12:00:00.000Z',
          last_found: now.toISOString(),
          seen: 'found',
          checked_at: now.toISOString(),
        },
        // The same search on the same page, found later by another check.
        {
          id: '0000000b',
          kind: 'striking-distance',
          subject: '"field service app" on https://example.com/app',
          evidence: 'position 12',
          mark: 'open',
          marked_at: null,
          note: null,
          first_found: now.toISOString(),
          last_found: now.toISOString(),
          seen: 'found',
          checked_at: now.toISOString(),
        },
        {
          id: '0000000c',
          kind: 'striking-distance',
          subject: '"crm for plumbers" on https://example.com/app',
          evidence: 'position 14',
          mark: 'open',
          marked_at: null,
          note: null,
          first_found: now.toISOString(),
          last_found: now.toISOString(),
          seen: 'found',
          checked_at: now.toISOString(),
        },
      ],
    ],
  ])
  const run: ProgressRun = {
    id: 'r1',
    ran_at: '2026-11-29T12:00:00.000Z',
    kind: 'keywords',
    country: 'us',
    device: 'desktop',
    depth: 20,
    cost_usd: null,
    checked: true,
    missed: [],
    results: ['crm for plumbers', 'plumbing crm', 'field service app'].map(
      (keyword) => ({
        keyword,
        position: null,
        url: null,
        competitors: { 'rival.example': 3 },
      }),
    ),
  }
  const deps = {
    now: () => now,
    call: (command: string) => command,
    searchAnalytics: async () => ({ rows: [] }),
    context: {
      read: async () => ({
        text: '## What it sells\nA CRM for plumbing firms.',
        updated_at: '2026-11-20T12:00:00.000Z',
      }),
      write: async () => undefined,
    },
    issues: {
      read: async (s: string) => lists.get(s) ?? [],
      write: async (s: string, issues: StoredIssue[]) => {
        lists.set(s, issues)
      },
    },
    siteProgress: {
      points: async () => [],
      addPoint: async () => false,
      runs: async () => [run],
      saveRun: async () => undefined,
    },
  } as unknown as CommandDeps

  await runReport(
    {
      site,
      mark: 'dismissed',
      suggestion: '  Plumbing   CRM ',
      note: "the client's rules rule out comparison pages",
    },
    deps,
  )
  const result = await runNext({ site }, deps)
  const data = result.data as {
    jobs: { id: string }[]
    competitor_gaps: { gaps: { keyword: string }[] }
    decided: { mark: string; subject: string; reason: string }[]
  }

  assert.deepEqual(
    data.jobs.map((job) => job.id),
    ['0000000c'],
  )
  assert.deepEqual(
    data.competitor_gaps.gaps.map((gap) => gap.keyword),
    ['crm for plumbers'],
  )
  assert.deepEqual(
    data.decided.map(({ mark, subject, reason }) => ({
      mark,
      subject,
      reason,
    })),
    [
      {
        mark: 'dismissed',
        subject: 'Plumbing CRM',
        reason: "the client's rules rule out comparison pages",
      },
      {
        mark: 'dismissed',
        subject: '"field service app" on https://example.com/app',
        reason: 'not a product the client sells',
      },
    ],
  )
})
