import {
  basicAuthorization,
  dataForSeoTask,
  fetchProviderJson,
  isRecord,
  nonNegativeInteger,
  normalizeProviderDomain,
  normalizeProviderDomainOrPage,
  type ProviderAdapterDependencies,
  type ProviderDataStatus,
  providerCheckedAt,
  safeHttpUrl,
} from './provider-adapter.ts'

const BASE = 'https://api.dataforseo.com/v3/backlinks'
const ENDPOINTS = {
  summary: `${BASE}/summary/live`,
  backlinks: `${BASE}/backlinks/live`,
  anchors: `${BASE}/anchors/live`,
  history: `${BASE}/history/live`,
  intersection: `${BASE}/domain_intersection/live`,
} as const
const BACKLINK_LIMIT = 100
const ANCHOR_LIMIT = 20
const HISTORY_MONTHS = 12
const BREAKDOWN_LIMIT = 8
const TEXT_LIMIT = 300
const BROKEN_PAGE_LIMIT = 20
const BROKEN_SOURCE_LIMIT = 3
const GAP_READ_LIMIT = 100
const GAP_SITE_LIMIT = 25
// Heuristic: an editorial site links to a competitor from a handful of
// pages; one that links from more is a widget, badge or template link.
const SITEWIDE_PAGES = 50
// DataForSEO calls a spam score of 0 to 30 low. Above that, a link is
// grouped as likely spam.
const SPAM_LOW_BAND = 30
// Where DataForSEO saw the link in the page's HTML. Footers, menus,
// sidebars and headers repeat on every page; the rest is the page's body.
const BOILERPLATE = new Set(['footer', 'nav', 'aside', 'header'])
const BODY = new Set(['main', 'article', 'section'])

export type DataForSeoBacklinksInput = {
  target: string
  // A competitor's domain, for the sites that link to it but not to the
  // target. Optional; it adds one call.
  competitor?: string
  login: string
  password: string
  // ss:tool:<tool>, the tag on every DataForSEO task (core's dataforseo-api.ts).
  tag: string
}

type Count = { name: string; count: number }

// Each of the strongest links, grouped in this order: spam first, then
// nofollow, then where it sits on the page.
export type LinkGroup =
  | 'spam'
  | 'nofollow'
  | 'boilerplate'
  | 'content'
  | 'unknown'

export type DataForSeoBrokenPage = {
  url: string
  statusCode: number | null
  referringDomains: number
  sources: Array<{ domain: string; url: string; rank: number | null }>
}

export type DataForSeoGapSite = {
  domain: string
  rank: number | null
  backlinks: number | null
  pages: number | null
  sitewide: boolean
  firstSeen: string | null
}

export type DataForSeoBacklink = {
  sourceUrl: string
  sourceDomain: string
  sourceTitle: string | null
  targetUrl: string | null
  anchor: string | null
  linkType: string | null
  dofollow: boolean
  domainRank: number | null
  spamScore: number | null
  placement: string | null
  firstSeen: string | null
  lastSeen: string | null
  isNew: boolean
  isBroken: boolean
  group: LinkGroup
}

export type DataForSeoAnchor = {
  anchor: string
  referringDomains: number | null
  referringDomainsNofollow: number | null
  backlinks: number | null
}

export type DataForSeoBacklinkMonth = {
  month: string
  backlinks: number | null
  referringDomains: number | null
  newReferringDomains: number | null
  lostReferringDomains: number | null
}

