import { z } from 'zod'
import type { ResearchRows } from './research-providers.js'
import type { CommandResult } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage } from './usage.js'

// Rows from one DataForSEO live SERP, for serp and the index check.

type Row = Record<string, string | number | boolean | null>

// An AI Overview on a results page and the pages it links as sources.
// Google's goto links leave a reference's page unknown (url null).
export type AiOverview = {
  keyword: string
  // The overview's own words as Markdown, null when Google showed the block
  // without text DataForSEO could read.
  text: string | null
  references: {
    domain: string | null
    url: string | null
    title: string | null
  }[]
}

// The People Also Ask questions on a results page, in page order. Google
// now answers most of them with its own AI text (aiAnswer true, no page);
// when a page answers one, its url, domain and title are kept, url null
// behind a Google redirect link.
export type PeopleAlsoAsk = {
  keyword: string
  questions: {
    question: string
    aiAnswer: boolean
    url: string | null
    domain: string | null
    title: string | null
  }[]
}

// The searches Google lists under "People also search for" on a results
// page, in page order without repeats. Google's help calls them related
// searches. DataForSEO names the box related_searches on desktop and
// people_also_search on mobile, where a name search can also show a list
// of other names; both are kept.
export type RelatedSearches = {
  keyword: string
  searches: string[]
}

// The map pack on a results page: the businesses Google lists beside its
// map for a local search, in page order, with their Google rating. Each
// business is one local_pack item. cid is Google's own business ID, which
// Google Maps and Business Profile results carry too.
export type LocalPack = {
  keyword: string
  places: {
    position: number | null
    title: string | null
    domain: string | null
    url: string | null
    phone: string | null
    rating: number | null
    reviews: number | null
    paid: boolean
    cid: string | null
  }[]
}

// The hosted MCP sends only text, so a serp in full detail also prints
// the blocks its notes point to, after the rows.
export function serpBlocksText(
  action: string,
  provider: string,
  detail: string,
  result: {
    aiOverviews?: AiOverview[]
    peopleAlsoAsk?: PeopleAlsoAsk[]
    relatedSearches?: RelatedSearches[]
    localPacks?: LocalPack[]
  },
): string {
  if (detail !== 'full' || action !== 'serp' || provider !== 'dataforseo') {
    return ''
  }
  return `\n\n${JSON.stringify({
    aiOverviews: result.aiOverviews ?? [],
    peopleAlsoAsk: result.peopleAlsoAsk ?? [],
    relatedSearches: result.relatedSearches ?? [],
    localPacks: result.localPacks ?? [],
  })}`
}

// The AI Overview block's Markdown, or its parts' Markdown joined.
function overviewText(block: Record<string, unknown>): string | null {
  const parts = Array.isArray(block.items)
    ? (block.items as Record<string, unknown>[])
    : []
  const markdown =
    typeof block.markdown === 'string' && block.markdown.trim()
      ? block.markdown
      : parts
          .map((part) =>
            typeof part.markdown === 'string' ? part.markdown : '',
          )
          .filter(Boolean)
          .join('\n\n')
  return markdown.trim() ? markdown.trim().slice(0, 8_000) : null
}

// Google's redirect links, which DataForSEO often leaves unresolved.
export const GOTO = /^https?:\/\/(www\.)?google\.[a-z.]+\/goto\b/

// Sent with every Google organic SERP task. Since late September 2026
// Google answers many automated searches with a normal-looking page whose
// organic results are mostly unrelated sites. With this, DataForSEO also
// reads Google's Web tab and replaces the organic results when the two
// differ, marking each replaced item from_web. It costs one more SERP page
// per task; AI Overviews and People Also Ask stay as Google sent them.
export const CHECKED_SERP = { resolve_poisoned_results: true } as const

// A video result's breadcrumb is its views and age, with no site, but
// Google names the platform first in website_name, as in "YouTube · Channel".
const PLATFORMS: Record<string, string> = {
  youtube: 'youtube.com',
  tiktok: 'tiktok.com',
  facebook: 'facebook.com',
  instagram: 'instagram.com',
}
function platformDomain(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const platform = name.split('·')[0]?.trim().toLowerCase() ?? ''
  return PLATFORMS[platform] ?? null
}

