// The free content brief generator. The first request runs one live
// results page for the search on the site's DataForSEO account, without
// following Google's redirect links, so it answers in seconds: the top
// results, People Also Ask, the AI Overview's sources and the searches that
// contain it. It also queues one search that does follow the links, and
// returns a signed token for it. The page then asks /outlines with that
// token until the search is back, about a minute or two, and gets the
// headings and word count of the top 5 pages from @seo/core's page reader.
// It returns the evidence a brief is built from; the person or their agent
// writes the brief and the page.
import {
  DATAFORSEO_TAG_HEADER,
  outlinesFromTask,
  queueOutlines,
  readTasks,
  research,
  type SerpOutline,
  titleWords,
  toolTag,
  workersResearchStore,
} from '@seo/core/commands'
import {
  allowLocalTurnstileTest,
  dailyLimit,
  parseSerp,
} from './paid-tool-routes.ts'
import {
  handleProtectedTool,
  jsonResponse,
  readBoundedJson,
} from './protected-tool-handler.ts'
import { isBrowserRequestFromSameSite } from './sitemap.ts'

const BRIEF_VARIANTS = 10
// How long a page may keep asking for its outlines, and how long a read
// outline is kept so asking again reads no pages.
const TOKEN_SECONDS = 30 * 60
const KEEP_SECONDS = 60 * 60

const headers = (env: Cloudflare.Env) =>
  new Headers({
    'x-dataforseo-login': env.DATAFORSEO_LOGIN,
    'x-dataforseo-password': env.DATAFORSEO_PASSWORD,
    [DATAFORSEO_TAG_HEADER]: toolTag('content-brief'),
  })

const num = (value: unknown) => (typeof value === 'number' ? value : null)
const str = (value: unknown) =>
  typeof value === 'string' && value ? value : null

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

async function sign(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`content-brief-outlines:v1\n${payload}`),
  )
  return base64url(new Uint8Array(mac))
}

type Ticket = { ref: string; keyword: string; exp: number }

// A token names one queued search and its keyword, signed so a page can
// only read the searches this site queued, and only for TOKEN_SECONDS.
export async function outlineToken(
  secret: string,
  ticket: Ticket,
): Promise<string> {
  const payload = base64url(new TextEncoder().encode(JSON.stringify(ticket)))
  return `${payload}.${await sign(secret, payload)}`
}

export async function readToken(
  secret: string,
  token: string,
  now = Date.now(),
): Promise<Ticket | null> {
  const [payload, mac, extra] = token.split('.')
  if (!payload || !mac || extra !== undefined) return null
  if (mac !== (await sign(secret, payload))) return null
  try {
    const ticket = JSON.parse(
      atob(payload.replace(/-/g, '+').replace(/_/g, '/')),
    ) as Ticket
    if (typeof ticket.ref !== 'string' || typeof ticket.keyword !== 'string')
      return null
    return ticket.exp > now / 1000 ? ticket : null
  } catch {
    return null
  }
}

// What the page shows from the outlines: each page, the median word count
// of the pages with headings, and the subheading words more than one page
// uses.
export function outlineSummary(outlines: SerpOutline[]) {
  const readPages = outlines.filter((page) => !page.error)
  // Pages with no headings, such as videos, stay out of the median, the
  // same as the outlines action in seo research.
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
  }
}

export async function contentBrief(
  env: Cloudflare.Env,
  keyword: string,
  country: string,
) {
  const keys = [
    env.DATAFORSEO_LOGIN,
    env.DATAFORSEO_PASSWORD,
    toolTag('content-brief'),
  ]
  const [serp, ideas, queued] = await Promise.all([
    research('dataforseo', headers(env), {
      action: 'serp',
      keywords: [keyword],
      target: '',
      country,
      depth: 10,
      limit: 10,
      noRank: true,
      peopleAlsoAskDepth: 1,
    }),
    research('dataforseo', headers(env), {
      action: 'keyword_ideas',
      keywords: [keyword],
      target: '',
      country,
      limit: BRIEF_VARIANTS,
    }).catch(() => null),
    // High priority: a person is waiting for it.
    queueOutlines(keys, [keyword], country, { mode: 'priority' }).catch(
      () => null,
    ),
  ])
  const ref = queued?.refs[0] ?? null
  return {
    keyword,
    country,
    results: serp.rows
      .filter((row) => row.type === 'organic')
      .map((row) => ({
        position: num(row.position),
        title: str(row.title),
        domain: str(row.domain),
      })),
    // Null: the search for the outlines could not be queued, so the
    // headings of the top pages are unknown this time.
    outlines: ref
      ? await outlineToken(env.TOOL_QUOTA_HASH_KEY, {
          ref,
          keyword,
          exp: Math.floor(Date.now() / 1000) + TOKEN_SECONDS,
        })
      : null,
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

// The outlines for a token from the first request: pending until the
// queued search is back, then the top pages read once and kept, so asking
// again reads nothing. Reading a queued search costs nothing, so this
// needs no quota.
export async function handleContentBriefOutlines(
  request: Request,
  env: Cloudflare.Env,
  read: typeof outlinesFromTask = outlinesFromTask,
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, { allow: 'POST' })
  }
  if (!isBrowserRequestFromSameSite(request)) {
    return jsonResponse({ error: 'Cross-site requests are not allowed' }, 403)
  }
  if (!env.TOOL_QUOTA_HASH_KEY || !env.DATAFORSEO_LOGIN) {
    return jsonResponse({ error: 'This check is temporarily unavailable' }, 503)
  }
  let token: unknown
  try {
    token = ((await readBoundedJson(request)) as { token?: unknown })?.token
  } catch {
    return jsonResponse({ error: 'Check the submitted fields' }, 400)
  }
  const ticket =
    typeof token === 'string' && token.length < 2048
      ? await readToken(env.TOOL_QUOTA_HASH_KEY, token)
      : null
  if (!ticket) {
    return jsonResponse(
      { error: 'This brief has expired. Generate it again.' },
      410,
    )
  }
  const store = workersResearchStore()
  const kept = await store?.get(`brief-outlines:${ticket.ref}`)
  if (kept) return jsonResponse(JSON.parse(kept), 200)
  const done = await readTasks(
    [env.DATAFORSEO_LOGIN, env.DATAFORSEO_PASSWORD],
    [ticket.ref],
    { waitMs: 0 },
  )
  const task = done.ready.get(ticket.ref)
  if (!task) return jsonResponse({ status: 'pending' }, 200)
  const outlines = await read(ticket.keyword, task)
  const body =
    outlines === null
      ? { status: 'failed' }
      : {
          status: 'ready',
          ...outlineSummary(outlines === 'none' ? [] : outlines),
        }
  await store
    ?.put(`brief-outlines:${ticket.ref}`, JSON.stringify(body), KEEP_SECONDS)
    .catch(() => undefined)
  return jsonResponse(body, 200)
}
