import { createHash } from 'node:crypto'
import { extractHttpCanonicalEvidence } from '../../extract/canonical.js'
import { selectGoogleRichResultAssessments } from '../../extract/google-rich-results.js'
import { extractPage } from '../../extract/page-extractor.js'
import { OriginBackpressureError } from '../../fetch/page-fetcher/rate-controls.js'
import { RedirectChainError } from '../../fetch/page-fetcher/redirects.js'
import { RobotsAccessError } from '../../fetch/page-fetcher/robots.js'
import {
  type FetchPageOptions,
  fetchPage,
  fetchPageStatus,
} from '../../fetch/page-fetcher.js'
import {
  hasMetaRobotsDirective,
  hasXRobotsDirective,
} from '../../robots-directives.js'
import type { PageFetchResult } from '../../types.js'
import { googlebotCutEvidence } from '../crawler/html-size.js'
import type {
  CrawlPageSnapshot,
  CrawlRequestObservation,
  CrawlResponseObservation,
} from './types.js'

function resolvedUrl(
  href: string | undefined,
  base: string,
): string | undefined {
  if (!href) return undefined
  try {
    const url = new URL(href, base)
    return ['http:', 'https:'].includes(url.protocol)
      ? url.toString()
      : undefined
  } catch {
    return undefined
  }
}

function hashText(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function headerValue(
  headers: Record<string, string>,
  name: string,
): string | undefined {
  const lower = name.toLowerCase()
  return (
    headers[name] ??
    headers[lower] ??
    Object.entries(headers).find(([key]) => key.toLowerCase() === lower)?.[1]
  )
}

function safeResponseHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  const blocked = new Set([
    'authorization',
    'cookie',
    'proxy-authorization',
    'set-cookie',
    'www-authenticate',
  ])
  return Object.fromEntries(
    Object.entries(headers).filter(([key]) => !blocked.has(key.toLowerCase())),
  )
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max).trimEnd() : value
}

function sameDocumentUrl(left?: string, right?: string): boolean {
  if (!left || !right) return false
  try {
    const a = new URL(left)
    const b = new URL(right)
    a.hash = ''
    b.hash = ''
    return a.toString() === b.toString()
  } catch {
    return left === right
  }
}

function isHtmlContentType(value?: string): boolean {
  return /^\s*(?:text\/html|application\/xhtml\+xml)\b/i.test(value ?? '')
}

export function fetchFailureKind(
  error: unknown,
  signal?: AbortSignal,
): Extract<CrawlRequestObservation, { outcome: 'failure' }>['failureKind'] {
  const record = error as { code?: unknown; cause?: { code?: unknown } }
  const code = String(record?.code ?? record?.cause?.code ?? '').toUpperCase()
  const message = error instanceof Error ? error.message : String(error)
  if (signal?.aborted) return 'aborted'
  if (error instanceof RedirectChainError) {
    if (error.kind === 'loop') return 'redirect-loop'
    if (error.kind === 'too_many') return 'redirect-limit'
    if (error.kind === 'timeout') return 'timeout'
    return error.cause === undefined
      ? 'unknown'
      : fetchFailureKind(error.cause, signal)
  }
  if (/TOO MANY REDIRECTS/i.test(message)) return 'redirect-limit'
  if (['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL'].includes(code)) return 'dns'
  if (
    code.includes('CERT') ||
    code.includes('TLS') ||
    code.includes('SSL') ||
    /CERTIFICATE|\bTLS\b|\bSSL\b/i.test(message)
  ) {
    return 'tls'
  }
  if (
    code === 'ETIMEDOUT' ||
    /TIMED?\s*OUT|TIMEOUT|ABORT(?:ED|ERROR)/i.test(message)
  ) {
    return 'timeout'
  }
  return 'unknown'
}

