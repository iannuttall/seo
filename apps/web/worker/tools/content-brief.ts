// The free content brief generator: one live results page for a search on
// the site's DataForSEO account, with Google's redirect links resolved so
// the top pages can be read, the searches that contain it, and the
// headings and word count of the top 5 pages from @seo/core's page reader.
// It returns the evidence a brief is built from; the person or their agent
// writes the brief and the page.
import {
  type PageOutline,
  readOutlines,
  research,
  titleWords,
} from '@seo/core/commands'
import {
  allowLocalTurnstileTest,
  dailyLimit,
  parseSerp,
} from './paid-tool-routes.ts'
import { handleProtectedTool } from './protected-tool-handler.ts'

// Pages read for headings, and searches listed as variants.
export const BRIEF_PAGES = 5
const BRIEF_VARIANTS = 10

const headers = (env: Cloudflare.Env) =>
  new Headers({
    'x-dataforseo-login': env.DATAFORSEO_LOGIN,
    'x-dataforseo-password': env.DATAFORSEO_PASSWORD,
  })

const num = (value: unknown) => (typeof value === 'number' ? value : null)
const str = (value: unknown) =>
  typeof value === 'string' && value ? value : null

export async function contentBrief(
  env: Cloudflare.Env,
  keyword: string,
  country: string,
  read: (urls: string[]) => Promise<PageOutline[]> = readOutlines,
) {
  const [serp, ideas] = await Promise.all([
    research('dataforseo', headers(env), {
      action: 'serp',
      keywords: [keyword],
      target: '',
      country,
      depth: 10,
      limit: 10,
      noRank: true,
      resolveGoto: true,
      peopleAlsoAskDepth: 1,
    }),
    research('dataforseo', headers(env), {
      action: 'keyword_ideas',
      keywords: [keyword],
      target: '',
      country,
      limit: BRIEF_VARIANTS,
    }).catch(() => null),
  ])
  const results = serp.rows
    .filter((row) => row.type === 'organic')
    .map((row) => ({
      position: num(row.position),
      title: str(row.title),
      url: str(row.url),
      domain: str(row.domain),
    }))
  const urls = results
    .map((row) => row.url)
    .filter((url): url is string => url !== null)
    .slice(0, BRIEF_PAGES)
  const outlines = urls.length ? await read(urls) : []
  const readPages = outlines.filter((page) => !page.error)
  // Pages with no headings, such as videos, stay out of the median, the
  // same as serp outlines in seo research.
  const counts = readPages
    .filter((page) => page.headings.length)
    .map((page) => page.word_count)
    .filter((count): count is number => count !== null)
    .sort((a, b) => a - b)
  const median = counts.length
    ? (counts[Math.floor((counts.length - 1) / 2)] as number)
    : null
  // Words in the H2 and H3 headings, counted once per page, so the count
  // is how many of the pages read use the word. Common words are left out.
  const shared = titleWords(
    readPages.map((page) =>
      page.headings
        .filter((h) => h.level > 1)
        .map((h) => h.text)
        .join(' \n '),
    ),
  )
  return {
    keyword,
    country,
    results,
    // Google linked a page through a redirect DataForSEO could not follow.
    unknownPages: results.filter((row) => row.url === null).length,
    pages: outlines.map((page) => ({
      url: page.url,
      title: page.title,
      headings: page.headings,
      wordCount: page.word_count,
      capped: page.capped,
      error: page.error,
    })),
    medianWords: median,
    pagesRead: readPages.length,
    sharedWords: shared.words
      .filter((word) => !word.common && word.titles > 1)
      .slice(0, 12)
      .map(({ text, titles }) => ({ text, pages: titles })),
    questions: (serp.peopleAlsoAsk?.[0]?.questions ?? []).map(
      (item) => item.question,
    ),
    aiOverview: serp.aiOverviews?.[0]
      ? serp.aiOverviews[0].references.map((ref) => ({
          domain: ref.domain,
          url: ref.url,
          title: ref.title,
        }))
      : null,
    // Null: the ideas call failed, so the variants are unknown, not none.
    variants: ideas
      ? ideas.rows
          .map((row) => ({
            keyword: str(row.keyword),
            volume: num(row.search_volume),
            difficulty: num(row.keyword_difficulty),
          }))
          .filter((row) => row.keyword)
      : null,
    partial: serp.partial,
    checkedAt: new Date().toISOString(),
  }
}

export function handleContentBrief(
  request: Request,
  env: Cloudflare.Env,
): Promise<Response> {
  return handleProtectedTool(request, env, {
    tool: 'content-brief',
    providerDailyLimit: dailyLimit(
      env.DATAFORSEO_RESEARCH_DAILY_PROVIDER_LIMIT,
    ),
    allowLocalhostTurnstileForTests: allowLocalTurnstileTest(request),
    parse: parseSerp,
    provider: ({ keyword, country }) => contentBrief(env, keyword, country),
  })
}
