import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SeoError } from '../errors.js'
import { indexingRow, labelOf, sortRows } from './indexing.js'
import type { LiveCheck } from './page-facts.js'
import { indexStatusFrom, runLostPages, runPage } from './site.js'
import {
  AUDIT_TOOLS,
  mcpCall,
  runSharedTool,
  SHARED_TOOLS,
  type ToolSurface,
} from './tools.js'
import { CommandError, type PageFacts } from './types.js'

// URL Inspection responses shaped like the API's, with the live responses
// a server sends for each case.

const inspection = (status: Record<string, unknown>) =>
  indexStatusFrom({
    inspectionResult: {
      indexStatusResult: { robotsTxtState: 'ALLOWED', ...status },
    },
  })

const page = (url: string, extra: Partial<PageFacts> = {}): PageFacts => ({
  url,
  status: 200,
  redirects_to: null,
  title: null,
  description: null,
  h1: null,
  canonical: url,
  robots: null,
  google_noindex: false,
  ...extra,
})

const redirect = (from: string, status: number, to: string): LiveCheck => ({
  first: page(from, { status, redirects_to: to, canonical: null }),
  hops: [
    {
      from,
      status,
      to,
      kind: status === 301 || status === 308 ? 'permanent' : 'temporary',
    },
  ],
  last: page(to),
})

const still = (facts: PageFacts): LiveCheck => ({
  first: facts,
  hops: [],
  last: facts,
})

test('labels Google reasons from the URL Inspection payload and live checks', () => {
  const sitemap = new Set(['https://example.com/docs', 'https://example.com/a'])
  const cases = [
    {
      url: 'https://example.com/mcp',
      status: inspection({
        verdict: 'NEUTRAL',
        coverageState: 'Blocked due to unauthorized request (401)',
        indexingState: 'INDEXING_ALLOWED',
        pageFetchState: 'ACCESS_DENIED',
        lastCrawlTime: '2026-10-18T13:39:40Z',
        crawledAs: 'MOBILE',
        referringUrls: ['https://example.com/docs'],
      }),
      live: still(
        page('https://example.com/mcp', {
          status: 401,
          canonical: null,
          www_authenticate: 'Bearer resource_metadata="https://example.com/x"',
        }),
      ),
      inSitemap: false,
      label: 'expected',
    },
    {
      url: 'http://example.com/docs',
      status: inspection({
        verdict: 'NEUTRAL',
        coverageState: 'Page with redirect',
        pageFetchState: 'SUCCESSFUL',
        googleCanonical: 'https://example.com/docs',
        referringUrls: ['http://example.com/'],
      }),
      live: redirect(
        'http://example.com/docs',
        301,
        'https://example.com/docs',
      ),
      inSitemap: false,
      label: 'expected',
    },
    {
      url: 'https://example.com/removed',
      status: inspection({
        verdict: 'NEUTRAL',
        coverageState: 'Blocked by robots.txt',
        robotsTxtState: 'DISALLOWED',
      }),
      live: still(page('https://example.com/removed', { status: 404 })),
      inSitemap: false,
      label: 'fix',
    },
    {
      url: 'https://example.com/retired',
      status: inspection({
        verdict: 'FAIL',
        coverageState: 'Soft 404',
        pageFetchState: 'SOFT_404',
      }),
      live: redirect(
        'https://example.com/retired',
        301,
        'https://example.com/',
      ),
      inSitemap: false,
      label: 'check',
    },
    {
      url: 'https://example.com/a',
      status: inspection({
        verdict: 'NEUTRAL',
        coverageState: 'Page with redirect',
        pageFetchState: 'SUCCESSFUL',
      }),
      live: redirect('https://example.com/a', 302, 'https://example.com/a/'),
      inSitemap: true,
      label: 'fix',
    },
    {
      url: 'https://example.com/gone',
      status: inspection({
        verdict: 'FAIL',
        coverageState: 'Not found (404)',
        pageFetchState: 'NOT_FOUND',
        referringUrls: ['https://example.com/docs'],
      }),
      live: still(page('https://example.com/gone', { status: 404 })),
      inSitemap: false,
      label: 'fix',
    },
    {
      url: 'https://example.com/old',
      status: inspection({
        verdict: 'FAIL',
        coverageState: 'Not found (404)',
        pageFetchState: 'NOT_FOUND',
      }),
      live: still(page('https://example.com/old', { status: 404 })),
      inSitemap: false,
      label: 'expected',
    },
    {
      url: 'https://example.com/b',
      status: inspection({
        verdict: 'NEUTRAL',
        coverageState: 'Crawled - currently not indexed',
        pageFetchState: 'SUCCESSFUL',
        lastCrawlTime: '2026-10-13T08:00:00Z',
      }),
      live: still(page('https://example.com/b')),
      inSitemap: true,
      label: 'check',
    },
    {
      url: 'https://example.com/c',
      status: inspection({
        verdict: 'NEUTRAL',
        coverageState: 'Excluded by ‘noindex’ tag',
        indexingState: 'BLOCKED_BY_META_TAG',
        lastCrawlTime: '2026-05-11T08:00:00Z',
      }),
      live: still(page('https://example.com/c')),
      inSitemap: true,
      label: 'check',
    },
    {
      url: 'https://example.com/d',
      status: inspection({
        verdict: 'PASS',
        coverageState: 'Submitted and indexed',
        googleCanonical: 'https://example.com/e',
        userCanonical: 'https://example.com/d',
      }),
      live: still(page('https://example.com/d')),
      inSitemap: true,
      label: 'check',
    },
    {
      url: 'https://example.com/docs',
      status: inspection({
        verdict: 'PASS',
        coverageState: 'Submitted and indexed',
        googleCanonical: 'https://example.com/docs',
        userCanonical: 'https://example.com/docs',
        sitemap: ['https://example.com/sitemap.xml'],
      }),
      live: still(page('https://example.com/docs')),
      inSitemap: true,
      label: 'indexed',
    },
  ]
  for (const item of cases) {
    const { label } = labelOf({ ...item, sitemap })
    assert.equal(label, item.label, item.url)
  }

  const first = cases[0]
  assert.ok(first)
  assert.deepEqual(
    {
      fetch: first.status.page_fetch,
      referring: first.status.referring_urls,
      crawled: first.status.crawled_as,
    },
    {
      fetch: 'ACCESS_DENIED',
      referring: ['https://example.com/docs'],
      crawled: 'MOBILE',
    },
  )

  // Reason first, then URL, whatever order the inspections finish in.
  const rows = sortRows(
    [...cases]
      .reverse()
      .map((item) =>
        indexingRow({ ...item, sitemap }, [], '2026-10-22T08:00:00.000Z'),
      ),
  )
  assert.deepEqual(
    rows.map((row) => `${row.reason} ${row.url}`),
    [
      'Blocked by robots.txt https://example.com/removed',
      'Blocked due to unauthorized request (401) https://example.com/mcp',
      'Crawled - currently not indexed https://example.com/b',
      'Excluded by ‘noindex’ tag https://example.com/c',
      'Not found (404) https://example.com/gone',
      'Not found (404) https://example.com/old',
      'Page with redirect http://example.com/docs',
      'Page with redirect https://example.com/a',
      'Soft 404 https://example.com/retired',
      'Submitted and indexed https://example.com/d',
      'Submitted and indexed https://example.com/docs',
    ],
  )
})

