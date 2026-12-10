import {
  type AuditAccess,
  bareDomain,
  CRAWL_PAGES,
  can,
  contextText,
  crawlUsd,
  type IssueStore,
  PLATFORM_PREFIX,
  type StoredIssue,
  type WeekAiAnswers,
  withCompetitors,
} from '@seo/core/commands'
import {
  ACTIVE_SQL,
  billingOf,
  billingOn,
  MAX_PAID_SITES,
  MAX_PLAN_SITES,
  setPaidSites,
} from '../billing.ts'
import { siteContext } from '../context.ts'
import { reportProblem } from '../feedback.ts'
import { planSql } from '../gift.ts'
import { MARKUP, spendable } from '../meter.ts'
import { sha256Base64Url } from '../seal.ts'
import type { AuditMonitor } from './checks.ts'
import { chargeCheck, type GapResult, payer } from './competitors.ts'

// The weekly-audit schedule in D1: add and remove a site, list an account's
// sites without waking their objects, and the hourly cron that starts the
// runs that are due.

const WEEK_MS = 7 * 86_400_000
const NO_AUDIT_USAGE =
  "this account has no usage left, so it waits for a top-up, an upgrade or the plan's reset"
const DUE_PER_TICK = 50
// A run that has not reported back after this long is woken again; start()
// on a running site only re-arms its alarm, so this never doubles a run.
const STALE_MS = 6 * 3_600_000
// Sites per account in the beta.
export const MAX_SITES = 5
// Social profiles per account. They have no crawl, so they count against
// no plan's sites and cost nothing (week.ts reads them from Search
// Console); this only bounds the weekly reads.
export const MAX_PROFILES = 20

// SQL that is true for a social profile's row: the one place SQL repeats
// what can(property, 'crawl') says in code.
const isProfile = (alias: string) =>
  `${alias}.property LIKE '${PLATFORM_PREFIX}%'`

// SQL for how many sites the account in column may audit: MAX_PLAN_SITES
// with an active usage plan, paid or gifted; otherwise MAX_PAID_SITES free with
// unlimited-sites, plus the sites an active per-site plan pays for. The
// beta flag's MAX_SITES free sites apply only without an active plan, so a
// plan never adds free sites to what it pays for.
const siteLimitSql = (column: string) =>
  `(CASE WHEN ${planSql(column)} IS NOT NULL
      THEN ${MAX_PLAN_SITES}
    ELSE (CASE WHEN EXISTS (SELECT 1 FROM beta_flags f WHERE f.user_id = ${column} AND f.flag = 'unlimited-sites')
        THEN ${MAX_PAID_SITES}
      WHEN EXISTS (SELECT 1 FROM billing b WHERE b.user_id = ${column} AND b.status IN ${ACTIVE_SQL})
        THEN 0
      WHEN EXISTS (SELECT 1 FROM beta_flags f WHERE f.user_id = ${column} AND f.flag = 'weekly-audit')
        THEN ${MAX_SITES} ELSE 0 END
      + COALESCE((SELECT b.sites FROM billing b WHERE b.user_id = ${column} AND b.status IN ${ACTIVE_SQL}), 0))
    END)`

// How many sites the account may audit.
export async function siteLimit(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare(`SELECT ${siteLimitSql('?1')} AS n`)
    .bind(userId)
    .first<{ n: number }>()
  return row?.n ?? 0
}

export type AuditSite = {
  property: string
  addedAt: number
  nextRunAt: number
  lastFinishedAt: number | null
  lastStatus: string | null
  complete: boolean | null
  pagesFetched: number | null
  openFindings: number | null
  newFindings: number | null
  resolvedFindings: number | null
  lastError: string | null
  // Pages its weekly crawl reads at most (CRAWL_PAGES).
  crawlPages: number
  // Pushed by the site object once a day; null before its first checks.
  coverage: AuditCoverage | null
  // Pushed by the site object after each run of its checks.
  monitor: AuditMonitor | null
  // The competitors the weekly check compares the site with, and whether
  // the person chose them (else DataForSEO suggested them).
  competitors: string[]
  competitorsChosen: boolean
  // The latest competitor check, pushed by the site object.
  opportunities: GapResult | null
  // The latest AI answer check, pushed by the site object.
  aiAnswers: WeekAiAnswers | null
}

