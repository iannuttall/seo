import { isSameHostTemporaryRedirect } from '../../commands/page-facts.js'
import { explainRule, type RuleId } from '../../rules.js'
import type {
  CrawlPageSnapshot,
  CrawlRequestObservation,
} from '../monitoring/types.js'
import { sameUrl, urlKey } from './audit.js'
import { responseCapIssue } from './html-size.js'
import type { CrawlIssue } from './report.js'

function requestIssue(
  ruleId: RuleId,
  request: CrawlRequestObservation,
  detail?: string,
  evidence?: Record<string, unknown>,
): CrawlIssue {
  const rule = explainRule(ruleId)
  if (!rule) {
    throw new Error(`Missing rule guidance for ${ruleId}`)
  }
  return {
    ruleId,
    title: rule.title,
    category: rule.category,
    severity: rule.defaultSeverity,
    url: request.requestedUrl,
    detail,
    evidence,
  }
}

// One issue per URL that answered a same-host 302 or 307, from every
// redirect the crawl followed. A page reached through a redirect and the
// request for it carry the same hops, so each URL counts once.
function temporaryRedirectIssues(
  requests: CrawlRequestObservation[],
  pages: CrawlPageSnapshot[],
): CrawlIssue[] {
  const rule = explainRule('temporary_redirect')
  if (!rule) throw new Error('Missing rule guidance for temporary_redirect')
  const hops = [
    ...requests.flatMap((request) =>
      request.outcome === 'response' ? (request.redirectChain ?? []) : [],
    ),
    ...pages.flatMap((page) => page.fetchDiagnostics?.redirectChain ?? []),
  ]
  const seen = new Set<string>()
  const issues: CrawlIssue[] = []
  for (const hop of hops) {
    if (seen.has(hop.url)) continue
    if (!isSameHostTemporaryRedirect(hop.status, hop.url, hop.location)) {
      continue
    }
    seen.add(hop.url)
    const to = new URL(hop.location ?? '', hop.url).toString()
    issues.push({
      ruleId: rule.id,
      title: rule.title,
      category: rule.category,
      severity: rule.defaultSeverity,
      url: hop.url,
      detail: `${hop.status} to ${to}`,
      evidence: { from: hop.url, status: hop.status, to },
    })
  }
  return issues
}

export function auditCrawlRequests(
  requests: CrawlRequestObservation[],
  pages: CrawlPageSnapshot[] = [],
): CrawlIssue[] {
  const issues: CrawlIssue[] = temporaryRedirectIssues(requests, pages)
  const canonicals = new Map<string, string>()
  for (const page of pages) {
    const key = urlKey(page.finalUrl)
    if (key && page.canonical) canonicals.set(key, page.canonical)
  }
  for (const request of requests) {
    if (request.outcome === 'failure') {
      if (request.failureKind === 'aborted') continue
      const overCap = responseCapIssue(request)
      if (overCap) {
        issues.push(overCap)
        continue
      }
      issues.push(
        requestIssue('connection_error', request, request.error, {
          outcome: request.outcome,
          failureKind: request.failureKind,
          durationMs: request.durationMs,
          error: request.error,
        }),
      )
      continue
    }
    if (request.outcome === 'skipped') continue

    if (request.accessBlock) {
      issues.push(
        requestIssue(
          'crawler_access_blocked',
          request,
          request.accessBlock.guidance.summary,
          {
            requestedUrl: request.requestedUrl,
            finalUrl: request.finalUrl,
            accessBlock: request.accessBlock,
          },
        ),
      )
      continue
    }

    const redirectChain = request.redirectChain ?? []
    const redirected =
      redirectChain.length > 0 ||
      !sameUrl(request.requestedUrl, request.finalUrl)
    // The page this redirect lands on names the redirecting URL as its
    // canonical: each URL sends crawlers to the other.
    const landed = redirected
      ? canonicals.get(urlKey(request.finalUrl) ?? '')
      : undefined
    if (landed && sameUrl(landed, request.requestedUrl)) {
      issues.push(
        requestIssue(
          'redirect_canonical_loop',
          request,
          `Redirects to ${request.finalUrl}, whose canonical points back here`,
          {
            requestedUrl: request.requestedUrl,
            finalUrl: request.finalUrl,
            status: redirectChain[0]?.status,
            canonical: landed,
          },
        ),
      )
    } else if (redirected) {
      issues.push(
        requestIssue(
          'redirected_url',
          request,
          request.finalUrl ? `Final URL: ${request.finalUrl}` : undefined,
          {
            requestedUrl: request.requestedUrl,
            finalUrl: request.finalUrl,
            status: redirectChain[0]?.status,
            finalStatus: request.status,
          },
        ),
      )
    }
    if (redirectChain.length > 1) {
      issues.push(
        requestIssue(
          'redirect_chain',
          request,
          `${redirectChain.length} hops`,
          {
            redirectChain,
            hops: redirectChain.length,
          },
        ),
      )
    }
  }
  return issues
}
