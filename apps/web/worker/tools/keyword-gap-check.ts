import type { QuestionsEnv } from './ai-visibility-questions.ts'
import {
  brandWord,
  hasControlCharacters,
  safeRankingUrl,
} from './dataforseo-traffic.ts'
import { suggestCompetitors } from './domain-rating-check.ts'
import {
  basicAuthorization,
  dataForSeoTask,
  fetchProviderJson,
  isRecord,
  nonNegativeInteger,
  nonNegativeNumber,
  normalizeProviderDomain,
  type ProviderAdapterDependencies,
  providerCheckedAt,
} from './provider-adapter.ts'
import { judgeGapPages } from './traffic-gap-fit.ts'

// The competitor keyword research tool: the searches up to three competitors
// win that the site doesn't rank for, grouped by the competitor page that
// wins them (pages to write), and the searches where a competitor is on page
// one and the site ranks 11 to 30 (pages to improve). Every number is a
// DataForSEO estimate. Searches that name a competitor or the site are left
// out, since nobody else can win them.

export const KEYWORD_GAP_LIMITS = {
  competitors: 3,
  // Gap searches read per competitor, its most visited first.
  gapKeywords: 100,
  // Page-one searches where the site ranks 11 to 30, per competitor.
  closeKeywords: 20,
  // The site's own top searches, to tell the fit check what it sells.
  ownKeywords: 20,
  // Pages to write the fit check judges, in batches of judgeBatch at once;
  // the rest stay unjudged.
  judgedGroups: 120,
  judgeBatch: 40,
} as const

const ENDPOINTS = {
  intersection:
    'https://api.dataforseo.com/v3/dataforseo_labs/google/domain_intersection/live',
  ranked:
    'https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live',
} as const

export type KeywordGapInput = {
  target: string
  // Domains the person typed; none means the check suggests them.
  competitors: string[]
  locationCode: number
  languageCode: string
  login: string
  password: string
  // ss:tool:<tool>, the tag on every DataForSEO task (core's dataforseo-api.ts).
  tag: string
}

export type GapKeyword = {
  keyword: string
  searchVolume: number | null
  // The winning competitor's estimated monthly visits from the search.
  visits: number
  position: number | null
  domain: string
  url: string
  // Other competitors that also rank for it.
  alsoRanking: string[]
}

export type GapGroup = {
  url: string
  domain: string
  visits: number
  keywords: GapKeyword[]
  // Whether a page on this topic fits the site; null when not judged.
  fits: boolean | null
}

export type CloseKeyword = {
  keyword: string
  searchVolume: number | null
  domain: string
  theirPosition: number
  theirUrl: string
  yourPosition: number
  yourUrl: string | null
}

export type GapCompetitor = {
  domain: string
  // Every search DataForSEO has this competitor getting visits from that
  // the site doesn't rank for in the top 100; null when the call failed.
  gapTotal: number | null
  closeTotal: number | null
}

export type KeywordGapResult = {
  schema: 1
  target: string
  locationCode: number
  languageCode: string
  competitorsFrom: 'typed' | 'suggested' | 'none'
  competitors: GapCompetitor[]
  groups: GapGroup[]
  close: CloseKeyword[]
  fitChecked: boolean
  providerCostUsd: number
  checkedAt: string
}

