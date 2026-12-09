import {
  type AiBreakdown,
  aiBreakdown,
  CommandError,
  dateWindow,
} from '@seo/core/commands'
import { propertyChoices } from './audit/choices.ts'
import { directory } from './google.ts'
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
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export async function toolRoute(
  request: Request,
  env: Env,
  path: string,
  userId: string | null,
): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'not_found' }, 404)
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
  if (!userId) return json({ error: 'not_signed_in' }, 401)
  const property = new URL(request.url).searchParams.get('property') ?? ''
  if (!property || property.length > 300) {
    return json({ error: 'Pick a Search Console property.' }, 400)
  }
  if (path === '/account/tools/search-console/ai') {
    const key = `${userId} ${property}`
    const hit = aiCache.get(key)
    if (hit && Date.now() - hit.at < AI_TTL_MS) return json(hit.body)
    try {
      const body = await aiBreakdown(
        directory(env, await accountsOf(env, userId)).searchAnalytics(),
        property,
      )
      aiCache.delete(key)
      if (aiCache.size >= AI_MAX_CACHED) {
        aiCache.delete(aiCache.keys().next().value ?? '')
      }
      aiCache.set(key, { at: Date.now(), body })
      return json(body)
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

function failed(error: unknown): Response {
  if (error instanceof CommandError) {
    const status = error.code === 'NO_ACCESS' ? 403 : 502
    return json({ error: firstSentence(error.message) }, status)
  }
  throw error
}

// Error texts end with an agent hint; the page shows only the first part.
const firstSentence = (text: string) => text.split(/(?<=\.)\s/)[0] ?? text