function responseObservation(
  requestedUrl: string,
  fetched: PageFetchResult,
  extraction: 'complete' | 'not-applicable' | 'unknown-media-type',
): CrawlResponseObservation
function responseObservation(
  requestedUrl: string,
  fetched: PageFetchResult,
  extraction: 'failed',
  extractionError: string,
): CrawlResponseObservation
function responseObservation(
  requestedUrl: string,
  fetched: PageFetchResult,
  extraction: CrawlResponseObservation['extraction'],
  extractionError?: string,
): CrawlResponseObservation {
  const observation = {
    requestedUrl,
    outcome: 'response' as const,
    finalUrl: fetched.finalUrl,
    status: fetched.status,
    contentType: headerValue(fetched.headers, 'content-type'),
    durationMs: fetched.diagnostics.durationMs,
    redirectChain: fetched.diagnostics.redirectChain,
    accessBlock: fetched.diagnostics.accessBlock,
    robotsTxt: fetched.robotsTxt,
  }
  if (extraction === 'failed') {
    if (!extractionError) {
      throw new Error('Failed extraction observations require an error.')
    }
    return { ...observation, extraction, extractionError }
  }
  return { ...observation, extraction }
}

function unextractedPage(
  fetched: PageFetchResult,
  contentType?: string,
): CrawlPageSnapshot {
  const xRobotsTag = headerValue(fetched.headers, 'x-robots-tag')
  const canonicalEvidence = extractHttpCanonicalEvidence(
    fetched.headers,
    fetched.finalUrl,
  )
  const noindex = hasXRobotsDirective(xRobotsTag, 'noindex')
  const knownNonHtml = Boolean(contentType)
  return {
    url: fetched.finalUrl,
    finalUrl: fetched.finalUrl,
    status: fetched.status,
    contentType,
    responseTimeMs: fetched.diagnostics.durationMs,
    sizeBytes: Buffer.byteLength(fetched.html),
    usedJs: fetched.usedJs,
    fetchSource: fetched.diagnostics.source,
    cacheState: fetched.diagnostics.cache,
    fetchDiagnostics: fetched.diagnostics,
    accessBlock: fetched.diagnostics.accessBlock,
    blocked: fetched.diagnostics.blocked,
    robotsTxt: fetched.robotsTxt,
    xRobotsTag,
    canonical: canonicalEvidence.selectedUrl,
    canonicalRaw:
      canonicalEvidence.selectedRaw ?? canonicalEvidence.candidates[0]?.raw,
    canonicalStatus: canonicalEvidence.status,
    canonicalCandidates: canonicalEvidence.candidates,
    indexable: fetched.status >= 200 && fetched.status < 300 && !noindex,
    indexability: noindex
      ? 'X-Robots-Tag noindex'
      : knownNonHtml
        ? 'Non-HTML response'
        : 'Unknown response media type',
    declaredIndexability: noindex
      ? 'noindex'
      : knownNonHtml
        ? 'not-html'
        : 'unknown',
    extractionStatus: knownNonHtml ? 'not-applicable' : 'unknown-media-type',
    wordCount: 0,
    contentHash: hashText(fetched.html),
    outgoingInternalCount: 0,
    outgoingExternalCount: 0,
    isHttps: new URL(fetched.finalUrl).protocol === 'https:',
    hasHsts: Boolean(headerValue(fetched.headers, 'strict-transport-security')),
    compression: headerValue(fetched.headers, 'content-encoding'),
  }
}

function statusOnlyPage(fetched: PageFetchResult): CrawlPageSnapshot {
  const contentType = headerValue(fetched.headers, 'content-type')
  return {
    url: fetched.finalUrl,
    finalUrl: fetched.finalUrl,
    status: fetched.status,
    contentType,
    responseTimeMs: fetched.diagnostics.durationMs,
    auditScope: 'status',
    contentAuditAllowed: false,
    indexable: false,
    indexability: 'Not evaluated by status-only health probe',
    declaredIndexability: 'unknown',
    extractionStatus: 'not-applicable',
    wordCount: 0,
    contentHash: '',
    outgoingInternalCount: 0,
    outgoingExternalCount: 0,
  }
}

function indexabilityReason(page: CrawlPageSnapshot): string | undefined {
  if (page.status < 200 || page.status >= 300) return `Status ${page.status}`
  if (hasMetaRobotsDirective(page.metaRobots, 'noindex')) {
    return 'Meta robots noindex'
  }
  if (hasXRobotsDirective(page.xRobotsTag, 'noindex')) {
    return 'X-Robots-Tag noindex'
  }
  return undefined
}