export type DataForSeoBacklinksResult = {
  schema: 1
  target: string
  targetType: 'domain' | 'page'
  dataStatus: ProviderDataStatus
  summary: {
    backlinks: number | null
    referringDomains: number | null
    referringDomainsNofollow: number | null
    referringPages: number | null
    brokenBacklinks: number | null
    rank: number | null
    spamScore: number | null
    firstSeen: string | null
    linkTypes: Count[]
    attributes: Count[]
    placements: Count[]
    tlds: Count[]
  }
  backlinks: DataForSeoBacklink[]
  backlinkDomainsTotal: number | null
  // How many of the strongest links fall in each group.
  groups: Record<LinkGroup, number>
  // Pages on the target that other sites link to but that returned an
  // error at DataForSEO's last crawl, most linking sites first. Null for a
  // page target or when the call failed.
  brokenPages: DataForSeoBrokenPage[] | null
  brokenPagesSites: number | null
  // Sites that link to the competitor but not to the target, with low spam
  // scores, keeping only those whose links sit in the page's body.
  gap: {
    competitor: string
    sitesTotal: number | null
    sitesRead: number
    // Gap sites that link from many pages, including any past the cap.
    sitewideSites: number
    sites: DataForSeoGapSite[]
  } | null
  anchors: DataForSeoAnchor[]
  anchorsTotal: number | null
  history: DataForSeoBacklinkMonth[]
  warnings: Array<{
    code:
      | 'provider-estimate'
      | 'backlinks-unavailable'
      | 'anchors-unavailable'
      | 'history-unavailable'
      | 'broken-unavailable'
      | 'gap-unavailable'
    message: string
  }>
  provenance: {
    provider: 'dataforseo'
    endpoints: typeof ENDPOINTS
    checkedAt: string
    providerCostUsd: number | null
    rankScale: '0 to 100'
    limits: {
      backlinks: 100
      anchors: 20
      historyMonths: 12
    }
  }
}