// A real page Google listed as "Indexed, though blocked by robots.txt" came
// back check only for its canonical, and with matching canonicals it came
// back indexed and left the summary. The robots.txt block has to show.
test('flags a page Google indexes though robots.txt blocks it', () => {
  const url = 'https://example.com/go/app/?s=7500&ct=modal'
  const blocked = (googleCanonical: string) =>
    inspection({
      verdict: 'PASS',
      coverageState: 'Indexed, though blocked by robots.txt',
      robotsTxtState: 'DISALLOWED',
      indexingState: 'INDEXING_ALLOWED',
      pageFetchState: 'BLOCKED_ROBOTS_TXT',
      googleCanonical,
    })
  const live = still(page(url))
  const sitemap = new Set<string>()
  const cases = [
    { google: url, inSitemap: false, label: 'check' },
    { google: 'https://example.com/go/app/', inSitemap: false, label: 'check' },
    { google: url, inSitemap: true, label: 'fix' },
  ]
  for (const item of cases) {
    const { label, why } = labelOf({
      url,
      status: blocked(item.google),
      live,
      inSitemap: item.inSitemap,
      sitemap,
    })
    assert.equal(label, item.label, item.google)
    assert.match(why, /indexed it without reading the page/)
    assert.match(why, /add noindex/)
  }
})

