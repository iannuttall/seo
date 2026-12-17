// The paid half of the spam score checker, behind Turnstile: four
// DataForSEO calls about the links pointing at a domain and how Google
// treats it, about 9 cents a run. A backlink summary (with DataForSEO's own
// spam score as a second opinion), the top 20 anchors, the search traffic
// overview and one Google search for spam pages on the site. RDAP and the
// home page title are free. Each check carries its points, like the site
// checks in spam-site.ts.

import { spamTopicsIn } from '@seo/core/spam-page'
import { lookUpDomainAge } from './domain-age.ts'
import { tracePage } from './page-signals.ts'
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
import type { SitemapFetcher } from './sitemap.ts'
import type { SpamCheck } from './spam-site.ts'

const API = 'https://api.dataforseo.com/v3'

export type SpamLinksInput = { target: string; login: string; password: string }

export type SpamLinksResult = {
  schema: 1
  site: string
  // Whether DataForSEO had link data. Without it the result can't say low
  // risk.
  linkData: 'complete' | 'none' | 'unavailable'
  checks: SpamCheck[]
  checkedAt: string
  providerCostUsd: number
}

// Link text from link sellers' spam, which they point at sites they don't
// own, so it says nothing about what the owner did.
const LINK_SELLER =
  /\b(?:pbn|backlinks?|dofollow|do-follow|link building|da \d+|dr \d+|domain (?:authority|rating))\b/i

// Anchors that say nothing about the target's topic.
const GENERIC =
  /^(?:click here|here|this|link|website|site|homepage|home page|read more|more|learn more|source|visit|view|official site|this site|this website|go|\s*)$/i

export function spamQuery(domain: string): string {
  return `site:${domain} viagra | cialis | casino | porn | "payday loan" | togel`
}