export type AuditCoverage = {
  // Checks Search Console allows each property a day.
  perDay: number
  // The properties that check the site's URLs, and how many each holds.
  properties: { property: string; urls: number }[]
  // Folders to add as URL-prefix properties, best first; added says the
  // Sites tab's button already created it.
  suggestions: {
    property: string
    urls: number
    gain: number
    added?: 'verified' | 'unverified'
  }[]
}

type Row = {
  user_id: string
  property: string
  added_at: number
  next_run_at: number
  attempts: number
  last_finished_at: number | null
  last_status: string | null
  complete: number | null
  pages_fetched: number | null
  open_findings: number | null
  new_findings: number | null
  resolved_findings: number | null
  last_error: string | null
  crawl_pages: number
  coverage: string | null
  monitor: string | null
  competitors: string | null
  competitors_chosen: number
  opportunities: string | null
  ai_answers: string | null
}

// One object per person and property, so two people who audit the same
// site never share data or sign-ins.
export function siteObject(env: Env, userId: string, property: string) {
  return env.SITE_AUDIT.get(
    env.SITE_AUDIT.idFromName(JSON.stringify([userId, property])),
  )
}

// The site's id in account page links (/account/sites/<id>): a hash of the
// person and the property, so the URL never shows the domain and needs no
// stored column. The page only ever matches it against the signed-in
// person's own sites.
export async function siteId(userId: string, property: string) {
  return (await sha256Base64Url(JSON.stringify([userId, property]))).slice(
    0,
    16,
  )
}

export async function auditSites(
  env: Env,
  userId: string,
): Promise<AuditSite[]> {
  const rows = await env.DB.prepare(
    'SELECT * FROM audit_sites WHERE user_id = ? ORDER BY property',
  )
    .bind(userId)
    .all<Row>()
  return rows.results.map((row) => ({
    property: row.property,
    addedAt: row.added_at,
    nextRunAt: row.next_run_at,
    lastFinishedAt: row.last_finished_at,
    lastStatus: row.last_status,
    complete: row.complete === null ? null : row.complete === 1,
    pagesFetched: row.pages_fetched,
    openFindings: row.open_findings,
    newFindings: row.new_findings,
    resolvedFindings: row.resolved_findings,
    lastError: row.last_error,
    crawlPages: row.crawl_pages,
    coverage: row.coverage ? (JSON.parse(row.coverage) as AuditCoverage) : null,
    monitor: row.monitor ? (JSON.parse(row.monitor) as AuditMonitor) : null,
    competitors: row.competitors
      ? (JSON.parse(row.competitors) as string[])
      : [],
    competitorsChosen: row.competitors_chosen === 1,
    opportunities: row.opportunities
      ? (JSON.parse(row.opportunities) as GapResult)
      : null,
    aiAnswers: row.ai_answers
      ? (JSON.parse(row.ai_answers) as WeekAiAnswers)
      : null,
  }))
}

// Saves the site's competitors under "## Competitors" in its business
// context, the one list every check reads, and as the weekly audit's list.
// An empty list takes them out of the context, so the next check suggests
// competitors again.
export async function setCompetitors(
  env: Env,
  userId: string,
  property: string,
  domains: string[],
): Promise<void> {
  const contexts = siteContext(env, userId)
  const context = await contexts.read(property)
  const text = withCompetitors(context?.text ?? '', domains).trim()
  if (text) {
    await contexts.write(property, {
      text: contextText(text),
      updated_at: context?.updated_at ?? new Date().toISOString(),
    })
  }
  await env.DB.prepare(
    `UPDATE audit_sites SET competitors = ?, competitors_chosen = ?
     WHERE user_id = ? AND property = ?`,
  )
    .bind(
      domains.length ? JSON.stringify(domains) : null,
      domains.length ? 1 : 0,
      userId,
      property,
    )
    .run()
}

