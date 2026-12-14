// The demo account for directory reviewers (ChatGPT and Claude). A reviewer
// signs in at /review-login with username "reviewer" and REVIEWER_PASSWORD,
// which marks their browser. ChatGPT's or Claude's sign-in in that browser
// then skips Google and lands in one shared account whose Google data is
// made up here: seoskill.dev's real pages with invented Search Console
// numbers and indexing states. Nothing reaches Google. Google Analytics
// shows as not connected. Real accounts never touch this file's data.

import { view } from './page.ts'
import { seal, unseal } from './seal.ts'

export const DEMO_USER_ID = 'demo-reviewer'
export const DEMO_SUBJECT = 'seoskill-demo'
const DEMO_EMAIL = 'demo@seoskill.dev'
const DEMO_SITE = 'sc-domain:seoskill.dev'
const ORIGIN = 'https://seoskill.dev'
const USERNAME = 'reviewer'
// A small gifted plan, so research works in review without a payment.
const DEMO_PLAN = 10

// The redirect hosts of the clients whose reviewers may see the reviewer
// sign-in: ChatGPT and Claude.
const REVIEWER_HOSTS = new Set(['chatgpt.com', 'claude.ai', 'claude.com'])

export function reviewerSignIn(env: Env, redirectUri: string): boolean {
  if (!env.REVIEWER_PASSWORD) return false
  try {
    return REVIEWER_HOSTS.has(new URL(redirectUri).hostname)
  } catch {
    return false
  }
}

// Whether the username and password are the reviewer's. Both sides are
// hashed first, so the comparison takes the same time whatever was typed.
export async function reviewerPasswordOk(
  env: Env,
  username: string,
  password: string,
): Promise<boolean> {
  if (!env.REVIEWER_PASSWORD) return false
  const digest = async (value: string) =>
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
    )
  const [typed, expected] = await Promise.all([
    digest(`${username}\n${password}`),
    digest(`${USERNAME}\n${env.REVIEWER_PASSWORD}`),
  ])
  let diff = 0
  for (let i = 0; i < typed.length; i += 1) diff |= typed[i] ^ expected[i]
  return diff === 0
}

const COOKIE = 'seo_reviewer'
// How long a reviewer's browser stays marked: long enough for one review.
const REVIEWER_TTL = 7 * 86_400_000

// Sent only to the sign-in page, the one place that reads it.
function reviewerCookie(env: Env, value: string, maxAge: number): string {
  const base = new URL(env.PUBLIC_URL).pathname.replace(/\/$/, '')
  return `${COOKIE}=${value}; Path=${base}/oauth/authorize; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
}

// Whether this browser signed in at /review-login, while the password is set.
export async function isReviewerBrowser(
  request: Request,
  env: Env,
): Promise<boolean> {
  if (!env.REVIEWER_PASSWORD) return false
  const value = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
  return (await unseal(env.SEAL_KEY, value, 'reviewer')) !== null
}

// /review-login: the reviewer's own sign-in page, linked from nowhere. The
// right username and password mark this browser; it never shows real data.
export async function reviewLogin(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.REVIEWER_PASSWORD) {
    return new Response('Not found', { status: 404 })
  }
  const page = (message?: string, status = 200) =>
    view(
      env,
      {
        view: 'add',
        ...(message ? { message, error: true } : {}),
        add: {
          title: 'Reviewer sign-in',
          text: 'For app directory reviewers. Sign in with the username and password from the review notes, then connect SEO Skill in ChatGPT or Claude. You get a demo account with made-up data.',
          action: '/review-login',
          fields: [
            { name: 'username', label: 'Username', type: 'text' },
            { name: 'password', label: 'Password', type: 'password' },
          ],
          button: 'Sign in',
        },
      },
      status,
    )
  if (request.method === 'GET') return page()
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }
  const form = await request.formData().catch(() => null)
  const field = (name: string) => {
    const value = form?.get(name)
    return typeof value === 'string' ? value : ''
  }
  if (!(await reviewerPasswordOk(env, field('username'), field('password')))) {
    return page('That username and password are not right.', 401)
  }
  await ensureDemoUser(env)
  const mark = await seal(env.SEAL_KEY, {
    k: 'reviewer',
    exp: Date.now() + REVIEWER_TTL,
  })
  return view(
    env,
    {
      view: 'notice',
      notice: {
        title: 'Reviewer access is on',
        text: 'Now connect SEO Skill in ChatGPT or Claude in this browser. Its sign-in skips Google and opens the demo account, which has made-up Search Console data for seoskill.dev.',
      },
    },
    200,
    [reviewerCookie(env, mark, REVIEWER_TTL / 1000)],
  )
}

// Creates the demo account once: its fake Google account and a gifted plan.
// It counts as welcomed and won back, so no emails go to it, and it has no
// sign-up source, so it never counts as a sign-up.
export async function ensureDemoUser(env: Env): Promise<string> {
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare(
      'INSERT OR IGNORE INTO users (id, created_at, welcomed_at, win_back_at) VALUES (?1, ?2, ?2, ?2)',
    ).bind(DEMO_USER_ID, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO accounts (provider, subject, user_id, label, refresh, access, access_exp, created_at)
       VALUES ('google', ?, ?, ?, '', NULL, 0, ?)`,
    ).bind(DEMO_SUBJECT, DEMO_USER_ID, DEMO_EMAIL, now),
    env.DB.prepare(
      'INSERT OR IGNORE INTO gifts (user_id, plan, starts_at, ends_at) VALUES (?, ?, ?, NULL)',
    ).bind(DEMO_USER_ID, DEMO_PLAN, now),
  ])
  return DEMO_USER_ID
}

