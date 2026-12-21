import { realCompetitors } from '@seo/core/commands'
import { checkAhrefsDomainRating } from './ahrefs-domain-rating.ts'
import {
  type DataForSeoBacklinkMonth,
  normalizeHistory,
} from './dataforseo-backlinks.ts'
import {
  basicAuthorization,
  dataForSeoTask,
  fetchProviderJson,
  isRecord,
  nonNegativeInteger,
  normalizeProviderDomain,
  type ProviderAdapterDependencies,
  providerCheckedAt,
} from './provider-adapter.ts'

// The Domain Rating checker: the site's Domain Rating beside up to three
// competitors', each with the domains that link to it, and twelve months of
// the site's linking domains. DR is Ahrefs' free endpoint; the links are
// DataForSEO's. The Domain Rating License allows DR beside other data, with
// the attribution next to it, so DR never comes back on its own.

export const DOMAIN_RATING_LIMITS = {
  competitors: 3,
  // Competitor rows read to pick from after the site and platforms go.
  suggestions: 20,
  historyMonths: 12,
} as const

const ENDPOINTS = {
  competitors:
    'https://api.dataforseo.com/v3/dataforseo_labs/google/competitors_domain/live',
  referring:
    'https://api.dataforseo.com/v3/backlinks/bulk_referring_domains/live',
  history: 'https://api.dataforseo.com/v3/backlinks/history/live',
} as const

export type DomainRatingInput = {
  target: string
  // Domains the person typed; none means the check suggests them.
  competitors: string[]
  login: string
  password: string
  // ss:tool:<tool>, the tag on every DataForSEO task (core's dataforseo-api.ts).
  tag: string
  ahrefsKey: string
}

export type DomainRatingRow = {
  domain: string
  own: boolean
  domainRating: number | null
  referringDomains: number | null
}

export type DomainRatingResult = {
  schema: 1
  target: string
  rows: DomainRatingRow[]
  // Where the competitors came from: typed, suggested from the sites that
  // share the most Google searches (US), or none found.
  competitorsFrom: 'typed' | 'suggested' | 'none'
  history: DataForSeoBacklinkMonth[]
  providerCostUsd: number
  checkedAt: string
  attribution: {
    label: 'Domain Rating by Ahrefs'
    url: 'https://ahrefs.com/'
  }
}

// The three sites that share the most Google searches with the target in
// one market, without generic platforms. None when DataForSEO fails.
export async function suggestCompetitors(
  post: (url: string, task: Record<string, unknown>) => Promise<unknown>,
  taskOf: (value: unknown) => Record<string, unknown>,
  target: string,
  locationCode: number,
  languageCode: string,
): Promise<string[]> {
  try {
    const result = taskOf(
      await post(ENDPOINTS.competitors, {
        target,
        location_code: locationCode,
        language_code: languageCode,
        limit: DOMAIN_RATING_LIMITS.suggestions,
      }),
    )
    const items = Array.isArray(result.items)
      ? result.items.filter(isRecord)
      : []
    const rows = items
      .map((item) => ({
        domain: typeof item.domain === 'string' ? item.domain : '',
        shared: nonNegativeInteger(item.intersections) ?? 0,
      }))
      .filter((row) => row.domain)
      .sort((a, b) => b.shared - a.shared || a.domain.localeCompare(b.domain))
    return realCompetitors(rows, target)
      .rows.map((row) => String(row.domain))
      .slice(0, DOMAIN_RATING_LIMITS.competitors)
  } catch {
    return []
  }
}

export async function checkDomainRating(
  input: DomainRatingInput,
  dependencies: ProviderAdapterDependencies = {},
): Promise<DomainRatingResult> {
  const target = normalizeProviderDomain(input.target)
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

  const typed = [
    ...new Set(
      input.competitors.map((domain) => normalizeProviderDomain(domain)),
    ),
  ]
    .filter((domain) => domain !== target)
    .slice(0, DOMAIN_RATING_LIMITS.competitors)
  let competitors = typed
  let competitorsFrom: DomainRatingResult['competitorsFrom'] = 'typed'
  if (!typed.length) {
    competitors = await suggestCompetitors(post, taskOf, target, 2840, 'en')
    competitorsFrom = competitors.length ? 'suggested' : 'none'
  }

  const domains = [target, ...competitors]
  const now = new Date(checkedAt)
  const historyFrom = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - DOMAIN_RATING_LIMITS.historyMonths,
      1,
    ),
  )
    .toISOString()
    .slice(0, 10)
  const [ratings, referring, history] = await Promise.all([
    Promise.all(
      domains.map((domain) =>
        checkAhrefsDomainRating(
          { target: domain, apiKey: input.ahrefsKey },
          dependencies,
        )
          .then((result) => result.domainRating)
          .catch(() => null),
      ),
    ),
    post(ENDPOINTS.referring, { targets: domains })
      .then((value) => {
        const items = taskOf(value).items
        const counts = new Map<string, number | null>()
        for (const item of Array.isArray(items) ? items.filter(isRecord) : []) {
          if (typeof item.target === 'string') {
            counts.set(item.target, nonNegativeInteger(item.referring_domains))
          }
        }
        return counts
      })
      .catch(() => new Map<string, number | null>()),
    post(ENDPOINTS.history, {
      target,
      date_from: historyFrom,
      rank_scale: 'one_hundred',
    })
      .then((value) => normalizeHistory(taskOf(value).items))
      .catch(() => []),
  ])

  // Highest Domain Rating first; a missing rating last; ties by linking
  // domains, then name, so the order never depends on the input's.
  const rows = domains
    .map((domain, index) => ({
      domain,
      own: domain === target,
      domainRating: ratings[index] ?? null,
      referringDomains: referring.get(domain) ?? null,
    }))
    .sort(
      (a, b) =>
        (b.domainRating ?? -1) - (a.domainRating ?? -1) ||
        (b.referringDomains ?? -1) - (a.referringDomains ?? -1) ||
        a.domain.localeCompare(b.domain),
    )
  if (rows.every((row) => row.domainRating === null)) {
    throw new Error('No Domain Rating came back.')
  }

  return {
    schema: 1,
    target,
    rows,
    competitorsFrom,
    history,
    providerCostUsd: Number(
      costs.reduce((sum, cost) => sum + cost, 0).toFixed(6),
    ),
    checkedAt,
    attribution: {
      label: 'Domain Rating by Ahrefs',
      url: 'https://ahrefs.com/',
    },
  }
}
