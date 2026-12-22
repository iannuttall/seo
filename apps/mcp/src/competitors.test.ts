import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { keepCountriesIn, sendTasks } from '@seo/core/commands'
import {
  type GapRow,
  gapState,
  runGapCheck,
  shortlist,
  TABLES,
} from './audit/competitors.ts'
import type { Meter } from './audit/meter.ts'
import { postback, queueInbox } from './queue-inbox.ts'

// DataForSEO's country list, already read.
keepCountriesIn({
  get: async () =>
    JSON.stringify({
      savedAt: Date.now(),
      countries: [{ code: 'us', location_code: 2840, name: 'United States' }],
    }),
  put: async () => undefined,
})

const row = (
  fields: Partial<GapRow> & Pick<GapRow, 'competitor' | 'keyword'>,
): GapRow => ({
  position: 4,
  url: `https://${fields.competitor}/${fields.keyword.replaceAll(' ', '-')}`,
  search_volume: 1000,
  cpc: 2,
  intent: 'commercial',
  ...fields,
})

test('shortlist keeps only keywords proven by two competitors, worth money and not named before', () => {
  const rows: GapRow[] = [
    // Two competitors in the top 10, commercial: kept (strength 2,000).
    row({ competitor: 'a.example', keyword: 'crm for plumbers' }),
    row({ competitor: 'b.example', keyword: 'crm for plumbers', position: 10 }),
    // The second competitor is 11th, so only one proves it.
    row({ competitor: 'a.example', keyword: 'plumbing invoices' }),
    row({
      competitor: 'b.example',
      keyword: 'plumbing invoices',
      position: 11,
    }),
    // Informational and not a tool: no money gate.
    row({
      competitor: 'a.example',
      keyword: 'what is a crm',
      intent: 'informational',
    }),
    row({
      competitor: 'b.example',
      keyword: 'what is a crm',
      intent: 'informational',
    }),
    // A stronger keyword (strength 12,000), so it comes first.
    row({
      competitor: 'a.example',
      keyword: 'field service software',
      search_volume: 2000,
      cpc: 6,
    }),
    row({
      competitor: 'b.example',
      keyword: 'field service software',
      search_volume: 2000,
      cpc: 6,
    }),
    // Named before at strength 1,500: 2,100 is under 1.5 times, so it stays out.
    row({
      competitor: 'a.example',
      keyword: 'plumber scheduling app',
      cpc: 2.1,
    }),
    row({
      competitor: 'b.example',
      keyword: 'plumber scheduling app',
      cpc: 2.1,
    }),
    // A free tool page on a.example that ranks for three paying keywords:
    // an informational tool keyword passes on the cluster.
    ...[
      'job cost calculator',
      'labour cost calculator',
      'plumbing quote calculator',
    ].map((keyword) =>
      row({
        competitor: 'a.example',
        keyword,
        intent: 'informational',
        url: 'https://a.example/tools/cost-calculator',
      }),
    ),
    row({
      competitor: 'b.example',
      keyword: 'job cost calculator',
      intent: 'informational',
    }),
    // A tool keyword whose best tool page ranks for only two paying keywords.
    ...['pipe size chart', 'pipe size calculator'].map((keyword) =>
      row({
        competitor: 'a.example',
        keyword,
        intent: 'informational',
        url: 'https://a.example/pipe-size-calculator',
      }),
    ),
    row({
      competitor: 'b.example',
      keyword: 'pipe size calculator',
      intent: 'informational',
      url: 'https://b.example/pipes',
    }),
  ]
  const found = shortlist(
    rows,
    new Map([['plumber scheduling app', 1500]]),
    new Set(),
  )
  assert.deepEqual(
    found.map((item) => [item.keyword, item.kind, item.strength, item.cluster]),
    [
      ['field service software', 'page', 12000, 0],
      ['crm for plumbers', 'page', 2000, 0],
      ['job cost calculator', 'tool', 2000, 3],
    ],
  )
  assert.deepEqual(
    found[1]?.competitors.map((c) => [c.domain, c.position]),
    [
      ['a.example', 4],
      ['b.example', 10],
    ],
  )
  // 1.5 times the strength it was named at brings it back.
  const back = shortlist(
    rows,
    new Map([['plumber scheduling app', 1400]]),
    new Set(['crm for plumbers']),
  )
  assert.deepEqual(
    back.map((item) => item.keyword),
    ['field service software', 'plumber scheduling app', 'job cost calculator'],
  )
})

