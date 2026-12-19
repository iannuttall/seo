export const PAID_TOOL_DAILY_LIMIT = 3
export const FREE_TOOL_DAILY_LIMIT = 10
// Runs of each tool a day for an account on a plan, or one with the
// unlimited-tools flag: a cap against runaway scripts, not a quota.
export const PLAN_TOOL_DAILY_LIMIT = 100
export const MAX_PROVIDER_DAILY_LIMIT = 100_000
export const PAID_TOOL_GUARD_RETENTION_DAYS = 2

export const PAID_TOOL_PROVIDERS = {
  'spam-score': 'dataforseo-spam',
  // Ahrefs' free Domain Rating, with DataForSEO's linking domains.
  'domain-rating': 'dataforseo-rating',
  'website-traffic': 'dataforseo-traffic',
  'competitor-keywords': 'dataforseo-research',
  'serp-checker': 'dataforseo-research',
  'title-words': 'dataforseo-research',
  'people-also-ask': 'dataforseo-research',
  'content-brief': 'dataforseo-research',
  'seo-roi': 'dataforseo-research',
  backlinks: 'dataforseo-backlinks',
  'ai-visibility': 'dataforseo-ai',
  'ai-overview': 'dataforseo-ai',
  'query-fan-out': 'dataforseo-ai',
  'keyword-clustering': 'dataforseo-ai',
  'index-checker': 'dataforseo-ai',
  // Jev judging the free internal links check, beside its text matching.
  'internal-links-jev': 'typesafe',
  // Cloudflare's browser loading a page for the Googlebot tester.
  'googlebot-render': 'cloudflare-browser',
  // Workers AI suggesting questions for the AI visibility checker.
  'ai-visibility-questions': 'workers-ai',
} as const

// What one run costs the provider's daily budget. The AI search tools share
// one budget counted in US cents, so each run reserves its worst-case
// DataForSEO cost, rounded up; every other tool counts one call.
export const PAID_TOOL_COST: Partial<Record<PaidToolId, number>> = {
  // 3 questions on 4 engines, about $0.0096 a question.
  'ai-visibility': 4,
  // 5 keywords, 20 results each, waiting for late AI Overviews.
  'ai-overview': 4,
  // 1 prompt asked of ChatGPT 3 times.
  'query-fan-out': 2,
  // 50 keywords, 10 results each, about $0.002 a keyword.
  'keyword-clustering': 10,
  // 5 URLs at up to $0.04 a URL, with retries.
  'index-checker': 20,
  // 25 pages at up to $0.001 a page of Jev.
  'internal-links-jev': 3,
}

export function paidToolCost(tool: PaidToolId): number {
  return PAID_TOOL_COST[tool] ?? 1
}

// Runs a person may make a day. A browser load is part of a free check, so
// it keeps the free tools' allowance instead of the paid tools' three.
export const PAID_TOOL_IDENTITY_LIMIT: Partial<Record<PaidToolId, number>> = {
  'googlebot-render': FREE_TOOL_DAILY_LIMIT,
  'ai-visibility-questions': FREE_TOOL_DAILY_LIMIT,
}

export function paidToolIdentityLimit(tool: PaidToolId): number {
  return PAID_TOOL_IDENTITY_LIMIT[tool] ?? PAID_TOOL_DAILY_LIMIT
}

export const PUBLIC_WORKER_TOOLS = [
  'llms-txt',
  'sitemap',
  'sitemap-extractor',
  'sitemap-validator',
  'robots-txt',
  'serp-preview',
  'favicon-checker',
  'domain-age',
  'open-graph',
  'noindex-checker',
  'redirect-map',
  'redirect-checker',
  'seo-checker',
  'internal-links',
  'agent-readiness',
  'googlebot-tester',
  'ai-visibility-questions',
  'bot-access',
  'bot-ip',
] as const

export type PaidToolId = keyof typeof PAID_TOOL_PROVIDERS
export type PaidToolProvider = (typeof PAID_TOOL_PROVIDERS)[PaidToolId]
export type PublicWorkerToolId = (typeof PUBLIC_WORKER_TOOLS)[number]

export type ToolIdentityQuotaDecision =
  | {
      allowed: true
      identityUsed: number
      identityRemaining: number
    }
  | {
      allowed: false
      reason: 'identity-limit'
      identityUsed: number
      identityRemaining: number
    }

