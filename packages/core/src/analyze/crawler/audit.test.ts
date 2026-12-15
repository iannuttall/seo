import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listRules } from '../../rules.js'
import type { CrawlRequestObservation } from '../monitoring/types.js'
import { auditCrawlPages } from './audit.js'
import { crawlPage as page } from './audit.test-fixtures.js'
import { auditCrawlRequests } from './audit-requests.js'
import { googlebotCutEvidence } from './html-size.js'

test('auditCrawlRequests preserves failures and redirect request identity', () => {
  const issues = auditCrawlRequests([
    {
      requestedUrl: 'https://missing.example/',
      outcome: 'failure',
      durationMs: 250,
      failureKind: 'dns',
      error: 'getaddrinfo ENOTFOUND missing.example',
      extraction: 'not-applicable',
    },
    {
      requestedUrl: 'https://example.com/old',
      outcome: 'response',
      finalUrl: 'https://example.com/new',
      status: 200,
      redirectChain: [
        {
          url: 'https://example.com/old',
          status: 301,
          location: 'https://example.com/new',
        },
      ],
      extraction: 'complete',
    },
    {
      requestedUrl: 'https://example.com/missing',
      outcome: 'response',
      finalUrl: 'https://example.com/missing',
      status: 404,
      extraction: 'complete',
    },
    {
      requestedUrl: 'https://example.com/error',
      outcome: 'response',
      finalUrl: 'https://example.com/error',
      status: 500,
      extraction: 'complete',
    },
    {
      requestedUrl: 'https://example.com/cancelled',
      outcome: 'failure',
      failureKind: 'aborted',
      error: 'The operation was aborted.',
      extraction: 'not-applicable',
    },
  ])

  assert.deepEqual(
    issues.map((issue) => [issue.ruleId, issue.url]),
    [
      ['connection_error', 'https://missing.example/'],
      ['redirected_url', 'https://example.com/old'],
    ],
  )
  assert.equal(issues[0]?.evidence?.failureKind, 'dns')
  assert.equal(issues[1]?.evidence?.status, 301)
  assert.equal(issues[1]?.evidence?.finalStatus, 200)
})

test('non-HTML responses skip HTML-only findings', () => {
  const issues = auditCrawlPages([
    page({
      url: 'https://example.com/api',
      finalUrl: 'https://example.com/api',
      contentType: 'application/json',
      title: undefined,
      metaDescription: undefined,
      canonical: undefined,
      h1: undefined,
      h1Count: 0,
      wordCount: 0,
      hasViewport: false,
      lang: undefined,
      schemaTypes: [],
      openGraphTitle: undefined,
      openGraphDescription: undefined,
      openGraphImage: undefined,
      twitterCard: undefined,
      xRobotsTag: 'noindex',
      indexable: false,
      indexability: 'X-Robots-Tag noindex',
      declaredIndexability: 'not-html',
      extractionStatus: 'not-applicable',
    }),
  ])

  assert.deepEqual(
    issues.map((issue) => issue.ruleId),
    ['x_robots_noindex'],
  )
})

test('redirect aliases are not audited as destination documents', () => {
  const issues = auditCrawlPages([
    page({
      url: 'https://example.com/old',
      finalUrl: 'https://example.com/new',
      title: undefined,
      metaDescription: undefined,
      canonical: undefined,
      h1: undefined,
      h1Count: 0,
      wordCount: 0,
    }),
  ])

  assert.deepEqual(
    issues.map((issue) => issue.ruleId),
    ['redirected_url'],
  )
})

test('noindex and non-self canonical remain separate observed signals', () => {
  const issues = auditCrawlPages([
    page({
      canonical: 'https://example.com/preferred',
      metaRobots: 'noindex',
      indexable: false,
      indexability: 'Meta robots noindex',
      declaredIndexability: 'noindex',
    }),
  ])

  assert.deepEqual(
    issues
      .filter((issue) =>
        ['noindex', 'canonicalized_page', 'canonical_mismatch'].includes(
          issue.ruleId,
        ),
      )
      .map((issue) => issue.ruleId),
    ['noindex', 'canonical_mismatch'],
  )
})

