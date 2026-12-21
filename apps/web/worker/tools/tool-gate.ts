import { jsonResponse } from './http.ts'
import type { SignedOutRun } from './paid-tool-guard.ts'
import {
  hmacHex,
  type SignedIn,
  signedInAccount,
  signedOutObjectName,
  type ToolTier,
  utcMonth,
} from './paid-tool-guard-core.ts'
import type { ProtectedToolGuardNamespace } from './protected-tool-handler.ts'

// The free tools' sign-in gate. A signed-out visitor gets one free run of
// each tool a month; after that the tool answers 401 and the page offers
// Google sign-in (src/components/tools/ToolGate.astro). A signed-in page
// sends a short-lived pass from the account server (/account/tools/pass in
// apps/mcp/src/tool-pages.ts), and its daily limits then count per account.

type ToolGateEnv = {
  PAID_TOOL_GUARD: ProtectedToolGuardNamespace
  TOOL_QUOTA_HASH_KEY: string
  TOOL_PASS_KEY: string
  TELEMETRY_DB?: D1Database
}

// Adds one to the day's count of a tool's signed-out requests, allowed or
// refused (migrations/0008_free_tool_runs.sql). A tool's own page fetches from
// seoskill.dev itself; anything else, such as an agent, is direct.
async function countSignedOut(
  db: D1Database | undefined,
  request: Request,
  gate: string,
  outcome: 'allowed' | 'refused',
  now: Date,
): Promise<void> {
  if (!db) return
  const caller =
    request.headers.get('sec-fetch-site') === 'same-origin' ? 'page' : 'direct'
  await db
    .prepare(
      `INSERT INTO free_tool_runs (day, tool, outcome, caller, count)
       VALUES (?1, ?2, ?3, ?4, 1)
       ON CONFLICT (day, tool, outcome, caller) DO UPDATE SET count = count + 1`,
    )
    .bind(now.toISOString().slice(0, 10), gate, outcome, caller)
    .run()
    .catch(() => {})
}

export const TOOL_PASS_HEADER = 'x-seo-tool-pass'

// Each tool endpoint and the tool whose free run it counts against. Steps of
// one tool, such as the robots.txt checker's page files or the AI visibility
// checker's suggested questions, share its run.
const GATE_BY_PATH = new Map<string, string>([
  ['/api/tools/llms-txt', 'llms-txt'],
  ['/api/tools/sitemap', 'sitemap'],
  ['/api/tools/sitemap-extractor', 'sitemap-extractor'],
  ['/api/tools/sitemap-validator', 'sitemap-validator'],
  ['/api/tools/robots-txt', 'robots-txt'],
  ['/api/tools/page-files', 'robots-txt'],
  ['/api/tools/serp-preview', 'serp-preview'],
  ['/api/tools/favicon-checker', 'favicon-checker'],
  ['/api/tools/domain-age', 'domain-age'],
  ['/api/tools/open-graph', 'open-graph'],
  ['/api/tools/noindex-checker', 'noindex-checker'],
  ['/api/tools/redirect-map', 'redirect-map'],
  ['/api/tools/redirect-checker', 'redirect-checker'],
  ['/api/tools/seo-checker', 'seo-checker'],
  ['/api/tools/internal-links', 'internal-links'],
  ['/api/tools/agent-readiness', 'agent-readiness'],
  ['/api/tools/googlebot-tester', 'googlebot-tester'],
  ['/api/tools/bot-access', 'bot-access'],
  ['/api/tools/bot-ip', 'bot-ip'],
  ['/api/tools/ai-visibility/questions', 'ai-visibility'],
  ['/api/tools/ai-visibility', 'ai-visibility'],
  ['/api/tools/spam-site', 'spam-score'],
  ['/api/tools/spam-score', 'spam-score'],
  ['/api/tools/domain-rating', 'domain-rating'],
  ['/api/tools/backlinks', 'backlinks'],
  ['/api/tools/website-traffic', 'website-traffic'],
  ['/api/tools/competitor-keywords', 'competitor-keywords'],
  ['/api/tools/serp-checker', 'serp-checker'],
  ['/api/tools/title-words', 'title-words'],
  ['/api/tools/people-also-ask', 'people-also-ask'],
  ['/api/tools/seo-roi', 'seo-roi'],
  ['/api/tools/content-brief', 'content-brief'],
  ['/api/tools/content-brief/outlines', 'content-brief'],
  ['/api/tools/ai-overview', 'ai-overview'],
  ['/api/tools/query-fan-out', 'query-fan-out'],
  ['/api/tools/keyword-clustering', 'keyword-clustering'],
  ['/api/tools/index-checker', 'index-checker'],
])

