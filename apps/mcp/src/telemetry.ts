import {
  COMMANDS,
  type CommandId,
  telemetryReportFor,
} from '@seo/core/commands'
import {
  agentFromClientName,
  isoWeek,
  SEO_VERSION,
  TELEMETRY_ENDPOINT,
  TELEMETRY_SCHEMA_VERSION,
} from '@seo/core/hosted'
import { type RunFailure, recordRun } from './runs.ts'
import type { ErrorCode } from './tools/registry.ts'

// Anonymous usage counts for the public stats page at seoskill.dev/stats,
// the same events the CLI sends: event, report id, agent, version and week.
// Never a site, URL, query, key, account or any report data. "hosted" in the
// os and arch fields tells hosted runs apart from CLI runs.

type Input = Record<string, unknown> | undefined

// The CLI report id each tool call counts as. Listing and raw-row calls are
// not reports, so they send nothing.
export function reportFor(tool: string, input: Input): string | null {
  const command = tool.replace(/^seo_/, '').replace('_', '-')
  if (!(command in COMMANDS)) return null
  const value = (key: string) =>
    typeof input?.[key] === 'string' ? (input[key] as string) : undefined
  return telemetryReportFor(command as CommandId, {
    section: value('section'),
    action: value('action'),
  })
}

export function agentFor(userAgent: string | null): string {
  return agentFromClientName(userAgent) ?? 'unknown'
}

const FAILURES: Record<ErrorCode, [string, string]> = {
  INVALID_INPUT: ['config', 'invalid_input'],
  NOT_CONNECTED: ['auth', 'auth_required'],
  NO_ACCESS: ['config', 'property_not_found'],
  NO_KEY: ['auth', 'auth_config_required'],
  NO_DATA: ['data', 'insufficient_data'],
  RATE_LIMITED: ['network', 'rate_limited'],
  GOOGLE_ERROR: ['network', 'provider_unavailable'],
  PROVIDER_ERROR: ['network', 'provider_unavailable'],
  // A usage quota, like a rate limit, not a broken setup.
  USAGE_LIMIT: ['config', 'rate_limited'],
}

export function events(input: {
  tool: string
  args: Input
  userAgent: string | null
  failure: RunFailure
  // The account's first finished audit, counted once like an install's.
  firstAudit?: boolean
  now?: Date
}): Record<string, string | number>[] {
  const report = reportFor(input.tool, input.args)
  if (!report) return []
  const base = {
    version: SEO_VERSION,
    agent: agentFor(input.userAgent),
    os: 'hosted',
    arch: 'hosted',
    node: '0',
    cohort: isoWeek(input.now ?? new Date()),
    schema: TELEMETRY_SCHEMA_VERSION,
    report,
  }
  if (input.failure === null) {
    return [
      { event: 'audit_start', ...base },
      { event: 'audit_complete', ...base },
      ...(input.firstAudit ? [{ event: 'first_audit_complete', ...base }] : []),
    ]
  }
  const [errorCategory, failureReason] =
    input.failure === 'INTERNAL'
      ? ['internal', 'internal_error']
      : FAILURES[input.failure]
  return [
    { event: 'audit_start', ...base },
    { event: 'audit_failed', ...base, errorCategory, failureReason },
  ]
}

// Records the run against the account (runs.ts), then sends the anonymous
// events. A failed write never stops the events.
export async function countRun(
  env: Env,
  input: {
    userId: string
    tool: string
    args: Input
    userAgent: string | null
    failure: RunFailure
  },
): Promise<void> {
  const firstAudit = await recordRun(env, {
    userId: input.userId,
    tool: input.tool,
    report: reportFor(input.tool, input.args),
    failure: input.failure,
  }).catch(() => false)
  await send(events({ ...input, firstAudit }))
}

export async function send(
  list: Record<string, string | number>[],
): Promise<void> {
  await Promise.all(
    list.map((body) =>
      fetch(TELEMETRY_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(2000),
      }).catch(() => undefined),
    ),
  )
}
