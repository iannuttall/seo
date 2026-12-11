import { queryShape } from '../analyze/query-shape.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { type Property, propertyLabel } from '../gsc/property.js'
import { readJson } from '../http/read-json.js'
import type { GscRow } from '../types.js'
import type { SiteContext } from './context.js'
import { table } from './present.js'
import { AI_DATA_FROM } from './rows.js'
import {
  dateWindow,
  earlierRange,
  escapeRegex,
  FACTS_ONLY,
  regexBatches,
} from './shared.js'
import { aiFeatureTotals } from './surfaces.js'
import type { Caller, CommandResult, DateRange } from './types.js'

// The SEO loop for a social profile in Search Console (a platform
// property, such as an X account): which posts Google shows in AI
// Overviews and AI Mode, what they are about, and what to post next. Built
// only from Search Console rows, never from the platform's own pages.

const DAYS = 28
// Rows read per query, so the work stays bounded on a large account.
const PAGE_ROWS = 5_000
const QUERY_ROWS = 10_000
const SHOWN = 10
// A post needs this many web impressions before its AI share is judged.
const MIN_WEB = 200
// Below this AI share, a post with demand counts as getting no AI reach.
const LOW_SHARE = 0.05
// Searches worth a post: seen this often, at these average positions.
const MIN_QUERY_IMPRESSIONS = 20
const GAP_POSITIONS = [5, 20] as const
// A post shown for a search on fewer days than this was a short burst,
// such as a post going viral, not a lasting place in the results. Search
// Console records a position only when someone sees the post, so a burst
// can average a top-10 position while the post is not found most days.
const MIN_DAYS_SEEN = 10
// Candidate searches whose days are read, so that read stays bounded.
const GAP_CANDIDATES = 50
// YouTube titles read live, at most this many, each within this time.
const TITLES = SHOWN
const TITLE_TIMEOUT_MS = 5_000

type Totals = { clicks: number; impressions: number }
type Post = {
  url: string
  web: Totals
  previousWeb: Totals | null
  ai: Totals | null
  previousAi: Totals | null
}

const byKey = (rows: GscRow[]) =>
  new Map(
    rows.map((row) => [
      row.keys[0] ?? '',
      { clicks: row.clicks, impressions: row.impressions },
    ]),
  )

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null

