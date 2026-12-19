import {
  type AiBreakdown,
  aiBreakdown,
  CommandError,
  dateWindow,
} from '@seo/core/commands'
import { aiSearchFree, aiSearchPaid, forgetAiSearch } from './ai-search.ts'
import { propertyChoices } from './audit/choices.ts'
import { betaFlags } from './beta.ts'
import { directory } from './google.ts'
import { charge, MARKUP, onPlanWithUsage } from './meter.ts'
import { accountsOf } from './store.ts'

// JSON for the free tools on the seoskill.dev site, read with the account
// page's cookie, so a tool uses the Google accounts the person already
// linked. Removing a Google account or Delete everything on the account
// page ends it. Nothing fetched here is kept.

// Search Console keeps 16 months.
const DAILY_DAYS = 480

// The AI traffic checker's answer for a person and property, kept in this
// Worker's memory for a few minutes so a reload does not ask Google again.
// Never written anywhere.
const AI_TTL_MS = 10 * 60_000
const AI_MAX_CACHED = 200
const aiCache = new Map<string, { at: number; body: AiBreakdown }>()

// After a Google account is removed, its data stops showing at once.
export function forgetToolData(userId: string): void {
  for (const key of aiCache.keys()) {
    if (key.startsWith(`${userId} `)) aiCache.delete(key)
  }
  forgetAiSearch(userId)
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export async function toolRoute(
  request: Request,
  env: Env,
  path: string,
  userId: string | null,
  waitUntil: (promise: Promise<unknown>) => void = () => {},
): Promise<Response> {
  if (path === '/account/tools/charge') return chargeToolRun(request, env)
  const paid = path === '/account/tools/ai-search/answers'
  if (request.method !== (paid ? 'POST' : 'GET')) {
    return json({ error: 'not_found' }, 404)
  }
  if (path === '/account/tools/session') {
    if (!userId) return json({ signedIn: false })
    const found = await propertyChoices(
      env,
      userId,
      await accountsOf(env, userId),
    )
    return json({
      signedIn: true,
      properties: found.choices.map((choice) => choice.property),
      failed: found.failed,
    })
  }
  if (path === '/account/tools/pass') {
    if (!userId) return json({ error: 'not_signed_in' }, 401)
    if (!env.TOOL_PASS_KEY) return json({ error: 'unavailable' }, 503)
    return json(
      await toolPass(env.TOOL_PASS_KEY, userId, await toolTier(env, userId)),
    )
  }
  if (!userId) return json({ error: 'not_signed_in' }, 401)
  const property = new URL(request.url).searchParams.get('property') ?? ''
  if (!property || property.length > 300) {
    return json({ error: 'Pick a Search Console property.' }, 400)
  }
  if (path === '/account/tools/search-console/ai') {
    try {
      return json(await breakdownOf(env, userId, property))
    } catch (error) {
      return failed(error)
    }
  }
  if (path === '/account/tools/ai-search/free') {
    try {
      const breakdown = await breakdownOf(env, userId, property).catch(
        () => null,
      )
      return json(await aiSearchFree(env, userId, property, breakdown))
    } catch (error) {
      return failed(error)
    }
  }
  if (paid) {
    // Spends the account's usage, so only from the site's own page: the
    // cookie is SameSite=Lax, and the Origin must be this server's.
    if (request.headers.get('origin') !== new URL(env.PUBLIC_URL).origin) {
      return json({ error: 'not_found' }, 404)
    }
    const country = new URL(request.url).searchParams.get('country') ?? 'us'
    if (!/^[a-z]{2}$/.test(country)) {
      return json({ error: 'Pick a country.' }, 400)
    }
    try {
      const breakdown = await breakdownOf(env, userId, property).catch(
        () => null,
      )
      return json(
        await aiSearchPaid(
          env,
          userId,
          property,
          country,
          breakdown,
          waitUntil,
        ),
      )
    } catch (error) {
      return failed(error)
    }
  }
  if (path === '/account/tools/search-console/daily') {
    try {
      const range = dateWindow({}, DAILY_DAYS)
      const result = await directory(
        env,
        await accountsOf(env, userId),
      ).searchAnalytics()(property, {
        ...range,
        dimensions: ['date'],
        type: 'web',
        maxRows: DAILY_DAYS + 10,
      })
      const days = result.rows
        .map((row) => ({
          date: row.keys[0] ?? '',
          clicks: row.clicks,
          impressions: row.impressions,
        }))
        .filter((day) => day.date)
        .sort((left, right) => (left.date < right.date ? -1 : 1))
      return json({ property, ...range, days })
    } catch (error) {
      return failed(error)
    }
  }
  return json({ error: 'not_found' }, 404)
}

// The site's free tools stop after one free run a month for signed-out
// visitors. The site Worker cannot read this server's cookie, so a signed-in
// page asks here for a pass it sends with each tool request: the account id,
// its tier and an expiry, signed with TOOL_PASS_KEY, which the site Worker
// shares (apps/web/worker/tools/tool-gate.ts).
const PASS_TTL_SECONDS = 15 * 60

type ToolTier = 'free' | 'plan' | 'unlimited'

// What the free tools allow the account: everything for the unlimited-tools
// flag, a plan's limits while it has usage left, else the free account's.
async function toolTier(env: Env, userId: string): Promise<ToolTier> {
  if ((await betaFlags(env, userId)).has('unlimited-tools')) return 'unlimited'
  return (await onPlanWithUsage(env, userId)) ? 'plan' : 'free'
}

async function hmacHex(key: string, text: string): Promise<string> {
  const encoder = new TextEncoder()
  const hmac = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', hmac, encoder.encode(text))
  return Array.from(new Uint8Array(signature), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

async function toolPass(
  key: string,
  userId: string,
  tier: ToolTier,
): Promise<{ pass: string; expiresAt: number }> {
  const expiry = Math.floor(Date.now() / 1000) + PASS_TTL_SECONDS
  const signature = await hmacHex(
    key,
    `tool-pass:v2\n${userId}\n${tier}\n${expiry}`,
  )
  const account = btoa(userId)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return {
    pass: `${account}.${tier}.${expiry}.${signature}`,
    expiresAt: expiry * 1000,
  }
}

// A run of a paid-data tool by an account on a plan, sent by the site Worker
// over its service binding once the run is done, charged to the plan's usage
// at what DataForSEO charged. The body is signed with TOOL_PASS_KEY, so only the site
// Worker can send one, and it must be fresh.
const CHARGE_HEADER = 'x-seo-tool-charge'
const CHARGE_MAX_AGE_MS = 5 * 60_000
const CHARGE_MAX_USD = 1

async function chargeToolRun(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST' || !env.TOOL_PASS_KEY) {
    return json({ error: 'not_found' }, 404)
  }
  const text = await request.text()
  const signature = request.headers.get(CHARGE_HEADER) ?? ''
  const expected = await hmacHex(env.TOOL_PASS_KEY, `tool-charge:v1\n${text}`)
  let difference = text.length > 1_024 ? 1 : expected.length ^ signature.length
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index)
  }
  if (difference !== 0) return json({ error: 'not_found' }, 404)
  const body = JSON.parse(text) as {
    account?: unknown
    costUsd?: unknown
    at?: unknown
  }
  if (
    typeof body.account !== 'string' ||
    typeof body.costUsd !== 'number' ||
    !(body.costUsd > 0 && body.costUsd <= CHARGE_MAX_USD) ||
    typeof body.at !== 'number' ||
    Math.abs(Date.now() - body.at) > CHARGE_MAX_AGE_MS
  ) {
    return json({ error: 'invalid' }, 400)
  }
  // At cost: charge adds research's MARKUP, which the free tools don't.
  await charge(env, body.account, body.costUsd / MARKUP)
  return json({ charged: true })
}

// The AI traffic checker's breakdown, kept a few minutes per person and
// property so the report's other parts do not ask Google again.
async function breakdownOf(
  env: Env,
  userId: string,
  property: string,
): Promise<AiBreakdown> {
  const key = `${userId} ${property}`
  const hit = aiCache.get(key)
  if (hit && Date.now() - hit.at < AI_TTL_MS) return hit.body
  const body = await aiBreakdown(
    directory(env, await accountsOf(env, userId)).searchAnalytics(),
    property,
  )
  aiCache.delete(key)
  if (aiCache.size >= AI_MAX_CACHED) {
    aiCache.delete(aiCache.keys().next().value ?? '')
  }
  aiCache.set(key, { at: Date.now(), body })
  return body
}

function failed(error: unknown): Response {
  if (error instanceof CommandError) {
    const status =
      error.code === 'NO_ACCESS'
        ? 403
        : error.code === 'USAGE_LIMIT' || error.code === 'INVALID_INPUT'
          ? 400
          : 502
    return json({ error: firstSentence(error.message) }, status)
  }
  throw error
}

// Error texts end with an agent hint; the page shows only the first part.
const firstSentence = (text: string) => text.split(/(?<=\.)\s/)[0] ?? text
