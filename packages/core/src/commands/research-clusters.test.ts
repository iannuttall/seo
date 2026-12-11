import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DecisionModel } from '../decision-model.js'
import { runResearch } from './research.js'
import type { ResearchStore } from './research-cache.js'
import { fitResearch } from './research-ceiling.js'
import { keepCountriesIn } from './research-place.js'
import { savedCountries } from './research-place-test-fixtures.js'

keepCountriesIn(savedCountries())

const dataForSeo = new Headers({
  'x-dataforseo-login': 'login',
  'x-dataforseo-password': 'password',
})

// Each keyword's top results. "crm tools" shares 3 pages with "crm
// software" but only 1 with "crm": linking any two keywords that share
// pages chains all three into one cluster, as an earlier version did on a
// real niche (67 of 98 keywords in one). The town searches have only
// Google breadcrumbs, the same for different pages, so they share no real
// page.
const page = (path: string) => `https://${path}`
const SERPS: Record<string, string[]> = {
  crm: ['a.example/crm', 'b.example/crm', 'c.example/crm', 'd.example/crm'],
  'crm software': [
    'a.example/crm',
    'b.example/crm',
    'c.example/crm',
    'e.example/tools',
    'f.example/tools',
  ],
  'crm tools': [
    'a.example/crm',
    'e.example/tools',
    'f.example/tools',
    'g.example/tools',
  ],
  'best crm': [
    'd.example/crm',
    'b.example/crm',
    'c.example/crm',
    'h.example/best',
  ],
}
const BREADCRUMB_ONLY = ['homes in springfield', 'homes in shelbyville']
const OTHERS = Array.from({ length: 6 }, (_, i) => `other ${i}`)
const KEYWORDS = [
  'crm',
  'crm software',
  'crm tools',
  'best crm',
  ...BREADCRUMB_ONLY,
  ...OTHERS,
]

function items(keyword: string) {
  if (BREADCRUMB_ONLY.includes(keyword)) {
    return ['portal.example', 'listings.example', 'agents.example'].map(
      (host, i) => ({
        type: 'organic',
        rank_group: i + 1,
        rank_absolute: i + 1,
        url: 'https://www.google.com/goto?url=x',
        domain: host,
        breadcrumb: `https://${host} › us › city`,
      }),
    )
  }
  const urls = SERPS[keyword] ?? [`${keyword.replace(' ', '-')}.example/`]
  return urls.map((url, i) => ({
    type: 'organic',
    rank_group: i + 1,
    rank_absolute: i + 1,
    url: page(url),
    domain: new URL(page(url)).hostname,
  }))
}

function memoryStore(): ResearchStore {
  const saved = new Map<string, string>()
  return {
    get: async (key) => saved.get(key) ?? null,
    put: async (key, value) => {
      saved.set(key, value)
    },
  }
}

test('serp_overlap clusters many keywords on the standard queue, then reads them back at no cost', async () => {
  const posted: Record<string, unknown>[] = []
  const read: string[] = []
  const byId = new Map<string, string>()
  globalThis.fetch = (async (input: Request) => {
    if (input.method === 'POST') {
      const tasks = (await input.json()) as Record<string, unknown>[]
      posted.push(...tasks)
      return Response.json({
        tasks: tasks.map((task, i) => {
          const id = `00000000-0000-0000-0000-${String(posted.length - tasks.length + i).padStart(12, '0')}`
          byId.set(id, String(task.keyword))
          return {
            id,
            status_code: 20100,
            status_message: 'Created.',
            cost: 0.0006,
          }
        }),
      })
    }
    read.push(input.url)
    const id = input.url.split('/').pop() as string
    const keyword = byId.get(id) as string
    return Response.json({
      tasks: [
        {
          id,
          status_code: 20000,
          status_message: 'Ok.',
          data: { keyword },
          result: [{ items: items(keyword) }],
        },
      ],
    })
  }) as typeof fetch
  const asked: { keywords: string[] }[] = []
  const model: DecisionModel = {
    provider: 'typesafe',
    name: 'jev-test',
    pricePerMillionInputTokens: 0.042,
    ask: async (request) => {
      const state = request.state as { cluster: { keywords: string[] } }
      asked.push(state.cluster)
      return {
        model: 'jev-test',
        inputTokens: 500,
        answers: {
          intent: {
            type: 'choice',
            choice: 'buy',
            confidence: 0.9,
            probabilities: { buy: 0.9 },
          },
          page_type: {
            type: 'choice',
            choice: 'landing',
            confidence: 0.8,
            probabilities: { landing: 0.8 },
          },
          ...('fits' in request.questions
            ? { fits: { type: 'noul', noul: 0.7 } }
            : {}),
        },
      }
    },
  }
  const store = memoryStore()
  const call = () =>
    runResearch(
      { action: 'serp_overlap', provider: 'dataforseo', keywords: KEYWORDS },
      dataForSeo,
      {
        store,
        call: () => 'again',
        queueWaitMs: 0,
        decisionModel: model,
        business: 'CRM software for small teams.',
      },
    )

  const first = await call()
  // One request of 12 tasks on the standard queue, resolving redirect links.
  assert.equal(posted.length, 12)
  assert.equal(posted[0]?.priority, 1)
  assert.equal(posted[0]?.depth, 10)
  assert.equal(posted[0]?.resolve_goto_urls, true)
  assert.ok(
    Math.abs((first.data as { costUsd: number }).costUsd - 0.0072) < 1e-9,
  )
  assert.match(first.text, /0 of 12 Google searches are back/)

  const second = await call()
  // No task set again, and every result read once.
  assert.equal(posted.length, 12)
  assert.equal(read.length, 12)
  const data = second.data as {
    costUsd: number
    rows: { head: string; members: string; fits: number | null }[]
    decisionUsage: { requests: number }
  }
  assert.equal(data.costUsd, 0)
  const clusters = data.rows.map((row) => row.members.split('; '))
  // crm and best crm share 3 pages; crm software shares 3 with crm; crm
  // tools shares only 1 with crm, so it starts its own cluster.
  assert.deepEqual(clusters[0], ['crm', 'crm software', 'best crm'])
  assert.ok(clusters.some((c) => c.length === 1 && c[0] === 'crm tools'))
  // Breadcrumb-only results join nothing.
  for (const keyword of BREADCRUMB_ONLY) {
    assert.ok(clusters.some((c) => c.length === 1 && c[0] === keyword))
  }
  assert.equal(clusters.length, 10)
  // One label request per cluster, with fits from the business context.
  assert.equal(data.decisionUsage.requests, 10)
  assert.equal(data.rows[0]?.fits, 0.7)
  assert.deepEqual(asked[0]?.keywords, ['crm', 'crm software', 'best crm'])

  // A third call reads the kept run and asks DataForSEO nothing.
  await call()
  assert.equal(posted.length, 12)
  assert.equal(read.length, 12)
})

