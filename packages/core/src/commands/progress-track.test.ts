import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { QueueInbox } from './dataforseo-queue.js'
import {
  answerKeeper,
  answerShares,
  withMentioned,
} from './progress-answers.js'
import type { AnswerRun, ProgressRun } from './progress-track.js'
import { trackProgress } from './progress-track.js'
import { keepCountriesIn } from './research-place.js'
import { savedCountries } from './research-place-test-fixtures.js'
import type { DataForSeoQueued } from './research-providers.js'
import type { CommandDeps } from './types.js'
import { READBACK_HEADER } from './usage.js'

keepCountriesIn(savedCountries())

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
      latest: {
        read: 1,
        cited_or_mentioned: 0,
        named: 0,
        cited: 0,
        questions: 1,
      },
    },
    {
      engine: 'gemini',
      baseline: {
        read: 2,
        cited_or_mentioned: 1,
        named: 1,
        cited: 1,
        questions: 2,
      },
      latest: {
        read: 2,
        cited_or_mentioned: 2,
        named: 2,
        cited: 1,
        questions: 2,
      },
    },
  ])
})

test('every AI answer check joins the history, read-backs fill it in, and a new question set is flagged', async () => {
  const runs: ProgressRun[] = []
  const store = {
    points: async () => [],
    addPoint: async () => true,
    runs: async () => [...runs],
    saveRun: async (_: string, run: ProgressRun) => {
      const at = runs.findIndex((r) => r.id === run.id)
      if (at >= 0) runs[at] = run
      else runs.push(run)
    },
  }
  let day = '2026-11-04'
  const keep = answerKeeper(site, store, () => new Date(`${day}T09:00:00Z`))
  const row = (
    question: string,
    engine: string,
    result: string,
    ref: string | null = null,
    task: string | null = null,
  ) => ({
    question,
    engine,
    result,
    mentioned_at: result === 'cited' || result === 'mentioned' ? 10 : null,
    cited_url: null,
    others: { 'rival.example': 'mentioned' },
    task,
    ref,
  })
  const set = ['best crm for plumbers', 'plumbing crm pricing']
  // Week 1: one answer still queued.
  await keep({
    country: 'us',
    questions: set,
    costUsd: 0.02,
    tasks: [],
    rows: [
      row(set[0] as string, 'gemini', 'neither', 'gemini:a'),
      row('', 'gemini', 'pending', 'gemini:b', 'gemini:b'),
    ],
  })
  // Its read-back fills in the same run instead of adding one.
  await keep({
    country: 'us',
    questions: [],
    costUsd: 0,
    tasks: ['gemini:b'],
    rows: [row(set[1] as string, 'gemini', 'cited', 'gemini:b')],
  })
  assert.equal(runs.length, 1)
  assert.deepEqual(
    (runs[0] as AnswerRun).answers.map((a) => [a.result, a.mentioned, a.task]),
    [
      ['neither', false, null],
      ['cited', true, null],
    ],
  )
  // A run kept before mentioned existed reads back with both names.
  const old = runs[0] as ProgressRun & AnswerRun
  const kept = withMentioned({
    ...old,
    answers: old.answers.map(({ mentioned: _, ...a }) => ({
      ...a,
      named: true,
    })),
  }) as AnswerRun
  assert.deepEqual(
    kept.answers.map((a) => [a.mentioned, a.named]),
    [
      [true, true],
      [true, true],
    ],
  )
  // Week 2: the same set in another order is the same group.
  day = '2026-11-11'
  const second = await keep({
    country: 'us',
    questions: [...set].reverse(),
    costUsd: 0.02,
    tasks: [],
    rows: [
      row(set[0] as string, 'gemini', 'mentioned'),
      row(set[1] as string, 'gemini', 'cited'),
    ],
  })
  assert.equal(second.kept?.checks, 2)
  assert.match(
    second.lines.join('\n'),
    /2026-11-04 → 2026-11-11: gemini 50% ±30 points \(1 of 2\) → 100% ±30 points \(2 of 2\)/,
  )
  // Week 3: another set starts its own group and says so.
  day = '2026-11-18'
  const third = await keep({
    country: 'us',
    questions: ['field service app'],
    costUsd: 0.01,
    tasks: [],
    rows: [row('field service app', 'gemini', 'neither')],
  })
  assert.equal(runs.length, 3)
  assert.equal(third.kept?.checks, 1)
  assert.match(third.lines.join('\n'), /another set of questions/)
  // The progress comparison still follows the set asked most recently by
  // the pinned questions when it is given.
  const shares = answerShares(runs as (ProgressRun & AnswerRun)[], set)
  assert.equal(shares?.latest.ran_at, '2026-11-11T09:00:00.000Z')
  assert.equal(shares?.skipped, 1)
})