export type PaidToolQuotaDecision =
  | {
      allowed: true
      identityUsed: number
      identityRemaining: number
      providerUsed: number
      providerRemaining: number
    }
  | {
      allowed: false
      reason: 'identity-limit' | 'provider-limit'
      identityUsed: number
      identityRemaining: number
      providerUsed: number
      providerRemaining: number
    }

export type TurnstileVerification =
  | {
      ok: true
      action: string
      hostname: string
    }
  | {
      ok: false
      reason:
        | 'invalid-token'
        | 'action-mismatch'
        | 'hostname-mismatch'
        | 'unavailable'
      retryable: boolean
    }

type TurnstileResponse = {
  success?: unknown
  action?: unknown
  hostname?: unknown
  metadata?: unknown
}

type TurnstileFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

export type VerifyTurnstileOptions = {
  token: string
  secretKey: string
  expectedAction: PaidToolId
  remoteIp?: string
  allowLocalhostForTests?: boolean
  fetcher?: TurnstileFetch
  idempotencyKey?: string
  timeoutMilliseconds?: number
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const IDENTITY_HASH_PATTERN = /^[0-9a-f]{64}$/
const TURNSTILE_ENDPOINT =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const TURNSTILE_RESPONSE_BYTES = 16_384
const DEFAULT_TURNSTILE_TIMEOUT_MS = 5_000
const LOCAL_TEST_HOSTNAMES = new Set(['localhost', '127.0.0.1'])

function validUtcDay(day: string): boolean {
  if (!DAY_PATTERN.test(day)) return false
  const start = Date.parse(`${day}T00:00:00.000Z`)
  return (
    Number.isFinite(start) && new Date(start).toISOString().slice(0, 10) === day
  )
}

export function utcDay(now: Date | number = new Date()): string {
  const date = typeof now === 'number' ? new Date(now) : now
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid date.')
  return date.toISOString().slice(0, 10)
}

export function paidToolQuotaObjectName(day: string): string {
  if (!validUtcDay(day)) throw new Error('Invalid UTC day.')
  return `paid-tools:${day}`
}

export function paidToolQuotaCleanupAt(day: string): number {
  if (!validUtcDay(day)) throw new Error('Invalid UTC day.')
  return (
    Date.parse(`${day}T00:00:00.000Z`) +
    PAID_TOOL_GUARD_RETENTION_DAYS * 86_400_000
  )
}

// A signed-out visitor's free run of a tool: once a calendar month (UTC),
// lasting this long from the first request so a run that takes several
// requests, or a retry after a typo, still counts as one.
export const SIGNED_OUT_RUN_MS = 30 * 60_000
const MONTH_PATTERN = /^\d{4}-\d{2}$/
const GATE_PATTERN = /^[a-z0-9-]{1,64}$/

export function utcMonth(now: Date | number = new Date()): string {
  return utcDay(now).slice(0, 7)
}

export function isGateId(value: unknown): value is string {
  return typeof value === 'string' && GATE_PATTERN.test(value)
}

export function signedOutObjectName(month: string): string {
  if (!MONTH_PATTERN.test(month)) throw new Error('Invalid UTC month.')
  return `tool-gate:${month}`
}

// Two days after the month ends, as the daily objects keep two days.
export function signedOutCleanupAt(month: string): number {
  if (!MONTH_PATTERN.test(month)) throw new Error('Invalid UTC month.')
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const end = Date.UTC(year, monthNumber, 1)
  if (!Number.isFinite(end) || utcMonth(end - 1) !== month) {
    throw new Error('Invalid UTC month.')
  }
  return end + PAID_TOOL_GUARD_RETENTION_DAYS * 86_400_000
}

export function isPaidToolId(value: unknown): value is PaidToolId {
  return typeof value === 'string' && value in PAID_TOOL_PROVIDERS
}

export function isPublicWorkerToolId(
  value: unknown,
): value is PublicWorkerToolId {
  return (
    typeof value === 'string' &&
    PUBLIC_WORKER_TOOLS.includes(value as PublicWorkerToolId)
  )
}

export function isPaidToolIdentityHash(value: unknown): value is string {
  return typeof value === 'string' && IDENTITY_HASH_PATTERN.test(value)
}

export function validateProviderDailyLimit(value: number): number {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > MAX_PROVIDER_DAILY_LIMIT
  ) {
    throw new Error('Invalid provider daily limit.')
  }
  return value
}