test('a clustering call trimmed to fit usage keeps clustering, or does not run', () => {
  const keywords = Array.from({ length: 400 }, (_, i) => `k ${i}`)
  // $0.0012 a keyword at worst: $0.2401 pays for 200, not 201.
  const fit = fitResearch({ action: 'serp_overlap', keywords }, 0.2401)
  assert.equal(fit?.kept, 200)
  // Fewer than 11 would turn into a live pair comparison: it stops instead.
  assert.equal(fitResearch({ action: 'serp_overlap', keywords }, 0.012), null)
})

// A live serp with resolve waits one to four minutes for DataForSEO to
// follow Google's redirect links, and the MCP client gave up first
// (seen 11 Dec 2026). Queued, the first call returns before the client's
// wait and the next reads the searches back at no cost.
test('serp with resolve queues the searches and reads them back on the next call', async () => {
  const posted: Record<string, unknown>[] = []
  const byId = new Map<string, string>()
  let ready = false
  globalThis.fetch = (async (input: Request) => {
    if (input.url.includes('/task_post')) {
      const tasks = (await input.json()) as Record<string, unknown>[]
      posted.push(...tasks)
      return Response.json({
        tasks: tasks.map((task, i) => {
          const id = `00000000-0000-0000-0000-${String(posted.length - tasks.length + i).padStart(12, '0')}`
          byId.set(id, String(task.keyword))
          return {
            id,
            status_code: 20100,
            status_message: 'Created.',
            cost: 0.0012,
          }
        }),
      })
    }
    if (input.url.includes('/task_get/')) {
      const id = input.url.split('/').pop() as string
      const keyword = byId.get(id) as string
      return Response.json({
        tasks: [
          ready
            ? {
                id,
                status_code: 20000,
                status_message: 'Ok.',
                data: { keyword },
                result: [{ items: items(keyword) }],
              }
            : { id, status_code: 40602, status_message: 'Task In Queue.' },
        ],
      })
    }
    // domain_rank for the rows.
    return Response.json({
      tasks: [
        { status_code: 20000, status_message: 'Ok.', cost: 0, result: [] },
      ],
    })
  }) as typeof fetch
  const store = memoryStore()
  const call = () =>
    runResearch(
      {
        action: 'serp',
        provider: 'dataforseo',
        keywords: ['crm', 'crm tools'],
        depth: 10,
        resolve: true,
      },
      dataForSeo,
      { store, call: () => 'again', queueWaitMs: 0 },
    )

  const first = await call()
  assert.equal(posted.length, 2)
  assert.equal(posted[0]?.priority, 2)
  assert.equal(posted[0]?.resolve_goto_urls, true)
  const waiting = first.data as { costUsd: number; waiting: string[] }
  assert.deepEqual(waiting.waiting, ['crm', 'crm tools'])
  assert.ok(Math.abs(waiting.costUsd - 0.0024) < 1e-9)

  ready = true
  const second = await call()
  assert.equal(posted.length, 2)
  const data = second.data as {
    costUsd: number
    rows: { keyword: string; url: string | null }[]
    noDataKeywords: string[]
  }
  assert.equal(data.costUsd, 0)
  assert.deepEqual(data.noDataKeywords, [])
  assert.deepEqual(
    data.rows
      .filter((row) => row.keyword === 'crm tools')
      .map((row) => row.url),
    SERPS['crm tools']?.map(page),
  )
})
