import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const cliPath = fileURLToPath(new URL('./index.js', import.meta.url))

type JsonRecord = Record<string, unknown>

async function runSeo(args: string[]): Promise<string> {
  const result = await execFileAsync(process.execPath, [cliPath, ...args], {
    env: {
      ...process.env,
      CI: '1',
      NO_UPDATE_NOTIFIER: '1',
      // A linked machine, so the signed-out sign-in step stays out.
      SEO_TOKEN: 'test-token',
    },
    maxBuffer: 1024 * 1024,
    timeout: 30_000,
  })
  return result.stdout
}

async function withServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        ;(server as Server).close((error) => {
          if (error) reject(error)
          else resolve()
        })
        server.closeAllConnections()
      }),
  }
}

function keys(value: unknown): string[] {
  return Object.keys((value ?? {}) as JsonRecord).sort()
}

function firstRecord(value: unknown): JsonRecord {
  assert.ok(Array.isArray(value))
  assert.ok(value[0] && typeof value[0] === 'object')
  return value[0] as JsonRecord
}

function recordWithField(value: unknown, field: string): JsonRecord {
  assert.ok(Array.isArray(value))
  const found = value.find(
    (item) => item && typeof item === 'object' && field in item,
  )
  assert.ok(found && typeof found === 'object')
  return found as JsonRecord
}

function crawlerJsonKeySnapshot(payload: JsonRecord) {
  const firstIssue = recordWithField(payload.issues, 'evidence')
  const firstGroup = firstRecord(payload.issueGroups)
  const firstFix = firstRecord(payload.topFixes)
  const dataSources = payload.dataSources as JsonRecord
  return {
    root: keys(payload),
    config: keys(payload.config),
    fetchRate: keys((payload.config as JsonRecord).fetchRate),
    summary: keys(payload.summary),
    dataSources: keys(dataSources),
    searchConsole: keys(dataSources.searchConsole),
    analytics: keys(dataSources.analytics),
    issue: keys(firstIssue),
    issueGroup: keys(firstGroup),
    topFix: keys(firstFix),
    topFixScoreFactors: keys(firstFix.scoreFactors),
    topFixVerification: keys(firstFix.verification),
  }
}

test('crawler CLI JSON output schema stays stable', async () => {
  const fixture = await withServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.setHeader('content-type', 'text/plain')
      res.end('User-agent: *\nAllow: /\n')
      return
    }
    if (req.url === '/llms.txt') {
      res.statusCode = 404
      res.setHeader('content-type', 'text/plain')
      res.end('missing')
      return
    }
    res.setHeader('content-type', 'text/html')
    res.end(
      '<title>Schema snapshot fixture page</title><h1>Schema snapshot fixture</h1><p>This page intentionally omits metadata, social tags, and schema so JSON contract tests have stable crawler issues.</p>',
    )
  })

  try {
    const output = await runSeo([
      'crawl',
      fixture.baseUrl,
      '--max-pages',
      '1',
      '--no-sitemap',
      '--no-external',
      '--json',
    ])
    const payload = JSON.parse(output) as JsonRecord

    assert.deepEqual(crawlerJsonKeySnapshot(payload), {
      root: [
        'access',
        'ai',
        'caveats',
        'config',
        'configHash',
        'dataSources',
        'definitionId',
        'generatedAt',
        'id',
        'issueGroups',
        'issues',
        'pages',
        'requestEvidenceStatus',
        'requests',
        'reviewObservations',
        'siteChecks',
        'status',
        'summary',
        'topFixes',
        'warnings',
      ],
      dataSources: ['analytics', 'searchConsole'],
      searchConsole: [
        'joinedMetricPages',
        'joinedQueryPages',
        'pageLimit',
        'pageLimitReached',
        'queriedPages',
        'retainedRowLimitReached',
        'status',
        'totalPages',
        'warning',
      ],
      analytics: [
        'joinedPages',
        'observedMetrics',
        'queriedPages',
        'retainedRowLimit',
        'retainedRowLimitReached',
        'status',
        'totalPages',
        'warning',
      ],
      config: [
        'checkExternal',
        'concurrency',
        'exclude',
        'fetchRate',
        'include',
        'js',
        'maxDepth',
        'maxPages',
        'mode',
        'refresh',
        'respectRobots',
        'strategy',
        'timeoutMs',
        'url',
        'urls',
        'useSitemap',
      ],
      fetchRate: ['concurrency'],
      summary: [
        'abortedRequests',
        'attemptedRequests',
        'avgRequestMs',
        'avgResponseMs',
        'byCategory',
        'byStatus',
        'crawledUrls',
        'discoveredUrls',
        'extractionFailures',
        'failedRequests',
        'failedUrls',
        'highIssues',
        'indexablePages',
        'lowIssues',
        'mediumIssues',
        'nonIndexablePages',
        'observedInternalLinks',
        'pageLimitReached',
        'queuedUrls',
        'requestByStatus',
        'responseRequests',
        'skipReasons',
        'skippedUrls',
        'skippedUrlsByImpact',
        'statusErrors',
        'statusOnlyPages',
        'totalPages',
      ],
      issue: [
        'category',
        'detail',
        'evidence',
        'ruleId',
        'severity',
        'title',
        'url',
      ],
      issueGroup: [
        'category',
        'count',
        'ruleId',
        'sampleUrls',
        'severity',
        'title',
      ],
      topFix: [
        'category',
        'count',
        'howToFix',
        'howToVerify',
        'recommendation',
        'ruleId',
        'sampleUrls',
        'score',
        'scoreFactors',
        'severity',
        'title',
        'verification',
        'whyThisRanks',
      ],
      topFixScoreFactors: [
        'affectedUrls',
        'clicks',
        'effort',
        'effortScore',
        'impressions',
        'searchVisibleUrls',
        'sessions',
        'severity',
      ],
      topFixVerification: ['command', 'expected'],
    })
  } finally {
    await fixture.close()
  }
})