test('none creates noindex and nofollow findings while other-bot headers do not', () => {
  const metaIssues = auditCrawlPages([
    page({ metaRobots: 'index, NONE', indexable: false }),
  ])
  assert.deepEqual(
    metaIssues
      .filter((issue) => ['noindex', 'nofollow'].includes(issue.ruleId))
      .map((issue) => issue.ruleId),
    ['noindex', 'nofollow'],
  )

  const unrelatedHeaderIssues = auditCrawlPages([
    page({ xRobotsTag: 'otherbot: none' }),
  ])
  assert.equal(
    unrelatedHeaderIssues.some((issue) =>
      ['x_robots_noindex', 'nofollow'].includes(issue.ruleId),
    ),
    false,
  )
})

test('empty title and description tags are not reported as missing', () => {
  const ruleIds = (title?: string, metaDescription?: string) =>
    auditCrawlPages([page({ title, metaDescription })])
      .map((issue) => issue.ruleId)
      .filter((ruleId) => /title|meta_description/.test(ruleId))

  assert.deepEqual(ruleIds('', ''), ['empty_title', 'empty_meta_description'])
  assert.deepEqual(ruleIds(undefined, undefined), [
    'missing_title',
    'missing_meta_description',
  ])
})

test('auditCrawlPages has issue-producing coverage for every rule family', () => {
  // Agent rules come from site-wide checks, not the page audit.
  const registryFamilies = [
    ...new Set(
      listRules()
        .map((rule) => rule.category)
        .filter((category) => category !== 'agents'),
    ),
  ].sort()
  const issues = auditCrawlPages(
    [
      page({
        url: 'https://example.com/broken',
        finalUrl: 'https://example.com/broken',
        status: 404,
        internalInlinkCount: 1,
      }),
      page({
        url: 'http://example.com/bad-template',
        finalUrl: 'http://example.com/bad-template',
        contentType: 'text/html',
        sizeBytes: 20_000,
        compression: undefined,
        isHttps: false,
        title: undefined,
        metaDescription: undefined,
        canonical: undefined,
        h1: undefined,
        h1Count: 0,
        metaRobots: 'noindex',
        indexable: false,
        indexability: 'Meta robots noindex',
        wordCount: 80,
        mainContentHash: 'duplicate-template',
        textRatio: 0.03,
        imagesTotal: 1,
        imagesMissingAlt: 1,
        hasViewport: false,
        lang: undefined,
        schemaTypes: [],
        invalidJsonLdCount: 1,
        invalidJsonLdSamples: [{ snippet: '{', error: 'Unexpected end' }],
        openGraphTitle: undefined,
        openGraphDescription: undefined,
        openGraphImage: undefined,
        twitterCard: undefined,
        geo: {
          semanticHtml: false,
          structuredData: false,
          hasAuthor: false,
          hasDate: false,
          questionHeadings: 0,
          structuredBlocks: 0,
          answerable: false,
          hasLlmsTxt: false,
          llmsTxtUrl: 'https://example.com/llms.txt',
          llmsTxtStatus: 404,
        },
      }),
      page({
        url: 'http://example.com/duplicate-template',
        finalUrl: 'http://example.com/duplicate-template',
        canonical: 'http://example.com/duplicate-template',
        mainContentHash: 'duplicate-template',
      }),
    ],
    { startUrl: 'http://example.com/bad-template' },
  )
  const coveredFamilies = [
    ...new Set(issues.map((issue) => issue.category)),
  ].sort()

  assert.deepEqual(coveredFamilies, registryFamilies)
})

test('auditCrawlPages does not turn uncertain external checks into issues', () => {
  const issues = auditCrawlPages([
    page({
      url: 'https://example.com/source',
      externalLinkChecks: [
        {
          url: 'https://external.example/transient',
          status: 200,
          state: 'transient',
          attempts: [
            { method: 'HEAD', status: 404 },
            { method: 'GET', status: 200 },
          ],
        },
        {
          url: 'https://external.example/blocked',
          status: 403,
          state: 'provider-blocked',
          attempts: [{ method: 'HEAD', status: 403 }],
        },
        {
          url: 'https://external.example/legacy',
          status: 404,
        },
      ],
    }),
  ])

  assert.equal(
    issues.some((issue) => issue.ruleId === 'broken_external_link'),
    false,
  )
})