export function decideToolIdentityQuota(
  identityUsed: number,
  limit: number,
): ToolIdentityQuotaDecision {
  if (!Number.isSafeInteger(identityUsed) || identityUsed < 0) {
    throw new Error('Invalid quota usage.')
  }
  const identityRemaining = Math.max(0, limit - identityUsed)
  if (identityUsed >= limit) {
    return {
      allowed: false,
      reason: 'identity-limit',
      identityUsed,
      identityRemaining,
    }
  }
  return {
    allowed: true,
    identityUsed: identityUsed + 1,
    identityRemaining: limit - identityUsed - 1,
  }
}

export function decidePaidToolQuota(input: {
  identityUsed: number
  providerUsed: number
  providerDailyLimit: number
  // How much of the provider budget this call takes. Default 1.
  cost?: number
  // Runs a person may make a day. Default PAID_TOOL_DAILY_LIMIT.
  identityLimit?: number
}): PaidToolQuotaDecision {
  const providerDailyLimit = validateProviderDailyLimit(
    input.providerDailyLimit,
  )
  const cost = input.cost ?? 1
  if (
    !Number.isSafeInteger(cost) ||
    cost < 1 ||
    !Number.isSafeInteger(input.identityUsed) ||
    input.identityUsed < 0 ||
    !Number.isSafeInteger(input.providerUsed) ||
    input.providerUsed < 0
  ) {
    throw new Error('Invalid quota usage.')
  }

  const identity = decideToolIdentityQuota(
    input.identityUsed,
    input.identityLimit ?? PAID_TOOL_DAILY_LIMIT,
  )
  const providerRemaining = Math.max(0, providerDailyLimit - input.providerUsed)

  if (!identity.allowed) {
    return {
      allowed: false,
      reason: 'identity-limit',
      identityUsed: identity.identityUsed,
      identityRemaining: identity.identityRemaining,
      providerUsed: input.providerUsed,
      providerRemaining,
    }
  }
  if (input.providerUsed + cost > providerDailyLimit) {
    return {
      allowed: false,
      reason: 'provider-limit',
      identityUsed: input.identityUsed,
      identityRemaining: identity.identityRemaining,
      providerUsed: input.providerUsed,
      providerRemaining,
    }
  }

  return {
    allowed: true,
    identityUsed: identity.identityUsed,
    identityRemaining: identity.identityRemaining,
    providerUsed: input.providerUsed + cost,
    providerRemaining: providerDailyLimit - input.providerUsed - cost,
  }
}

function normalizeConnectingIp(value: string | null): string | undefined {
  const ip = value?.trim()
  if (!ip || ip.length > 64 || !/^[0-9a-f:.]+$/i.test(ip)) {
    return undefined
  }
  return ip.toLowerCase()
}

