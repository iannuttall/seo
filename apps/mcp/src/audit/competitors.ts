import {
  accountTag,
  bareDomain,
  brandNames,
  CHECKED_SERP,
  COMPETITOR_KEYWORDS,
  contextDefinition,
  contextText,
  crawlUsd,
  dataForSeoLanguage,
  dataForSeoMarket,
  dataForSeoTask,
  dateWindow,
  domainRatings,
  GENERIC_PLATFORMS,
  type ProgressDefinition,
  readTasks,
  sendTasks,
  type WeekOpportunities,
  type WeekOpportunity,
  withCompetitors,
} from '@seo/core/commands'
import {
  type DecisionModel,
  deriveBrandTerms,
  isBrandQuery,
  typesafeDecisionModel,
} from '@seo/core/hosted'
import { ACTIVE_SQL, autoReload } from '../billing.ts'
import { siteContext } from '../context.ts'
import { reportProblem } from '../feedback.ts'
import { planSql } from '../gift.ts'
import { directory } from '../google.ts'
import { charge, MARKUP, spendable } from '../meter.ts'
import { queueInbox } from '../queue-inbox.ts'
import { BACKGROUND, fixedReason, recordFailedRun } from '../runs.ts'
import { accountsOf } from '../store.ts'
import { addUnmetered, flushUnmetered } from '../usage.ts'
import type { Google } from './checks.ts'
import type { Meter } from './meter.ts'

// The weekly audit's competitor check, on SEO Skill's own DataForSEO
// account. Once a week it refreshes the keywords the site's competitors
// rank for and the site does not, then names only the few that pass every
// gate: proven by two competitors, worth money, not already the site's,
// a fit with what the site does, and winnable on the live results page.
// Most weeks name none, and that is the product: the agent is never handed
// a long list to keep it busy. Spend is capped per site before each call.

const WEEK_MS = 7 * 86_400_000
const DAY_MS = 86_400_000
// Queued searches are read this long after they were set, and again until
// PENDING_MS has passed; then the week finishes with what came back.
const READ_AFTER_MS = 10 * 60_000
const PENDING_MS = 60 * 60_000
// DataForSEO spend per site: a month (UTC) and one weekly run.
export const MONTH_BUDGET_USD = 5
const RUN_BUDGET_USD = 1.5
// A competitor's keywords are fetched again after this long, and count
// toward the gates for this long.
const REFRESH_MS = 28 * DAY_MS
const KEEP_MS = 90 * DAY_MS
// A keyword that failed a paid or model gate is not judged again for this long.
const JUDGED_MS = 28 * DAY_MS
const GAP_ROWS = 500
const SUGGESTED = 5
// DataForSEO's longest keyword for serp_competitors, found by testing: its
// docs give no limit.
const MAX_SEARCH_CHARACTERS = 250
// Keywords named a week. Candidates are judged until the run budget runs
// out, up to MAX_JUDGED, which bounds a run's Search Console calls; the
// ones left wait for next week's run.
const MAX_JUDGED = 100
const MAX_NAMED = 3
// Gates.
const MIN_COMPETITORS = 2
const TOP = 10
const DR_MARGIN = 10
const MIN_LOW_DR = 3
const MIN_TOOL_CLUSTER = 3
const MIN_FIT = 0.75
// An item named before comes back only this much stronger.
const RESURFACE = 1.5
// Worst-case cost of one call, from DataForSEO's published prices
// ($0.012 a task and $0.00012 a row for Labs), so a call never starts that
// could pass the budget.
const COST = {
  competitors: 0.012 + 20 * 0.00012,
  gap: 0.012 + GAP_ROWS * 0.00012,
  // A results page on the standard queue plus the Web-tab check against
  // poisoned results.
  serp: 2 * 0.0006,
}
const MONEY_INTENTS = new Set(['commercial', 'transactional'])
// Words that mark a free tool (a heuristic from the words only).
const TOOL =
  /\b(calculators?|checkers?|generators?|converters?|templates?|tools?|makers?|finders?|planners?|estimators?|counters?|testers?|validators?|analy[sz]ers?|builders?|creators?|quiz(zes)?)\b/i

export const TABLES = `
CREATE TABLE IF NOT EXISTS gap_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_at INTEGER,
  -- DataForSEO spend this UTC month (YYYY-MM), in USD.
  month TEXT,
  spent_usd REAL NOT NULL DEFAULT 0,
  checked_at INTEGER,
  blocked TEXT,
  partial INTEGER NOT NULL DEFAULT 0,
  pushed_at INTEGER
);
-- When each competitor's keywords were last fetched.
CREATE TABLE IF NOT EXISTS gap_fetches (
  competitor TEXT PRIMARY KEY,
  fetched_at INTEGER NOT NULL
);
-- Keywords a competitor ranks for and the site does not, up to GAP_ROWS
-- each, as DataForSEO estimates them.
CREATE TABLE IF NOT EXISTS gap_rows (
  competitor TEXT NOT NULL,
  keyword TEXT NOT NULL,
  position INTEGER NOT NULL,
  url TEXT NOT NULL,
  search_volume INTEGER NOT NULL,
  cpc REAL NOT NULL,
  intent TEXT,
  PRIMARY KEY (competitor, keyword)
);
-- Keywords that failed a gate that costs money or a model call.
CREATE TABLE IF NOT EXISTS gap_judged (
  keyword TEXT PRIMARY KEY,
  judged_at INTEGER NOT NULL,
  reason TEXT NOT NULL
);
-- The winnable check's searches, queued on DataForSEO's standard queue and
-- read on a later wake: one row a keyword, with the candidate and its fit.
CREATE TABLE IF NOT EXISTS gap_pending (
  keyword TEXT PRIMARY KEY,
  ref TEXT NOT NULL,
  candidate TEXT NOT NULL,
  relevance REAL NOT NULL,
  site_dr REAL NOT NULL,
  queued_at INTEGER NOT NULL
);
-- Keywords named in a weekly summary, so none is named twice unless it
-- grew stronger.
CREATE TABLE IF NOT EXISTS opportunities (
  keyword TEXT PRIMARY KEY,
  surfaced_at INTEGER NOT NULL,
  strength REAL NOT NULL,
  details TEXT NOT NULL
);
`