test('a check of the same AI questions and country in the last 6 days is read back with its rows, never paid for again', async () => {
  const questions = ['best crm for plumbers', 'plumbing crm pricing']
  const runs: ProgressRun[] = [
    {
      id: 'ai_answers-2026-11-30T09:00:00.000Z',
      ran_at: '2026-11-30T09:00:00.000Z',
      kind: 'ai_answers',
      country: 'us',
      cost_usd: 0.02,
      questions,
      answers: [
        {
          question: 'plumbing crm pricing',
          engine: 'chatgpt',
          result: 'cited',
          cited_url: 'https://example.com/pricing',
          competitors: { 'rival.example': 'mentioned' },
          sources: ['https://review.example/best-crm'],
          searches: ['plumbing crm price'],
          task: null,
        },
        {
          question: 'best crm for plumbers',
          engine: 'gemini',
          result: 'neither',
          cited_url: null,
          competitors: { 'rival.example': 'cited' },
          sources: ['https://rival.example/'],
          searches: null,
          task: null,
        },
      ],
    },
  ]
  let day = '2026-12-05'
  const deps = {
    now: () => new Date(`${day}T12:00:00Z`),
    siteProgress: {
      points: async () => [],
      addPoint: async () => true,
      runs: async () => [...runs],
      saveRun: async (_: string, run: ProgressRun) => {
        runs.push(run)
      },
    },
  } as unknown as CommandDeps
  const headers = new Headers({
    'x-dataforseo-login': 'login',
    'x-dataforseo-password': 'password',
  })
  const realFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    return Response.json({ tasks: [] })
  }) as unknown as typeof fetch
  const input = {
    site,
    kind: 'ai_answers' as const,
    definition: {
      questions: [...questions].reverse(),
      competitors: [{ domain: 'rival.example' }],
    },
    country: 'us',
    detail: 'full' as const,
  }
  try {
    // Five days later, the same set in another order: the stored run.
    const reused = await trackProgress(input, deps, headers)
    assert.equal(calls, 0)
    assert.equal(runs.length, 1)
    const data = reused.data as { costUsd: number; reused: boolean }
    assert.equal(data.costUsd, 0)
    assert.equal(data.reused, true)
    assert.match(
      reused.text,
      /stored answers, not new ones: the check of these 2 AI questions in US on 2026-11-30 09:00 UTC \(5 days ago\)/,
    )
    assert.match(reused.text, /https:\/\/review\.example\/best-crm/)
    assert.match(reused.text, /https:\/\/example\.com\/pricing/)
    // Even with no usage left for a new check.
    headers.set(READBACK_HEADER, '1')
    await trackProgress(input, deps, headers)
    assert.equal(calls, 0)
    headers.delete(READBACK_HEADER)
    // Another country is not the same check.
    await assert.rejects(
      trackProgress({ ...input, country: 'gb' }, deps, new Headers()),
    )
    // Seven days on, it is due again.
    day = '2026-12-07'
    await assert.rejects(trackProgress(input, deps, new Headers()))
  } finally {
    globalThis.fetch = realFetch
  }
})