function bytesToHex(value: ArrayBuffer): string {
  return Array.from(new Uint8Array(value), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

export async function derivePaidToolIdentityHash(
  ip: string,
  day: string,
  secret: string,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<string> {
  const normalizedIp = normalizeConnectingIp(ip)
  if (!normalizedIp) throw new Error('Invalid connecting IP.')
  if (!validUtcDay(day)) throw new Error('Invalid UTC day.')
  if (secret.length < 32) throw new Error('Identity secret is too short.')
  return hmacHex(secret, `paid-tool:v1\n${day}\n${normalizedIp}`, subtle)
}

export async function hmacHex(
  secret: string,
  text: string,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<string> {
  const encoder = new TextEncoder()
  const key = await subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return bytesToHex(await subtle.sign('HMAC', key, encoder.encode(text)))
}

// What a sign-in pass says about the account: free, on a plan with usage
// left, or granted the unlimited-tools flag.
export type ToolTier = 'free' | 'plan' | 'unlimited'

export type SignedIn = { account: string; tier: ToolTier }

// The account behind a request that carried a valid sign-in pass, set by the
// sign-in gate (tool-gate.ts) before any tool runs. A signed-in person's
// daily limits count per account instead of per IP address.
export const signedInAccount = new WeakMap<Request, SignedIn>()

// A request's daily runs of a tool: the free limit, or PLAN_TOOL_DAILY_LIMIT
// for an account on a plan or with the unlimited-tools flag.
export function identityLimitFor(request: Request, free: number): number {
  const tier = signedInAccount.get(request)?.tier
  return tier === 'plan' || tier === 'unlimited' ? PLAN_TOOL_DAILY_LIMIT : free
}

// The error when a person reaches a tool's daily limit. A free account is
// told a plan lifts it, since that is what the plan gives the free tools.
export function dailyLimitMessage(request: Request): string {
  return signedInAccount.get(request)?.tier === 'free'
    ? `That's today's free checks. Try again tomorrow, or pick a plan on your account page for up to ${PLAN_TOOL_DAILY_LIMIT} a day.`
    : 'Daily check limit reached. Try again tomorrow.'
}

export function isIdentityLimit(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= PLAN_TOOL_DAILY_LIMIT
  )
}

export async function derivePaidToolIdentityFromRequest(
  request: Request,
  day: string,
  secret: string,
): Promise<string | undefined> {
  const account = signedInAccount.get(request)?.account
  if (account) {
    if (!validUtcDay(day)) throw new Error('Invalid UTC day.')
    if (secret.length < 32) throw new Error('Identity secret is too short.')
    return hmacHex(secret, `paid-tool:v1\n${day}\naccount:${account}`)
  }
  const ip = normalizeConnectingIp(request.headers.get('cf-connecting-ip'))
  if (!ip) return undefined
  return derivePaidToolIdentityHash(ip, day, secret)
}

async function boundedJson(
  response: Response,
  maximumBytes: number,
): Promise<unknown> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maximumBytes) {
    throw new Error('Response is too large.')
  }
  if (!response.body) throw new Error('Response body is missing.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    bytes += chunk.value.byteLength
    if (bytes > maximumBytes) {
      await reader.cancel()
      throw new Error('Response is too large.')
    }
    text += decoder.decode(chunk.value, { stream: true })
  }
  return JSON.parse(text + decoder.decode()) as unknown
}

function isTurnstileResponse(value: unknown): value is TurnstileResponse {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isOfficialAlwaysPassTestResponse(result: TurnstileResponse): boolean {
  if (
    result.hostname !== 'example.com' ||
    result.action !== undefined ||
    !result.metadata ||
    typeof result.metadata !== 'object' ||
    Array.isArray(result.metadata)
  ) {
    return false
  }

  return (
    (result.metadata as Record<string, unknown>).result_with_testing_key ===
    true
  )
}

export async function verifyTurnstile(
  options: VerifyTurnstileOptions,
): Promise<TurnstileVerification> {
  if (
    !options.token ||
    options.token.length > 2_048 ||
    !options.secretKey ||
    !isPaidToolId(options.expectedAction)
  ) {
    return { ok: false, reason: 'invalid-token', retryable: true }
  }

  const timeoutMilliseconds =
    options.timeoutMilliseconds ?? DEFAULT_TURNSTILE_TIMEOUT_MS
  if (
    !Number.isSafeInteger(timeoutMilliseconds) ||
    timeoutMilliseconds < 250 ||
    timeoutMilliseconds > 10_000
  ) {
    throw new Error('Invalid Turnstile timeout.')
  }

  try {
    const response = await (options.fetcher ?? fetch)(TURNSTILE_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        secret: options.secretKey,
        response: options.token,
        ...(options.remoteIp ? { remoteip: options.remoteIp } : {}),
        idempotency_key: options.idempotencyKey ?? crypto.randomUUID(),
      }),
      signal: AbortSignal.timeout(timeoutMilliseconds),
    })
    if (!response.ok) {
      return { ok: false, reason: 'unavailable', retryable: true }
    }

    const result = await boundedJson(response, TURNSTILE_RESPONSE_BYTES)
    if (!isTurnstileResponse(result) || result.success !== true) {
      return { ok: false, reason: 'invalid-token', retryable: true }
    }
    if (
      options.allowLocalhostForTests === true &&
      isOfficialAlwaysPassTestResponse(result)
    ) {
      return {
        ok: true,
        action: options.expectedAction,
        hostname: 'example.com',
      }
    }
    if (result.action !== options.expectedAction) {
      return { ok: false, reason: 'action-mismatch', retryable: true }
    }
    if (typeof result.hostname !== 'string') {
      return { ok: false, reason: 'hostname-mismatch', retryable: false }
    }
    const validHostname =
      result.hostname === 'seoskill.dev' ||
      (options.allowLocalhostForTests === true &&
        LOCAL_TEST_HOSTNAMES.has(result.hostname))
    if (!validHostname) {
      return { ok: false, reason: 'hostname-mismatch', retryable: false }
    }

    return {
      ok: true,
      action: options.expectedAction,
      hostname: result.hostname,
    }
  } catch {
    return { ok: false, reason: 'unavailable', retryable: true }
  }
}