const unavailable = () =>
  jsonResponse({ error: 'The tool is temporarily unavailable.' }, 503)

// The pass: the account id, what the account may do (ToolTier), its expiry
// in Unix seconds, and an HMAC of them with TOOL_PASS_KEY, which only this
// Worker and the account server hold. A pass from before tiers has no tier
// and counts as free; one lasts 15 minutes, so they are gone soon after a
// deploy.
export async function verifyToolPass(
  pass: string | null,
  key: string,
  now = Date.now(),
): Promise<SignedIn | undefined> {
  if (!pass || pass.length > 512 || key.length < 32) return undefined
  const parts = pass.split('.')
  const [encoded, tier, expiry, signature] =
    parts.length === 3
      ? [parts[0], 'free', parts[1], parts[2]]
      : parts.length === 4
        ? parts
        : []
  if (
    !encoded ||
    !isToolTier(tier) ||
    !expiry ||
    !signature ||
    !/^\d{1,12}$/.test(expiry)
  ) {
    return undefined
  }
  if (Number(expiry) * 1000 <= now) return undefined
  let account: string
  try {
    account = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))
  } catch {
    return undefined
  }
  if (!account || account.length > 128) return undefined
  const signed =
    parts.length === 3
      ? `tool-pass:v1\n${account}\n${expiry}`
      : `tool-pass:v2\n${account}\n${tier}\n${expiry}`
  const expected = await hmacHex(key, signed)
  if (expected.length !== signature.length) return undefined
  let difference = 0
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index)
  }
  return difference === 0 ? { account, tier } : undefined
}

const isToolTier = (value: unknown): value is ToolTier =>
  value === 'free' || value === 'plan' || value === 'unlimited'

export async function applyToolGate(
  request: Request,
  env: ToolGateEnv,
  now = new Date(),
  waitUntil: (promise: Promise<unknown>) => void = () => {},
): Promise<Response | undefined> {
  if (request.method !== 'POST') return undefined
  const gate = GATE_BY_PATH.get(new URL(request.url).pathname)
  if (!gate) return undefined

  const signedIn = await verifyToolPass(
    request.headers.get(TOOL_PASS_HEADER),
    env.TOOL_PASS_KEY ?? '',
    now.getTime(),
  ).catch(() => undefined)
  if (signedIn) {
    signedInAccount.set(request, signedIn)
    return undefined
  }

  const ip = request.headers.get('cf-connecting-ip')?.trim().toLowerCase()
  if (!ip || ip.length > 64 || !env.TOOL_QUOTA_HASH_KEY) return unavailable()
  const month = utcMonth(now)
  try {
    // A code that changes each month, so months can't be matched up.
    const identityHash = await hmacHex(
      env.TOOL_QUOTA_HASH_KEY,
      `tool-gate:v1\n${month}\n${ip}`,
    )
    const response = await env.PAID_TOOL_GUARD.getByName(
      signedOutObjectName(month),
    ).fetch('https://paid-tool-guard.internal/reserve', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'signed-out', month, identityHash, gate }),
    })
    const text = await response.text()
    if (!response.ok || text.length > 1_024) return unavailable()
    const run = JSON.parse(text) as SignedOutRun
    if (run.month !== month || run.gate !== gate) return unavailable()
    if (run.allowed) {
      waitUntil(countSignedOut(env.TELEMETRY_DB, request, gate, 'allowed', now))
      return undefined
    }
  } catch {
    return unavailable()
  }
  waitUntil(countSignedOut(env.TELEMETRY_DB, request, gate, 'refused', now))
  // Agents call these endpoints too, so the refusal says what signing in
  // gives and where, for the agent to pass on to its person.
  const signInUrl = new URL('/account', request.url).toString()
  return jsonResponse(
    {
      error: `This tool's free run for the month is used. Sign in free with Google at ${signInUrl} to keep using it every day. The same free account lets an AI agent read the site's own Search Console data: the searches each page shows for, its clicks and Google's index status. Setup for agents: ${new URL('/docs/getting-started.md', request.url)}`,
      signIn: true,
      signInUrl,
    },
    401,
  )
}