export async function checkDataForSeoBacklinks(
  input: DataForSeoBacklinksInput,
  dependencies: ProviderAdapterDependencies = {},
): Promise<DataForSeoBacklinksResult> {
  const target = normalizeProviderDomainOrPage(input.target)
  const targetType = target.includes('/') ? 'page' : 'domain'
  const ownDomain = normalizeProviderDomain(input.target)
  const competitor = input.competitor?.trim()
    ? normalizeProviderDomain(input.competitor)
    : null
  const withGap = competitor !== null && competitor !== ownDomain
  const checkedAt = providerCheckedAt(dependencies)
  const authorization = basicAuthorization(input.login, input.password)
  const post = (url: string, task: Record<string, unknown>) =>
    fetchProviderJson(
      url,
      {
        method: 'POST',
        headers: {
          authorization,
          accept: 'application/json',
          'content-type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify([
          { target, rank_scale: 'one_hundred', ...task, tag: input.tag },
        ]),
      },
      dependencies,
    )
  const skipped = (reason: string) => Promise.reject(new Error(reason))
  const live = { backlinks_status_type: 'live', include_subdomains: true }
  const now = new Date(checkedAt)
  const historyFrom = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - HISTORY_MONTHS, 1),
  )
    .toISOString()
    .slice(0, 10)

  const [summary, backlinks, anchors, history, broken, gap] =
    await Promise.allSettled([
      post(ENDPOINTS.summary, live),
      post(ENDPOINTS.backlinks, {
        ...live,
        mode: 'one_per_domain',
        order_by: ['domain_from_rank,desc'],
        limit: BACKLINK_LIMIT,
      }),
      post(ENDPOINTS.anchors, {
        ...live,
        order_by: ['referring_domains,desc'],
        limit: ANCHOR_LIMIT,
      }),
      targetType === 'domain'
        ? post(ENDPOINTS.history, { date_from: historyFrom })
        : skipped('Pages have no history.'),
      // One link from each site that points at a page that no longer works.
      targetType === 'domain'
        ? post(ENDPOINTS.backlinks, {
            ...live,
            mode: 'one_per_domain',
            filters: ['is_broken', '=', true],
            order_by: ['domain_from_rank,desc'],
            limit: BACKLINK_LIMIT,
          })
        : skipped('A page has one target.'),
      // Sites linking to the competitor and not to the target, spam left out
      // on DataForSEO's side.
      withGap
        ? post(ENDPOINTS.intersection, {
            target: undefined,
            targets: { 1: competitor },
            exclude_targets: [ownDomain],
            ...live,
            filters: ['1.backlinks_spam_score', '<=', SPAM_LOW_BAND],
            order_by: ['1.rank,desc'],
            limit: GAP_READ_LIMIT,
          })
        : skipped('No competitor.'),
    ])

  // The summary is the core of the result, so its failure fails the check.
  if (summary.status === 'rejected') throw summary.reason
  const summaryTask = dataForSeoTask(summary.value)
  const costs: number[] = []
  if (summaryTask.costUsd !== null) costs.push(summaryTask.costUsd)
  const optional = (settled: PromiseSettledResult<unknown>) => {
    if (settled.status === 'rejected') return null
    try {
      const task = dataForSeoTask(settled.value)
      if (task.costUsd !== null) costs.push(task.costUsd)
      return task.result
    } catch {
      return null
    }
  }
  const backlinkResult = optional(backlinks)
  const anchorResult = optional(anchors)
  const historyResult = targetType === 'domain' ? optional(history) : null
  const brokenResult = targetType === 'domain' ? optional(broken) : null
  const gapResult = withGap ? optional(gap) : null

  const warnings: DataForSeoBacklinksResult['warnings'] = [
    {
      code: 'provider-estimate',
      message:
        'Backlink counts come from DataForSEO’s link index. They are not a complete list of every link on the web.',
    },
  ]
  const links = normalizeBacklinks(backlinkResult?.items)
  if (!backlinkResult) {
    warnings.push({
      code: 'backlinks-unavailable',
      message: 'DataForSEO did not return the backlink list.',
    })
  }
  const anchorRows = normalizeAnchors(anchorResult?.items)
  if (!anchorResult) {
    warnings.push({
      code: 'anchors-unavailable',
      message: 'DataForSEO did not return the anchor text.',
    })
  }
  const months = normalizeHistory(historyResult?.items)
  if (targetType === 'domain' && !historyResult) {
    warnings.push({
      code: 'history-unavailable',
      message: 'DataForSEO did not return the backlink history.',
    })
  }
  if (targetType === 'domain' && !brokenResult) {
    warnings.push({
      code: 'broken-unavailable',
      message: 'DataForSEO did not return the links to broken pages.',
    })
  }
  if (withGap && !gapResult) {
    warnings.push({
      code: 'gap-unavailable',
      message:
        'DataForSEO did not return the sites that link to the competitor.',
    })
  }
  const gapSites = gapResult ? normalizeGap(gapResult.items) : null

  const result = summaryTask.result
  const providerCostUsd = costs.length
    ? Number(costs.reduce((sum, cost) => sum + cost, 0).toFixed(6))
    : null
  const missingPart =
    !backlinkResult ||
    !anchorResult ||
    (targetType === 'domain' && (!historyResult || !brokenResult)) ||
    (withGap && !gapResult)
  const groups: Record<LinkGroup, number> = {
    content: 0,
    boilerplate: 0,
    nofollow: 0,
    spam: 0,
    unknown: 0,
  }
  for (const link of links) groups[link.group] += 1

  return {
    schema: 1,
    target,
    targetType,
    dataStatus: missingPart ? 'partial' : 'complete',
    summary: {
      backlinks: nonNegativeInteger(result.backlinks),
      referringDomains: nonNegativeInteger(result.referring_domains),
      referringDomainsNofollow: nonNegativeInteger(
        result.referring_domains_nofollow,
      ),
      referringPages: nonNegativeInteger(result.referring_pages),
      brokenBacklinks: nonNegativeInteger(result.broken_backlinks),
      rank: scaled(result.rank),
      spamScore: scaled(result.backlinks_spam_score),
      firstSeen: providerDate(result.first_seen),
      linkTypes: counts(result.referring_links_types),
      attributes: counts(result.referring_links_attributes),
      placements: counts(result.referring_links_semantic_locations),
      tlds: counts(result.referring_links_tld),
    },
    backlinks: links,
    backlinkDomainsTotal: backlinkResult
      ? nonNegativeInteger(backlinkResult.total_count)
      : null,
    groups,
    brokenPages: brokenResult ? normalizeBroken(brokenResult.items) : null,
    brokenPagesSites: brokenResult
      ? nonNegativeInteger(brokenResult.total_count)
      : null,
    gap:
      withGap && competitor && gapSites
        ? {
            competitor,
            sitesTotal: nonNegativeInteger(gapResult?.total_count),
            sitesRead: gapSites.read,
            sitewideSites: gapSites.sitewide,
            sites: gapSites.sites,
          }
        : null,
    anchors: anchorRows,
    anchorsTotal: anchorResult
      ? nonNegativeInteger(anchorResult.total_count)
      : null,
    history: months,
    warnings,
    provenance: {
      provider: 'dataforseo',
      endpoints: ENDPOINTS,
      checkedAt,
      providerCostUsd,
      rankScale: '0 to 100',
      limits: {
        backlinks: BACKLINK_LIMIT,
        anchors: ANCHOR_LIMIT,
        historyMonths: HISTORY_MONTHS,
      },
    },
  }
}

