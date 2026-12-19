import {
  decidePaidToolQuota,
  decideToolIdentityQuota,
  FREE_TOOL_DAILY_LIMIT,
  isGateId,
  isIdentityLimit,
  isPaidToolId,
  isPaidToolIdentityHash,
  isPublicWorkerToolId,
  MAX_PROVIDER_DAILY_LIMIT,
  PAID_TOOL_PROVIDERS,
  type PaidToolId,
  type PaidToolProvider,
  type PaidToolQuotaDecision,
  PLAN_TOOL_DAILY_LIMIT,
  type PublicWorkerToolId,
  paidToolCost,
  paidToolIdentityLimit,
  paidToolQuotaCleanupAt,
  SIGNED_OUT_RUN_MS,
  signedOutCleanupAt,
  validateProviderDailyLimit,
} from './paid-tool-guard-core.ts'

export type PaidToolReservationInput = {
  day: string
  identityHash: string
  tool: PaidToolId
  providerDailyLimit: number
  // The person's runs a day (identityLimitFor). Default the tool's own.
  identityLimit?: number
}

export type PaidToolReservation = PaidToolQuotaDecision & {
  day: string
  provider: PaidToolProvider
  resetAt: number
}

export type ToolIdentityReservationInput = {
  kind: 'identity'
  day: string
  identityHash: string
  tool: PublicWorkerToolId
  // The person's runs a day (identityLimitFor). Default FREE_TOOL_DAILY_LIMIT.
  identityLimit?: number
}

export type ToolIdentityReservation = ReturnType<
  typeof decideToolIdentityQuota
> & {
  day: string
  tool: PublicWorkerToolId
  resetAt: number
}

export type SignedOutRunInput = {
  kind: 'signed-out'
  month: string
  identityHash: string
  gate: string
}

export type SignedOutRun = {
  allowed: boolean
  month: string
  gate: string
}

type IdentityUsageRow = {
  calls: number
}

type ProviderUsageRow = {
  calls: number
  dailyLimit: number
}

type StoredDayRow = {
  value: string
}

export const PAID_TOOL_GUARD_MAX_SQL_STATEMENTS_PER_RESERVATION = 7
export const PUBLIC_TOOL_GUARD_MAX_SQL_STATEMENTS_PER_RESERVATION = 4

function integer(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : 0
}

function reservationInput(value: unknown): {
  day: string
  identityHash: string
  tool: PaidToolId
  provider: PaidToolProvider
  providerDailyLimit: number
  identityLimit: number
} {
  if (!value || typeof value !== 'object') {
    throw new Error('Invalid quota reservation.')
  }
  const input = value as Record<string, unknown>
  if (!isPaidToolIdentityHash(input.identityHash)) {
    throw new Error('Invalid quota identity.')
  }
  if (!isPaidToolId(input.tool)) throw new Error('Invalid paid tool.')
  if (typeof input.day !== 'string') throw new Error('Invalid UTC day.')
  if (typeof input.providerDailyLimit !== 'number') {
    throw new Error('Invalid provider daily limit.')
  }

  const cleanupAt = paidToolQuotaCleanupAt(input.day)
  if (!Number.isSafeInteger(cleanupAt)) throw new Error('Invalid UTC day.')

  return {
    day: input.day,
    identityHash: input.identityHash,
    tool: input.tool,
    provider: PAID_TOOL_PROVIDERS[input.tool],
    providerDailyLimit: validateProviderDailyLimit(input.providerDailyLimit),
    identityLimit: identityLimitOf(
      input.identityLimit,
      paidToolIdentityLimit(input.tool),
    ),
  }
}

function identityLimitOf(value: unknown, fallback: number): number {
  if (value === undefined) return fallback
  if (!isIdentityLimit(value)) throw new Error('Invalid identity limit.')
  return value
}