// serp's option to follow those links, sent as resolve_goto_urls.
export const RESOLVE_INPUT = {
  resolve: z
    .boolean()
    .optional()
    .describe(
      "serp only, DataForSEO: follow Google's redirect links so every row has its exact ranking URL instead of a shortened breadcrumb. A little cheaper, but the searches take one to two minutes on DataForSEO's queue: a call returns within a minute, and when they are not back yet it says so; call again with the same input to read them at no cost.",
    ),
}

// Whether DataForSEO replaced any organic result with Google's Web tab.
export const fromWeb = (items: Record<string, unknown>[]) =>
  items.some(
    (item) =>
      item.type === 'organic' &&
      Array.isArray(item.checks) &&
      item.checks.includes('from_web'),
  )

const bare = (host: string) => host.toLowerCase().replace(/^www\./, '')

// A page as host and path, without scheme, www, query or trailing slash,
// so a real URL and a breadcrumb for the same page give the same key. A
// YouTube video keeps its id, which lives in the query and is case
// sensitive, so two videos are never the same page.
export function pageKey(url: string): string {
  try {
    const parsed = new URL(url)
    const host = bare(parsed.hostname).replace(/^m\./, '')
    const video =
      host === 'youtu.be'
        ? parsed.pathname.slice(1).split('/')[0]
        : host === 'youtube.com' && parsed.pathname === '/watch'
          ? parsed.searchParams.get('v')
          : null
    if (video) return `youtube.com/watch?v=${video}`
    return `${bare(parsed.hostname)}${parsed.pathname.replace(/\/+$/, '')}`.toLowerCase()
  } catch {
    return ''
  }
}

// Google's breadcrumb, such as "example.com › docs › flags", as a page key.
// A shortened one (with "...") names no page.
export function hintKey(hint: string): string | null {
  const parts = hint.split('›').map((part) => part.trim())
  if (!parts[0] || parts.some((part) => /^\.\.\.$|…/.test(part))) return null
  return `${bare(parts[0])}${parts.length > 1 ? `/${parts.slice(1).join('/')}` : ''}`.toLowerCase()
}