async function call(
  path: string,
  task: Record<string, unknown>,
  input: SpamLinksInput,
  dependencies: ProviderAdapterDependencies,
): Promise<{ result: Record<string, unknown>; cost: number }> {
  const payload = await fetchProviderJson(
    `${API}/${path}`,
    {
      method: 'POST',
      headers: {
        authorization: basicAuthorization(input.login, input.password),
        accept: 'application/json',
        'content-type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify([task]),
    },
    { timeoutMs: 15_000, responseByteLimit: 1_048_576, ...dependencies },
  )
  // DataForSEO answers a search with no results as a task error (40102),
  // which for the spam pages search is the clean result.
  const first =
    isRecord(payload) && Array.isArray(payload.tasks) ? payload.tasks[0] : null
  if (isRecord(first) && first.status_code === 40_102)
    return {
      result: { items: [] },
      cost: typeof first.cost === 'number' ? first.cost : 0,
    }
  const { result, costUsd } = dataForSeoTask(payload)
  return { result, cost: costUsd ?? 0 }
}

function items(
  result: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  return Array.isArray(result?.items) ? result.items.filter(isRecord) : []
}

const unknown = (id: string, title: string): SpamCheck => ({
  id,
  level: 'unknown',
  title,
  detail: 'DataForSEO didn’t answer this part, so we couldn’t check it.',
  points: 0,
})

export function indexCheck(
  domain: string,
  serp: Record<string, unknown> | undefined,
  homeTopics: string[],
): SpamCheck {
  const id = 'index-spam'
  if (!serp) return unknown(id, 'Couldn’t search Google for spam pages')
  const results = items(serp)
    .filter((item) => item.type === 'organic')
    .map((item) => ({
      title: String(item.title ?? ''),
      url: String(item.breadcrumb ?? item.url ?? ''),
    }))
  // Google sometimes answers automated searches with unrelated sites, so
  // only results whose address is on the site count.
  const spam = results.filter(
    ({ title, url }) =>
      url.toLowerCase().includes(domain) &&
      spamTopicsIn(`${title} ${url.replace(/[›/_-]+/g, ' ')}`).filter(
        (topic) => !homeTopics.includes(topic),
      ).length > 0,
  )
  if (!spam.length)
    return {
      id,
      level: 'pass',
      title: 'No spam pages in Google',
      detail: `We searched Google for pages on ${domain} about pills, casinos, loans or adult sites and found none about topics your home page doesn’t cover.`,
      points: 0,
    }
  const first = spam[0] as { title: string; url: string }
  return spam.length >= 2
    ? {
        id,
        level: 'fail',
        title: `Google shows ${spam.length} spam pages on your site`,
        detail: `Such as “${first.title}” (${first.url}). Pages like these on a site that isn’t about them are the clearest sign of a hack or of spam posted by users.`,
        points: 30,
      }
    : {
        id,
        level: 'warn',
        title: 'Google shows a page about a spam topic',
        detail: `“${first.title}” (${first.url}). It may be a fair mention, so open it and check.`,
        points: 10,
      }
}

export function linkChecks(
  domain: string,
  summary: Record<string, unknown> | undefined,
  anchors: Record<string, unknown> | undefined,
  rank: Record<string, unknown> | undefined,
  registeredAt: string | null,
  now: Date,
): SpamCheck[] {
  if (!summary)
    return [
      unknown('links-no-traffic', 'Couldn’t compare links with search traffic'),
      unknown('link-network', 'Couldn’t check where links come from'),
      unknown('money-anchors', 'Couldn’t check link text'),
      unknown('expired-domain', 'Couldn’t check the domain’s history'),
    ]
  const sites = nonNegativeInteger(summary.referring_main_domains) ?? 0
  const subnets = nonNegativeInteger(summary.referring_subnets) ?? 0
  const checks: SpamCheck[] = []

  const keywords = rank
    ? items(rank).reduce((sum, item) => {
        const metrics = isRecord(item.metrics) ? item.metrics : {}
        const organic = isRecord(metrics.organic) ? metrics.organic : {}
        return sum + (nonNegativeInteger(organic.count) ?? 0)
      }, 0)
    : null
  checks.push(
    keywords === null
      ? unknown(
          'links-no-traffic',
          'Couldn’t compare links with search traffic',
        )
      : sites >= 50 && keywords < 10
        ? {
            id: 'links-no-traffic',
            level: 'fail',
            title: `${sites.toLocaleString('en')} sites link here, but it ranks for ${keywords} keywords`,
            detail:
              'Plenty of links and almost no Google traffic is the usual shape of a site built to pass links on, or of links Google ignores.',
            points: 15,
          }
        : sites >= 20 && keywords < 3
          ? {
              id: 'links-no-traffic',
              level: 'warn',
              title: `${sites} sites link here, but it ranks for ${keywords} keywords`,
              detail:
                'Check whether the site is new or whether its links come from places Google doesn’t count.',
              points: 6,
            }
          : {
              id: 'links-no-traffic',
              level: 'pass',
              title: 'Search traffic matches its links',
              detail: `${sites.toLocaleString('en')} sites link here and DataForSEO sees it ranking for ${keywords.toLocaleString('en')} keywords across Google’s markets.`,
              points: 0,
            },
  )

  // Big sites run out of networks to be linked from, so the share only
  // means something for a few thousand linking sites at most.
  const ratio = sites ? subnets / sites : 1
  checks.push(
    sites < 30 || sites > 2_000
      ? {
          id: 'link-network',
          level: 'info',
          title:
            sites < 30
              ? 'Too few linking sites to judge a network'
              : 'Too many linking sites to judge a network',
          detail:
            sites < 30
              ? `${sites} sites link here. We look for a network once at least 30 do.`
              : `${sites.toLocaleString('en')} sites link here from ${subnets.toLocaleString('en')} IP ranges. Past 2,000 linking sites, shared hosting makes this share meaningless.`,
          points: 0,
        }
      : ratio < 0.3
        ? {
            id: 'link-network',
            level: 'fail',
            title: `${sites.toLocaleString('en')} linking sites on ${subnets.toLocaleString('en')} networks`,
            detail:
              'Many linking sites hosted on few IP ranges suggests one owner runs them, as in a private blog network.',
            points: 15,
          }
        : ratio < 0.5
          ? {
              id: 'link-network',
              level: 'warn',
              title: `${sites.toLocaleString('en')} linking sites on ${subnets.toLocaleString('en')} networks`,
              detail:
                'More sites share a network than usual. Shared hosting explains some of it, so look at the linking sites.',
              points: 6,
            }
          : {
              id: 'link-network',
              level: 'pass',
              title: 'Links come from many networks',
              detail: `${sites.toLocaleString('en')} linking sites on ${subnets.toLocaleString('en')} IP ranges.`,
              points: 0,
            },
  )

  const brand = (domain.split('.')[0] ?? domain).replace(/-/g, '')
  const rows = anchors
    ? items(anchors).map((item) => ({
        text: String(item.anchor ?? '').trim(),
        sites:
          nonNegativeInteger(
            item.referring_main_domains ?? item.referring_domains,
          ) ?? 0,
      }))
    : null
  if (rows === null)
    checks.push(unknown('money-anchors', 'Couldn’t check link text'))
  else {
    const isBrand = (text: string) => {
      const plain = text.toLowerCase().replace(/[\s.-]/g, '')
      return (
        plain.includes(brand) ||
        /^(?:https?:|www\.)/i.test(text) ||
        /\.[a-z]{2,}(?:\/|$)/i.test(text) ||
        GENERIC.test(text)
      )
    }
    const junk = rows.filter(
      (row) => spamTopicsIn(row.text).length || LINK_SELLER.test(row.text),
    )
    // A keyword anchor is a short phrase. Whole sentences are titles or
    // ads, not anchors someone chose to rank for.
    const money = rows
      .filter(
        (row) =>
          !isBrand(row.text) &&
          !junk.includes(row) &&
          row.text.split(/\s+/).length <= 6,
      )
      .sort((a, b) => b.sites - a.sites || a.text.localeCompare(b.text))[0]
    const share = money && sites ? money.sites / sites : 0
    checks.push(
      money && share >= 0.2 && sites >= 10
        ? {
            id: 'money-anchors',
            level: 'fail',
            title: `“${money.text}” is the link text on ${Math.round(share * 100)}% of linking sites`,
            detail:
              'Natural links mostly use the brand or the address. One keyword on this many sites looks placed on purpose, which Google names as link spam.',
            points: 12,
          }
        : money && share >= 0.1 && sites >= 10
          ? {
              id: 'money-anchors',
              level: 'warn',
              title: `“${money.text}” is the link text on ${Math.round(share * 100)}% of linking sites`,
              detail:
                'Higher than usual for one keyword. Check whether those links were bought or swapped.',
              points: 5,
            }
          : {
              id: 'money-anchors',
              level: 'pass',
              title: 'Link text looks natural',
              detail:
                'Most links use the brand, the address or plain words, with no keyword taking a large share.',
              points: 0,
            },
    )
    if (junk.length)
      checks.push({
        id: 'junk-anchors',
        level: 'info',
        title: `${junk.length} spammy link ${junk.length === 1 ? 'text' : 'texts'} pointed at the site`,
        detail: `Such as “${junk[0]?.text.slice(0, 120)}”. Someone else almost always builds these, and Google says it ignores most of them, so they add no points.`,
        points: 0,
      })
  }

  const firstSeen = Date.parse(String(summary.first_seen ?? ''))
  const registered = registeredAt ? Date.parse(registeredAt) : NaN
  const years = (ms: number) => ms / (365.25 * 86_400_000)
  checks.push(
    Number.isFinite(firstSeen) &&
      Number.isFinite(registered) &&
      years(now.getTime() - registered) < 2 &&
      years(registered - firstSeen) >= 1
      ? {
          id: 'expired-domain',
          level: 'warn',
          title: 'Registered again after years of links',
          detail: `The domain was last registered on ${registeredAt?.slice(0, 10)}, but links to it go back to ${String(summary.first_seen).slice(0, 10)}. A dropped domain bought for its old links and put to a new use is expired domain abuse.`,
          points: 10,
        }
      : {
          id: 'expired-domain',
          level: Number.isFinite(registered) ? 'pass' : 'unknown',
          title: Number.isFinite(registered)
            ? 'No sign of a re-registered domain'
            : 'Couldn’t read when the domain was registered',
          detail: Number.isFinite(registered)
            ? `Registered on ${registeredAt?.slice(0, 10)}${Number.isFinite(firstSeen) ? `, with links since ${String(summary.first_seen).slice(0, 10)}` : ''}.`
            : 'The registry didn’t give a registration date.',
          points: 0,
        },
  )

  const info = isRecord(summary.info) ? summary.info : {}
  const theirs = nonNegativeInteger(info.target_spam_score)
  const linking = nonNegativeInteger(summary.backlinks_spam_score)
  checks.push({
    id: 'dataforseo-score',
    level: 'info',
    title:
      theirs === null
        ? 'DataForSEO has no spam score for the site'
        : `DataForSEO’s own spam score is ${theirs}`,
    detail: `A second opinion from DataForSEO’s crawl, which doesn’t change our score.${linking === null ? '' : ` The pages linking here average ${linking}.`}`,
    points: 0,
  })
  return checks
}

export async function checkSpamLinks(
  input: SpamLinksInput,
  dependencies: ProviderAdapterDependencies = {},
  fetcher: SitemapFetcher = fetch,
): Promise<SpamLinksResult> {
  const domain = normalizeProviderDomain(input.target)
  const now = dependencies.now?.() ?? new Date()
  const [summary, anchors, rank, serp, age, home] = await Promise.allSettled([
    call(
      'backlinks/summary/live',
      { target: domain, include_subdomains: true },
      input,
      dependencies,
    ),
    call(
      'backlinks/anchors/live',
      { target: domain, limit: 20, order_by: ['referring_main_domains,desc'] },
      input,
      dependencies,
    ),
    call(
      'dataforseo_labs/google/domain_rank_overview/live',
      { target: domain },
      input,
      dependencies,
    ),
    call(
      'serp/google/organic/live/advanced',
      {
        keyword: spamQuery(domain),
        location_code: 2840,
        language_code: 'en',
        depth: 10,
      },
      input,
      dependencies,
    ),
    lookUpDomainAge(domain, fetcher, now),
    tracePage(new URL(`https://${domain}/`), fetcher, {
      readBody: true,
      maxBytes: 1_000_000,
    }),
  ])
  const value = <T>(settled: PromiseSettledResult<T>) =>
    settled.status === 'fulfilled' ? settled.value : undefined
  // Without the summary there is nothing to judge the links on, so the run
  // fails and the page says the link checks couldn't run.
  if (summary.status === 'rejected') throw summary.reason
  const homeHtml = value(home)?.html ?? ''
  const homeTopics = spamTopicsIn(homeHtml.replace(/<[^>]+>/g, ' '))
  const summaryResult = value(summary)?.result
  const backlinks = nonNegativeInteger(summaryResult?.backlinks)
  const linkData: SpamLinksResult['linkData'] = !summaryResult
    ? 'unavailable'
    : backlinks
      ? 'complete'
      : 'none'
  const registeredAt = value(age)?.registeredAt ?? null
  const checks: SpamCheck[] = [
    indexCheck(domain, value(serp)?.result, homeTopics),
    ...(linkData === 'none'
      ? [
          {
            id: 'links-no-traffic',
            level: 'info' as const,
            title: 'DataForSEO has no links to this site',
            detail:
              'A new or small site often has none in its index yet, so there are no link patterns to judge.',
            points: 0,
          },
        ]
      : linkChecks(
          domain,
          summaryResult,
          value(anchors)?.result,
          value(rank)?.result,
          registeredAt,
          now,
        )),
  ]
  const providerCostUsd = [summary, anchors, rank, serp].reduce(
    (sum, settled) =>
      sum + (settled.status === 'fulfilled' ? settled.value.cost : 0),
    0,
  )
  return {
    schema: 1,
    site: domain,
    linkData,
    checks,
    checkedAt: providerCheckedAt(dependencies),
    providerCostUsd: Math.round(providerCostUsd * 10_000) / 10_000,
  }
}