export type GapRow = {
  competitor: string
  keyword: string
  position: number
  url: string
  search_volume: number
  cpc: number
  intent: string | null
}

export type Candidate = Omit<
  WeekOpportunity,
  'site_dr' | 'low_dr' | 'top' | 'relevance'
> & { strength: number }

// The keywords that pass the free gates, strongest first: at least two
// competitors in the top 10, worth money (commercial or transactional
// intent and a CPC; for a free tool, any intent but navigational and a
// competitor tool page that ranks for at least three paying keywords), and
// not named before unless 50% stronger. Strength is volume times CPC.
export function shortlist(
  rows: GapRow[],
  named: Map<string, number>,
  failed: Set<string>,
): Candidate[] {
  const pages = new Map<string, number>()
  for (const row of rows) {
    if (row.cpc <= 0) continue
    const page = `${row.competitor} ${row.url}`
    pages.set(page, (pages.get(page) ?? 0) + 1)
  }
  const byKeyword = new Map<string, GapRow[]>()
  for (const row of rows) {
    if (row.position > TOP) continue
    const list = byKeyword.get(row.keyword) ?? []
    list.push(row)
    byKeyword.set(row.keyword, list)
  }
  const found: Candidate[] = []
  for (const [keyword, ranked] of byKeyword) {
    if (failed.has(keyword)) continue
    const domains = new Set(ranked.map((row) => row.competitor))
    if (domains.size < MIN_COMPETITORS) continue
    // Keyword metrics are the same in every competitor's row.
    const { search_volume, cpc, intent } = ranked[0] as GapRow
    if (cpc <= 0 || search_volume <= 0 || intent === 'navigational') continue
    const tool =
      TOOL.test(keyword) || ranked.some((row) => TOOL.test(path(row.url)))
    const cluster = tool
      ? Math.max(
          ...ranked.map(
            (row) => pages.get(`${row.competitor} ${row.url}`) ?? 0,
          ),
        )
      : 0
    const paying = tool
      ? cluster >= MIN_TOOL_CLUSTER
      : MONEY_INTENTS.has(intent ?? '')
    if (!paying) continue
    const strength = search_volume * cpc
    const before = named.get(keyword)
    if (before !== undefined && strength < before * RESURFACE) continue
    found.push({
      keyword,
      kind: tool ? 'tool' : 'page',
      search_volume,
      cpc,
      intent: intent ?? 'unknown',
      competitors: ranked
        .map(({ competitor, position, url }) => ({
          domain: competitor,
          position,
          url,
        }))
        .sort(
          (a, b) => a.position - b.position || a.domain.localeCompare(b.domain),
        ),
      cluster,
      strength,
    })
  }
  return found.sort(
    (a, b) => b.strength - a.strength || a.keyword.localeCompare(b.keyword),
  )
}

// The searches the suggested competitors come from: the tracked searches in
// the business context, then the site's own Search Console searches, most
// clicks first. A search with the brand's name in it is left out: for a
// brand named after an ordinary word, such as monologue.example, most of
// those searches mean the word, and the sites that rank for them (theatres,
// drama schools) are not competitors. One-word searches are left out too:
// too broad to show who competes, and often the brand misspelt. A search
// DataForSEO refuses is left out as well, since one of them fails the whole
// call (40501): over 250 characters, or with no letter or number.
export function suggestionSearches(
  tracked: string[],
  queries: string[],
  brandTerms: string[],
): string[] {
  const found = new Set<string>()
  for (const search of [...tracked, ...queries]) {
    const words = search.toLowerCase().trim().split(/\s+/)
    if (words.length < 2 || isBrandQuery(search, brandTerms)) continue
    const keyword = words.join(' ')
    if (keyword.length > MAX_SEARCH_CHARACTERS) continue
    if (!/[\p{L}\p{N}]/u.test(keyword)) continue
    found.add(keyword)
    if (found.size >= COMPETITOR_KEYWORDS) break
  }
  return [...found]
}

const within = (name: string, parent: string) =>
  name === parent || name.endsWith(`.${parent}`)

const path = (url: string) => {
  try {
    return new URL(url).pathname
  } catch {
    return ''
  }
}

// A nested field of a provider item, or undefined.
const at = (value: unknown, field: string): unknown =>
  field
    .split('.')
    .reduce<unknown>(
      (current, key) =>
        current && typeof current === 'object'
          ? (current as Record<string, unknown>)[key]
          : undefined,
      value,
    )