test('hreflang requires a self target rather than a language label or x-default', () => {
  const missingSelfReference = auditCrawlPages([
    page({
      url: 'https://example.com/gb',
      finalUrl: 'https://example.com/gb',
      lang: 'en-gb',
      hreflang: [
        { hreflang: 'en-gb', href: 'https://example.com/en' },
        { hreflang: 'x-default', href: 'https://example.com/' },
      ],
    }),
  ])
  const selfReference = auditCrawlPages([
    page({
      url: 'https://example.com/gb',
      finalUrl: 'https://example.com/gb',
      lang: 'en-gb',
      hreflang: [
        { hreflang: 'en-gb', href: 'https://example.com/gb' },
        { hreflang: 'x-default', href: 'https://example.com/' },
      ],
    }),
  ])

  assert.equal(
    missingSelfReference.some(
      (issue) => issue.ruleId === 'hreflang_incomplete',
    ),
    true,
  )
  assert.equal(
    selfReference.some((issue) => issue.ruleId === 'hreflang_incomplete'),
    false,
  )
})

test('hreflang return links are checked only against crawled alternates', () => {
  const set = (self: string) => [
    { hreflang: 'en', href: 'https://example.com/en' },
    { hreflang: 'fr', href: 'https://example.com/fr' },
    { hreflang: 'de', href: 'https://example.com/de' },
    { hreflang: 'es', href: 'https://example.com/es' },
    { hreflang: 'x-default', href: self },
  ]
  const issues = auditCrawlPages([
    page({
      url: 'https://example.com/en',
      finalUrl: 'https://example.com/en',
      hreflang: set('https://example.com/en'),
    }),
    // Links back to /en.
    page({
      url: 'https://example.com/fr',
      finalUrl: 'https://example.com/fr',
      hreflang: set('https://example.com/en'),
    }),
    // Names itself only, with no x-default.
    page({
      url: 'https://example.com/de',
      finalUrl: 'https://example.com/de',
      hreflang: [
        { hreflang: 'de', href: 'https://example.com/de' },
        { hreflang: 'de-at', href: 'https://example.com/at' },
      ],
    }),
    // /es was not crawled, so it says nothing about return links.
  ])
  const returnLinks = issues.filter(
    (issue) => issue.ruleId === 'hreflang_no_return_link',
  )

  assert.deepEqual(
    returnLinks.map((issue) => [issue.url, issue.evidence?.missingReturnLinks]),
    [
      [
        'https://example.com/en',
        [{ hreflang: 'de', href: 'https://example.com/de' }],
      ],
      [
        'https://example.com/fr',
        [{ hreflang: 'de', href: 'https://example.com/de' }],
      ],
    ],
  )
  assert.deepEqual(
    issues
      .filter((issue) => issue.ruleId === 'hreflang_x_default_missing')
      .map((issue) => issue.url),
    ['https://example.com/de'],
  )
})

test('auditCrawlPages keeps ambiguous canonical evidence explicit', () => {
  const issues = auditCrawlPages([
    page({
      url: 'https://example.com/conflict',
      finalUrl: 'https://example.com/conflict',
      canonical: undefined,
      canonicalRaw: 'https://example.com/html',
      canonicalStatus: 'conflicting',
      canonicalCandidates: [
        {
          source: 'html-head',
          raw: 'https://example.com/html',
          resolved: 'https://example.com/html',
        },
        {
          source: 'http-header',
          raw: 'https://example.com/header',
          resolved: 'https://example.com/header',
        },
      ],
    }),
    page({
      url: 'https://example.com/body',
      finalUrl: 'https://example.com/body',
      canonical: undefined,
      canonicalRaw: 'https://example.com/preferred',
      canonicalStatus: 'outside-head-only',
      canonicalCandidates: [
        {
          source: 'html-body',
          raw: 'https://example.com/preferred',
          ignoredReason: 'outside-head',
        },
      ],
    }),
    page({
      url: 'https://example.com/duplicate',
      finalUrl: 'https://example.com/duplicate',
      canonical: 'https://example.com/duplicate',
      canonicalRaw: 'https://example.com/duplicate',
      canonicalStatus: 'duplicate',
      canonicalCandidates: [
        {
          source: 'html-head',
          raw: 'https://example.com/duplicate',
          resolved: 'https://example.com/duplicate',
        },
        {
          source: 'http-header',
          raw: 'https://example.com/duplicate',
          resolved: 'https://example.com/duplicate',
        },
      ],
    }),
  ])

  assert.deepEqual(
    issues
      .filter((issue) => issue.category === 'canonical')
      .map((issue) => [issue.url, issue.ruleId]),
    [
      ['https://example.com/conflict', 'canonical_conflict'],
      ['https://example.com/body', 'canonical_outside_head'],
      ['https://example.com/duplicate', 'canonical_multiple'],
    ],
  )
})