// D1 on SQLite with every migration applied, and the site object's own
// SQLite storage, for the winnable check's two wakes.
function database() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, 0)').run('u1')
  // D1 reads a BLOB back as an array of numbers.
  const row = (found: unknown) =>
    found &&
    Object.fromEntries(
      Object.entries(found).map(([k, v]) => [
        k,
        v instanceof Uint8Array ? Array.from(v) : v,
      ]),
    )
  const statement = (sql: string, args: unknown[]) => ({
    first: async () => row(db.prepare(sql).get(...(args as never[]))) ?? null,
    all: async () => ({
      results: db
        .prepare(sql)
        .all(...(args as never[]))
        .map(row),
    }),
    run: async () => {
      db.prepare(sql).run(...(args as never[]))
      return { meta: {} }
    },
  })
  return {
    prepare: (sql: string) => ({
      ...statement(sql, []),
      bind: (...args: unknown[]) =>
        statement(
          sql,
          args.map((a) => (a instanceof ArrayBuffer ? new Uint8Array(a) : a)),
        ),
    }),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      for (const item of list) await item.run()
    },
  } as unknown as D1Database
}

function siteMeter() {
  const db = new DatabaseSync(':memory:')
  db.exec(TABLES)
  db.exec(
    'CREATE TABLE unmetered (kind TEXT PRIMARY KEY, amount INTEGER NOT NULL)',
  )
  const all = (sql: string, ...args: unknown[]) =>
    db.prepare(sql).all(...(args as never[]))
  return {
    all,
    one: (sql: string, ...args: unknown[]) => all(sql, ...args)[0] ?? null,
    run: (sql: string, ...args: unknown[]) => {
      all(sql, ...args)
    },
    transaction: <T>(fn: () => T) => fn(),
  } as unknown as Meter
}