// ---- Made-up Google data ----

// One search a page shows for: its typical position and daily impressions.
// change: the last 7 days' impressions factor and position shift, for the
// pages that "dropped last week".
type Search = {
  page: string
  query: string
  position: number
  daily: number
  ctr?: number
  change?: { impressions: number; position: number }
}

const DROP = { impressions: 0.45, position: 2.8 }

const SEARCHES: Search[] = [
  // Ranks well.
  { page: '/', query: 'seo skill', position: 1.1, daily: 90 },
  { page: '/', query: 'seo mcp server', position: 2.4, daily: 140 },
  { page: '/', query: 'ai seo agent', position: 4.2, daily: 120 },
  { page: '/features/mcp', query: 'seo mcp', position: 2.1, daily: 160 },
  { page: '/features/mcp', query: 'mcp for seo', position: 3.0, daily: 70 },
  {
    page: '/features/seo-agent',
    query: 'seo agent',
    position: 5.3,
    daily: 210,
  },
  {
    page: '/features/claude-seo',
    query: 'claude seo',
    position: 3.6,
    daily: 180,
    change: DROP,
  },
  {
    page: '/features/claude-seo',
    query: 'claude for seo',
    position: 4.1,
    daily: 60,
    change: DROP,
  },
  { page: '/features/codex-seo', query: 'codex seo', position: 2.8, daily: 40 },
  { page: '/pricing', query: 'seo skill pricing', position: 1.0, daily: 12 },
  // Close to page one.
  {
    page: '/features/striking-distance-keywords',
    query: 'striking distance keywords',
    position: 11.2,
    daily: 260,
  },
  {
    page: '/features/striking-distance-keywords',
    query: 'striking distance keywords tool',
    position: 9.6,
    daily: 45,
  },
  {
    page: '/features/keyword-gap',
    query: 'keyword gap analysis',
    position: 9.4,
    daily: 330,
  },
  {
    page: '/features/keyword-gap',
    query: 'keyword gap tool',
    position: 12.7,
    daily: 140,
  },
  {
    page: '/features/seo-audit',
    query: 'ai seo audit',
    position: 13.1,
    daily: 190,
  },
  {
    page: '/guides/crawled-currently-not-indexed',
    query: 'crawled currently not indexed',
    position: 8.6,
    daily: 420,
  },
  {
    page: '/guides/crawled-currently-not-indexed',
    query: 'crawled - currently not indexed fix',
    position: 10.3,
    daily: 120,
  },
  {
    page: '/guides/discovered-currently-not-indexed',
    query: 'discovered currently not indexed',
    position: 10.9,
    daily: 300,
  },
  // Many impressions, few clicks: the title and description need work.
  {
    page: '/features/search-console',
    query: 'search console mcp',
    position: 3.2,
    daily: 240,
    ctr: 0.006,
  },
  {
    page: '/features/search-console',
    query: 'google search console ai',
    position: 6.8,
    daily: 150,
    ctr: 0.004,
  },
  // Two pages competing for the same searches.
  {
    page: '/features/chatgpt-seo',
    query: 'chatgpt seo',
    position: 7.4,
    daily: 280,
  },
  { page: '/blog/aeo-vs-seo', query: 'chatgpt seo', position: 8.1, daily: 230 },
  {
    page: '/features/ai-search',
    query: 'ai search optimization',
    position: 6.9,
    daily: 200,
  },
  {
    page: '/blog/aeo-vs-seo',
    query: 'ai search optimization',
    position: 7.7,
    daily: 170,
  },
  { page: '/blog/aeo-vs-seo', query: 'aeo vs seo', position: 3.4, daily: 150 },
  // Dropped last week.
  {
    page: '/blog/llms-txt-seo',
    query: 'llms.txt seo',
    position: 4.6,
    daily: 260,
    change: DROP,
  },
  {
    page: '/blog/llms-txt-seo',
    query: 'does llms.txt help seo',
    position: 5.2,
    daily: 110,
    change: DROP,
  },
  {
    page: '/guides/blocked-by-robots-txt',
    query: 'blocked by robots.txt',
    position: 6.1,
    daily: 310,
    change: DROP,
  },
  // The rest of a normal site.
  {
    page: '/blog/ai-crawler-user-agents',
    query: 'ai crawler user agents',
    position: 4.9,
    daily: 170,
  },
  {
    page: '/blog/ai-crawler-user-agents',
    query: 'gptbot user agent',
    position: 6.3,
    daily: 120,
  },
  {
    page: '/blog/long-tail-keywords-search-console',
    query: 'long tail keywords search console',
    position: 5.8,
    daily: 80,
  },
  {
    page: '/blog/not-provided-keywords',
    query: 'not provided keywords',
    position: 7.2,
    daily: 140,
  },
  {
    page: '/features/keyword-research',
    query: 'ai keyword research',
    position: 14.6,
    daily: 260,
  },
  {
    page: '/features/backlink-gap',
    query: 'backlink gap',
    position: 6.4,
    daily: 90,
  },
  {
    page: '/features/google-index-checker',
    query: 'google index checker',
    position: 15.8,
    daily: 380,
  },
  {
    page: '/features/seo-crawler',
    query: 'seo crawler',
    position: 18.4,
    daily: 300,
  },
  {
    page: '/guides/how-to-get-google-to-index-your-site',
    query: 'how to get google to index my site',
    position: 9.9,
    daily: 240,
  },
  {
    page: '/guides/excluded-by-noindex-tag',
    query: "excluded by 'noindex' tag",
    position: 5.5,
    daily: 130,
  },
  { page: '/guides/astro-seo', query: 'astro seo', position: 8.8, daily: 110 },
]

