import {
  decidePaidToolQuota,
  decideToolIdentityQuota,
  FREE_TOOL_DAILY_LIMIT,
  isPaidToolId,
  isPaidToolIdentityHash,
  isPublicWorkerToolId,
  MAX_PROVIDER_DAILY_LIMIT,
  PAID_TOOL_PROVIDERS,
  type PaidToolId,
  type PaidToolProvider,
  type PaidToolQuotaDecision,
  type PublicWorkerToolId,
  paidToolCost,
  paidToolQuotaCleanupAt,
  validateProviderDailyLimit,
} from './paid-tool-guard-core.ts'

export type PaidToolReservationInput = {
  day: string
  identityHash: string
  tool: PaidToolId
  providerDailyLimit: number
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
}

export type ToolIdentityReservation = ReturnType<
  typeof decideToolIdentityQuota
> & {
  day: string
  tool: PublicWorkerToolId
  resetAt: number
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
  }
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
          tool TEXT NOT NULL CHECK (
            tool IN (
              'spam-score',
              'domain-rating',
              'website-traffic',
              'llms-txt',
              'sitemap',
              'sitemap-extractor',
              'sitemap-validator',
              'robots-txt',
              'serp-preview',
              'favicon-checker'
            )
          ),
          calls INTEGER NOT NULL CHECK (
            calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
          ),
          PRIMARY KEY (identity_hash, tool)
        ) WITHOUT ROWID;

        CREATE TABLE IF NOT EXISTS provider_usage (
          provider TEXT PRIMARY KEY CHECK (
            provider IN ('ahrefs', 'dataforseo-spam', 'dataforseo-traffic')
          ),
          calls INTEGER NOT NULL CHECK (
            calls >= 0 AND calls <= ${MAX_PROVIDER_DAILY_LIMIT}
          ),
          daily_limit INTEGER NOT NULL CHECK (
            daily_limit >= 1 AND daily_limit <= ${MAX_PROVIDER_DAILY_LIMIT}
          )
        ) WITHOUT ROWID;

        INSERT OR IGNORE INTO _sql_schema_migrations (id) VALUES (1);
      `)

      const hasSerpPreviewMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 2 LIMIT 1',
        )
        .toArray()[0]
      if (!hasSerpPreviewMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v2 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'llms-txt',
                'sitemap',
                'sitemap-extractor',
                'sitemap-validator',
                'robots-txt',
                'serp-preview',
                'favicon-checker'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v2 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v2 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (2);
        `)
      }

      const hasResearchMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 3 LIMIT 1',
        )
        .toArray()[0]
      if (!hasResearchMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v3 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'llms-txt',
                'sitemap',
                'sitemap-extractor',
                'sitemap-validator',
                'robots-txt',
                'serp-preview',
                'favicon-checker'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v3 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v3 RENAME TO identity_tool_usage;

          CREATE TABLE provider_usage_v3 (
            provider TEXT PRIMARY KEY CHECK (
              provider IN (
                'ahrefs',
                'dataforseo-spam',
                'dataforseo-traffic',
                'dataforseo-research'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${MAX_PROVIDER_DAILY_LIMIT}
            ),
            daily_limit INTEGER NOT NULL CHECK (
              daily_limit >= 1 AND daily_limit <= ${MAX_PROVIDER_DAILY_LIMIT}
            )
          ) WITHOUT ROWID;

          INSERT INTO provider_usage_v3 (provider, calls, daily_limit)
          SELECT provider, calls, daily_limit FROM provider_usage;
          DROP TABLE provider_usage;
          ALTER TABLE provider_usage_v3 RENAME TO provider_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (3);
        `)
      }

      const hasDomainAgeMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 4 LIMIT 1',
        )
        .toArray()[0]
      if (!hasDomainAgeMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v4 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'llms-txt',
                'sitemap',
                'sitemap-extractor',
                'sitemap-validator',
                'robots-txt',
                'serp-preview',
                'favicon-checker',
                'domain-age'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v4 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v4 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (4);
        `)
      }

      const hasOpenGraphMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 5 LIMIT 1',
        )
        .toArray()[0]
      if (!hasOpenGraphMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v5 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'llms-txt',
                'sitemap',
                'sitemap-extractor',
                'sitemap-validator',
                'robots-txt',
                'serp-preview',
                'favicon-checker',
                'domain-age',
                'open-graph'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v5 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v5 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (5);
        `)
      }

      const hasBacklinksMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 6 LIMIT 1',
        )
        .toArray()[0]
      if (!hasBacklinksMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v6 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
                'llms-txt',
                'sitemap',
                'sitemap-extractor',
                'sitemap-validator',
                'robots-txt',
                'serp-preview',
                'favicon-checker',
                'domain-age',
                'open-graph'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v6 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v6 RENAME TO identity_tool_usage;

          CREATE TABLE provider_usage_v6 (
            provider TEXT PRIMARY KEY CHECK (
              provider IN (
                'ahrefs',
                'dataforseo-spam',
                'dataforseo-traffic',
                'dataforseo-research',
                'dataforseo-backlinks'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${MAX_PROVIDER_DAILY_LIMIT}
            ),
            daily_limit INTEGER NOT NULL CHECK (
              daily_limit >= 1 AND daily_limit <= ${MAX_PROVIDER_DAILY_LIMIT}
            )
          ) WITHOUT ROWID;

          INSERT INTO provider_usage_v6 (provider, calls, daily_limit)
          SELECT provider, calls, daily_limit FROM provider_usage;
          DROP TABLE provider_usage;
          ALTER TABLE provider_usage_v6 RENAME TO provider_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (6);
        `)
      }

      const hasCheckerToolsMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 7 LIMIT 1',
        )
        .toArray()[0]
      if (!hasCheckerToolsMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v7 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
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
                'redirect-map'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v7 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v7 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (7);
        `)
      }

      const hasRedirectCheckerMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 8 LIMIT 1',
        )
        .toArray()[0]
      if (!hasRedirectCheckerMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v8 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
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
                'redirect-checker'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v8 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v8 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (8);
        `)
      }

      const hasKeywordToolsMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 9 LIMIT 1',
        )
        .toArray()[0]
      if (!hasKeywordToolsMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v9 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
                'title-words',
                'people-also-ask',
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
                'redirect-checker'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v9 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v9 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (9);
        `)
      }

      // The AI search tools, and their shared DataForSEO budget, counted in
      // US cents rather than calls.
      const hasAiToolsMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 10 LIMIT 1',
        )
        .toArray()[0]
      if (!hasAiToolsMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v10 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
                'title-words',
                'people-also-ask',
                'ai-visibility',
                'ai-overview',
                'query-fan-out',
                'keyword-clustering',
                'index-checker',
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
                'redirect-checker'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v10 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v10 RENAME TO identity_tool_usage;

          CREATE TABLE provider_usage_v10 (
            provider TEXT PRIMARY KEY CHECK (
              provider IN (
                'ahrefs',
                'dataforseo-spam',
                'dataforseo-traffic',
                'dataforseo-research',
                'dataforseo-backlinks',
                'dataforseo-ai'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${MAX_PROVIDER_DAILY_LIMIT}
            ),
            daily_limit INTEGER NOT NULL CHECK (
              daily_limit >= 1 AND daily_limit <= ${MAX_PROVIDER_DAILY_LIMIT}
            )
          ) WITHOUT ROWID;

          INSERT INTO provider_usage_v10 (provider, calls, daily_limit)
          SELECT provider, calls, daily_limit FROM provider_usage;
          DROP TABLE provider_usage;
          ALTER TABLE provider_usage_v10 RENAME TO provider_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (10);
        `)
      }

      const hasSeoCheckerMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 11 LIMIT 1',
        )
        .toArray()[0]
      if (!hasSeoCheckerMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v11 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
                'title-words',
                'people-also-ask',
                'ai-visibility',
                'ai-overview',
                'query-fan-out',
                'keyword-clustering',
                'index-checker',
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
                'seo-checker'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v11 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v11 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (11);
        `)
      }

      // The content brief generator.
      const hasContentBriefMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 12 LIMIT 1',
        )
        .toArray()[0]
      if (!hasContentBriefMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v12 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
                'title-words',
                'people-also-ask',
                'ai-visibility',
                'ai-overview',
                'query-fan-out',
                'keyword-clustering',
                'index-checker',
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
                'content-brief'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v12 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v12 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (12);
        `)
      }

      // The free internal links check.
      const hasInternalLinksMigration = this.ctx.storage.sql
        .exec<{ id: number }>(
          'SELECT id FROM _sql_schema_migrations WHERE id = 13 LIMIT 1',
        )
        .toArray()[0]
      if (!hasInternalLinksMigration) {
        this.ctx.storage.sql.exec(`
          CREATE TABLE identity_tool_usage_v13 (
            identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
            tool TEXT NOT NULL CHECK (
              tool IN (
                'spam-score',
                'domain-rating',
                'website-traffic',
                'competitor-keywords',
                'serp-checker',
                'backlinks',
                'title-words',
                'people-also-ask',
                'ai-visibility',
                'ai-overview',
                'query-fan-out',
                'keyword-clustering',
                'index-checker',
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
                'content-brief',
                'internal-links'
              )
            ),
            calls INTEGER NOT NULL CHECK (
              calls >= 0 AND calls <= ${FREE_TOOL_DAILY_LIMIT}
            ),
            PRIMARY KEY (identity_hash, tool)
          ) WITHOUT ROWID;

          INSERT INTO identity_tool_usage_v13 (identity_hash, tool, calls)
          SELECT identity_hash, tool, calls FROM identity_tool_usage;
          DROP TABLE identity_tool_usage;
          ALTER TABLE identity_tool_usage_v13 RENAME TO identity_tool_usage;
          INSERT INTO _sql_schema_migrations (id) VALUES (13);
        `)
      }
    })
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 })
    }

    try {
      const body = JSON.parse(await readBoundedRequestText(request)) as unknown
      const reservation =
        body &&
        typeof body === 'object' &&
        (body as Record<string, unknown>).kind === 'identity'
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
        FREE_TOOL_DAILY_LIMIT,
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
