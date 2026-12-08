import {
  REDIRECT_REASON,
  type RedirectTarget,
  traceRedirects,
} from '@seo/core/commands'
import { directory } from '../google.ts'
import { accountsOf } from '../store.ts'
import { flushUnmetered } from '../usage.ts'
import { type Google, inspectThrough } from './checks.ts'
import type { Meter } from './meter.ts'

// Where the pages Google reports as "Page with redirect" end up now, for
// the index email, the weekly summary, the report's weekly audit, seo next
// and seo_index.

// URLs followed in one call, each hop's timeout, and how long a live trace
// is kept. Only an end page never checked is inspected, so each is
// inspected once.
export const MAX_FOLLOWED = 10
const HOP_TIMEOUT_MS = 5000
const TRACE_MS = 86_400_000

type Site = {
  user_id: string
  property: string
  origin: string | null
  scope: string
}

type Trace = Omit<RedirectTarget, 'indexed' | 'coverage'> & { at: number }

// Where each "Page with redirect" URL ends up now, for the first
// MAX_FOLLOWED: a live trace (kept a day on the URL's row), then the end
// page's own Google result from the store. An end page on the same host
// that was never checked is inspected through the store, so the next call
// reads it. Loops,
// chains and failed fetches come back as the trace saw them.
export async function followRedirects(
  meter: Meter,
  site: Site,
  google: () => Promise<Google>,
  rows: { url: string; coverage: string | null }[],
  now = Date.now(),
): Promise<Map<string, RedirectTarget>> {
  const urls = [
    ...new Set(
      rows
        .filter((row) => row.coverage === REDIRECT_REASON)
        .map((row) => row.url),
    ),
  ].slice(0, MAX_FOLLOWED)
  const traces = await Promise.all(
    urls.map(async (url): Promise<[string, Trace]> => {
      const saved = meter.one<{ redirect: string | null }>(
        'SELECT redirect FROM checks WHERE url = ?',
        url,
      )?.redirect
      const kept = saved ? (JSON.parse(saved) as Trace) : null
      if (kept && kept.at > now - TRACE_MS) return [url, kept]
      // A server error is traced once more: a cold page often fails once.
      const once = () => traceRedirects(url, { timeoutMs: HOP_TIMEOUT_MS })
      let trace = await once()
      if ((trace.final_status ?? 0) >= 500) trace = await once()
      const fresh: Trace = {
        to: trace.final_url,
        hops: trace.hops,
        outcome: trace.outcome,
        status: trace.final_status,
        ...(trace.error ? { error: trace.error.slice(0, 200) } : {}),
        at: now,
      }
      meter.run(
        'UPDATE checks SET redirect = ? WHERE url = ?',
        JSON.stringify(fresh),
        url,
      )
      return [url, fresh]
    }),
  )
  const stored = (url: string) =>
    meter.one<{
      verdict: string | null
      coverage: string | null
      checked_at: number | null
    }>('SELECT verdict, coverage, checked_at FROM checks WHERE url = ?', url)
  let client: Promise<Google> | null = null
  const out = new Map<string, RedirectTarget>()
  for (const [url, trace] of traces) {
    const live = trace.outcome === 'done' && trace.hops > 0
    // Only a page on the redirected URL's host, or the site's, is inspected:
    // Google answers nothing for a URL outside the property.
    const host = (value: string) => new URL(value).host
    const own =
      live &&
      (host(trace.to) === host(url) ||
        Boolean(site.origin && trace.to.startsWith(`${site.origin}/`)))
    let result = live ? stored(trace.to) : null
    if (own && !result?.checked_at && trace.status === 200) {
      client ??= google()
      await client
        .then((linked) => inspectThrough(meter, site, linked, trace.to))
        .catch(() => null)
      result = stored(trace.to)
    }
    out.set(url, {
      to: trace.to,
      hops: trace.hops,
      outcome: trace.outcome,
      status: trace.status,
      ...(trace.error ? { error: trace.error } : {}),
      indexed: result?.verdict ? result.verdict === 'PASS' : null,
      coverage: result?.coverage ?? null,
    })
  }
  return out
}

// The rows, each "Page with redirect" one with where it ends up now.
// Inspections it makes are added to the account's usage.
export async function withRedirects<
  R extends { url: string; coverage: string | null },
>(
  env: Env,
  meter: Meter,
  site: Site,
  rows: R[],
): Promise<(R & { redirect?: RedirectTarget })[]> {
  // The person's Google accounts, read only when an end page needs a check.
  const google = async () => directory(env, await accountsOf(env, site.user_id))
  const targets = await followRedirects(meter, site, google, rows).finally(() =>
    flushUnmetered(env, meter, site.user_id),
  )
  return rows.map((row) => {
    const redirect = targets.get(row.url)
    return redirect ? { ...row, redirect } : row
  })
}