test('crawler CLI exits unsuccessfully when no document can be fetched', async () => {
  const fixture = await withServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.setHeader('content-type', 'text/plain')
      res.end('User-agent: *\nAllow: /\n')
      return
    }
    if (req.url === '/broken') {
      res.destroy()
      return
    }
    res.statusCode = 404
    res.setHeader('content-type', 'text/plain')
    res.end('missing')
  })

  try {
    let failure: unknown
    try {
      await runSeo([
        'crawl',
        `${fixture.baseUrl}/broken`,
        '--max-pages',
        '1',
        '--no-sitemap',
        '--no-external',
        '--json',
      ])
    } catch (error) {
      failure = error
    }

    const result = failure as { code?: number; stdout?: string }
    assert.equal(result.code, 1)
    const payload = JSON.parse(result.stdout ?? '') as JsonRecord
    assert.equal(payload.status, 'failed')
    assert.equal((payload.pages as unknown[]).length, 0)
  } finally {
    await fixture.close()
  }
})

test('crawler CLI exposes the fast sitemap health pass and JUnit output', async () => {
  const userAgents: string[] = []
  let baseUrl = ''
  const fixture = await withServer((req, res) => {
    const requestPath = req.url ?? ''
    if (
      ['/robots.txt', '/custom-sitemap.xml', '/good', '/missing'].includes(
        requestPath,
      )
    ) {
      userAgents.push(String(req.headers['user-agent'] ?? ''))
    }
    if (req.url === '/robots.txt') {
      res.setHeader('content-type', 'text/plain')
      res.end('User-agent: SEO-Skill\nAllow: /\n')
      return
    }
    if (req.url === '/custom-sitemap.xml') {
      res.setHeader('content-type', 'application/xml')
      res.end(
        `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${baseUrl}/good</loc></url><url><loc>${baseUrl}/missing</loc></url></urlset>`,
      )
      return
    }
    res.setHeader('content-type', 'text/html')
    if (req.url === '/missing') res.statusCode = 404
    res.end(
      '<html><title>This body must not be parsed during health checks</title></html>',
    )
  })
  baseUrl = fixture.baseUrl
  const sitemapUrl = `${baseUrl}/custom-sitemap.xml`

  try {
    const output = await runSeo([
      'crawl',
      '--sitemap-url',
      sitemapUrl,
      '--health',
      '--max-pages',
      '2',
      '--json',
    ])
    const payload = JSON.parse(output) as JsonRecord
    const config = payload.config as JsonRecord
    const summary = payload.summary as JsonRecord
    assert.equal(config.mode, 'sitemap')
    assert.equal(config.strategy, 'health')
    assert.equal(config.sitemapUrl, sitemapUrl)
    assert.equal(config.js, 'off')
    assert.equal(config.checkExternal, false)
    assert.equal(summary.statusOnlyPages, 2)
    assert.equal(
      (payload.issues as JsonRecord[]).some(
        (issue) => issue.ruleId === 'missing_title',
      ),
      false,
    )

    const junit = await runSeo([
      'crawl',
      '--sitemap-url',
      sitemapUrl,
      '--health',
      '--max-pages',
      '2',
      '--format',
      'junit',
    ])
    assert.match(junit, /<testsuite name="seo sitemap health"/)
    assert.match(junit, /tests="3" failures="1"/)
    assert.match(junit, /robotsAllowed=true/)
    assert.ok(userAgents.length > 0)
    assert.ok(
      userAgents.every((value) =>
        /^SEO-Skill\/\d+\.\d+\.\d+(-[\w.]+)? \(\+https:\/\/seoskill\.dev\)$/.test(
          value,
        ),
      ),
      `Unexpected crawler user-agent: ${JSON.stringify(userAgents)}`,
    )
  } finally {
    await fixture.close()
  }
})