// Pages the made-up indexing states leave out of Google's index.
const NOT_INDEXED: Record<string, string> = {
  '/guides/grok-bot-seo': 'Crawled - currently not indexed',
  '/guides/hermes-agent-seo': 'Crawled - currently not indexed',
  '/blog/webmcp': 'Discovered - currently not indexed',
  '/guides/claude-duet-seo':
    'Duplicate, Google chose different canonical than user',
}

const COUNTRIES: [string, number][] = [
  ['usa', 0.42],
  ['gbr', 0.14],
  ['ind', 0.12],
  ['can', 0.07],
  ['deu', 0.06],
  ['aus', 0.05],
  ['fra', 0.04],
  ['nld', 0.04],
  ['bra', 0.03],
  ['esp', 0.03],
]
const DEVICES: [string, number][] = [
  ['DESKTOP', 0.68],
  ['MOBILE', 0.3],
  ['TABLET', 0.02],
]
const HISTORY_DAYS = 486
const DAY_MS = 86_400_000

// A stable number in [0, 1) for a string, so the same request always gets
// the same numbers.
function unit(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 4294967296
}

const urlOf = (path: string) => `${ORIGIN}${path}`

// Search Console's calendar is Pacific time, and its final data ends two
// days back.
function today(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
  }).format(new Date())
}
const dayOf = (date: string) =>
  Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS)
const dateOf = (day: number) =>
  new Date(day * DAY_MS).toISOString().slice(0, 10)

const ctrAt = (position: number) =>
  0.3 * Math.exp(-0.35 * (position - 1)) + 0.003

type Filter = { dimension: string; operator: string; expression: string }
type Query = {
  startDate?: string
  endDate?: string
  dimensions?: string[]
  type?: string
  scope?: string
  dataState?: string
  rowLimit?: number
  startRow?: number
  dimensionFilterGroups?: {
    filters?: Filter[]
    filterLists?: { dimension: string; expressions: string[] }[]
  }[]
}