// seo page once said only "not available" when URL Inspection failed, on a
// page with thousands of impressions. The reason has to reach the person.
test('seo page keeps why the index status is missing', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('', { status: 404 }),
  )
  const url = 'https://example.com/a'
  const result = await runPage(
    { site: 'sc-domain:example.com', url },
    {
      searchAnalytics: async () => ({ rows: [], calls: 1, rowsFetched: 0 }),
      checkPages: async () => [],
      liveCheck: async () => still(page(url)),
      inspect: async () => {
        throw new SeoError(
          'RATE_LIMITED',
          'URL Inspection daily quota is blocked for sc-domain:example.com.',
        )
      },
      call: (command) => `seo ${command}`,
      now: () => new Date('2026-10-22T08:00:00.000Z'),
    },
  )
  const data = result.data as { index: unknown; indexError: unknown }
  assert.equal(data.index, null)
  assert.deepEqual(data.indexError, {
    code: 'RATE_LIMITED',
    message: 'URL Inspection daily quota is blocked for sc-domain:example.com.',
  })
  assert.match(result.text, /daily quota is blocked/)
})

// A page's Search Console queries timed out twice in a row on the hosted
// server, and seo page failed whole, dropping the live page and index status.
test('seo page goes on without its queries when Search Console times out', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('', { status: 404 }),
  )
  const url = 'https://example.com/slow'
  const pageWith = (error: SeoError) =>
    runPage(
      { site: 'sc-domain:example.com', url },
      {
        searchAnalytics: async (_, body) => {
          if (body.startDate > '2026-09-01') throw error
          return {
            rows: [
              {
                keys: ['old query'],
                clicks: 4,
                impressions: 40,
                ctr: 0.1,
                position: 3,
              },
            ],
            calls: 1,
            rowsFetched: 1,
          }
        },
        checkPages: async () => [],
        liveCheck: async () => still(page(url)),
        inspect: async () =>
          inspection({
            verdict: 'PASS',
            coverageState: 'Submitted and indexed',
          }),
        call: (command) => `seo ${command}`,
        now: () => new Date('2026-10-22T08:00:00.000Z'),
      },
    )
  const result = await pageWith(
    new SeoError(
      'PROVIDER_UNAVAILABLE',
      'Search Console for sc-domain:example.com did not answer within 45 seconds.',
      'timed out after 45 seconds; Search Console web by query, 28 days, up to 5000 rows, 1 filters',
    ),
  )
  const data = result.data as Record<string, unknown>
  assert.equal(
    (data.index as { coverage: string }).coverage,
    'Submitted and indexed',
  )
  assert.equal(data.queries, null)
  assert.equal(data.totalQueries, null)
  assert.equal((data.queriesError as { code: string }).code, 'TIMEOUT')
  assert.match(result.text, /did not answer within 45 seconds/)
  assert.doesNotMatch(result.text, /No rows|old query|Query totals/)
  // Any other Google failure still fails the report.
  await assert.rejects(
    pageWith(
      new SeoError('ACCESS_DENIED', 'Google denied access.', 'HTTP 403'),
    ),
    /Google denied access/,
  )
})

// seo page asked Google every run, spending quota and waiting up to a
// minute, though seo index had saved a fresh inspection of the same URL.
test('seo page reuses a saved inspection instead of asking Google again', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('', { status: 404 }),
  )
  const url = 'https://example.com/saved'
  const status = inspection({
    verdict: 'PASS',
    coverageState: 'Submitted and indexed',
  })
  let asked = 0
  const result = await runPage(
    { site: 'sc-domain:example.com', url },
    {
      searchAnalytics: async () => ({ rows: [], calls: 1, rowsFetched: 0 }),
      checkPages: async () => [],
      liveCheck: async () => still(page(url)),
      inspect: async () => {
        asked += 1
        return status
      },
      savedInspections: {
        read: () =>
          new Map([[url, { status, inspectedAt: '2026-10-20T08:00:00.000Z' }]]),
        save: () => {},
      },
      call: (command) => `seo ${command}`,
      now: () => new Date('2026-10-22T08:00:00.000Z'),
    },
  )
  const data = result.data as { index: unknown; indexInspectedAt: unknown }
  assert.equal(asked, 0)
  assert.deepEqual(data.index, status)
  assert.equal(data.indexInspectedAt, '2026-10-20T08:00:00.000Z')
})