// Search Console countries are ISO alpha-3; DataForSEO Labs takes the
// alpha-2 code of the countries it has data for.
const ALPHA2 = new Map(
  `are:ae alb:al arm:am ago:ao arg:ar aut:at aus:au aze:az bih:ba bgd:bd
  bel:be bfa:bf bgr:bg bhr:bh bol:bo bra:br can:ca che:ch civ:ci chl:cl
  cmr:cm col:co cri:cr cyp:cy cze:cz deu:de dnk:dk dza:dz ecu:ec est:ee
  egy:eg esp:es fin:fi fra:fr gbr:gb gha:gh grc:gr gtm:gt hkg:hk hrv:hr
  hun:hu idn:id irl:ie isr:il ind:in ita:it jor:jo jpn:jp ken:ke khm:kh
  kor:kr kaz:kz lka:lk ltu:lt lva:lv mar:ma mco:mc mda:md mkd:mk mmr:mm
  mlt:mt mex:mx mys:my nga:ng nic:ni nld:nl nor:no nzl:nz pan:pa per:pe
  phl:ph pak:pk pol:pl prt:pt pry:py rou:ro srb:rs sau:sa swe:se sgp:sg
  svn:si svk:sk sen:sn slv:sv tha:th tun:tn tur:tr twn:tw ukr:ua usa:us
  ury:uy ven:ve vnm:vn zaf:za`
    .split(/\s+/)
    .map((pair) => pair.split(':') as [string, string]),
)

// Columns an older gap_state lacks (schema.ts adds them).
export const GAP_STATE_ADDED: [string, string][] = [['pushed_at', 'INTEGER']]

type State = {
  next_at: number | null
  month: string | null
  spent_usd: number
  checked_at: number | null
  blocked: string | null
  partial: number
  pushed_at: number | null
}

export function gapState(meter: Meter): State | null {
  return meter.one<State>('SELECT * FROM gap_state')
}

function saveState(meter: Meter, fields: Partial<State>): void {
  const dirty =
    'checked_at' in fields || 'blocked' in fields || 'partial' in fields
  const next = {
    next_at: null,
    month: null,
    spent_usd: 0,
    checked_at: null,
    blocked: null,
    partial: 0,
    pushed_at: null,
    ...gapState(meter),
    ...fields,
    ...(dirty && !('pushed_at' in fields) ? { pushed_at: null } : {}),
  }
  meter.run(
    `INSERT INTO gap_state (id, next_at, month, spent_usd, checked_at, blocked, partial, pushed_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET next_at = excluded.next_at, month = excluded.month,
       spent_usd = excluded.spent_usd, checked_at = excluded.checked_at,
       blocked = excluded.blocked, partial = excluded.partial, pushed_at = excluded.pushed_at`,
    next.next_at,
    next.month,
    next.spent_usd,
    next.checked_at,
    next.blocked,
    next.partial,
    next.pushed_at,
  )
}

export type GapSite = { user_id: string; property: string }

// The site's market: the country with the most clicks in 28 days, as
// Search Console's alpha-3 code and DataForSEO's alpha-2 code (null when
// DataForSEO has no data for it).
export async function topCountry(
  search: ReturnType<Google['searchAnalytics']>,
  property: string,
): Promise<{ alpha3: string; country: string | null }> {
  const countries = await search(property, {
    ...dateWindow({}, 28),
    dimensions: ['country'],
    type: 'web',
    maxRows: 1,
  })
  const alpha3 = countries.rows[0]?.keys[0]?.toLowerCase() ?? 'usa'
  return { alpha3, country: ALPHA2.get(alpha3) ?? null }
}

// Who pays for this account's checks on SEO Skill's DataForSEO account:
// 'included' in the per-site plan's price or the maintainer's
// unlimited-sites flag, never charged; 'usage' for a usage plan, paid or
// gifted, charged to the account's usage (meter.ts); null for free beta
// sites, which do not get the checks.
export type Payer = 'included' | 'usage' | null

export async function payer(env: Env, userId: string): Promise<Payer> {
  const row = await env.DB.prepare(
    `SELECT EXISTS (SELECT 1 FROM beta_flags WHERE user_id = ?1 AND flag = 'unlimited-sites') AS unlimited,
       CASE WHEN ${planSql('?1')} IS NOT NULL THEN 1
         WHEN EXISTS (SELECT 1 FROM billing WHERE user_id = ?1 AND status IN ${ACTIVE_SQL}) THEN 0 END AS usage`,
  )
    .bind(userId)
    .first<{ unlimited: number; usage: number | null }>()
  if (row?.unlimited === 1) return 'included'
  if (row?.usage === 1) return 'usage'
  return row?.usage === 0 ? 'included' : null
}

// The DataForSEO cost, in US dollars, a usage plan's account can still pay
// for.
export async function usageLeftUsd(env: Env, userId: string): Promise<number> {
  return (await spendable(env, userId)) / 1_000_000 / MARKUP
}

// What one check's run was billed: whether it is on the account's usage,
// and what it charged so far in micro-USD, so a failed run records it
// (runs.ts BACKGROUND) and can be credited.
export type Bill = { usage: boolean; charged: number }

// Charges a usage plan's account for what a check spent, and adds it to
// the run's bill. Never throws: the data is already paid for.
export async function chargeCheck(
  env: Env,
  userId: string,
  costUsd: number,
  bill?: Bill,
): Promise<void> {
  if (!(costUsd > 0)) return
  try {
    const { reload } = await charge(env, userId, costUsd)
    if (bill) bill.charged += Math.round(costUsd * MARKUP * 1_000_000)
    if (reload) await autoReload(env, userId)
  } catch (error) {
    await reportProblem(env, { kind: 'weekly check charge', error, userId })
  }
}