function matches(value: string, filter: Filter): boolean {
  const expression = filter.expression
  switch (filter.operator) {
    case 'equals':
      return value === expression
    case 'notEquals':
      return value !== expression
    case 'contains':
      return value.includes(expression)
    case 'notContains':
      return !value.includes(expression)
    case 'includingRegex':
      return new RegExp(expression).test(value)
    case 'excludingRegex':
      return !new RegExp(expression).test(value)
    default:
      return true
  }
}

const SUPPORTED = new Set(['date', 'page', 'query', 'country', 'device'])

// Rows for one Search Analytics request, in Google's shape.
export function demoSearchAnalytics(body: Query): {
  rows: {
    keys: string[]
    clicks: number
    impressions: number
    ctr: number
    position: number
  }[]
} {
  const dimensions = body.dimensions ?? ['query', 'page']
  if (
    (body.type ?? 'web') !== 'web' ||
    body.scope === 'generativeAi' ||
    dimensions.some((dimension) => !SUPPORTED.has(dimension))
  ) {
    return { rows: [] }
  }
  const last = dayOf(today()) - (body.dataState === 'all' ? 1 : 2)
  const first = last - HISTORY_DAYS + 1
  const start = Math.max(first, dayOf(body.startDate ?? dateOf(first)))
  const end = Math.min(last, dayOf(body.endDate ?? dateOf(last)))
  const filters = (body.dimensionFilterGroups ?? []).flatMap(
    (group) => group.filters ?? [],
  )
  const lists = (body.dimensionFilterGroups ?? []).flatMap(
    (group) => group.filterLists ?? [],
  )
  const allowed = (dimension: string, value: string) =>
    filters.every(
      (filter) => filter.dimension !== dimension || matches(value, filter),
    ) &&
    lists.every(
      (list) =>
        list.dimension !== dimension ||
        list.expressions
          .map((e) => e.toLowerCase())
          .includes(value.toLowerCase()),
    )
  const countries = COUNTRIES.filter(([code]) => allowed('country', code))
  const devices = DEVICES.filter(([device]) => allowed('device', device))
  const byCountry = dimensions.includes('country')
  const byDevice = dimensions.includes('device')
  const countryShare = countries.reduce((sum, [, share]) => sum + share, 0)
  const deviceShare = devices.reduce((sum, [, share]) => sum + share, 0)
  const countryParts = byCountry
    ? countries
    : [['', countryShare] as [string, number]]
  const deviceParts = byDevice
    ? devices
    : [['', deviceShare] as [string, number]]

  const totals = new Map<
    string,
    { keys: string[]; clicks: number; impressions: number; weighted: number }
  >()
  const searches = SEARCHES.filter(
    (search) =>
      allowed('page', urlOf(search.page)) && allowed('query', search.query),
  )
  for (let day = start; day <= end; day += 1) {
    const date = dateOf(day)
    const weekday = new Date(day * DAY_MS).getUTCDay()
    const weekFactor = weekday === 0 || weekday === 6 ? 0.62 : 1.08
    // Slow growth over the history: about +40% from first day to last.
    const trend = 0.75 + (0.3 * (day - first)) / HISTORY_DAYS
    const recent = day > last - 7
    if (!allowed('date', date)) continue
    for (const search of searches) {
      const noise = 0.8 + 0.4 * unit(`${search.page}|${search.query}|${date}`)
      const change = recent ? search.change : undefined
      const impressions =
        search.daily * weekFactor * trend * noise * (change?.impressions ?? 1)
      const position = Math.max(
        1,
        search.position +
          (change?.position ?? 0) +
          (unit(`${search.query}|${date}|p`) - 0.5) * 1.2,
      )
      const ctr = search.ctr ?? ctrAt(position)
      for (const [country, cShare] of countryParts) {
        for (const [device, dShare] of deviceParts) {
          const part = impressions * cShare * dShare
          const keys = dimensions.map((dimension) =>
            dimension === 'date'
              ? date
              : dimension === 'page'
                ? urlOf(search.page)
                : dimension === 'query'
                  ? search.query
                  : dimension === 'country'
                    ? country
                    : device,
          )
          const key = keys.join('\u0000')
          const row = totals.get(key) ?? {
            keys,
            clicks: 0,
            impressions: 0,
            weighted: 0,
          }
          row.impressions += part
          row.clicks += part * ctr
          row.weighted += part * position
          totals.set(key, row)
        }
      }
    }
  }
  const rows = [...totals.values()]
    .map((row) => {
      const impressions = Math.round(row.impressions)
      const clicks = Math.min(impressions, Math.round(row.clicks))
      return {
        keys: row.keys,
        clicks,
        impressions,
        ctr: impressions ? clicks / impressions : 0,
        position: impressions
          ? Math.round((row.weighted / row.impressions) * 10) / 10
          : 0,
      }
    })
    .filter((row) => row.impressions > 0)
  const dateAt = dimensions.indexOf('date')
  rows.sort(
    (a, b) =>
      (dateAt >= 0 ? a.keys[dateAt].localeCompare(b.keys[dateAt]) : 0) ||
      b.clicks - a.clicks ||
      b.impressions - a.impressions ||
      a.keys.join('\u0000').localeCompare(b.keys.join('\u0000')),
  )
  const startRow = body.startRow ?? 0
  return { rows: rows.slice(startRow, startRow + (body.rowLimit ?? 1000)) }
}