function scaled(value: unknown): number | null {
  const number = nonNegativeInteger(value)
  return number !== null && number <= 100 ? number : null
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let cleaned = ''
  for (const character of value) {
    const codepoint = character.codePointAt(0) ?? 0
    cleaned += codepoint < 32 || codepoint === 127 ? ' ' : character
  }
  cleaned = cleaned.replace(/\s+/gu, ' ').trim()
  return cleaned ? cleaned.slice(0, TEXT_LIMIT) : null
}

function providerDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{4}-\d{2}-\d{2})/u.exec(value)
  return match?.[1] ?? null
}

function counts(value: unknown): Count[] {
  if (!isRecord(value)) return []
  const rows: Count[] = []
  for (const [key, raw] of Object.entries(value)) {
    const count = nonNegativeInteger(raw)
    const name = text(key) ?? 'unknown'
    if (count !== null && count > 0) rows.push({ name, count })
  }
  return rows
    .sort(
      (left, right) =>
        right.count - left.count ||
        (left.name < right.name ? -1 : left.name > right.name ? 1 : 0),
    )
    .slice(0, BREAKDOWN_LIMIT)
}

function normalizeBacklinks(value: unknown): DataForSeoBacklink[] {
  if (!Array.isArray(value)) return []
  const links: DataForSeoBacklink[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!isRecord(item)) continue
    const sourceUrl = safeHttpUrl(item.url_from)
    if (!sourceUrl || seen.has(sourceUrl)) continue
    seen.add(sourceUrl)
    const spamScore = scaled(item.backlink_spam_score)
    const placement = text(item.semantic_location)
    const dofollow = item.dofollow === true
    links.push({
      sourceUrl,
      sourceDomain:
        text(item.domain_from) ?? new URL(sourceUrl).hostname.toLowerCase(),
      sourceTitle: text(item.page_from_title),
      targetUrl: safeHttpUrl(item.url_to),
      anchor: text(item.anchor),
      linkType: text(item.item_type),
      dofollow,
      domainRank: scaled(item.domain_from_rank),
      spamScore,
      placement,
      firstSeen: providerDate(item.first_seen),
      lastSeen: providerDate(item.last_seen),
      isNew: item.is_new === true,
      isBroken: item.is_broken === true,
      group:
        spamScore !== null && spamScore > SPAM_LOW_BAND
          ? 'spam'
          : !dofollow
            ? 'nofollow'
            : placement && BOILERPLATE.has(placement)
              ? 'boilerplate'
              : placement && BODY.has(placement)
                ? 'content'
                : 'unknown',
    })
  }
  return links
    .sort(
      (left, right) =>
        (right.domainRank ?? -1) - (left.domainRank ?? -1) ||
        (left.sourceUrl < right.sourceUrl ? -1 : 1),
    )
    .slice(0, BACKLINK_LIMIT)
}

// Groups the links to broken pages by the page they point at, so each row
// is one page to redirect, with the strongest sites that still link to it.
function normalizeBroken(value: unknown): DataForSeoBrokenPage[] {
  if (!Array.isArray(value)) return []
  const pages = new Map<string, DataForSeoBrokenPage>()
  for (const item of value) {
    if (!isRecord(item)) continue
    const url = safeHttpUrl(item.url_to)
    const source = safeHttpUrl(item.url_from)
    if (!url || !source) continue
    const page = pages.get(url) ?? {
      url,
      statusCode: nonNegativeInteger(item.url_to_status_code),
      referringDomains: 0,
      sources: [],
    }
    page.referringDomains += 1
    page.sources.push({
      domain: text(item.domain_from) ?? new URL(source).hostname.toLowerCase(),
      url: source,
      rank: scaled(item.domain_from_rank),
    })
    pages.set(url, page)
  }
  return [...pages.values()]
    .map((page) => ({
      ...page,
      sources: page.sources
        .sort(
          (left, right) =>
            (right.rank ?? -1) - (left.rank ?? -1) ||
            (left.url < right.url ? -1 : 1),
        )
        .slice(0, BROKEN_SOURCE_LIMIT),
    }))
    .sort(
      (left, right) =>
        right.referringDomains - left.referringDomains ||
        (left.url < right.url ? -1 : 1),
    )
    .slice(0, BROKEN_PAGE_LIMIT)
}