// Reports a check that failed, and keeps one that was billed to usage with
// what it charged. Never throws.
export async function recordFailedCheck(
  env: Env,
  userId: string,
  tool: string,
  error: unknown,
  bill: Bill,
): Promise<void> {
  await reportProblem(env, {
    kind: tool,
    error,
    userId,
    charged: bill.usage ? bill.charged : 0,
  })
  if (!bill.usage) return
  await recordFailedRun(env, {
    userId,
    tool,
    error: 'FAILED',
    reason: fixedReason(error),
    shape: '',
    charged: bill.charged,
  }).catch((failed) => console.error('failed check', failed))
}

// Keeps a weekly crawl that failed, or stopped short of its crawl size at
// the URL cap, after schedule.ts charged a usage plan for that size
// (crawlUsd), so the account can be credited. The charge follows from the
// size, so it is worked out again from who pays now. Never throws.
export async function recordBrokenCrawl(
  env: Env,
  userId: string,
  run: {
    error: string | null
    wakes: number
    dropped_urls: number
    max_pages: number
    // 0 for a one-off order's crawl (site-audit.ts start), never charged.
    weekly?: number
  },
  summary: {
    status: string
    complete: boolean
    pages: { fetched: number; failed: number }
  },
): Promise<void> {
  const failed = summary.status === 'failed'
  // Reaching the crawl size the person chose is the crawl's normal limit
  // for a big site, not a run to credit, even when a few of its pages
  // failed to load.
  const urlCap =
    !summary.complete &&
    run.dropped_urls > 0 &&
    summary.pages.fetched + summary.pages.failed < run.max_pages
  if (!failed && !urlCap) return
  const reason = fixedReason(run.error)
  // A site that blocks the crawler or redirects away is its setup, not a bug.
  if (
    failed &&
    !reason.startsWith('robots.txt') &&
    !reason.startsWith('the start URL')
  ) {
    await reportProblem(env, {
      kind: BACKGROUND.crawl,
      error: run.error,
      userId,
    })
  }
  try {
    if (run.weekly === 0 || (await payer(env, userId)) !== 'usage') return
    await recordFailedRun(env, {
      userId,
      tool: BACKGROUND.crawl,
      error: failed ? 'FAILED' : 'CAPPED',
      reason: failed ? reason : 'URL cap',
      shape: `pages=${summary.pages.fetched} wakes=${run.wakes}`,
      charged: Math.round(crawlUsd(run.max_pages) * 1_000_000),
    })
  } catch (error) {
    console.error('failed crawl', error)
  }
}

// Why a usage plan's check did not run, for the weekly summary.
export const NO_USAGE =
  "Not checked: this account has no usage left, so it runs again once there is more (a top-up, an upgrade or the plan's reset)"
// Why a check that threw did not run, for the weekly summary. Anything it
// charged went back with its failed run (recordFailedCheck).
export const CHECK_FAILED =
  "Not checked: the check stopped on an error this time. You weren't charged for it, and it runs again tomorrow"