// A made-up URL Inspection result: most pages indexed, a few left out.
export function demoInspection(url: string) {
  let path: string
  try {
    const parsed = new URL(url)
    if (parsed.hostname !== 'seoskill.dev') return null
    path = parsed.pathname.replace(/\/$/, '') || '/'
  } catch {
    return null
  }
  const known = SEARCHES.some((search) => search.page === path)
  const state =
    NOT_INDEXED[path] ??
    (known || unit(path) >= 0.12
      ? 'Submitted and indexed'
      : 'Crawled - currently not indexed')
  const indexed = state === 'Submitted and indexed'
  const discovered = state.startsWith('Discovered')
  const crawled = dateOf(
    dayOf(today()) - 2 - Math.floor(unit(`${path}|crawl`) * 40),
  )
  return {
    inspectionResult: {
      inspectionResultLink: 'https://search.google.com/search-console',
      indexStatusResult: {
        verdict: indexed ? 'PASS' : 'NEUTRAL',
        coverageState: state,
        robotsTxtState: 'ALLOWED',
        indexingState: 'INDEXING_ALLOWED',
        ...(discovered
          ? { pageFetchState: 'PAGE_FETCH_STATE_UNSPECIFIED' }
          : {
              lastCrawlTime: `${crawled}T09:14:00Z`,
              pageFetchState: 'SUCCESSFUL',
              crawledAs: 'MOBILE',
              googleCanonical: state.startsWith('Duplicate')
                ? urlOf('/guides')
                : url,
              userCanonical: url,
            }),
        sitemap: [`${ORIGIN}/sitemap.xml`],
      },
    },
  }
}

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })

// The demo account's Google: answers the Search Console, URL Inspection and
// Google Analytics calls the reports make, and refuses everything else.
export async function demoGoogleFetch(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const parsed = new URL(url)
  const body =
    typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : {}
  if (parsed.hostname === 'www.googleapis.com') {
    if (parsed.pathname === '/webmasters/v3/sites') {
      return json({
        siteEntry: [
          { siteUrl: DEMO_SITE, permissionLevel: 'siteRestrictedUser' },
        ],
      })
    }
    const site = parsed.pathname.match(
      /^\/webmasters\/v3\/sites\/([^/]+)\/searchAnalytics\/query$/,
    )?.[1]
    if (site !== undefined) {
      if (decodeURIComponent(site) !== DEMO_SITE) {
        return json(
          {
            error: {
              message: 'User does not have sufficient permission for site.',
            },
          },
          403,
        )
      }
      return json(demoSearchAnalytics(body as Query))
    }
  }
  if (
    parsed.hostname === 'searchconsole.googleapis.com' &&
    parsed.pathname === '/v1/urlInspection/index:inspect'
  ) {
    const result = demoInspection(
      String((body as { inspectionUrl?: unknown }).inspectionUrl ?? ''),
    )
    return result
      ? json(result)
      : json(
          {
            error: {
              message:
                'You do not own this site, or the inspected URL is not part of this property.',
            },
          },
          403,
        )
  }
  if (
    parsed.hostname === 'analyticsadmin.googleapis.com' &&
    parsed.pathname === '/v1beta/accountSummaries'
  ) {
    return json({ accountSummaries: [] })
  }
  return json({ error: { message: 'Not available in the demo account.' } }, 404)
}