// Adds a site and starts its first run now, up to the account's site
// limit, with its weekly crawl size. For a site already in the audit,
// crawlPages changes the size from its next crawl. The caller checks that
// the person's Google accounts can read the property.
export async function addAuditSite(
  env: Env,
  userId: string,
  property: string,
  crawlPages?: number,
): Promise<
  | { status: 'added' | 'exists'; crawlPages: number; changed?: boolean }
  | { status: 'full' }
> {
  const now = Date.now()
  const pages = crawlPages ?? CRAWL_PAGES.default
  // A profile counts against MAX_PROFILES, never the plan's sites, but
  // still needs the audit on the account.
  const profile = !can(property, 'crawl')
  const [count, plan] = await Promise.all([
    env.DB.prepare(
      `SELECT count(*) AS n FROM audit_sites s WHERE user_id = ? AND ${profile ? '' : 'NOT '}${isProfile('s')}`,
    )
      .bind(userId)
      .first<{ n: number }>(),
    siteLimit(env, userId),
  ])
  const limit = profile ? (plan > 0 ? MAX_PROFILES : 0) : plan
  const result = await env.DB.prepare(
    `INSERT INTO audit_sites (user_id, property, added_at, next_run_at, crawl_pages)
     SELECT ?, ?, ?, ?, ? WHERE ? < ?
     ON CONFLICT (user_id, property) DO NOTHING`,
  )
    .bind(userId, property, now, now, pages, count?.n ?? 0, limit)
    .run()
  if (!result.meta.changes) {
    const exists = await env.DB.prepare(
      'SELECT crawl_pages FROM audit_sites WHERE user_id = ? AND property = ?',
    )
      .bind(userId, property)
      .first<{ crawl_pages: number }>()
    if (!exists) return { status: 'full' }
    if (crawlPages === undefined || crawlPages === exists.crawl_pages) {
      return { status: 'exists', crawlPages: exists.crawl_pages }
    }
    await env.DB.prepare(
      'UPDATE audit_sites SET crawl_pages = ? WHERE user_id = ? AND property = ?',
    )
      .bind(crawlPages, userId, property)
      .run()
    return { status: 'exists', crawlPages, changed: true }
  }
  await startDue(env, now, userId)
  return { status: 'added', crawlPages: pages }
}

// Removes a site and everything its object holds.
export async function removeAuditSite(
  env: Env,
  userId: string,
  property: string,
): Promise<void> {
  const row = await env.DB.prepare(
    'SELECT 1 AS n FROM audit_sites WHERE user_id = ? AND property = ?',
  )
    .bind(userId, property)
    .first()
  if (!row) return
  await siteObject(env, userId, property).destroy()
  await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM audit_sites WHERE user_id = ? AND property = ?',
    ).bind(userId, property),
    env.DB.prepare(
      'DELETE FROM site_summaries WHERE user_id = ? AND property = ?',
    ).bind(userId, property),
  ])
}

// Every site of an account, for Delete everything.
export async function removeAllAuditSites(
  env: Env,
  userId: string,
): Promise<void> {
  for (const site of await auditSites(env, userId)) {
    await removeAuditSite(env, userId, site.property)
  }
}