// The page key serp_overlap compares: the real URL, or else the breadcrumb.
// A breadcrumb of the bare site could be any page on it, so it has none.
export function overlapKey(row: { url?: unknown; url_hint?: unknown }): {
  key: string
  breadcrumb: boolean
} {
  if (typeof row.url === 'string' && row.url) {
    return { key: pageKey(row.url), breadcrumb: false }
  }
  const hint = typeof row.url_hint === 'string' ? hintKey(row.url_hint) : null
  return { key: hint?.includes('/') ? hint : '', breadcrumb: true }
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null

// The links on a results page, and its AI Overview's sources. position
// counts organic links only (DataForSEO's rank_group); rank_absolute counts
// every block on the page, AI Overviews and People Also Ask included. A
// featured snippet is a link too, so it is kept with its type and no
// organic position.
export function dataForSeoSerp(
  keyword: string,
  items: Record<string, unknown>[],
): {
  rows: Row[]
  overview: AiOverview | null
  questions: PeopleAlsoAsk | null
  related: RelatedSearches | null
  localPack: LocalPack | null
} {
  const asked = new Map<string, PeopleAlsoAsk['questions'][number]>()
  for (const block of items) {
    if (block.type !== 'people_also_ask') continue
    for (const element of (block.items as Record<string, unknown>[]) ?? []) {
      const question = text(element.title)
      if (!question || asked.has(question.toLowerCase())) continue
      const answer = (
        element.expanded_element as Record<string, unknown>[] | undefined
      )?.[0]
      const page = answer?.type === 'people_also_ask_expanded_element'
      const url = page ? String(answer?.url ?? '') : ''
      const goto = GOTO.test(url)
      asked.set(question.toLowerCase(), {
        question,
        aiAnswer:
          answer?.type === 'people_also_ask_ai_overview_expanded_element',
        url: page && url && !goto ? url : null,
        domain: page
          ? goto
            ? null
            : (text(answer?.domain) ?? (hostOf(url) || null))
          : null,
        title: page ? text(answer?.title) : null,
      })
    }
  }
  const questions = asked.size
    ? { keyword, questions: [...asked.values()].slice(0, 20) }
    : null
  const searches = new Map<string, string>()
  for (const block of items) {
    if (
      block.type !== 'related_searches' &&
      block.type !== 'people_also_search'
    )
      continue
    for (const element of (block.items as unknown[]) ?? []) {
      const search = text(element)?.trim()
      if (search && !searches.has(search.toLowerCase()))
        searches.set(search.toLowerCase(), search)
    }
  }
  const related = searches.size
    ? { keyword, searches: [...searches.values()].slice(0, 20) }
    : null
  const found = items.find((item) => item.type === 'ai_overview')
  const overview = found
    ? {
        keyword,
        text: overviewText(found),
        references: (
          (found.references as Record<string, unknown>[] | undefined) ?? []
        )
          .slice(0, 20)
          .map((ref) => {
            const url = String(ref.url ?? '')
            const goto = GOTO.test(url)
            return {
              domain: goto ? null : (text(ref.domain) ?? (hostOf(url) || null)),
              url: goto || !url ? null : url,
              title: text(ref.title),
            }
          }),
      }
    : null
  const rows = items
    .filter(
      (item) => item.type === 'organic' || item.type === 'featured_snippet',
    )
    .map((item) => {
      const row: Row = {
        keyword,
        position: item.type === 'organic' ? Number(item.rank_group) : null,
        rank_absolute: Number(item.rank_absolute),
        type: String(item.type),
        url: text(item.url),
        domain: text(item.domain),
        title: text(item.title),
      }
      // DataForSEO leaves most of Google's goto redirects unresolved, and
      // they resolve only in a browser. The page is then unknown, but
      // Google's breadcrumb still shows the site and the start of the path.
      if (GOTO.test(String(row.url))) {
        const crumb = String(item.breadcrumb ?? '')
        const site = /^https?:\/\/([^/\s›]+)/.exec(crumb)
        row.url = null
        row.domain = site?.[1] ?? platformDomain(item.website_name)
        row.url_hint = site ? crumb.replace(/^https?:\/\//, '') : null
      }
      return row
    })
  const places = items
    .filter((item) => item.type === 'local_pack')
    .slice(0, 20)
    .map((item) => {
      const rating = item.rating as Record<string, unknown> | null | undefined
      const number = (value: unknown) =>
        typeof value === 'number' && Number.isFinite(value) ? value : null
      return {
        position: number(item.rank_group),
        title: text(item.title),
        domain: text(item.domain),
        url: text(item.url),
        phone: text(item.phone),
        rating: number(rating?.value),
        reviews: number(rating?.votes_count),
        paid: item.is_paid === true,
        cid: text(item.cid),
      }
    })
  const localPack = places.length ? { keyword, places } : null
  return { rows, overview, questions, related, localPack }
}

// Results whose page is unknown because the provider returned a Google
// redirect link instead of the page.
export function unresolvedNote(count: number, total: number): string {
  return `${count} of ${total} results have no exact page: DataForSEO returned Google redirect links for them. Their domain and url_hint come from Google's breadcrumb, which is shortened. For exact pages, ask again with resolve true (a little cheaper; the results take one to two minutes, so call again to read them) or use provider ahrefs.`
}

// Keywords whose organic results DataForSEO took from Google's Web tab.
// Its check swaps in the Web tab on most searches, relevant results
// included, so the note doesn't claim Google showed unrelated sites.
export function fromWebNote(keywords: string[]): string {
  return `Organic results for ${keywords.join(', ')} come from Google's Web tab (from_web): DataForSEO checks every search against it and uses it when the two differ, which guards against Google answering automated searches with unrelated sites. It happens on most searches, so it doesn't mean this one was affected. The Web tab is Google's own list of web results for the same search; positions can differ slightly from the main results page. The AI Overview and People Also Ask are as Google sent them.`
}

// Which keywords showed an AI Overview and the sites it cites first.
export function peopleAlsoAskNote(
  asked: PeopleAlsoAsk[],
  keywords: number,
): string {
  const each = asked.map(
    (block) =>
      `${block.keyword}: ${block.questions.map((item) => item.question).join(' | ')}`,
  )
  return `People Also Ask shown for ${asked.length} of ${keywords} keyword${keywords === 1 ? '' : 's'}. ${each.join('; ')}. Google answers most of these with its own AI text, not a page; the answering page, when there is one, is in the JSON as peopleAlsoAsk.`
}

// The notes for the People Also Ask and People also search for boxes the
// results pages showed.
export function searchBoxNotes(
  result: {
    peopleAlsoAsk?: PeopleAlsoAsk[]
    relatedSearches?: RelatedSearches[]
  },
  keywords: number,
): string[] {
  return [
    ...(result.peopleAlsoAsk?.length
      ? [peopleAlsoAskNote(result.peopleAlsoAsk, keywords)]
      : []),
    ...(result.relatedSearches?.length
      ? [relatedSearchesNote(result.relatedSearches, keywords)]
      : []),
  ]
}

// The searches Google lists under "People also search for".
function relatedSearchesNote(
  related: RelatedSearches[],
  keywords: number,
): string {
  const each = related.map(
    (block) => `${block.keyword}: ${block.searches.join(' | ')}`,
  )
  return `People also search for (Google's related searches) shown for ${related.length} of ${keywords} keyword${keywords === 1 ? '' : 's'}. ${each.join('; ')}. Google changes this list between searches, so one look is a sample.`
}

// The businesses in each keyword's local pack, by position.
export function localPackNote(packs: LocalPack[], keywords: number): string {
  const each = packs.map(
    (pack) =>
      `${pack.keyword}: ${pack.places
        .map(
          (place) =>
            `${place.title ?? place.domain ?? 'unnamed'}${place.rating !== null ? ` (${place.rating} from ${place.reviews ?? 0} reviews)` : ''}${place.paid ? ' (ad)' : ''}`,
        )
        .join(', ')}`,
  )
  return `Local pack (the map results) shown for ${packs.length} of ${keywords} keyword${keywords === 1 ? '' : 's'}. ${each.join('; ')}. Each business's website, phone and Google business ID (cid) are in the JSON as localPacks.`
}

export function aiOverviewNote(
  overviews: AiOverview[],
  keywords: number,
): string {
  const each = overviews.map((overview) => {
    const sites = [
      ...new Set(
        overview.references
          .map((ref) => ref.domain)
          .filter((domain): domain is string => Boolean(domain)),
      ),
    ]
    const unknown = overview.references.filter((ref) => !ref.domain).length
    return `${overview.keyword}: ${overview.references.length} sources${sites.length ? ` (${sites.slice(0, 6).join(', ')}${sites.length > 6 ? ', …' : ''})` : ''}${unknown ? `, ${unknown} behind Google redirect links` : ''}`
  })
  return `AI Overview shown for ${overviews.length} of ${keywords} keyword${keywords === 1 ? '' : 's'}. ${each.join('; ')}. The full list is in the JSON as aiOverviews.`
}

// serp with resolve whose queued searches are not all back yet: no rows,
// what it cost to queue them, and the call that reads them back.
export function serpWaiting(
  provider: string,
  country: string,
  result: ResearchRows,
  keys: Headers,
  again: string,
): CommandResult {
  const waiting = result.waiting ?? []
  const cost = onIncludedUsage(keys)
    ? INCLUDED_NOTE
    : `DataForSEO cost: $${result.costUsd ?? 0}.`
  return {
    text: [
      `${provider} serp with resolve, ${country}: no results yet. ${waiting.length === 1 ? 'One Google search is' : `${waiting.length} Google searches are`} still on DataForSEO's queue: ${waiting.join(', ')}.`,
      `Following Google's redirect links to the exact pages takes DataForSEO one to two minutes a search, sometimes up to four, so the searches run on its queue. Call again with the same input in a minute to read the results at no cost: ${again}.`,
      cost,
    ].join('\n\n'),
    data: {
      provider,
      action: 'serp',
      country,
      costUsd: result.costUsd,
      waiting,
    },
  }
}