export type CrawlOneResult = {
  request?: CrawlRequestObservation
  page?: CrawlPageSnapshot
  urls: string[]
  warning?: string
}

export async function crawlOne(
  url: string,
  opts: FetchPageOptions = {},
): Promise<CrawlOneResult> {
  const startedAt = Date.now()
  let fetched: PageFetchResult
  try {
    fetched = await fetchPage(url, opts)
  } catch (error) {
    if (error instanceof OriginBackpressureError) {
      return {
        request: {
          requestedUrl: url,
          outcome: 'skipped',
          reason: 'origin-backpressure',
          error: error.message,
          extraction: 'not-applicable',
        },
        urls: [],
      }
    }
    if (error instanceof RobotsAccessError) {
      return {
        request: {
          requestedUrl: url,
          outcome: 'skipped',
          reason: error.reason,
          robotsTxt: {
            url: error.evidence.url,
            allowed: error.evidence.allowed,
            availability: error.evidence.availability,
            status: error.evidence.status,
            error: error.evidence.error,
            matchedLine: error.evidence.matchedLine,
          },
          extraction: 'not-applicable',
        },
        urls: [],
      }
    }
    const message = error instanceof Error ? error.message : String(error)
    return {
      request: {
        requestedUrl: url,
        outcome: 'failure',
        durationMs: Date.now() - startedAt,
        failureKind: fetchFailureKind(error, opts.signal),
        error: message,
        extraction: 'not-applicable',
      },
      urls: [],
      warning: `${url}: ${message}`,
    }
  }
  return snapshotFetchedPage(url, fetched)
}