// One check when it is due. Returns when it is due next, or null when the
// check is off on this server.
export async function runGapCheck(
  env: Env,
  meter: Meter,
  site: GapSite,
  google: Google,
  now = Date.now(),
  bill: Bill = { usage: false, charged: 0 },
): Promise<number | null> {
  if (!env.DATAFORSEO_LOGIN || !env.DATAFORSEO_PASSWORD) return null
  const state = gapState(meter)
  if (state?.next_at && state.next_at > now) return state.next_at
  if (meter.one('SELECT keyword FROM gap_pending LIMIT 1')) {
    return readPending(env, meter, site, now)
  }
  const pays = await payer(env, site.user_id)
  bill.usage = pays === 'usage'
  if (!pays) {
    saveState(meter, { next_at: now + DAY_MS })
    return now + DAY_MS
  }
  const month = new Date(now).toISOString().slice(0, 7)
  let spent = state?.month === month ? state.spent_usd : 0
  const cap = Math.min(spent + RUN_BUDGET_USD, MONTH_BUDGET_USD)
  let partial = false
  // A usage plan pays for each call from its usage, inside the same caps;
  // a run that cannot pay for one live results page waits a day.
  let usageLeft =
    pays === 'usage' ? await usageLeftUsd(env, site.user_id) : Infinity
  let outOfUsage = false
  if (usageLeft < COST.serp) {
    saveState(meter, { next_at: now + DAY_MS, blocked: NO_USAGE })
    return now + DAY_MS
  }
  const keys = [
    env.DATAFORSEO_LOGIN,
    env.DATAFORSEO_PASSWORD,
    await accountTag('audit', site.user_id),
  ]
  // One DataForSEO task, only when its worst case fits the budget. The
  // spend is saved with the call, so an eviction never forgets it.
  const paid = async (
    estimate: number,
    path: string,
    task: Record<string, unknown>,
  ): Promise<Record<string, unknown>[] | null> => {
    if (spent + estimate > cap) {
      partial = true
      return null
    }
    if (estimate > usageLeft) {
      partial = true
      outOfUsage = true
      return null
    }
    // cost counts toward the caps; charged is what DataForSEO reported.
    const record = async (cost: number, charged = cost) => {
      spent += cost
      usageLeft -= cost
      meter.transaction(() => {
        saveState(meter, { month, spent_usd: spent })
        addUnmetered(
          meter,
          'included_dataforseo_microusd',
          Math.round(cost * 1_000_000),
        )
      })
      if (pays === 'usage') await chargeCheck(env, site.user_id, charged, bill)
    }
    try {
      const done = await dataForSeoTask(keys, path, task)
      await record(done.cost)
      return (done.result?.items as Record<string, unknown>[] | undefined) ?? []
    } catch (error) {
      // The caps count the worst case when the cost is unknown; a usage
      // plan is only charged what DataForSEO reported.
      const reported = (error as { cost?: number }).cost
      await record(reported ?? estimate, reported ?? 0)
      throw error
    }
  }
  const finish = (blocked: string | null) => {
    saveState(meter, {
      next_at: now + WEEK_MS,
      month,
      spent_usd: spent,
      checked_at: now,
      blocked: blocked ?? (outOfUsage ? NO_USAGE : null),
      partial: partial ? 1 : 0,
    })
    return now + WEEK_MS
  }

  const domain = bareDomain(site.property)
  const range = dateWindow({}, 28)
  const search = google.searchAnalytics()
  const { alpha3, country } = await topCountry(search, site.property)
  const language = country ? dataForSeoLanguage(country) : null
  if (!country || !language) {
    return finish(
      `DataForSEO has no keyword data for the country most of the site's clicks come from (${alpha3.toUpperCase()})`,
    )
  }
  const market = await dataForSeoMarket(keys, country, language)
  const siteDr = (await domainRatings([domain], env.AHREFS_DR_KEY)).get(domain)
  if (siteDr == null) {
    return finish(
      'Domain Rating by Ahrefs was not available for the site, so no keyword could be judged winnable this week',
    )
  }

  // The competitors: the ones the business context names, the one list
  // every check reads. A list saved on the account before it wrote to the
  // context moves into the context. Else the sites that rank across the
  // site's buying searches, as suggestions the person's agent confirms.
  const row = await env.DB.prepare(
    'SELECT competitors, competitors_chosen FROM audit_sites WHERE user_id = ? AND property = ?',
  )
    .bind(site.user_id, site.property)
    .first<{ competitors: string | null; competitors_chosen: number }>()
  if (!row) return null
  let competitors = row.competitors
    ? (JSON.parse(row.competitors) as string[])
    : []
  const before = JSON.stringify(competitors)
  const contexts = siteContext(env, site.user_id)
  const context = await contexts.read(site.property).catch(() => null)
  const definition: ProgressDefinition = context
    ? contextDefinition(site.property, context).definition
    : {}
  const listed = (definition.competitors ?? [])
    .map((item) => item.domain)
    .filter((name) => !within(name, domain) && !within(domain, name))
  if (listed.length >= MIN_COMPETITORS) {
    // Every one the context keeps (PROGRESS_LIMITS); the budget caps spend.
    competitors = listed
  } else if (row.competitors_chosen && competitors.length) {
    competitors = [...new Set([...listed, ...competitors])]
    try {
      await contexts.write(site.property, {
        text: contextText(withCompetitors(context?.text ?? '', competitors)),
        updated_at: context?.updated_at ?? new Date().toISOString(),
      })
    } catch {
      // A context too long to take them keeps the list in the audit only.
    }
  } else if (!competitors.length) {
    const queries = await search(site.property, {
      ...range,
      dimensions: ['query'],
      type: 'web',
      maxRows: 250,
      ...(definition.category_regex
        ? {
            dimensionFilterGroups: [
              {
                filters: [
                  {
                    dimension: 'query',
                    operator: 'includingRegex',
                    expression: definition.category_regex,
                  },
                ],
              },
            ],
          }
        : {}),
    })
    const terms = [
      ...deriveBrandTerms({ siteUrl: domain }),
      ...brandNames(context?.text ?? '').flatMap((name) =>
        deriveBrandTerms({ name, siteUrl: domain }),
      ),
    ]
    const keywords = suggestionSearches(
      definition.searches ?? [],
      queries.rows.map((item) => item.keys[0] ?? ''),
      terms,
    )
    const items = keywords.length
      ? await paid(
          COST.competitors,
          'v3/dataforseo_labs/google/serp_competitors/live',
          { ...market, keywords, item_types: ['organic'], limit: 20 },
        )
      : null
    const suggested = (items ?? [])
      .map((item) => ({
        name: bareDomain(String(item.domain ?? '')),
        ranked: Number(item.keywords_count ?? 0),
        etv: Number(item.etv ?? 0),
      }))
      .filter(
        ({ name }) =>
          name &&
          !within(name, domain) &&
          !within(domain, name) &&
          !listed.includes(name) &&
          !GENERIC_PLATFORMS.some((platform) => within(name, platform)),
      )
      .sort(
        (a, b) =>
          b.ranked - a.ranked || b.etv - a.etv || a.name.localeCompare(b.name),
      )
      .map(({ name }) => name)
    competitors = [...new Set([...listed, ...suggested])].slice(0, SUGGESTED)
  }
  if (competitors.length && JSON.stringify(competitors) !== before) {
    await env.DB.prepare(
      'UPDATE audit_sites SET competitors = ? WHERE user_id = ? AND property = ?',
    )
      .bind(JSON.stringify(competitors), site.user_id, site.property)
      .run()
  }
  // Rows of competitors no longer tracked, and old rows, go.
  const tracked = JSON.stringify(competitors)
  meter.transaction(() => {
    meter.run(
      `DELETE FROM gap_rows WHERE competitor NOT IN (SELECT value FROM json_each(?))
         OR competitor IN (SELECT competitor FROM gap_fetches WHERE fetched_at < ?)`,
      tracked,
      now - KEEP_MS,
    )
    meter.run(
      `DELETE FROM gap_fetches WHERE competitor NOT IN (SELECT value FROM json_each(?)) OR fetched_at < ?`,
      tracked,
      now - KEEP_MS,
    )
    meter.run('DELETE FROM gap_judged WHERE judged_at < ?', now - JUDGED_MS)
  })
  if (competitors.length < MIN_COMPETITORS) {
    return finish(
      'It needs at least two competitors, so a keyword is proven by more than one site. Add them on the site page',
    )
  }

  // Refresh the stalest competitors first, so a long list rotates within
  // the budget.
  const fetched = new Map(
    meter
      .all<{ competitor: string; fetched_at: number }>(
        'SELECT competitor, fetched_at FROM gap_fetches',
      )
      .map((item) => [item.competitor, item.fetched_at]),
  )
  const stale = competitors
    .filter((name) => (fetched.get(name) ?? 0) < now - REFRESH_MS)
    .sort(
      (a, b) =>
        (fetched.get(a) ?? 0) - (fetched.get(b) ?? 0) || a.localeCompare(b),
    )
  for (const competitor of stale) {
    const items = await paid(
      COST.gap,
      'v3/dataforseo_labs/google/domain_intersection/live',
      {
        ...market,
        target1: competitor,
        target2: domain,
        intersections: false,
        item_types: ['organic'],
        filters: [
          ['first_domain_serp_element.rank_absolute', '<=', TOP],
          'and',
          ['keyword_data.keyword_info.cpc', '>', 0],
        ],
        order_by: ['keyword_data.keyword_info.search_volume,desc'],
        limit: GAP_ROWS,
      },
    ).catch(() => null)
    if (items === null) {
      if (partial) break
      continue
    }
    meter.transaction(() => {
      meter.run('DELETE FROM gap_rows WHERE competitor = ?', competitor)
      for (const item of items) {
        const keyword = String(at(item, 'keyword_data.keyword') ?? '')
          .trim()
          .toLowerCase()
        const url = at(item, 'first_domain_serp_element.url')
        if (!keyword || typeof url !== 'string') continue
        const intent = at(item, 'keyword_data.search_intent_info.main_intent')
        meter.run(
          `INSERT OR REPLACE INTO gap_rows (competitor, keyword, position, url, search_volume, cpc, intent)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          competitor,
          keyword,
          Number(at(item, 'first_domain_serp_element.rank_absolute') ?? 101),
          url,
          Number(at(item, 'keyword_data.keyword_info.search_volume') ?? 0),
          Number(at(item, 'keyword_data.keyword_info.cpc') ?? 0),
          typeof intent === 'string' ? intent : null,
        )
      }
      meter.run(
        `INSERT INTO gap_fetches (competitor, fetched_at) VALUES (?, ?)
         ON CONFLICT (competitor) DO UPDATE SET fetched_at = excluded.fetched_at`,
        competitor,
        now,
      )
    })
  }

  // The free gates, then the paid ones on the shortlist only.
  const named = new Map(
    meter
      .all<{ keyword: string; strength: number }>(
        'SELECT keyword, strength FROM opportunities',
      )
      .map((item) => [item.keyword, item.strength]),
  )
  const failed = new Set(
    meter
      .all<{ keyword: string }>('SELECT keyword FROM gap_judged')
      .map((item) => item.keyword),
  )
  const rows = meter.all<GapRow>('SELECT * FROM gap_rows')
  const all = shortlist(rows, named, failed)
  // Each candidate that fits needs one live results page, so judge only as
  // many as the run budget and the usage left can check.
  const affordable = Math.floor(
    Math.min(cap - spent, usageLeft) / COST.serp + 1e-9,
  )
  const judged = Math.min(MAX_JUDGED, Math.max(0, affordable))
  const list = all.slice(0, judged)
  if (all.length > judged) partial = true
  if (!list.length) return finish(null)
  const fail = (keyword: string, reason: string) =>
    meter.run(
      `INSERT OR REPLACE INTO gap_judged (keyword, judged_at, reason) VALUES (?, ?, ?)`,
      keyword,
      now,
      reason,
    )

  // Not the site's already: any Search Console impressions in 28 days.
  const open: Candidate[] = []
  for (const item of list) {
    const found = await search(site.property, {
      ...range,
      dimensions: ['query'],
      type: 'web',
      maxRows: 1,
      dimensionFilterGroups: [
        {
          filters: [
            {
              dimension: 'query',
              operator: 'equals',
              expression: item.keyword,
            },
          ],
        },
      ],
    }).catch(() => null)
    if (!found) continue
    if ((found.rows[0]?.impressions ?? 0) > 0) fail(item.keyword, 'covered')
    else open.push(item)
  }
  if (!open.length) return finish(null)

  // Fit with what the site does, from its own top queries.
  if (!env.TYPESAFE_API_KEY) {
    return finish(
      'The check that a keyword fits what the site does is not set up on this server, so no keyword was named',
    )
  }
  const top = await search(site.property, {
    ...range,
    dimensions: ['query'],
    type: 'web',
    maxRows: 25,
  })
  const fit = await askFit(
    typesafeDecisionModel({ apiKey: env.TYPESAFE_API_KEY }),
    domain,
    top.rows.map((item) => item.keys[0] ?? '').filter(Boolean),
    open,
  ).catch(() => null)
  if (!fit) {
    return finish(
      'The check that a keyword fits what the site does did not answer this week',
    )
  }

  // Winnable needs the live top 10 for each keyword that fits: queued on
  // DataForSEO's standard queue now, read on a later wake (readPending).
  const fits = open.filter((item) => {
    if ((fit.get(item.keyword) ?? 0) >= MIN_FIT) return true
    fail(item.keyword, 'fit')
    return false
  })
  const room = Math.floor(Math.min(cap - spent, usageLeft) / COST.serp + 1e-9)
  const queue = fits.slice(0, Math.max(0, room))
  if (queue.length < fits.length) {
    partial = true
    if (usageLeft < cap - spent) outOfUsage = true
  }
  if (!queue.length) return finish(null)
  const sent = await sendTasks(
    keys,
    'organic',
    queue.map((item) => ({
      ...market,
      keyword: item.keyword,
      depth: TOP,
      ...CHECKED_SERP,
    })),
    { mode: 'standard', inbox: queueInbox(env, site.user_id) },
  )
  spent += sent.cost
  meter.transaction(() => {
    addUnmetered(
      meter,
      'included_dataforseo_microusd',
      Math.round(sent.cost * 1_000_000),
    )
    queue.forEach((item, index) => {
      const ref = sent.refs[index]
      if (!ref) return
      meter.run(
        `INSERT OR REPLACE INTO gap_pending (keyword, ref, candidate, relevance, site_dr, queued_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        item.keyword,
        ref,
        JSON.stringify(item),
        fit.get(item.keyword) ?? 0,
        siteDr,
        now,
      )
    })
    saveState(meter, {
      next_at: now + READ_AFTER_MS,
      month,
      spent_usd: spent,
      partial: partial ? 1 : 0,
      blocked: outOfUsage ? NO_USAGE : null,
    })
  })
  if (pays === 'usage') await chargeCheck(env, site.user_id, sent.cost, bill)
  return now + READ_AFTER_MS
}

type Pending = {
  keyword: string
  ref: string
  candidate: string
  relevance: number
  site_dr: number
  queued_at: number
}

// The second half of a check: reads the queued searches back at no cost
// and names a keyword only when at least three of the live top 10 are at or
// below the site's Domain Rating plus 10, with the site itself not in them.
// Searches not back after PENDING_MS are left out this week.
export async function readPending(
  env: Env,
  meter: Meter,
  site: GapSite,
  now = Date.now(),
): Promise<number> {
  const pending = meter.all<Pending>(
    'SELECT * FROM gap_pending ORDER BY relevance DESC, keyword',
  )
  const keys = [env.DATAFORSEO_LOGIN, env.DATAFORSEO_PASSWORD]
  const read = await readTasks(
    keys,
    pending.map((row) => row.ref),
    { inbox: queueInbox(env, site.user_id), waitMs: 0 },
  )
  const oldest = Math.min(...pending.map((row) => row.queued_at))
  if (read.pending.length && now - oldest < PENDING_MS) {
    saveState(meter, { next_at: now + READ_AFTER_MS })
    return now + READ_AFTER_MS
  }
  const domain = bareDomain(site.property)
  const fail = (keyword: string, reason: string) =>
    meter.run(
      `INSERT OR REPLACE INTO gap_judged (keyword, judged_at, reason) VALUES (?, ?, ?)`,
      keyword,
      now,
      reason,
    )
  let partial = gapState(meter)?.partial === 1 || read.pending.length > 0
  let surfaced = 0
  for (const row of pending) {
    const task = read.ready.get(row.ref)
    if (!task) continue
    if (surfaced >= MAX_NAMED) {
      partial = true
      break
    }
    const items =
      (task.result?.items as Record<string, unknown>[] | undefined) ?? []
    const domains = items
      .filter((result) => result.type === 'organic')
      .slice(0, TOP)
      .map((result) => bareDomain(String(result.domain ?? '')))
    if (
      domains.some((name) => name === domain || name.endsWith(`.${domain}`))
    ) {
      fail(row.keyword, 'covered')
      continue
    }
    const ratings = await domainRatings(domains, env.AHREFS_DR_KEY)
    const low = domains.filter((name) => {
      const dr = ratings.get(name)
      return dr != null && dr <= row.site_dr + DR_MARGIN
    }).length
    if (low < MIN_LOW_DR) {
      fail(row.keyword, 'strong')
      continue
    }
    const { strength, ...rest } = JSON.parse(row.candidate) as Candidate
    const details: WeekOpportunity = {
      ...rest,
      site_dr: Math.round(row.site_dr),
      low_dr: low,
      top: domains.length,
      relevance: Math.round(row.relevance * 100) / 100,
    }
    meter.run(
      `INSERT OR REPLACE INTO opportunities (keyword, surfaced_at, strength, details)
       VALUES (?, ?, ?, ?)`,
      row.keyword,
      now,
      strength,
      JSON.stringify(details),
    )
    surfaced += 1
  }
  meter.transaction(() => {
    meter.run('DELETE FROM gap_pending')
    saveState(meter, {
      next_at: now + WEEK_MS,
      checked_at: now,
      partial: partial ? 1 : 0,
    })
  })
  return now + WEEK_MS
}

// The check from the site object's alarm, when due and no crawl runs,
// then the latest result to D1 for the weekly summary. It shares the one alarm:
// this sets it to the check's next wake only when that is sooner. A failed
// check tries again in a day; nothing here stops the alarm's other work.
// Returns the site row, for the alarm's other checks.
export async function gapWake<S extends GapSite>(
  env: Env,
  meter: Meter,
  storage: DurableObjectStorage,
  getAccounts?: (userId: string) => ReturnType<typeof accountsOf>,
): Promise<S | null> {
  const site = meter.one<S>('SELECT * FROM site')
  const run = meter.one<{ status: string }>('SELECT status FROM run')
  if (!site || run?.status === 'running') return site
  const now = Date.now()
  const before = gapState(meter)
  const due =
    Boolean(env.DATAFORSEO_LOGIN && env.DATAFORSEO_PASSWORD) &&
    !(before?.next_at && before.next_at > now)
  let at: number | null = before?.next_at ?? null
  if (due) {
    const bill: Bill = { usage: false, charged: 0 }
    try {
      const accounts = await (getAccounts
        ? getAccounts(site.user_id)
        : accountsOf(env, site.user_id))
      at = await runGapCheck(
        env,
        meter,
        site,
        directory(env, accounts),
        now,
        bill,
      )
    } catch (error) {
      at = Date.now() + DAY_MS
      saveState(meter, { next_at: at, blocked: CHECK_FAILED })
      await recordFailedCheck(
        env,
        site.user_id,
        BACKGROUND.competitors,
        error,
        bill,
      )
    }
    // A check that charged this wake and stopped because the account's
    // usage ran out, kept so it can be credited. Keywords left for next week
    // by the run budget or the weekly pacing are the check working as
    // designed, not a run to credit.
    const checked = gapState(meter)
    if (bill.usage && bill.charged > 0 && checked?.blocked === NO_USAGE) {
      await recordFailedRun(env, {
        userId: site.user_id,
        tool: BACKGROUND.competitors,
        error: 'CAPPED',
        reason: 'usage ran out',
        shape: '',
        charged: bill.charged,
      }).catch((failed) => console.error('capped check', failed))
    }
    await flushUnmetered(env, meter, site.user_id)
  }
  // Pushed only after a check changed state or a prior push failed, avoiding
  // redundant hourly D1 writes and DO scans.
  const pushed = gapState(meter)
  if ((pushed?.checked_at || pushed?.blocked) && !pushed.pushed_at) {
    const saved = await env.DB.prepare(
      'UPDATE audit_sites SET opportunities = ? WHERE user_id = ? AND property = ?',
    )
      .bind(JSON.stringify(gapResult(meter)), site.user_id, site.property)
      .run()
      .then(() => true)
      .catch(() => false)
    if (saved) saveState(meter, { pushed_at: Date.now() })
  }
  if (at === null) return site
  const current = await storage.getAlarm().catch(() => null)
  if (current === null || at < current) await storage.setAlarm(at)
  return site
}

// One decision model request: for each keyword, the probability it fits
// what the site does, judged from the site's own top search queries.
async function askFit(
  model: DecisionModel,
  domain: string,
  queries: string[],
  items: Candidate[],
): Promise<Map<string, number>> {
  const fit = new Map<string, number>()
  for (let start = 0; start < items.length; start += 10) {
    const batch = items.slice(start, start + 10)
    const answer = await model.ask({
      state: {
        site: domain,
        site_top_search_queries: queries,
        keywords: batch.map((item) => ({
          keyword: item.keyword,
          competitor_pages: item.competitors.map((c) => c.url),
        })),
      },
      questions: Object.fromEntries(
        batch.map((item, index) => [
          `k${index}`,
          {
            type: 'noul',
            instructions: `Is someone searching "${item.keyword}" squarely looking for what this site itself offers, sells or covers, judged from the site's own top search queries?`,
            criteria: {
              true: 'The keyword is about the same product, service or subject as the site, so a page for it would serve the site’s own audience and business.',
              false:
                'The keyword is adjacent, generic, or only shared with competitors who do more than this site, so ranking for it would bring visitors the site does not serve.',
            },
          },
        ]),
      ),
    })
    batch.forEach((item, index) => {
      const value = answer.answers[`k${index}`]
      fit.set(item.keyword, value?.type === 'noul' ? value.noul : 0)
    })
  }
  return fit
}

// The latest check for D1: the competitors whose keywords count, why it
// could not judge, whether it stopped early, and the keywords named in the
// last 12 weeks with when, strongest first. The weekly summary picks its
// week's keywords from it (audit/week.ts).
export type GapResult = Omit<WeekOpportunities, 'items'> & {
  items: (WeekOpportunity & { surfaced_at: number })[]
}

function gapResult(meter: Meter, now = Date.now()): GapResult {
  const state = gapState(meter)
  return {
    checked_at: state?.checked_at ?? null,
    competitors: meter
      .all<{ competitor: string }>(
        'SELECT competitor FROM gap_fetches WHERE fetched_at >= ? ORDER BY competitor',
        now - KEEP_MS,
      )
      .map((row) => row.competitor),
    blocked: state?.blocked ?? null,
    partial: state?.partial === 1,
    items: meter
      .all<{ details: string; surfaced_at: number }>(
        `SELECT details, surfaced_at FROM opportunities WHERE surfaced_at >= ?
         ORDER BY strength DESC, keyword`,
        now - 12 * WEEK_MS,
      )
      .map((row) => ({
        ...(JSON.parse(row.details) as WeekOpportunity),
        surfaced_at: row.surfaced_at,
      })),
  }
}