function identityReservationInput(
  value: unknown,
): ToolIdentityReservationInput {
  if (!value || typeof value !== 'object') {
    throw new Error('Invalid quota reservation.')
  }
  const input = value as Record<string, unknown>
  if (input.kind !== 'identity') throw new Error('Invalid reservation kind.')
  if (!isPaidToolIdentityHash(input.identityHash)) {
    throw new Error('Invalid quota identity.')
  }
  if (!isPublicWorkerToolId(input.tool)) {
    throw new Error('Invalid public tool.')
  }
  if (typeof input.day !== 'string') throw new Error('Invalid UTC day.')
  const cleanupAt = paidToolQuotaCleanupAt(input.day)
  if (!Number.isSafeInteger(cleanupAt)) throw new Error('Invalid UTC day.')
  return {
    kind: 'identity',
    day: input.day,
    identityHash: input.identityHash,
    tool: input.tool,
    identityLimit: identityLimitOf(input.identityLimit, FREE_TOOL_DAILY_LIMIT),
  }
}

async function readBoundedRequestText(request: Request): Promise<string> {
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > 1_024) {
    throw new Error('Invalid reservation.')
  }
  if (!request.body) throw new Error('Invalid reservation.')
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > 1_024) {
        await reader.cancel()
        throw new Error('Invalid reservation.')
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
  } finally {
    reader.releaseLock()
  }
  return text + decoder.decode()
}

export class PaidToolGuard {
  private readonly ctx: DurableObjectState