// The page record the crawler keeps for one response. `seo site check` passes
// built files through here, so a local build gets the crawler's own checks.
export async function snapshotFetchedPage(
  url: string,
  fetched: PageFetchResult,
): Promise<CrawlOneResult> {
  const contentType = headerValue(fetched.headers, 'content-type')
  if (fetched.diagnostics.accessBlock) {
    const page = unextractedPage(fetched, contentType)
    page.contentAuditAllowed = false
    page.indexable = false
    page.indexability = 'Crawler access blocked'
    page.declaredIndexability = 'unknown'
    page.extractionStatus = 'not-applicable'
    return {
      request: responseObservation(url, fetched, 'not-applicable'),
      page,
      urls: [],
    }
  }
  if (!isHtmlContentType(contentType)) {
    const extraction = contentType
      ? ('not-applicable' as const)
      : ('unknown-media-type' as const)
    return {
      request: responseObservation(url, fetched, extraction),
      page: unextractedPage(fetched, contentType),
      urls: [],
    }
  }

  try {
    const extracted = await extractPage(fetched, 'crawler')
    const crawlerEvidence = extracted.crawlerEvidence
    if (!crawlerEvidence) {
      throw new Error('Crawler extraction did not return crawl evidence.')
    }
    const h1 = crawlerEvidence.h1
    const uniqueInternalLinks = crawlerEvidence.internalLinks
    const uniqueExternalLinks = crawlerEvidence.externalLinks
    const canonical =
      extracted.canonicalEvidence?.selectedUrl ??
      resolvedUrl(extracted.canonical, extracted.finalUrl)
    const richResults = selectGoogleRichResultAssessments(
      extracted.googleRichResults ?? [],
    )
    const page: CrawlPageSnapshot = {
      url: extracted.finalUrl,
      finalUrl: extracted.finalUrl,
      status: fetched.status,
      contentType,
      responseHeaders: safeResponseHeaders(fetched.headers),
      responseTimeMs: fetched.diagnostics.durationMs,
      sizeBytes: Buffer.byteLength(fetched.html),
      usedJs: fetched.usedJs,
      googlebotCut: googlebotCutEvidence(fetched.html),
      fetchSource: fetched.diagnostics.source,
      cacheState: fetched.diagnostics.cache,
      fetchDiagnostics: fetched.diagnostics,
      blocked: fetched.diagnostics.blocked,
      robotsTxt: fetched.robotsTxt,
      title: extracted.title,
      metaDescription: extracted.metaDescription,
      canonical,
      canonicalRaw:
        extracted.canonicalEvidence?.selectedRaw ??
        extracted.canonicalEvidence?.candidates[0]?.raw ??
        extracted.canonical,
      canonicalStatus: extracted.canonicalEvidence?.status,
      canonicalCandidates: extracted.canonicalEvidence?.candidates,
      metaRobots: extracted.metaRobots,
      xRobotsTag: extracted.xRobotsTag,
      ...(extracted.bingAi ? { bingAi: extracted.bingAi } : {}),
      h1,
      h1Count: crawlerEvidence.h1Count,
      h2Count: crawlerEvidence.h2Count,
      h3Count: crawlerEvidence.h3Count,
      indexable: false,
      extractionStatus: 'complete',
      wordCount: extracted.wordCount,
      contentExtraction: extracted.contentExtraction,
      warnings: [
        ...extracted.warnings,
        ...(extracted.canonicalEvidence?.status === 'invalid' ||
        (extracted.canonical && !canonical)
          ? ['Ignored a malformed canonical URL.']
          : []),
        ...(extracted.canonicalEvidence?.status === 'conflicting'
          ? ['Found conflicting canonical declarations.']
          : []),
        ...(extracted.canonicalEvidence?.status === 'outside-head-only'
          ? [
              'Ignored canonical link elements outside the document head because Google does not accept them.',
            ]
          : []),
        ...(extracted.canonicalEvidence?.status === 'streamed-outside-head'
          ? [
              'Checked the canonical target that Next.js streamed into the body of this response. Google documents that it only accepts canonical links in the head.',
            ]
          : []),
      ],
      contentHash: hashText(
        [
          extracted.title,
          extracted.metaDescription,
          h1,
          extracted.canonical,
          extracted.contentText,
        ].join('\n'),
      ),
      mainContentHash: hashText(extracted.contentText),
      textRatio: fetched.html.length
        ? Math.min(1, extracted.contentText.length / fetched.html.length)
        : undefined,
      contentSample: truncate(extracted.contentText, 300),
      contentSketch: crawlerEvidence.contentSketch,
      softAuthenticationGate: crawlerEvidence.softAuthenticationGate,
      metaRefresh: crawlerEvidence.metaRefresh,
      analyticsTags: crawlerEvidence.analyticsTags,
      hiddenInstructions: crawlerEvidence.hiddenInstructions,
      tabbedContent: crawlerEvidence.tabbedContent,
      lang: extracted.lang,
      hasViewport: extracted.hasViewport,
      isHttps: new URL(extracted.finalUrl).protocol === 'https:',
      hasHsts: Boolean(
        headerValue(fetched.headers, 'strict-transport-security'),
      ),
      compression: headerValue(fetched.headers, 'content-encoding'),
      hreflang: extracted.hreflang,
      mixedContentCount: extracted.mixedContentUrls.length,
      mixedContentSamples: extracted.mixedContentUrls.slice(0, 25),
      imagesTotal: extracted.imagesTotal,
      imagesMissingAlt: extracted.imagesMissingAlt,
      oversizedImageCandidates: extracted.oversizedImageCandidates,
      outgoingInternalCount: uniqueInternalLinks.length,
      outgoingExternalCount: uniqueExternalLinks.length,
      sampleInternalLinks: uniqueInternalLinks.slice(0, 25),
      sampleExternalLinks: uniqueExternalLinks.slice(0, 25),
      internalAnchorSamples: crawlerEvidence.internalAnchorSamples,
      externalAnchorSamples: crawlerEvidence.externalAnchorSamples,
      markdownAlternates: extracted.markdownAlternates,
      describedBy: extracted.describedBy,
      schemaTypes: extracted.schemaTypes,
      structuredDataFormats: extracted.structuredDataFormats ?? [],
      googleRichResults: richResults.assessments,
      googleRichResultsSelection: richResults.selection,
      schemaSameAs: [
        ...new Set(
          (extracted.schemaSameAsEvidence ?? []).map(
            (evidence) => evidence.url,
          ),
        ),
      ].slice(0, 50),
      schemaSameAsEvidence: (extracted.schemaSameAsEvidence ?? []).slice(0, 50),
      invalidSchemaSameAs: (extracted.invalidSchemaSameAs ?? []).slice(0, 25),
      socialProfileLinks: crawlerEvidence.socialProfileLinks,
      invalidJsonLdCount: extracted.invalidJsonLdCount,
      invalidJsonLdSamples: extracted.invalidJsonLdSamples,
      unrecognizedJsonLdTypes: extracted.unrecognizedJsonLdTypes ?? [],
      openGraphTitle: extracted.openGraph['og:title'],
      openGraphDescription: extracted.openGraph['og:description'],
      openGraphImage: extracted.openGraph['og:image'],
      twitterCard: extracted.twitter['twitter:card'],
      author: extracted.author,
      hasDate: extracted.hasDate,
      geo: {
        semanticHtml: extracted.semanticHtml,
        structuredData: (extracted.structuredDataFormats?.length ?? 0) > 0,
        hasAuthor: extracted.hasAuthor,
        hasDate: extracted.hasDate,
        questionHeadings: extracted.questionHeadings,
        listCount: extracted.listCount,
        tableCount: extracted.tableCount,
        structuredBlocks: extracted.structuredBlocks,
        answerable: extracted.answerable,
        hasFaqSchema: extracted.schemaTypes.includes('FAQPage'),
        hasQapageSchema: extracted.schemaTypes.includes('QAPage'),
      },
    }
    page.indexability = page.metaRefresh
      ? `Meta refresh to ${page.metaRefresh.targetUrl}`
      : indexabilityReason(page)
    page.indexable = !page.indexability
    page.declaredIndexability = page.metaRefresh
      ? 'meta-refresh'
      : hasMetaRobotsDirective(page.metaRobots, 'noindex') ||
          hasXRobotsDirective(page.xRobotsTag, 'noindex')
        ? 'noindex'
        : page.robotsTxt?.allowed === false
          ? 'robots-blocked'
          : page.canonicalStatus === 'conflicting'
            ? 'canonical-conflict'
            : page.canonical && !sameDocumentUrl(page.canonical, page.finalUrl)
              ? 'canonical-hint-other'
              : 'indexable-candidate'
    return {
      request: responseObservation(url, fetched, 'complete'),
      page,
      urls: uniqueInternalLinks,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      request: responseObservation(url, fetched, 'failed', message),
      urls: [],
      warning: `${url}: content extraction failed: ${message}`,
    }
  }
}

