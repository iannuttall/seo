import { OriginBackpressureError } from '../../fetch/page-fetcher/rate-controls.js'
import { RedirectChainError } from '../../fetch/page-fetcher/redirects.js'
import { RobotsAccessError } from '../../fetch/page-fetcher/robots.js'
import {
  type FetchPageOptions,
  fetchPage,
  fetchPageStatus,
} from '../../fetch/page-fetcher.js'
import type { PageFetchResult } from '../../types.js'
import {
  type CrawlOneResult,
  responseObservation,
  snapshotFetchedPage,
  statusOnlyPage,
} from './crawl-snapshot.js'
import type { CrawlRequestObservation } from './types.js'

export { type CrawlOneResult, snapshotFetchedPage } from './crawl-snapshot.js'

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