test('the winnable check reads its queued searches on a later wake and names only winnable keywords', async () => {
  const env = {
    DB: database(),
    SEAL_KEY: Buffer.alloc(32, 7).toString('base64'),
    PUBLIC_URL: 'https://seoskill.example',
    DATAFORSEO_LOGIN: 'login',
    DATAFORSEO_PASSWORD: 'password',
    AHREFS_DR_KEY: 'dr',
  } as unknown as Env
  const site = { user_id: 'u1', property: 'sc-domain:example.com' }
  const meter = siteMeter()
  const realFetch = globalThis.fetch
  const posted: Record<string, unknown>[] = []
  const reads: string[] = []
  globalThis.fetch = (async (input: Request | string) => {
    const url = typeof input === 'string' ? input : input.url
    if (url.startsWith('https://api.ahrefs.com/')) {
      const domain = new URL(url).searchParams.get('target') ?? ''
      // The site is DR 20; the low ones are within its DR plus 10.
      const dr = domain.startsWith('low')
        ? 25
        : domain.startsWith('high')
          ? 70
          : 20
      return Response.json({ domain_rating: { domain_rating: dr } })
    }
    const request = input as Request
    if (request.method === 'POST') {
      const body = (await request.json()) as Record<string, unknown>[]
      posted.push(...body)
      return Response.json({
        tasks: body.map((_, i) => ({
          id: `00000000-0000-0000-0000-00000000000${posted.length - body.length + i + 1}`,
          status_code: 20100,
          cost: 0.0006,
        })),
      })
    }
    reads.push(url)
    return Response.json({ tasks: [{ status_code: 40602 }] })
  }) as typeof fetch
  try {
    const candidate = (keyword: string, strength: number) => ({
      keyword,
      strength,
      search_volume: 1000,
      cpc: 2,
      intent: 'commercial',
      competitors: [],
    })
    const keywords = ['crm for plumbers', 'plumbing crm', 'field service app']
    const sent = await sendTasks(
      ['login', 'password'],
      'organic',
      keywords.map((keyword) => ({ keyword })),
      { mode: 'standard', inbox: queueInbox(env, site.user_id) },
    )
    // Standard priority with a postback, and nothing read from DataForSEO.
    assert.equal(posted[0]?.priority, 1)
    assert.ok(
      String(posted[0]?.postback_url).includes('/mcp/dataforseo/postback'),
    )
    const queuedAt = Date.now()
    keywords.forEach((keyword, index) => {
      meter.run(
        `INSERT INTO gap_pending (keyword, ref, candidate, relevance, site_dr, queued_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        keyword,
        sent.refs[index],
        JSON.stringify(candidate(keyword, 3000 - index)),
        0.9,
        20,
        queuedAt,
      )
    })
    const google = {} as Parameters<typeof runGapCheck>[3]

    // First wake: none back yet, so it waits 10 minutes and names nothing.
    const first = queuedAt + 10 * 60_000
    assert.equal(
      await runGapCheck(env, meter, site, google, first),
      first + 10 * 60_000,
    )
    assert.equal(meter.all('SELECT * FROM gap_pending').length, 3)
    assert.equal(meter.all('SELECT * FROM opportunities').length, 0)

    const tag = String(posted[0]?.tag)
    // DataForSEO gzips the body; one that arrives decompressed is JSON.
    const deliver = (ref: string, domains: string[], zipped = true) => {
      const [queue, id] = ref.split(':')
      const json = JSON.stringify({
        tasks: [
          {
            id,
            status_code: 20000,
            result: [
              {
                items: domains.map((domain, i) => ({
                  type: 'organic',
                  rank_group: i + 1,
                  domain,
                  url: `https://${domain}/`,
                })),
              },
            ],
          },
        ],
      })
      const body = zipped ? gzipSync(json) : json
      return postback(
        new Request(
          `https://seoskill.example/mcp/dataforseo/postback?queue=${queue}&id=${id}&tag=${encodeURIComponent(tag)}`,
          { method: 'POST', body },
        ),
        env,
      )
    }
    const [winnable, covered, strong] = sent.refs as string[]
    // Three pages at or under DR 30: winnable.
    await deliver(winnable as string, [
      'high1.example',
      'low1.example',
      'low2.example',
      'low3.example',
    ])
    // The site is already in the top 10.
    await deliver(covered as string, [
      'low1.example',
      'www.example.com',
      'low2.example',
      'low3.example',
    ])
    // Only two weaker pages.
    await deliver(
      strong as string,
      ['high1.example', 'high2.example', 'low1.example', 'low2.example'],
      false,
    )

    // Second wake: all back, read at no cost from the postbacks.
    const second = first + 10 * 60_000
    assert.equal(
      await runGapCheck(env, meter, site, google, second),
      second + 7 * 86_400_000,
    )
    assert.deepEqual(reads, [])
    assert.deepEqual(
      meter
        .all<{ keyword: string }>('SELECT keyword FROM opportunities')
        .map((r) => r.keyword),
      ['crm for plumbers'],
    )
    const named = JSON.parse(
      String(
        meter.one<{ details: string }>('SELECT details FROM opportunities')
          ?.details,
      ),
    )
    assert.equal(named.low_dr, 3)
    assert.equal(named.site_dr, 20)
    assert.deepEqual(
      meter
        .all<{ keyword: string; reason: string }>(
          'SELECT keyword, reason FROM gap_judged ORDER BY keyword',
        )
        .map((r) => `${r.keyword}: ${r.reason}`),
      ['field service app: strong', 'plumbing crm: covered'],
    )
    assert.equal(meter.all('SELECT * FROM gap_pending').length, 0)
    assert.equal(gapState(meter)?.checked_at, second)
    assert.equal(gapState(meter)?.partial, 0)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('searches not back an hour after they were queued are left out and the week is partial', async () => {
  const env = {
    DB: database(),
    SEAL_KEY: Buffer.alloc(32, 7).toString('base64'),
    PUBLIC_URL: 'https://seoskill.example',
    DATAFORSEO_LOGIN: 'login',
    DATAFORSEO_PASSWORD: 'password',
  } as unknown as Env
  const meter = siteMeter()
  meter.run(
    `INSERT INTO gap_pending (keyword, ref, candidate, relevance, site_dr, queued_at)
     VALUES ('crm', 'organic:00000000-0000-0000-0000-000000000009', '{}', 0.9, 20, 0)`,
  )
  const realFetch = globalThis.fetch
  globalThis.fetch = (async () =>
    Response.json({ tasks: [{ status_code: 40602 }] })) as typeof fetch
  try {
    const now = 61 * 60_000
    const site = { user_id: 'u1', property: 'sc-domain:example.com' }
    assert.equal(
      await runGapCheck(
        env,
        meter,
        site,
        {} as Parameters<typeof runGapCheck>[3],
        now,
      ),
      now + 7 * 86_400_000,
    )
    assert.equal(meter.all('SELECT * FROM opportunities').length, 0)
    assert.equal(meter.all('SELECT * FROM gap_pending').length, 0)
    assert.equal(gapState(meter)?.partial, 1)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('suggested audit competitors come from the business context, else from non-brand searches', async () => {
  const env = {
    DB: database(),
    DATAFORSEO_LOGIN: 'login',
    DATAFORSEO_PASSWORD: 'password',
    AHREFS_DR_KEY: 'dr',
  } as unknown as Env
  const site = { user_id: 'u1', property: 'sc-domain:monologue.example' }
  await env.DB.prepare(
    `INSERT INTO beta_flags (user_id, flag, granted_at) VALUES ('u1', 'unlimited-sites', 0)`,
  ).run()
  await env.DB.prepare(
    `INSERT INTO audit_sites (user_id, property, added_at, next_run_at) VALUES ('u1', ?, 0, 0)`,
  )
    .bind(site.property)
    .run()
  // The site's searches: the brand word in its theatre sense, a misspelling,
  // two searches DataForSEO refuses the whole call for, and the buying
  // searches that show who it competes with. 250 characters is allowed.
  const longest = `dictation ${'x'.repeat(240)}`
  const queries = [
    `${longest}x`,
    '+ +',
    'monologue',
    'monologue app',
    'comedic monologue for women',
    'monolouge',
    'wispr flow apple watch',
    'granola vs wispr flow',
    'best speech to text',
    longest,
  ]
  const google = {
    searchAnalytics: () => async (_: string, body: { dimensions: string[] }) =>
      body.dimensions[0] === 'country'
        ? { rows: [{ keys: ['USA'] }] }
        : { rows: queries.map((q) => ({ keys: [q] })) },
  } as unknown as Parameters<typeof runGapCheck>[3]
  const realFetch = globalThis.fetch
  const asked: { path: string; task: Record<string, unknown> }[] = []
  globalThis.fetch = (async (input: Request | string) => {
    const url = typeof input === 'string' ? input : input.url
    if (url.startsWith('https://api.ahrefs.com/')) {
      return Response.json({ domain_rating: { domain_rating: 20 } })
    }
    const [task] = (await (input as Request).json()) as Record<
      string,
      unknown
    >[]
    const path = new URL(url).pathname
    asked.push({ path, task: task ?? {} })
    const items = path.includes('serp_competitors')
      ? [
          ['www.youtube.com', 8],
          ['www.monologue.example', 3],
          ['superwhisper.example', 3],
          ['wisprflow.example', 4],
          ['spokenly.example', 3],
        ].map(([domain, keywords_count]) => ({ domain, keywords_count }))
      : []
    return Response.json({
      tasks: [{ status_code: 20000, cost: 0.01, result: [{ items }] }],
    })
  }) as typeof fetch
  const saved = async () =>
    JSON.parse(
      String(
        (
          await env.DB.prepare(
            'SELECT competitors FROM audit_sites WHERE property = ?',
          )
            .bind(site.property)
            .first<{ competitors: string }>()
        )?.competitors,
      ),
    )
  try {
    await runGapCheck(env, siteMeter(), site, google)
    const suggest = asked.find((a) => a.path.includes('serp_competitors'))
    assert.deepEqual(suggest?.task.keywords, [
      'wispr flow apple watch',
      'granola vs wispr flow',
      'best speech to text',
      longest,
    ])
    assert.ok(!asked.some((a) => a.path.includes('competitors_domain')))
    assert.deepEqual(await saved(), [
      'wisprflow.example',
      'spokenly.example',
      'superwhisper.example',
    ])

    // Competitors named in the business context replace the suggestion,
    // with no suggestion call.
    await env.DB.prepare(
      `INSERT INTO site_context (user_id, property, text, updated_at) VALUES ('u1', ?, ?, '2026-12-01T00:00:00Z')`,
    )
      .bind(
        site.property,
        '## Competitors\nsuperwhisper.example Superwhisper\nwisprflow.example Wispr Flow',
      )
      .run()
    asked.length = 0
    await runGapCheck(env, siteMeter(), site, google)
    assert.ok(!asked.some((a) => a.path.includes('competitors')))
    assert.deepEqual(await saved(), [
      'superwhisper.example',
      'wisprflow.example',
    ])
  } finally {
    globalThis.fetch = realFetch
  }
})