export async function crawlStatusOnly(
  url: string,
  opts: FetchPageOptions = {},
): Promise<CrawlOneResult> {
  const startedAt = Date.now()
  try {
    const fetched = await fetchPageStatus(url, {
      ...opts,
      js: 'off',
      refresh: true,
    })
    return {
      request: responseObservation(url, fetched, 'not-applicable'),
      page: statusOnlyPage(fetched),
      urls: [],
    }
  } catch (error) {
    if (error instanceof OriginBackpressureError) {
      return {
        request: {
          requestedUrl: url,
          outcome: 'skipped',
          reason: 'origin-backpressure',
          error: error.message,
          extraction: 'not-applicable',
        },
        urls: [],
      }
    }
    if (error instanceof RobotsAccessError) {
      return {
        request: {
          requestedUrl: url,
          outcome: 'skipped',
          reason: error.reason,
          robotsTxt: {
            url: error.evidence.url,
            allowed: error.evidence.allowed,
            availability: error.evidence.availability,
            status: error.evidence.status,
            error: error.evidence.error,
            matchedLine: error.evidence.matchedLine,
          },
          extraction: 'not-applicable',
        },
        urls: [],
      }
    }
    const message = error instanceof Error ? error.message : String(error)
    return {
      request: {
        requestedUrl: url,
        outcome: 'failure',
        durationMs: Date.now() - startedAt,
        failureKind: fetchFailureKind(error, opts.signal),
        error: message,
        extraction: 'not-applicable',
      },
      urls: [],
      warning: `${url}: ${message}`,
    }
  }
}