// What kind of post a URL is, from its path only.
export function postFormat(url: string): string {
  let path: string
  try {
    path = new URL(url).pathname
  } catch {
    return 'other'
  }
  if (/\/status\/\d+/.test(path)) return 'post'
  if (/\/article\/\d+/.test(path)) return 'article'
  if (/^\/shorts\//.test(path)) return 'short'
  if (/^\/watch/.test(path) || /\/video\/\d+/.test(path)) return 'video'
  if (/^\/(p|reel)\//.test(path))
    return path.startsWith('/reel/') ? 'reel' : 'post'
  return 'profile or other page'
}

// A YouTube video's title from YouTube's public oEmbed endpoint, or null.
async function youtubeTitle(url: string): Promise<string | null> {
  try {
    const response = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
      { signal: AbortSignal.timeout(TITLE_TIMEOUT_MS) },
    )
    if (!response.ok) return null
    const json = await readJson<{ title?: unknown }>(
      response,
      'YouTube oEmbed',
      {
        maxBytes: 20_000,
      },
    )
    return typeof json.title === 'string' ? json.title : null
  } catch {
    return null
  }
}

export async function profileNext(
  property: Property,
  context: SiteContext | null,
  read: SearchAnalyticsQuery,
  call: Caller,
  savedNote: string | null,
): Promise<CommandResult> {
  const site = property.name
  const label = propertyLabel(property)
  const range = dateWindow({}, DAYS)
  const before = earlierRange(range)
  const rows = (
    window: DateRange,
    dimensions: string[],
    ai: boolean,
    maxRows = PAGE_ROWS,
  ) =>
    read(site, {
      ...window,
      dimensions,
      type: 'web',
      ...(ai ? { scope: 'generativeAi' as const } : {}),
      dataState: 'final',
      maxRows,
    })
  const [web, webBefore, ai, aiBefore, queries, totals] = await Promise.all([
    rows(range, ['page'], false),
    rows(before, ['page'], false),
    rows(range, ['page'], true),
    rows(before, ['page'], true),
    rows(range, ['page', 'query'], false, QUERY_ROWS),
    aiFeatureTotals(read, site, range, before),
  ])
  const webNow = byKey(web.rows)
  const webThen = byKey(webBefore.rows)
  const aiNow = byKey(ai.rows)
  const aiThen = byKey(aiBefore.rows)
  const posts: Post[] = [...webNow].map(([url, totals]) => ({
    url,
    web: totals,
    previousWeb: webThen.get(url) ?? null,
    ai: aiNow.get(url) ?? null,
    previousAi: aiThen.get(url) ?? null,
  }))
  // Each post's searches, most impressions first.
  const searches = new Map<string, GscRow[]>()
  for (const row of queries.rows) {
    const url = row.keys[0] ?? ''
    const list = searches.get(url) ?? []
    list.push(row)
    searches.set(url, list)
  }
  const topQueries = (url: string) =>
    (searches.get(url) ?? [])
      .sort(
        (a, b) =>
          b.impressions - a.impressions ||
          String(a.keys[1]).localeCompare(String(b.keys[1])),
      )
      .slice(0, 3)
      .map((row) => row.keys[1])
      .join('; ')
  const share = (post: Post) =>
    post.ai ? percent(post.ai.impressions, post.web.impressions) : null
  const stable = (a: Post, b: Post) => a.url.localeCompare(b.url)

  // 1. Posts Google shows in AI answers, with what they are about.
  const cited = posts
    .filter((post) => post.ai && post.ai.impressions > 0)
    .sort(
      (a, b) =>
        (b.ai?.impressions ?? 0) - (a.ai?.impressions ?? 0) || stable(a, b),
    )
    .slice(0, SHOWN)
  const titles =
    property.platform === 'youtube'
      ? new Map(
          await Promise.all(
            cited
              .slice(0, TITLES)
              .map(
                async (post) =>
                  [post.url, await youtubeTitle(post.url)] as const,
              ),
          ),
        )
      : new Map<string, string | null>()
  const citedRows = cited.map((post) => ({
    post: post.url,
    ...(titles.size ? { title: titles.get(post.url) ?? '' } : {}),
    format: postFormat(post.url),
    ai_impressions: post.ai?.impressions ?? 0,
    ai_clicks: post.ai?.clicks ?? 0,
    web_impressions: post.web.impressions,
    ai_share_pct: share(post),
    top_searches: topQueries(post.url),
  }))

  // 2. Posts with demand in web search and little or no AI reach.
  const unreached = posts
    .filter(
      (post) =>
        post.web.impressions >= MIN_WEB &&
        (!post.ai || post.ai.impressions < post.web.impressions * LOW_SHARE),
    )
    .sort((a, b) => b.web.impressions - a.web.impressions || stable(a, b))
    .slice(0, SHOWN)
    .map((post) => ({
      post: post.url,
      format: postFormat(post.url),
      web_impressions: post.web.impressions,
      web_clicks: post.web.clicks,
      ai_impressions: post.ai ? post.ai.impressions : 'none reported',
      top_searches: topQueries(post.url),
    }))

  // 3. Searches the profile shows for on most days, where its best post's
  // average position is 5 to 20. Position counts only the times someone
  // saw a post, often in a row of posts, so it is never read as a rank.
  const best = new Map<string, GscRow>()
  for (const row of queries.rows) {
    const query = row.keys[1] ?? ''
    const found = best.get(query)
    if (!found || row.position < found.position) best.set(query, row)
  }
  const impressionsOf = new Map<string, number>()
  for (const row of queries.rows) {
    const query = row.keys[1] ?? ''
    impressionsOf.set(query, (impressionsOf.get(query) ?? 0) + row.impressions)
  }
  const candidates = [...best.values()]
    .filter(
      (row) =>
        (impressionsOf.get(row.keys[1] ?? '') ?? 0) >= MIN_QUERY_IMPRESSIONS &&
        row.position >= GAP_POSITIONS[0] &&
        row.position <= GAP_POSITIONS[1],
    )
    .sort(
      (a, b) =>
        (impressionsOf.get(b.keys[1] ?? '') ?? 0) -
          (impressionsOf.get(a.keys[1] ?? '') ?? 0) ||
        String(a.keys[1]).localeCompare(String(b.keys[1])),
    )
    .slice(0, GAP_CANDIDATES)
  // On how many days the account showed for each candidate search.
  const daysSeen = new Map<string, number>()
  await Promise.all(
    regexBatches(candidates.map((row) => row.keys[1] ?? '')).map(
      async (batch) => {
        const found = await read(site, {
          ...range,
          dimensions: ['query', 'date'],
          type: 'web',
          dataState: 'final',
          maxRows: batch.length * DAYS,
          dimensionFilterGroups: [
            {
              filters: [
                {
                  dimension: 'query',
                  operator: 'includingRegex',
                  expression: `^(?:${batch.map(escapeRegex).join('|')})$`,
                },
              ],
            },
          ],
        })
        for (const row of found.rows) {
          if (row.impressions <= 0) continue
          const query = row.keys[0] ?? ''
          daysSeen.set(query, (daysSeen.get(query) ?? 0) + 1)
        }
      },
    ),
  )
  const gapRow = (row: GscRow) => ({
    search: row.keys[1],
    shape: queryShape(row.keys[1] ?? '') ?? '',
    impressions: impressionsOf.get(row.keys[1] ?? '') ?? 0,
    days_seen: daysSeen.get(row.keys[1] ?? '') ?? 0,
    best_position: Math.round(row.position * 10) / 10,
    best_post: row.keys[0],
  })
  const steady = (row: GscRow) =>
    (daysSeen.get(row.keys[1] ?? '') ?? 0) >= MIN_DAYS_SEEN
  const gaps = candidates
    .filter(steady)
    .slice(0, SHOWN * 2)
    .map(gapRow)
  const bursts = candidates
    .filter((row) => !steady(row))
    .slice(0, SHOWN)
    .map(gapRow)

  // 4. AI impressions that moved most against the previous period.
  // No row is not a measured zero, so a post with a row in only one period
  // shows as new or gone, never as a number. It still ranks by the
  // impressions it has.
  const moved = posts
    .filter((post) => post.ai || post.previousAi)
    .map((post) => ({
      gain: (post.ai?.impressions ?? 0) - (post.previousAi?.impressions ?? 0),
      row: {
        post: post.url,
        ai_impressions: post.ai?.impressions ?? 'none reported',
        previous_ai_impressions:
          post.previousAi?.impressions ?? 'none reported',
        change:
          post.ai && post.previousAi
            ? post.ai.impressions - post.previousAi.impressions
            : post.ai
              ? 'new'
              : 'gone',
      },
    }))
  const rising = moved
    .filter((entry) => entry.gain > 0)
    .sort((a, b) => b.gain - a.gain || a.row.post.localeCompare(b.row.post))
    .slice(0, 5)
    .map((entry) => entry.row)
  const fading = moved
    .filter((entry) => entry.gain < 0)
    .sort((a, b) => a.gain - b.gain || a.row.post.localeCompare(b.row.post))
    .slice(0, 5)
    .map((entry) => entry.row)

  // 5. Which kind of post gets the most AI reach.
  const formats = new Map<string, { posts: number; web: number; ai: number }>()
  for (const post of posts) {
    const kind = postFormat(post.url)
    const sum = formats.get(kind) ?? { posts: 0, web: 0, ai: 0 }
    sum.posts += 1
    sum.web += post.web.impressions
    sum.ai += post.ai?.impressions ?? 0
    formats.set(kind, sum)
  }
  const formatRows = [...formats]
    .filter(([, sum]) => sum.web >= MIN_WEB)
    .sort((a, b) => b[1].web - a[1].web || a[0].localeCompare(b[0]))
    .map(([format, sum]) => ({
      format,
      posts: sum.posts,
      web_impressions: sum.web,
      ai_impressions: sum.ai,
      ai_share_pct: percent(sum.ai, sum.web),
    }))

  const capped = [
    web.rowsFetched >= PAGE_ROWS ? 'posts in web search' : null,
    ai.rowsFetched >= PAGE_ROWS ? 'posts in AI features' : null,
    queries.rowsFetched >= QUERY_ROWS ? 'searches by post' : null,
  ].filter(Boolean)
  const tableOf = (list: Record<string, unknown>[]) =>
    table(
      list as Parameters<typeof table>[0],
      Object.keys(list[0] ?? {}),
      property.origin,
    )
  const totalsLine = totals.current
    ? `AI Overviews and AI Mode, ${range.startDate} to ${range.endDate}: ${totals.current.clicks} clicks and ${totals.current.impressions} impressions${totals.previousIncomplete ? ` (the earlier dates reach back before ${AI_DATA_FROM}, when Google's data starts, so there is no full comparison)` : totals.previous ? `, against ${totals.previous.clicks} clicks and ${totals.previous.impressions} impressions in the ${DAYS} days before` : ', with no AI rows reported in the days before'}. They already count inside web search, so never add the two.`
    : `AI Overviews and AI Mode: Google returned no rows for ${range.startDate} to ${range.endDate}, which it does when it has no AI impressions to report for the account. That is not a measured zero.`

  const guide = `Turn these rows into posts with the person. The searches beside each post say what it is about, since the posts themselves are not read. The posts AI shows most, and the formats with the highest AI share, are the examples to learn from: say what they share, such as answering one how-to question in the opening line. A post with web demand and no AI reach is one to follow up with a post that answers its top search outright. Each search to post about next is an idea for a new post, one post for each group of rewordings; questions and comparisons come first. Talk about a search by its impressions and the days it showed the account, never as a post ranking at a position: Search Console averages position only over the times someone saw the post, often in a row of posts, so a post with position 6 may not be found for that search most days. A short burst is a post that took off for a few days; say so, and don't offer it as a post idea. Rising and fading posts show which topics are gaining. To see who AI answers cite instead, ask the top questions with ${call('research', { action: 'ai_answers', target: "<the person's website, else the platform's domain>", keywords: '<the questions>' })}, which costs usage, so tell the person first: the notes rank the sites each answer cites. Show the person at most 5 post ideas, each with its search, its impressions and why, and let them choose. For one post's searches and AI numbers run ${call('page', { url: '<post URL>' })}, and for any other cut ${call('data', { site, generative_ai: true, dimensions: 'page' })}. A heuristic throughout: Search Console links a post to searches, not to why AI chose it.`

  return {
    text: [
      savedNote,
      `${label} (${site}) is a social profile in Search Console, so its loop is about posts, not pages: ${range.startDate} to ${range.endDate} against ${before.startDate} to ${before.endDate}, from Search Console only. Website steps (crawl, Google index status, page fixes) do not apply.`,
      totalsLine,
      cited.length
        ? `## Posts Google shows in AI answers\nMost AI impressions first, with each post's share of its web impressions and its top searches:\n${tableOf(citedRows)}`
        : null,
      unreached.length
        ? `## Posts with demand and little AI reach\nAt least ${MIN_WEB} web impressions and under ${LOW_SHARE * 100}% from AI features. "none reported" means Google returned no AI row for the post, not a measured zero:\n${tableOf(unreached)}`
        : null,
      gaps.length
        ? `## Searches to post about next\nSearches with at least ${MIN_QUERY_IMPRESSIONS} impressions that showed the account on at least ${MIN_DAYS_SEEN} of the ${DAYS} days, where the best post's average position is ${GAP_POSITIONS[0]} to ${GAP_POSITIONS[1]}. Position is the average place on the page on the days someone saw a post for the search, often in a row of posts; it is not where the post ranks, and on other days it may not show at all. A heuristic: Google shows the account for these most days without a post that answers them, so a post that answers one outright is a candidate:\n${tableOf(gaps)}`
        : null,
      bursts.length
        ? `## Short bursts, not post ideas\nSearches that would fit above but showed the account on fewer than ${MIN_DAYS_SEEN} of the ${DAYS} days, such as while one post was taking off. Their position comes from those few days only, so it says nothing about where the post ranks now:\n${tableOf(bursts)}`
        : null,
      rising.length || fading.length
        ? `## AI reach that moved\nAI impressions against the previous ${DAYS} days; "none reported" means no AI row for that period, and the change then says new or gone instead of a number.\n${rising.length ? `Rising:\n${tableOf(rising)}` : 'No post gained AI impressions.'}\n${fading.length ? `Fading:\n${tableOf(fading)}` : 'No post lost AI impressions.'}`
        : null,
      formatRows.length
        ? `## Which kind of post AI shows\nBy URL only (post, article, video, short, reel), formats with at least ${MIN_WEB} web impressions:\n${tableOf(formatRows)}`
        : null,
      capped.length
        ? `Capped: Search Console had more rows than were read for ${capped.join(', ')}, so the rows with the fewest clicks are left out and these lists are not complete.`
        : null,
      'Search Console hides rare searches for privacy, so the searches beside each post are a minimum.',
      `## What to do\n${guide}`,
      context
        ? `## Business context (saved ${context.updated_at.slice(0, 10)})\n${context.text}`
        : `No business context is saved for ${site}. Ask the person what the account is for and who it is for, and whether it belongs to a website, then save it with ${call('next', { site, context: '<Markdown>' })}. It is optional here: these rows work without it.`,
      FACTS_ONLY,
    ]
      .filter(Boolean)
      .join('\n\n'),
    data: {
      site,
      step: 'profile',
      kind: 'platform',
      platform: property.platform ?? null,
      range,
      comparisonRange: before,
      ai: totals,
      cited: citedRows,
      unreached,
      gaps,
      bursts,
      rising,
      fading,
      formats: formatRows,
      capped,
    },
  }
}