// The audit as the tools read it, for an account in the beta. A site that
// is not audited has no object, and asking would create one, so D1 is
// checked first (once per site per request).
export function auditAccess(
  env: Env,
  userId: string,
): AuditAccess & {
  // One URL's Google result through the site's store (null when the
  // property has no checks left today), or null when the site is not
  // audited.
  inspect(
    property: string,
    url: string,
  ): Promise<{ result: unknown | null } | null>
} {
  const seen = new Map<string, Promise<boolean>>()
  const audited = (property: string) => {
    let found = seen.get(property)
    if (!found) {
      found = env.DB.prepare(
        'SELECT 1 AS n FROM audit_sites WHERE user_id = ? AND property = ?',
      )
        .bind(userId, property)
        .first()
        .then(Boolean)
      seen.set(property, found)
    }
    return found
  }
  const object = (property: string) => siteObject(env, userId, property)
  return {
    snapshot: async (property) =>
      (await audited(property)) ? object(property).snapshot() : null,
    checks: async (property, offset, limit) =>
      (await audited(property)) ? object(property).checks(offset, limit) : null,
    inspect: async (property, url) =>
      (await audited(property))
        ? { result: await object(property).inspect(url) }
        : null,
  }
}

// Starts one site's run and moves its schedule only once the object said
// yes. A failed wake backs off 15 minutes, 1 hour, then 4 hours.
async function wake(env: Env, row: Row, now: number): Promise<boolean> {
  // A social profile has no crawl to run or pay for: its week is read from
  // Search Console when the summary is built (week.ts), so its turn only
  // moves the schedule on and counts as finished for the first summary.
  if (!can(row.property, 'crawl')) {
    await env.DB.prepare(
      `UPDATE audit_sites SET next_run_at = ?, last_requested_at = ?, last_finished_at = ?,
         last_status = 'done', attempts = 0, last_error = NULL WHERE user_id = ? AND property = ?`,
    )
      .bind(now + WEEK_MS, now, now, row.user_id, row.property)
      .run()
    return true
  }
  // A usage plan pays for each site's weekly run by its crawl size
  // (crawlUsd), so the sites it audits are bounded by its usage. With none left the
  // run tries again the next hour.
  const usage = (await payer(env, row.user_id)) === 'usage'
  if (usage && (await spendable(env, row.user_id)) <= 0) {
    await env.DB.prepare(
      'UPDATE audit_sites SET next_run_at = ?, last_error = ? WHERE user_id = ? AND property = ?',
    )
      .bind(now + 3_600_000, NO_AUDIT_USAGE, row.user_id, row.property)
      .run()
    return false
  }
  try {
    await siteObject(env, row.user_id, row.property).start(
      row.user_id,
      row.property,
      false,
      row.crawl_pages,
    )
    if (usage) {
      await chargeCheck(env, row.user_id, crawlUsd(row.crawl_pages) / MARKUP)
    }
    await env.DB.prepare(
      `UPDATE audit_sites SET next_run_at = ?, last_requested_at = ?, attempts = 0,
         last_error = NULL WHERE user_id = ? AND property = ?`,
    )
      .bind(now + WEEK_MS, now, row.user_id, row.property)
      .run()
    return true
  } catch (error) {
    const backoff = [15, 60, 240][Math.min(row.attempts, 2)] as number
    await env.DB.prepare(
      `UPDATE audit_sites SET next_run_at = ?, attempts = attempts + 1, last_error = ?
       WHERE user_id = ? AND property = ?`,
    )
      .bind(
        now + backoff * 60_000,
        String(error).slice(0, 200),
        row.user_id,
        row.property,
      )
      .run()
    return false
  }
}

// The hourly cron. Only sites within their owner's site limit run, oldest
// first, so revoking the flag, a cancelled plan or fewer paid sites stops
// new runs at the next tick.
// SQL that is true when the audit_sites row s is within its owner's site
// limit, oldest sites first, so only those run. A function, since
// billing.ts and this file import each other.
// Profiles count only against MAX_PROFILES, while the account has the audit.
const withinLimit = () => {
  const before = (same: string) =>
    `(SELECT count(*) FROM audit_sites o WHERE o.user_id = s.user_id AND ${same}
      AND (o.added_at < s.added_at OR (o.added_at = s.added_at AND o.property <= s.property)))`
  return `(CASE WHEN ${isProfile('s')}
      THEN ${before(isProfile('o'))} <= ${MAX_PROFILES} AND ${siteLimitSql('s.user_id')} > 0
      ELSE ${before(`NOT ${isProfile('o')}`)} <= ${siteLimitSql('s.user_id')} END)`
}