// Keeps the gap sites whose links to the competitor sit mostly in the
// page's body. Site-wide footer and menu credits can't be pitched for.
// Sites that link from many pages are kept but marked and listed last.
function normalizeGap(value: unknown): {
  read: number
  sitewide: number
  sites: DataForSeoGapSite[]
} {
  if (!Array.isArray(value)) return { read: 0, sitewide: 0, sites: [] }
  const sites: DataForSeoGapSite[] = []
  let read = 0
  for (const item of value) {
    if (!isRecord(item) || !isRecord(item.domain_intersection)) continue
    const row = item.domain_intersection['1']
    if (!isRecord(row)) continue
    const domain = text(row.target)
    if (!domain) continue
    read += 1
    let body = 0
    let boilerplate = 0
    if (isRecord(row.referring_links_semantic_locations)) {
      for (const [where, raw] of Object.entries(
        row.referring_links_semantic_locations,
      )) {
        const links = nonNegativeInteger(raw) ?? 0
        if (BODY.has(where)) body += links
        else if (BOILERPLATE.has(where)) boilerplate += links
      }
    }
    if (body === 0 || boilerplate > body) continue
    const pages = nonNegativeInteger(row.referring_pages)
    sites.push({
      domain: domain.toLowerCase(),
      rank: scaled(row.rank),
      backlinks: nonNegativeInteger(row.backlinks),
      pages,
      sitewide: pages !== null && pages > SITEWIDE_PAGES,
      firstSeen: providerDate(row.first_seen),
    })
  }
  return {
    read,
    sitewide: sites.filter((site) => site.sitewide).length,
    sites: sites
      .sort(
        (left, right) =>
          Number(left.sitewide) - Number(right.sitewide) ||
          (right.rank ?? -1) - (left.rank ?? -1) ||
          (left.domain < right.domain ? -1 : 1),
      )
      .slice(0, GAP_SITE_LIMIT),
  }
}

function normalizeAnchors(value: unknown): DataForSeoAnchor[] {
  if (!Array.isArray(value)) return []
  const anchors: DataForSeoAnchor[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    anchors.push({
      anchor: text(item.anchor) ?? '',
      referringDomains: nonNegativeInteger(item.referring_domains),
      referringDomainsNofollow: nonNegativeInteger(
        item.referring_domains_nofollow,
      ),
      backlinks: nonNegativeInteger(item.backlinks),
    })
  }
  return anchors
    .sort(
      (left, right) =>
        (right.referringDomains ?? -1) - (left.referringDomains ?? -1) ||
        (left.anchor < right.anchor ? -1 : left.anchor > right.anchor ? 1 : 0),
    )
    .slice(0, ANCHOR_LIMIT)
}

export function normalizeHistory(value: unknown): DataForSeoBacklinkMonth[] {
  if (!Array.isArray(value)) return []
  const byMonth = new Map<string, DataForSeoBacklinkMonth>()
  for (const item of value) {
    if (!isRecord(item)) continue
    const month = providerDate(item.date)?.slice(0, 7)
    if (!month || byMonth.has(month)) continue
    byMonth.set(month, {
      month,
      backlinks: nonNegativeInteger(item.backlinks),
      referringDomains: nonNegativeInteger(item.referring_domains),
      newReferringDomains: nonNegativeInteger(item.new_referring_domains),
      lostReferringDomains: nonNegativeInteger(item.lost_referring_domains),
    })
  }
  return [...byMonth.values()]
    .sort((left, right) => (left.month < right.month ? -1 : 1))
    .slice(-HISTORY_MONTHS)
}