test('auditCrawlPages does not turn word count or llms.txt into SEO issues', () => {
  const issues = auditCrawlPages(
    [
      page({
        url: 'https://example.com/',
        wordCount: 180,
        geo: {
          semanticHtml: true,
          structuredData: true,
          hasAuthor: true,
          hasDate: true,
          questionHeadings: 1,
          structuredBlocks: 1,
          answerable: true,
          hasLlmsTxt: false,
          llmsTxtUrl: 'https://example.com/llms.txt',
          llmsTxtStatus: 404,
        },
      }),
      page({
        url: 'https://example.com/child',
        wordCount: 180,
        geo: {
          semanticHtml: true,
          structuredData: true,
          hasAuthor: true,
          hasDate: true,
          questionHeadings: 1,
          structuredBlocks: 1,
          answerable: true,
          hasLlmsTxt: false,
          llmsTxtUrl: 'https://example.com/llms.txt',
          llmsTxtStatus: 404,
        },
      }),
    ],
    { startUrl: 'https://example.com/' },
  )
  const agentIssues = issues.filter((issue) => issue.category === 'agents')

  assert.deepEqual(agentIssues, [])
})

test('duplicate checks ignore pages that canonicalise to another page in the group', () => {
  const home = 'https://example.com/'
  const issues = auditCrawlPages([
    page({ url: home, canonical: home, mainContentHash: 'home' }),
    ...Array.from({ length: 3 }, (_, index) =>
      page({
        url: `https://example.com/?ref=${index}`,
        canonical: home,
        mainContentHash: 'home',
      }),
    ),
    page({
      url: 'https://example.com/x',
      title: 'Job X',
      canonical: 'https://example.com/x',
    }),
    page({
      url: 'https://example.com/x/apply',
      title: 'Job X',
      canonical: 'https://example.com/x',
    }),
    page({ url: 'https://example.com/y', title: 'Same title' }),
    page({ url: 'https://example.com/z', title: 'Same title' }),
  ])
  const urlsFor = (ruleId: string) =>
    issues
      .filter((issue) => issue.ruleId === ruleId)
      .map((issue) => issue.url)
      .sort()

  assert.deepEqual(urlsFor('title_duplicate'), [
    'https://example.com/y',
    'https://example.com/z',
  ])
  assert.deepEqual(urlsFor('duplicate_content'), [])
})

test('large_html places the main content against the 2MB Googlebot cut', () => {
  const html = `<html><head><style>${'a{}'.repeat(650_000)}</style></head><body><main><h1>Feature flags</h1><p>${'word '.repeat(10)}</p><svg>${'x'.repeat(200_000)}</svg><p>${'body '.repeat(30)}</p></main></body></html>`
  const sizeBytes = Buffer.byteLength(html)
  const cut = googlebotCutEvidence(html)
  const mainAt = html.indexOf('<main>')
  assert.equal(cut?.mainContentStartBytes, mainAt)
  assert.equal(cut?.mainContentStart, 'near-limit')
  assert.equal(cut?.bytesAfterLimit, sizeBytes - 2_097_152)
  assert.equal(
    (cut?.visibleWordsBeforeLimit ?? 0) + (cut?.visibleWordsAfterLimit ?? 0),
    42,
  )
  const [issue] = auditCrawlPages([
    page({ url: 'https://example.com/flags', sizeBytes, googlebotCut: cut }),
  ]).filter((item) => item.ruleId === 'large_html')
  assert.equal(issue?.severity, 'high')
  assert.equal(issue?.evidence?.indexingRisk, 'main-content-past-limit')
})

test('auditCrawlRequests flags a redirect whose target canonical points back', () => {
  const redirect = (from: string, to: string): CrawlRequestObservation => ({
    requestedUrl: from,
    outcome: 'response',
    finalUrl: to,
    status: 200,
    redirectChain: [{ url: from, status: 301, location: to }],
    extraction: 'complete',
  })
  const issues = auditCrawlRequests(
    [
      redirect('https://example.com/a', 'https://example.com/a/'),
      redirect('https://example.com/b', 'https://example.com/b/'),
    ],
    [
      page({
        url: 'https://example.com/a/',
        canonical: 'https://example.com/a',
      }),
      page({
        url: 'https://example.com/b/',
        canonical: 'https://example.com/b/',
      }),
    ],
  )
  assert.deepEqual(
    issues.map((issue) => [issue.ruleId, issue.url]),
    [
      ['redirect_canonical_loop', 'https://example.com/a'],
      ['redirected_url', 'https://example.com/b'],
    ],
  )
})