export async function startDue(env: Env, now = Date.now(), userId?: string) {
  const owner = userId ? 'AND s.user_id = ?' : ''
  const flagged = withinLimit()
  const binds = (...values: unknown[]) =>
    userId ? [...values, userId] : values
  const due = await env.DB.prepare(
    `SELECT s.* FROM audit_sites s WHERE s.next_run_at <= ? AND ${flagged} ${owner}
     ORDER BY s.next_run_at, s.user_id, s.property LIMIT ?`,
  )
    .bind(...binds(now), DUE_PER_TICK)
    .all<Row>()
  const stale = await env.DB.prepare(
    `SELECT s.* FROM audit_sites s WHERE s.last_requested_at < ?
       AND (s.last_finished_at IS NULL OR s.last_finished_at < s.last_requested_at)
       AND ${flagged} ${owner}
     ORDER BY s.last_requested_at, s.user_id, s.property LIMIT ?`,
  )
    .bind(...binds(now - STALE_MS), DUE_PER_TICK)
    .all<Row>()
  let started = 0
  for (const row of due.results) if (await wake(env, row, now)) started += 1
  // Stale runs: re-arm only, without moving the schedule.
  for (const row of stale.results) {
    await siteObject(env, row.user_id, row.property)
      .start(row.user_id, row.property, false, row.crawl_pages)
      .catch(() => null)
  }
  return { due: due.results.length, started, stale: stale.results.length }
}

// The account's issues list for each site, one JSON row per property in D1
// (migrations/0012_site_issues.sql). It is kept for every site, audited or
// not, like the business context, and stays when a site leaves the audit;
// it is deleted with the account.
export function siteIssues(env: Env, userId: string): IssueStore {
  return {
    read: async (property) => {
      const row = await env.DB.prepare(
        'SELECT issues FROM site_issues WHERE user_id = ? AND property = ?',
      )
        .bind(userId, property)
        .first<{ issues: string }>()
      return row ? (JSON.parse(row.issues) as StoredIssue[]) : []
    },
    write: async (property, issues) => {
      await env.DB.prepare(
        `INSERT INTO site_issues (user_id, property, issues, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, property) DO UPDATE SET
           issues = excluded.issues, updated_at = excluded.updated_at`,
      )
        .bind(userId, property, JSON.stringify(issues), Date.now())
        .run()
    },
  }
}

// A bound on one list, not a plan limit: the data budget decides how many
// competitors each weekly check covers.
const MAX_COMPETITORS = 100

// The weekly audit's competitors for a site, from what a person or agent
// typed: bare domains, not the site itself, without repeats.
export function competitorList(property: string, raw: string[]): string[] {
  const own = bareDomain(property)
  return [
    ...new Set(
      raw
        .map(bareDomain)
        .filter(
          (name) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(name) && name !== own,
        ),
    ),
  ].slice(0, MAX_COMPETITORS)
}

// Takes a site out of the weekly audit. The old per-site plan follows the
// sites: one fewer from the next bill, never below one site (cancel is in
// Manage billing).
export async function removeSite(
  env: Env,
  userId: string,
  property: string,
): Promise<void> {
  await removeAuditSite(env, userId, property)
  const paid = billingOn(env) ? await billingOf(env, userId) : null
  if (paid?.active && paid.plan === null) {
    const [limit, left] = await Promise.all([
      siteLimit(env, userId),
      auditSites(env, userId),
    ])
    const needed = left.length - (limit - paid.sites)
    if (needed < paid.sites) {
      // The person would keep paying for the site: sent every time.
      await setPaidSites(env, userId, needed).catch((error) =>
        reportProblem(env, {
          kind: 'lowering the per-site plan',
          error,
          userId,
          always: true,
        }),
      )
    }
  }
}