// seo_page refused a prospect's public page with NO_ACCESS because no
// connected account had its Search Console property. The live page still
// comes back, and nothing asks Search Console or URL Inspection.
test('seo_page on a site outside Search Console returns the live page only', async () => {
  const tool = SHARED_TOOLS.find((item) => item.name === 'seo_page')
  assert.ok(tool)
  const url = 'https://prospect.example/holidays/smithy'
  const refuse = async () => {
    throw new Error('Search Console was called')
  }
  const result = await runSharedTool(
    tool,
    {
      deps: {
        call: mcpCall,
        searchAnalytics: refuse,
        inspect: refuse,
        liveCheck: async () =>
          still(page(url, { title: 'The Smithy', canonical: url })),
      },
      resolveSite: async () => {
        throw new CommandError(
          'NO_ACCESS',
          'None of the connected Google accounts has a Search Console property for prospect.example.',
        )
      },
    } as unknown as ToolSurface,
    { url },
  )
  const data = result.data as { page: PageFacts; index: unknown }
  assert.equal(data.page.title, 'The Smithy')
  assert.equal(data.index, null)
  assert.match(result.text, /Search Console queries: not checked/)
})

// A site outside the weekly site audit once joined it, and started its paid
// crawl and checks, the first time seo_index named it. It gets the usual
// bounded run now, with each sampled URL's redirect and Google canonical.
test('seo_index on a site outside the weekly site audit checks a sample and adds nothing', async () => {
  const tool = AUDIT_TOOLS.find((item) => item.name === 'seo_index')
  assert.ok(tool)
  let added = 0
  const audit = {
    snapshot: async () => null,
    checks: async () => null,
    add: async () => {
      added += 1
      return 'added' as const
    },
  }
  const old = 'https://example.com/old'
  const kept = 'https://example.com/kept'
  const fetchBefore = globalThis.fetch
  globalThis.fetch = (async () => new Response('', { status: 404 })) as never
  try {
    const result = await runSharedTool(
      tool,
      {
        deps: {
          audit,
          call: mcpCall,
          searchAnalytics: async () => ({
            rows: [
              { keys: [old], clicks: 4, impressions: 90, ctr: 0, position: 8 },
              { keys: [kept], clicks: 3, impressions: 70, ctr: 0, position: 9 },
            ],
          }),
          checkPages: async (urls: string[]) => urls.map((url) => page(url)),
          liveCheck: async (url: string) =>
            url === old
              ? redirect(old, 302, 'https://example.com/new')
              : still(page(url)),
          inspect: async (_site: string, url: string) =>
            inspection(
              url === old
                ? {
                    verdict: 'NEUTRAL',
                    coverageState: 'Page with redirect',
                    googleCanonical: 'https://example.com/new',
                  }
                : {
                    verdict: 'NEUTRAL',
                    coverageState:
                      'Duplicate, Google chose different canonical than user',
                    googleCanonical: 'https://example.com/other',
                    userCanonical: kept,
                  },
            ),
        },
        resolveSite: async () => 'sc-domain:example.com',
      } as unknown as ToolSurface,
      { site: 'example.com' },
    )
    assert.equal(added, 0)
    assert.doesNotMatch(result.text, /is in the weekly site audit/)
    assert.match(result.text, /is not in the weekly site audit/)
    assert.match(result.text, /302 > 200/)
    assert.match(
      result.text,
      /Google chose https:\/\/example\.com\/other as canonical/,
    )
  } finally {
    globalThis.fetch = fetchBefore
  }
})

// On an X account added to Search Console, seo index sent 100 URL
// Inspections that Google rejected and fetched x.com pages live. A platform
// profile now gets neither, from seo index or seo page, and the page still
// gets its Search Console queries.
test('a social profile never asks URL Inspection or fetches its pages', async () => {
  const site = 'sc-creator-profile:twitter.com/example'
  const url = 'https://x.com/example/status/1'
  let live = 0
  const deps = {
    searchAnalytics: async () => ({
      rows: [
        {
          keys: ['how to example'],
          clicks: 4,
          impressions: 90,
          ctr: 0.044,
          position: 5,
        },
      ],
      calls: 1,
      rowsFetched: 1,
    }),
    checkPages: async () => {
      live += 1
      return []
    },
    liveCheck: async () => {
      live += 1
      return still(page(url))
    },
    inspect: async () => {
      live += 1
      return inspection({ verdict: 'PASS' })
    },
    call: (command: string) => `seo ${command}`,
  }
  const result = await runPage({ site, url }, deps)
  const data = result.data as { queries: { query: string }[]; index: unknown }
  assert.equal(data.queries[0]?.query, 'how to example')
  assert.equal(data.index, null)
  await assert.rejects(
    runLostPages({ site }, deps),
    (error: unknown) =>
      error instanceof CommandError && error.code === 'INVALID_INPUT',
  )
  assert.equal(live, 0)
})
