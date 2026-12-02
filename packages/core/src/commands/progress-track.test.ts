import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { QueueInbox } from './dataforseo-queue.js'
import type { AnswerRun, ProgressRun } from './progress-track.js'
import { answerShares, trackProgress } from './progress-track.js'
import type { DataForSeoQueued } from './research-providers.js'
import type { CommandDeps } from './types.js'
import { READBACK_HEADER } from './usage.js'

const site = 'sc-domain:example.com'
const definition = {
  searches: ['crm for plumbers', 'plumbing crm', 'field service app'],
  competitors: [{ domain: 'rival.example' }],
}
const organic = (domain: string, rank: number) => ({
  type: 'organic',
  rank_group: rank,
  rank_absolute: rank,
  domain,
  url: `https://${domain}/${rank}`,
})

test('tracked searches queue on the standard queue and are read back at no cost by the next check', async () => {
  const runs: ProgressRun[] = []
  let day = '2026-11-02'
  const deps = {
    now: () => new Date(`${day}T12:00:00Z`),
    siteProgress: {
      points: async () => [],
      addPoint: async () => true,
      runs: async () => [...runs],
      saveRun: async (_: string, run: ProgressRun) => {
        const at = runs.findIndex((r) => r.id === run.id)
        if (at >= 0) runs[at] = run
        else runs.push(run)
      },
    },
  } as unknown as CommandDeps
  const kept = new Map<string, DataForSeoQueued>()
  const inbox: QueueInbox = {
    scope: 'u1',
    postback: async () => ({
      url: 'https://seoskill.example/postback',
      tag: 't',
    }),
    queued: async () => undefined,
    read: async (refs) => ({
      ready: new Map(
        refs.flatMap((ref) => {
          const task = kept.get(ref)
          return task ? [[ref, task] as const] : []
        }),
      ),
      overdue: [],
    }),
  }
  const headers = new Headers({
    'x-dataforseo-login': 'login',
    'x-dataforseo-password': 'password',
  })
  const realFetch = globalThis.fetch
  const posted: Record<string, unknown>[] = []
  const reads: string[] = []
  globalThis.fetch = (async (input: Request) => {
    if (input.method === 'POST') {
      const body = (await input.json()) as Record<string, unknown>[]
      posted.push(...body)
      return Response.json({
        tasks: body.map((_, i) => ({
          id: `00000000-0000-0000-0000-00000000000${i + 1}`,
          status_code: 20100,
          cost: 0.0024,
        })),
      })
    }
    reads.push(input.url)
    return Response.json({ tasks: [{ status_code: 40602 }] })
  }) as typeof fetch
  try {
    const check = (extra?: Headers) =>
      trackProgress(
        { site, kind: 'keywords', definition, country: 'us' },
        deps,
        extra ?? headers,
        { inbox, waitMs: 0 },
      )
    // First check: queued at standard priority, 30 deep, nothing back yet.
    let result = await check()
    assert.equal(posted.length, 3)
    assert.equal(posted[0]?.priority, 1)
    assert.equal(posted[0]?.depth, 30)
    assert.equal(posted[0]?.postback_url, 'https://seoskill.example/postback')
    assert.equal((result.data as { costUsd: number }).costUsd, 0.0072)
    assert.match(
      result.text,
      /3 of the searches are still on DataForSEO's standard queue/,
    )
    const first = runs[0] as ProgressRun & { kind: 'keywords' }
    assert.equal(Object.keys(first.tasks ?? {}).length, 3)
    assert.deepEqual(first.results, [])

    // Two come back: the site 4th and the rival 2nd (www. counts as the
    // site); one had no results, which is unknown, not "not ranking".
    const [winRef, otherRef, noneRef] = Object.values(first.tasks ?? {})
    const done = (ref: string, items: unknown[]) =>
      kept.set(ref, {
        id: ref.split(':')[1] as string,
        status_code: 20000,
        status_message: 'Ok.',
        cost: 0,
        data: {},
        result: { items },
      } as unknown as DataForSeoQueued)
    done(winRef as string, [
      organic('other.example', 1),
      organic('rival.example', 2),
      organic('www.example.com', 4),
      organic('example.com', 9),
    ])
    done(otherRef as string, [
      organic('rival.example', 31),
      organic('a.example', 1),
    ])
    kept.set(
      noneRef as string,
      {
        status_code: 40102,
        status_message: 'No Search Results.',
      } as unknown as DataForSeoQueued,
    )

    // The next day, the check reads them back and asks nothing new.
    day = '2026-11-03'
    result = await check()
    assert.equal(posted.length, 3)
    assert.deepEqual(reads, [])
    assert.equal((result.data as { costUsd: number }).costUsd, 0)
    assert.equal(runs.length, 1)
    const read = runs[0] as ProgressRun & { kind: 'keywords' }
    assert.deepEqual(read.tasks, {})
    assert.deepEqual(read.results, [
      {
        keyword: 'crm for plumbers',
        position: 4,
        url: 'https://www.example.com/4',
        competitors: { 'rival.example': 2 },
      },
      {
        keyword: 'plumbing crm',
        position: null,
        url: null,
        competitors: { 'rival.example': null },
      },
    ])
    assert.deepEqual(read.missed, ['field service app'])

    // With no usage left and nothing queued, a new check does not run.
    day = '2026-11-10'
    const readback = new Headers(headers)
    readback.set(READBACK_HEADER, '1')
    await assert.rejects(check(readback), { code: 'USAGE_LIMIT' })
    assert.equal(posted.length, 3)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('AI answer shares compare only checks of the same questions and country, by engine', () => {
  const answer = (question: string, engine: string, result: string) => ({
    question,
    engine,
    result,
    cited_url: null,
    competitors: {},
    task: null,
  })
  const run = (
    ran_at: string,
    questions: string[],
    answers: ReturnType<typeof answer>[],
    country = 'us',
  ) =>
    ({
      id: `ai_answers-${ran_at}`,
      ran_at,
      kind: 'ai_answers',
      country,
      cost_usd: 0,
      questions,
      answers,
    }) as ProgressRun & AnswerRun
  const set = ['best crm for plumbers', 'plumbing crm pricing']
  const runs = [
    // Another set: not a baseline for the current one.
    run(
      '2026-10-01T00:00:00Z',
      ['old question'],
      [answer('old question', 'gemini', 'mentioned')],
    ),
    // Nothing read yet: not a baseline either.
    run('2026-10-08T00:00:00Z', set, [
      answer(set[0] as string, 'gemini', 'pending'),
    ]),
    run('2026-10-15T00:00:00Z', set, [
      answer(set[0] as string, 'gemini', 'neither'),
      answer(set[1] as string, 'gemini', 'cited'),
      answer(set[0] as string, 'chatgpt', 'unavailable'),
    ]),
    // Same questions, another country: left out.
    run(
      '2026-10-22T00:00:00Z',
      set,
      [answer(set[0] as string, 'gemini', 'cited')],
      'gb',
    ),
    run('2026-11-19T00:00:00Z', [...set].reverse(), [
      answer(set[0] as string, 'gemini', 'mentioned'),
      answer(set[1] as string, 'gemini', 'cited'),
      answer(set[0] as string, 'chatgpt', 'neither'),
      answer(set[1] as string, 'chatgpt', 'pending'),
    ]),
  ]
  const shares = answerShares(runs)
  assert.equal(shares?.baseline.ran_at, '2026-10-15T00:00:00Z')
  assert.equal(shares?.latest.ran_at, '2026-11-19T00:00:00Z')
  assert.equal(shares?.skipped, 2)
  assert.deepEqual(shares?.engines, [
    {
      engine: 'chatgpt',
      baseline: null,
      latest: { read: 1, named: 0, cited: 0 },
    },
    {
      engine: 'gemini',
      baseline: { read: 2, named: 1, cited: 1 },
      latest: { read: 2, named: 2, cited: 1 },
    },
  ])
})