  constructor(ctx: DurableObjectState, _env: Cloudflare.Env) {
    this.ctx = ctx
    ctx.blockConcurrencyWhile(async () => {
      // Tool and provider allowlists are validated in TypeScript
      // (isPaidToolId, isPublicWorkerToolId, PAID_TOOL_PROVIDERS) before SQL
      // runs, so keeping a single source of truth avoids duplicating SQL CHECK
      // lists across migrations. Daily objects self-delete after 2 days.
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS _sql_schema_migrations (
          id INTEGER PRIMARY KEY,
          applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS guard_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        ) WITHOUT ROWID;

        CREATE TABLE IF NOT EXISTS identity_tool_usage (
          identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
          tool TEXT NOT NULL CHECK (length(tool) > 0 AND length(tool) <= 64),
          calls INTEGER NOT NULL CHECK (
            calls >= 0 AND calls <= ${PLAN_TOOL_DAILY_LIMIT}
          ),
          PRIMARY KEY (identity_hash, tool)
        ) WITHOUT ROWID;

        CREATE TABLE IF NOT EXISTS provider_usage (
          provider TEXT PRIMARY KEY CHECK (
            length(provider) > 0 AND length(provider) <= 64
          ),
          calls INTEGER NOT NULL CHECK (
            calls >= 0 AND calls <= ${MAX_PROVIDER_DAILY_LIMIT}
          ),
          daily_limit INTEGER NOT NULL CHECK (
            daily_limit >= 1 AND daily_limit <= ${MAX_PROVIDER_DAILY_LIMIT}
          )
        ) WITHOUT ROWID;

        -- Monthly objects only (tool-gate:<month>): when each signed-out
        -- visitor started their free run of each tool.
        CREATE TABLE IF NOT EXISTS signed_out_runs (
          identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
          gate TEXT NOT NULL CHECK (length(gate) > 0 AND length(gate) <= 64),
          first_at INTEGER NOT NULL,
          PRIMARY KEY (identity_hash, gate)
        ) WITHOUT ROWID;
      `)

      const hasOpenSchema = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 14 LIMIT 1',
        )
        .toArray()[0]
      if (!hasOpenSchema) {
        // Live objects created before v14 have hardcoded SQL IN (...) CHECK
        // constraints on tool/provider; rebuild them once so newer tools
        // (such as internal-links-jev / typesafe) work immediately.
        const schemas = this.ctx.storage.sql
          .exec<{ name: string; sql: string }>(
            `SELECT name, sql FROM sqlite_master
             WHERE type = 'table' AND name IN ('identity_tool_usage', 'provider_usage')`,
          )
          .toArray()
        const needsIdentityRebuild = schemas.some(
          (row) =>
            row.name === 'identity_tool_usage' && /\bIN\s*\(/i.test(row.sql),
        )
        const needsProviderRebuild = schemas.some(
          (row) => row.name === 'provider_usage' && /\bIN\s*\(/i.test(row.sql),
        )
        if (needsIdentityRebuild) {
          this.ctx.storage.sql.exec(`
            CREATE TABLE identity_tool_usage_v14 (
              identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
              tool TEXT NOT NULL CHECK (length(tool) > 0 AND length(tool) <= 64),
              calls INTEGER NOT NULL CHECK (
                calls >= 0 AND calls <= ${PLAN_TOOL_DAILY_LIMIT}
              ),
              PRIMARY KEY (identity_hash, tool)
            ) WITHOUT ROWID;

            INSERT INTO identity_tool_usage_v14 (identity_hash, tool, calls)
            SELECT identity_hash, tool, calls FROM identity_tool_usage;
            DROP TABLE identity_tool_usage;
            ALTER TABLE identity_tool_usage_v14 RENAME TO identity_tool_usage;
          `)
        }
        if (needsProviderRebuild) {
          this.ctx.storage.sql.exec(`
            CREATE TABLE provider_usage_v14 (
              provider TEXT PRIMARY KEY CHECK (
                length(provider) > 0 AND length(provider) <= 64
              ),
              calls INTEGER NOT NULL CHECK (
                calls >= 0 AND calls <= ${MAX_PROVIDER_DAILY_LIMIT}
              ),
              daily_limit INTEGER NOT NULL CHECK (
                daily_limit >= 1 AND daily_limit <= ${MAX_PROVIDER_DAILY_LIMIT}
              )
            ) WITHOUT ROWID;

            INSERT INTO provider_usage_v14 (provider, calls, daily_limit)
            SELECT provider, calls, daily_limit FROM provider_usage;
            DROP TABLE provider_usage;
            ALTER TABLE provider_usage_v14 RENAME TO provider_usage;
          `)
        }
        this.ctx.storage.sql.exec(
          'INSERT OR IGNORE INTO _sql_schema_migrations (id) VALUES (14);',
        )
      }

      const hasPlanLimits = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 15 LIMIT 1',
        )
        .toArray()[0]
      if (!hasPlanLimits) {
        // Today's object may have been made when identity_tool_usage
        // allowed at most FREE_TOOL_DAILY_LIMIT calls; rebuild it once so
        // an account on a plan can reach PLAN_TOOL_DAILY_LIMIT.
        const identitySql = this.ctx.storage.sql
          .exec<{ sql: string }>(
            `SELECT sql FROM sqlite_master
             WHERE type = 'table' AND name = 'identity_tool_usage'`,
          )
          .toArray()[0]?.sql
        if (
          identitySql &&
          !identitySql.includes(`<= ${PLAN_TOOL_DAILY_LIMIT}`)
        ) {
          this.ctx.storage.sql.exec(`
            CREATE TABLE identity_tool_usage_v15 (
              identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
              tool TEXT NOT NULL CHECK (length(tool) > 0 AND length(tool) <= 64),
              calls INTEGER NOT NULL CHECK (
                calls >= 0 AND calls <= ${PLAN_TOOL_DAILY_LIMIT}
              ),
              PRIMARY KEY (identity_hash, tool)
            ) WITHOUT ROWID;

            INSERT INTO identity_tool_usage_v15 (identity_hash, tool, calls)
            SELECT identity_hash, tool, calls FROM identity_tool_usage;
            DROP TABLE identity_tool_usage;
            ALTER TABLE identity_tool_usage_v15 RENAME TO identity_tool_usage;
          `)
        }
        this.ctx.storage.sql.exec(
          'INSERT OR IGNORE INTO _sql_schema_migrations (id) VALUES (15);',
        )
      }
    })
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 })
    }

    try {
      const body = JSON.parse(await readBoundedRequestText(request)) as unknown
      const kind =
        body && typeof body === 'object'
          ? (body as Record<string, unknown>).kind
          : undefined
      const reservation =
        kind === 'signed-out'
          ? await this.startSignedOutRun(body)
          : kind === 'identity'
            ? await this.reserveIdentity(body)
            : await this.reserve(body)
      return Response.json(reservation, {
        headers: { 'cache-control': 'no-store' },
      })
    } catch {
      return Response.json(
        { error: 'Reservation failed' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      )
    }
  }

  // One free run of a tool a month for a signed-out visitor: allowed when
  // they have not used the tool this month, or started its run less than
  // SIGNED_OUT_RUN_MS ago.
  private async startSignedOutRun(input: unknown): Promise<SignedOutRun> {
    const parsed = input as Record<string, unknown>
    if (
      !isPaidToolIdentityHash(parsed.identityHash) ||
      !isGateId(parsed.gate) ||
      typeof parsed.month !== 'string'
    ) {
      throw new Error('Invalid signed-out run.')
    }
    const { identityHash, gate, month } = parsed as SignedOutRunInput
    const cleanupAt = signedOutCleanupAt(month)
    const alarm = await this.ctx.storage.getAlarm()
    if (alarm === null || alarm > cleanupAt) {
      await this.ctx.storage.setAlarm(cleanupAt)
    }
    const now = Date.now()
    const allowed = this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql
      const storedMonth = sql
        .exec<StoredDayRow>(
          "SELECT value FROM guard_meta WHERE key = 'gate_month' LIMIT 1",
        )
        .toArray()[0]?.value
      if (storedMonth && storedMonth !== month) {
        throw new Error('Gate object month mismatch.')
      }
      if (!storedMonth) {
        sql.exec(
          "INSERT INTO guard_meta (key, value) VALUES ('gate_month', ?)",
          month,
        )
      }
      const firstAt = sql
        .exec<{ first_at: number }>(
          `SELECT first_at FROM signed_out_runs
           WHERE identity_hash = ? AND gate = ? LIMIT 1`,
          identityHash,
          gate,
        )
        .toArray()[0]?.first_at
      if (firstAt === undefined) {
        sql.exec(
          `INSERT INTO signed_out_runs (identity_hash, gate, first_at)
           VALUES (?, ?, ?)`,
          identityHash,
          gate,
          now,
        )
        return true
      }
      return now - firstAt < SIGNED_OUT_RUN_MS
    })
    return { allowed, month, gate }
  }

  private async reserveIdentity(
    input: unknown,
  ): Promise<ToolIdentityReservation> {
    const parsed = identityReservationInput(input)
    const cleanupAt = paidToolQuotaCleanupAt(parsed.day)
    const resetAt = cleanupAt - 86_400_000
    const alarm = await this.ctx.storage.getAlarm()
    if (alarm === null || alarm > cleanupAt) {
      await this.ctx.storage.setAlarm(cleanupAt)
    }

    const decision = this.ctx.storage.transactionSync(() => {
      let sqlStatements = 0
      const execute = <T extends Record<string, SqlStorageValue>>(
        query: string,
        ...bindings: SqlStorageValue[]
      ) => {
        sqlStatements += 1
        if (
          sqlStatements > PUBLIC_TOOL_GUARD_MAX_SQL_STATEMENTS_PER_RESERVATION
        ) {
          throw new Error('Public tool guard SQL operation limit exceeded.')
        }
        return this.ctx.storage.sql.exec<T>(query, ...bindings)
      }

      const storedDay = execute<StoredDayRow>(
        "SELECT value FROM guard_meta WHERE key = 'quota_day' LIMIT 1",
      ).toArray()[0]?.value
      if (storedDay && storedDay !== parsed.day) {
        throw new Error('Quota object day mismatch.')
      }
      if (!storedDay) {
        execute(
          "INSERT INTO guard_meta (key, value) VALUES ('quota_day', ?)",
          parsed.day,
        )
      }

      const identityUsed = integer(
        execute<IdentityUsageRow>(
          `SELECT calls
             FROM identity_tool_usage
             WHERE identity_hash = ? AND tool = ?
             LIMIT 1`,
          parsed.identityHash,
          parsed.tool,
        ).toArray()[0]?.calls,
      )
      const result = decideToolIdentityQuota(
        identityUsed,
        parsed.identityLimit ?? FREE_TOOL_DAILY_LIMIT,
      )
      if (!result.allowed) return result

      execute(
        `INSERT INTO identity_tool_usage (identity_hash, tool, calls)
         VALUES (?, ?, 1)
         ON CONFLICT (identity_hash, tool)
         DO UPDATE SET calls = calls + 1`,
        parsed.identityHash,
        parsed.tool,
      )
      return result
    })

    return {
      ...decision,
      day: parsed.day,
      tool: parsed.tool,
      resetAt,
    }
  }

  private async reserve(input: unknown): Promise<PaidToolReservation> {
    const parsed = reservationInput(input)
    const cleanupAt = paidToolQuotaCleanupAt(parsed.day)
    const resetAt = cleanupAt - 86_400_000
    const alarm = await this.ctx.storage.getAlarm()
    if (alarm === null || alarm > cleanupAt) {
      await this.ctx.storage.setAlarm(cleanupAt)
    }

    const decision = this.ctx.storage.transactionSync(() => {
      let sqlStatements = 0
      const execute = <T extends Record<string, SqlStorageValue>>(
        query: string,
        ...bindings: SqlStorageValue[]
      ) => {
        sqlStatements += 1
        if (
          sqlStatements > PAID_TOOL_GUARD_MAX_SQL_STATEMENTS_PER_RESERVATION
        ) {
          throw new Error('Paid tool guard SQL operation limit exceeded.')
        }
        return this.ctx.storage.sql.exec<T>(query, ...bindings)
      }

      const storedDay = execute<StoredDayRow>(
        "SELECT value FROM guard_meta WHERE key = 'quota_day' LIMIT 1",
      ).toArray()[0]?.value
      if (storedDay && storedDay !== parsed.day) {
        throw new Error('Quota object day mismatch.')
      }
      if (!storedDay) {
        execute(
          "INSERT INTO guard_meta (key, value) VALUES ('quota_day', ?)",
          parsed.day,
        )
      }

      const identityUsed = integer(
        execute<IdentityUsageRow>(
          `SELECT calls
           FROM identity_tool_usage
           WHERE identity_hash = ? AND tool = ?
           LIMIT 1`,
          parsed.identityHash,
          parsed.tool,
        ).toArray()[0]?.calls,
      )
      const providerRow = execute<ProviderUsageRow>(
        `SELECT calls, daily_limit AS dailyLimit
         FROM provider_usage
         WHERE provider = ?
         LIMIT 1`,
        parsed.provider,
      ).toArray()[0]
      const providerUsed = integer(providerRow?.calls)
      const providerDailyLimit = Math.min(
        providerRow?.dailyLimit ?? parsed.providerDailyLimit,
        parsed.providerDailyLimit,
      )

      if (
        providerRow &&
        providerDailyLimit !== integer(providerRow.dailyLimit)
      ) {
        execute(
          `UPDATE provider_usage
           SET daily_limit = ?
           WHERE provider = ?`,
          providerDailyLimit,
          parsed.provider,
        )
      }

      const cost = paidToolCost(parsed.tool)
      const result = decidePaidToolQuota({
        identityUsed,
        providerUsed,
        providerDailyLimit,
        cost,
        identityLimit: parsed.identityLimit,
      })
      if (!result.allowed) return result

      execute(
        `INSERT INTO identity_tool_usage (identity_hash, tool, calls)
         VALUES (?, ?, 1)
         ON CONFLICT (identity_hash, tool)
         DO UPDATE SET calls = calls + 1`,
        parsed.identityHash,
        parsed.tool,
      )
      execute(
        `INSERT INTO provider_usage (provider, calls, daily_limit)
         VALUES (?, ?, ?)
         ON CONFLICT (provider)
         DO UPDATE SET
           calls = calls + excluded.calls,
           daily_limit = min(daily_limit, excluded.daily_limit)`,
        parsed.provider,
        cost,
        providerDailyLimit,
      )
      return result
    })

    return {
      ...decision,
      day: parsed.day,
      provider: parsed.provider,
      resetAt,
    }
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll()
  }
}