export async function checkKeywordGap(
  input: KeywordGapInput,
  env: QuestionsEnv,
  dependencies: ProviderAdapterDependencies = {},
): Promise<KeywordGapResult> {
  const target = normalizeProviderDomain(input.target)
  const checkedAt = providerCheckedAt(dependencies)
  const market = {
    location_code: input.locationCode,
    language_code: input.languageCode,
  }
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
        body: JSON.stringify([{ ...task, tag: input.tag }]),
      },
      dependencies,
    )
  const costs: number[] = []
  const taskOf = (value: unknown) => {
    const task = dataForSeoTask(value)
    if (task.costUsd !== null) costs.push(task.costUsd)
    return task.result
  }
  const read = (url: string, task: Record<string, unknown>) =>
    post(url, { ...market, ...task })
      .then(taskOf)
      .catch(() => null)

  const typed = [
    ...new Set(
      input.competitors.map((domain) => normalizeProviderDomain(domain)),
    ),
  ]
    .filter((domain) => domain !== target)
    .slice(0, KEYWORD_GAP_LIMITS.competitors)
  let competitors = typed
  let competitorsFrom: KeywordGapResult['competitorsFrom'] = 'typed'
  if (!typed.length) {
    competitors = await suggestCompetitors(
      post,
      taskOf,
      target,
      input.locationCode,
      input.languageCode,
    )
    competitorsFrom = competitors.length ? 'suggested' : 'none'
  }

  const [own, ...reads] = await Promise.all([
    read(ENDPOINTS.ranked, {
      target,
      item_types: ['organic'],
      order_by: ['ranked_serp_element.serp_item.etv,desc'],
      limit: KEYWORD_GAP_LIMITS.ownKeywords,
    }),
    ...competitors.flatMap((domain) => [
      read(ENDPOINTS.intersection, {
        target1: domain,
        target2: target,
        intersections: false,
        item_types: ['organic'],
        filters: [['first_domain_serp_element.etv', '>', 0]],
        order_by: ['first_domain_serp_element.etv,desc'],
        limit: KEYWORD_GAP_LIMITS.gapKeywords,
      }),
      read(ENDPOINTS.intersection, {
        target1: domain,
        target2: target,
        intersections: true,
        item_types: ['organic'],
        filters: [
          ['first_domain_serp_element.rank_group', '<=', 10],
          'and',
          ['second_domain_serp_element.rank_group', '>', 10],
          'and',
          ['second_domain_serp_element.rank_group', '<=', 30],
        ],
        order_by: ['keyword_data.keyword_info.search_volume,desc'],
        limit: KEYWORD_GAP_LIMITS.closeKeywords,
      }),
    ]),
  ])

  const brands = [target, ...competitors]
    .map(brandWord)
    .filter((word) => word.length >= 3)
  const named = (keyword: string) => {
    const squashed = keyword.toLowerCase().replace(/\s+/gu, '')
    return brands.some((brand) => squashed.includes(brand))
  }

  const summaries: GapCompetitor[] = []
  const gap = new Map<string, GapKeyword>()
  const close = new Map<string, CloseKeyword>()
  competitors.forEach((domain, index) => {
    const gapResult = reads[index * 2]
    const closeResult = reads[index * 2 + 1]
    summaries.push({
      domain,
      gapTotal: gapResult ? nonNegativeInteger(gapResult.total_count) : null,
      closeTotal: closeResult
        ? nonNegativeInteger(closeResult.total_count)
        : null,
    })
    for (const item of itemsOf(gapResult)) {
      const keyword = keywordOf(item)
      const serp = item.first_domain_serp_element
      if (!keyword || named(keyword) || !isRecord(serp)) continue
      const url = safeRankingUrl(serp.url, domain)
      const visits = nonNegativeNumber(serp.etv)
      if (!url || visits === null) continue
      // Subdomains such as help., community. or a form builder's hosted
      // forms are often written by users, not pages the competitor chose.
      const { hostname, pathname } = new URL(url)
      if (hostname.replace(/^www\./u, '') !== domain) continue
      // A home page, or a language's home page such as /en/, wins searches
      // for the brand itself, which no other site can write a page for.
      if (/^\/([a-z]{2}(-[a-z]{2})?\/?)?$/iu.test(pathname)) continue
      const row: GapKeyword = {
        keyword,
        searchVolume: volumeOf(item),
        visits,
        position: nonNegativeInteger(serp.rank_group),
        domain,
        url,
        alsoRanking: [],
      }
      const seen = gap.get(keyword)
      if (!seen) {
        gap.set(keyword, row)
      } else if (
        visits > seen.visits ||
        (visits === seen.visits && domain < seen.domain)
      ) {
        gap.set(keyword, {
          ...row,
          alsoRanking: [...seen.alsoRanking, seen.domain].sort(),
        })
      } else {
        seen.alsoRanking = [...seen.alsoRanking, domain].sort()
      }
    }
    for (const item of itemsOf(closeResult)) {
      const keyword = keywordOf(item)
      const theirs = item.first_domain_serp_element
      const yours = item.second_domain_serp_element
      if (!keyword || named(keyword) || !isRecord(theirs) || !isRecord(yours)) {
        continue
      }
      const theirUrl = safeRankingUrl(theirs.url, domain)
      const theirPosition = nonNegativeInteger(theirs.rank_group)
      const yourPosition = nonNegativeInteger(yours.rank_group)
      if (!theirUrl || theirPosition === null || yourPosition === null) continue
      const seen = close.get(keyword)
      if (
        seen &&
        (seen.theirPosition < theirPosition ||
          (seen.theirPosition === theirPosition && seen.domain < domain))
      ) {
        continue
      }
      close.set(keyword, {
        keyword,
        searchVolume: volumeOf(item),
        domain,
        theirPosition,
        theirUrl,
        yourPosition,
        yourUrl: safeRankingUrl(yours.url, target),
      })
    }
  })
  if (competitors.length && summaries.every((row) => row.gapTotal === null)) {
    throw new Error('The keyword gap check could not be completed.')
  }

  // One page to write per competitor page that wins the searches, most
  // visits first; ties by URL, so the order never depends on the input's.
  const byUrl = new Map<string, GapGroup>()
  for (const row of gap.values()) {
    const group = byUrl.get(row.url) ?? {
      url: row.url,
      domain: row.domain,
      visits: 0,
      keywords: [],
      fits: null,
    }
    group.visits += row.visits
    group.keywords.push(row)
    byUrl.set(row.url, group)
  }
  const groups = [...byUrl.values()]
    .map((group) => ({
      ...group,
      visits: Number(group.visits.toFixed(2)),
      keywords: group.keywords.sort(
        (a, b) =>
          b.visits - a.visits ||
          (b.searchVolume ?? -1) - (a.searchVolume ?? -1) ||
          compare(a.keyword, b.keyword),
      ),
    }))
    .sort((a, b) => b.visits - a.visits || compare(a.url, b.url))

  const ownRows = itemsOf(own)
  const judged = groups.slice(0, KEYWORD_GAP_LIMITS.judgedGroups)
  const context = {
    domain: target,
    keywords: ownRows.map(keywordOf).filter((value) => value !== null),
    pages: [
      ...new Set(
        ownRows
          .map((item) =>
            isRecord(item.ranked_serp_element) &&
            isRecord(item.ranked_serp_element.serp_item)
              ? safeRankingUrl(item.ranked_serp_element.serp_item.url, target)
              : null,
          )
          .filter((value) => value !== null),
      ),
    ],
  }
  const batches: GapGroup[][] = []
  for (
    let start = 0;
    start < judged.length;
    start += KEYWORD_GAP_LIMITS.judgeBatch
  ) {
    batches.push(judged.slice(start, start + KEYWORD_GAP_LIMITS.judgeBatch))
  }
  const verdicts = await Promise.all(
    batches.map((batch) =>
      judgeGapPages(
        context,
        batch.map((group) => ({
          url: group.url,
          topKeywords: group.keywords.slice(0, 3),
        })),
        env,
      ),
    ),
  )
  batches.forEach((batch, index) => {
    const fits = verdicts[index]
    if (!fits) return
    batch.forEach((group, row) => {
      group.fits = fits[row] ?? false
    })
  })
  const fitChecked = verdicts.some((fits) => fits !== null)

  return {
    schema: 1,
    target,
    locationCode: input.locationCode,
    languageCode: input.languageCode,
    competitorsFrom,
    competitors: summaries,
    groups,
    close: [...close.values()].sort(
      (a, b) =>
        (b.searchVolume ?? -1) - (a.searchVolume ?? -1) ||
        a.yourPosition - b.yourPosition ||
        compare(a.keyword, b.keyword),
    ),
    fitChecked,
    providerCostUsd: Number(
      costs.reduce((sum, cost) => sum + cost, 0).toFixed(6),
    ),
    checkedAt,
  }
}

function itemsOf(result: Record<string, unknown> | null) {
  return result && Array.isArray(result.items)
    ? result.items.filter(isRecord)
    : []
}

function keywordOf(item: Record<string, unknown>): string | null {
  const keyword = isRecord(item.keyword_data)
    ? item.keyword_data.keyword
    : undefined
  if (
    typeof keyword !== 'string' ||
    !keyword.trim() ||
    keyword.length > 500 ||
    hasControlCharacters(keyword)
  ) {
    return null
  }
  return keyword.trim()
}

function volumeOf(item: Record<string, unknown>): number | null {
  const info =
    isRecord(item.keyword_data) && isRecord(item.keyword_data.keyword_info)
      ? item.keyword_data.keyword_info
      : undefined
  return nonNegativeInteger(info?.search_volume)
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}
