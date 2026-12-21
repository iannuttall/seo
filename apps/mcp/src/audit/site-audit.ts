import { DurableObject } from 'cloudflare:workers'
import {
  type AuditChecks,
  type AuditSnapshot,
  bingAiControl,
  MAX_DROPPED_PAGES,
  type WeekSite,
} from '@seo/core/commands'
import { hasXRobotsDirective } from '@seo/core/hosted'
import robotsParser from 'robots-parser'
import { hasWeeklyAudit } from '../beta.ts'
import { directory } from '../google.ts'
import { accountsOf } from '../store.ts'
import { flushUnmetered } from '../usage.ts'
import { agentPages, fetchAgents } from './agents.ts'
import { aiWake } from './ai-answers.ts'
import {
  addKnown,
  checksView,
  type Google,
  indexChanges,
  inspectThrough,
  markAlerted,
  monitorOf,
  PER_DAY,
  runChecks,
  saveState,
  state,
  syncKnown,
  unalertedChanges,
} from './checks.ts'
import { gapWake, recordBrokenCrawl } from './competitors.ts'
import { extractPage, resolveUrl } from './extract.ts'
import { recordCrawlHistory } from './history.ts'
import { checkJsOnly } from './js-only.ts'
import { conversionOf, fetchLlms } from './llms.ts'
import { Meter } from './meter.ts'
import * as orders from './order.ts'
import { withLiveChecks } from './redirects.ts'
import { type RenderState, renderForRun, saveRendering } from './render.ts'
import { analyse, htmlOk, type RunSummary } from './rules.ts'
import {
  DEFAULT_CRAWL_PAGES,
  DISPOSABLE,
  migrate,
  PRODUCT_TOKEN,
} from './schema.ts'
import { scopeOf, startOf } from './scope.ts'
import { readSitemap } from './sitemap.ts'
import { weekClicks, weekSummary } from './week-summary.ts'

// One object per person and Search Console property (the weekly-audit
// beta). Each wake is an alarm that claims up to BATCH_PAGES queued URLs,
// fetches them at most MAX_CONCURRENCY at once and MAX_RPS a second, writes
// each page as it lands and sets the next alarm. All state is in SQLite, so
// an evicted object carries on from its last written page. When the crawl
// ends it works out findings, keeps a capped history and pushes one summary
// row to D1, so listing sites never wakes an object.

export const USER_AGENT =
  'Mozilla/5.0 (compatible; SEOSkillBot/1.0; +https://seoskill.dev)'
export { PRODUCT_TOKEN }

const MAX_CONCURRENCY = 4
const MAX_RPS = 4
const BATCH_PAGES = 200
// A wake stops claiming pages after this long; the alarm limit is 15 minutes.
const WAKE_MS = 60_000
const FETCH_TIMEOUT_MS = 15_000
const MAX_ROBOTS_CHARS = 500_000
const MAX_SITEMAPS = 50
const MAX_ATTEMPTS = 3
const MAX_CONSECUTIVE_ERRORS = 3
const RETRY_DELAY_MS = 60_000
const MAX_PAUSE_MS = 120_000
// Above this crawl-delay, waiting between wakes (an alarm) is cheaper than
// waiting inside one: an alarm costs one request and one row, while waiting
// inside is billed as 128 MB for the whole delay.
const ALARM_WAIT_ABOVE_MS = 2000
const MAX_CRAWL_DELAY_MS = 10_000
const RUNS_KEPT = 52
const RESOLVED_KEPT_MS = 90 * 86_400_000
const ASSET =
  /\.(avif|bmp|css|csv|dmg|docx?|eot|gif|gz|ico|jpe?g|js|json|map|mov|mp3|mp4|ogg|otf|pdf|png|pptx?|rss|svg|tar|ttf|txt|wav|webm|webp|woff2?|xlsx?|xml|zip)$/i

export type Run = {
  id: string
  status: 'running' | 'done' | 'failed'
  started_at: number
  finished_at: number | null
  concurrency: number
  seeded: number
  robots_status: number | null
  robots_txt: string | null
  crawl_delay_ms: number
  pause_until: number
  inflight: string | null
  known_urls: number
  dropped_urls: number
  fetched: number
  max_pages: number
  wakes: number
  requests: number
  throttled: number
  rows_written: number
  rows_read: number
  alarms: number
  error: string | null
  consecutive_errors: number
  summary: string | null
  summary_pushed_at: number | null
  // 1 for a weekly start, 0 for a one-off order's crawl.
  weekly: number
} & RenderState

type Site = {
  user_id: string
  property: string
  origin: string | null
  scope: string
}

type Robots = ReturnType<typeof robotsParser>

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

function get(url: string, redirect: 'manual' | 'follow'): Promise<Response> {
  return fetch(url, {
    redirect,
    headers: {
      'user-agent': USER_AGENT,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
}

// Counters for one wake, added to the run row as each page is written.
type Wake = {
  meter: Meter
  requests: number
  throttled: number
  known: number
  dropped: number
  fetched: number
  // Rows already counted by an earlier flush.
  rowsWritten: number
  rowsRead: number
}

export class SiteAudit extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => migrate(ctx.storage.sql))
  }

  // Starts a run, or only re-arms a running one's alarm: safe to repeat.
  // A weekly start (not oneOff) turns the background checks on (order.ts).
  async start(
    userId: string,
    property: string,
    oneOff = false,
    maxPages = DEFAULT_CRAWL_PAGES,
  ): Promise<{ created: boolean; runId: string }> {
    const meter = new Meter(this.ctx.storage)
    meter.run(
      `INSERT INTO site (user_id, property) VALUES (?, ?)
       ON CONFLICT (property) DO NOTHING`,
      userId,
      property,
    )
    if (!oneOff) meter.run('UPDATE audit_order SET one_off = 0')
    const current = this.run(meter)
    if (current?.status === 'running') {
      if ((await this.ctx.storage.getAlarm()) === null) {
        await this.ctx.storage.setAlarm(Date.now())
      }
      return { created: false, runId: current.id }
    }
    const id = crypto.randomUUID()
    meter.transaction(() => {
      const hasPages = meter.one<{ n: number }>(
        "SELECT count(*) AS n FROM (SELECT 1 FROM pages WHERE state = 'fetched' LIMIT 1)",
      )?.n
      // Last week's pages stay one more run, for "what changed". Drop its
      // index first so SQLite does not keep pages_state_depth on pages_prev
      // and skip creating it on the new pages table.
      meter.run('DROP TABLE IF EXISTS pages_prev')
      meter.run('DROP INDEX IF EXISTS pages_state_depth')
      if (hasPages) meter.run('ALTER TABLE pages RENAME TO pages_prev')
      else meter.run('DROP TABLE pages')
      meter.run('DROP TABLE sitemaps')
      meter.run('DROP TABLE IF EXISTS render_probes')
      meter.run(DISPOSABLE)
      meter.run('DELETE FROM run')
      meter.run(
        `INSERT INTO run (id, status, started_at, concurrency, max_pages, weekly)
         VALUES (?, 'running', ?, ?, ?, ${oneOff ? 0 : 1})`,
        id,
        Date.now(),
        Math.min(2, MAX_CONCURRENCY),
        maxPages,
      )
    })
    await this.ctx.storage.setAlarm(Date.now())
    meter.run(
      'UPDATE run SET rows_written = ?, rows_read = ?, alarms = 1',
      meter.rowsWritten + 2,
      meter.rowsRead,
    )
    return { created: true, runId: id }
  }

  // A one-off paid audit (audit-order.ts, order.ts): the order and a crawl,
  // whose alarm saves the Search Console copy first; the copy and the crawl
  // for the drafting agent; and deleting the order's data.
  async startOrder(userId: string, property: string, order: string) {
    orders.addOrder(new Meter(this.ctx.storage), order)
    await this.start(userId, property, true)
  }
  async orderExport(order: string) {
    const meter = new Meter(this.ctx.storage)
    const copy = orders.orderCopy(meter, order)
    const status = this.run(meter)?.status ?? null
    return copy && { ...copy, crawl: { status, ...(await this.snapshot()) } }
  }
  async forgetOrder(order: string): Promise<void> {
    if (orders.dropOrder(new Meter(this.ctx.storage), order))
      await this.destroy()
  }

  // Everything this object holds, gone: used when the site is removed or
  // the account is deleted.
  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  async snapshot(): Promise<AuditSnapshot | null> {
    const meter = new Meter(this.ctx.storage)
    const site = meter.one<Site>('SELECT * FROM site')
    if (!site) return null
    const run = this.run(meter)
    // The last finished run: the current one, or the newest in history.
    const last = meter.one<{
      id: string
      started_at: number
      finished_at: number
      summary: string
    }>(
      'SELECT id, started_at, finished_at, summary FROM runs ORDER BY started_at DESC, id LIMIT 1',
    )
    const findings = last
      ? meter.all<AuditSnapshot['findings'][number]>(
          `SELECT rule, subject, details, state, first_seen_at, reopened_at, resolved_at
           FROM findings
           WHERE state = 'open' OR resolved_at >= ?
           ORDER BY rule, subject, id`,
          last.started_at,
        )
      : []
    const history = meter
      .all<{
        started_at: number
        finished_at: number
        status: string
        summary: string
      }>(
        'SELECT started_at, finished_at, status, summary FROM runs ORDER BY started_at DESC, id LIMIT ?',
        RUNS_KEPT,
      )
      .map((row) => {
        const summary = JSON.parse(row.summary) as RunSummary
        return {
          started_at: row.started_at,
          finished_at: row.finished_at,
          status: row.status,
          open: summary.findings.open,
          new: summary.findings.new + summary.findings.reopened,
          resolved: summary.findings.resolved,
        }
      })
    const changes = indexChanges(meter, Date.now() - 7 * 86_400_000, 20)
    return {
      property: site.property,
      origin: site.origin,
      run: run
        ? {
            id: run.id,
            status: run.status,
            started_at: run.started_at,
            finished_at: run.finished_at,
            fetched: run.fetched,
            error: run.error,
          }
        : null,
      summary: last ? (JSON.parse(last.summary) as RunSummary) : null,
      finished_at: last?.finished_at ?? null,
      findings,
      index_changes: {
        ...changes,
        rows: await withLiveChecks(this.env, meter, site, changes.rows),
      },
      history,
    }
  }

  override async alarm(): Promise<void> {
    const meter = new Meter(this.ctx.storage)
    const run = this.run(meter)
    const site = meter.one<Site>('SELECT * FROM site')
    if (site)
      await orders.captureOrders(this.env, meter, this.ctx.storage, site)
    if (!run || !site) return
    if (run.status !== 'running') {
      await this.pushSummary(site, run)
      await this.checkWake()
      return
    }
    const wake: Wake = {
      meter,
      requests: 0,
      throttled: 0,
      known: 0,
      dropped: 0,
      fetched: 0,
      rowsWritten: 0,
      rowsRead: 0,
    }
    const started = Date.now()
    let next: number | null = null
    let error: string | null = null
    let finished = false
    try {
      this.retryInflight(meter, run)
      if (!run.seeded) await this.seed(wake, run, site)
      const scoped = meter.one<Site>('SELECT * FROM site') as Site
      const origin = scoped.origin as string
      const robots = robotsParser(`${origin}/robots.txt`, run.robots_txt ?? '')
      const more = await this.crawlBatch(wake, run, scoped, robots, started)
      if (more) {
        const delay = Math.max(
          run.pause_until - Date.now(),
          run.crawl_delay_ms > ALARM_WAIT_ABOVE_MS ? run.crawl_delay_ms : 0,
          0,
        )
        next = Date.now() + delay
      } else {
        finished = true
      }
    } catch (caught) {
      error = message(caught)
      next = Date.now() + RETRY_DELAY_MS
    }

    const errors = error ? run.consecutive_errors + 1 : 0
    const failed = errors >= MAX_CONSECUTIVE_ERRORS
    if (failed) next = null
    let alarms = 0
    if (next !== null) {
      await this.ctx.storage.setAlarm(next)
      alarms = 1
    }
    meter.run(
      `UPDATE run SET wakes = wakes + 1, alarms = alarms + ?, inflight = NULL,
         error = coalesce(?, error), consecutive_errors = ?, concurrency = ?, pause_until = ?`,
      alarms,
      error,
      errors,
      run.concurrency,
      run.pause_until,
    )
    this.flush(wake, run, alarms)
    await flushUnmetered(this.env, meter, site.user_id)
    if (finished || failed) await this.finish(site, failed ? 'failed' : 'done')
    await this.checkWake()
  }

  // Adds the wake's counters to the run row and to `run`. Called in each
  // page's transaction, so an eviction loses at most the pages in flight.
  private flush(wake: Wake, run: Run, alarms = 0): void {
    const { meter } = wake
    const written = meter.rowsWritten - wake.rowsWritten + alarms + 1
    const read = meter.rowsRead - wake.rowsRead
    meter.run(
      `UPDATE run SET requests = requests + ?, throttled = throttled + ?,
         known_urls = known_urls + ?, dropped_urls = dropped_urls + ?, fetched = fetched + ?,
         rows_written = rows_written + ?, rows_read = rows_read + ?`,
      wake.requests,
      wake.throttled,
      wake.known,
      wake.dropped,
      wake.fetched,
      written,
      read,
    )
    run.requests += wake.requests
    run.throttled += wake.throttled
    run.known_urls += wake.known
    run.dropped_urls += wake.dropped
    run.fetched += wake.fetched
    run.rows_written += written
    run.rows_read += read
    wake.requests = 0
    wake.throttled = 0
    wake.known = 0
    wake.dropped = 0
    wake.fetched = 0
    wake.rowsWritten = meter.rowsWritten
    wake.rowsRead = meter.rowsRead
  }

  // A wake that never finished (an eviction or a crash) leaves its claimed
  // URLs in run.inflight. Pages start in claim order, so the ones that were
  // being fetched are the first MAX_CONCURRENCY of them still queued; only
  // those are charged an attempt, never the rest of the batch. After
  // MAX_ATTEMPTS a URL fails, so one URL that kills the object cannot stall
  // the crawl. Costs nothing on a normal wake.
  private retryInflight(meter: Meter, run: Run): void {
    if (!run.inflight) return
    meter.transaction(() => {
      meter.run(
        `UPDATE pages SET attempts = attempts + 1 WHERE url IN (
           SELECT j.value FROM json_each(?) j JOIN pages p ON p.url = j.value
           WHERE p.state = 'queued' ORDER BY j.key LIMIT ?)`,
        run.inflight,
        MAX_CONCURRENCY,
      )
      meter.run(
        `UPDATE pages SET state = 'failed',
           error = 'Gave up after the crawl stopped on this URL ${MAX_ATTEMPTS} times'
         WHERE state = 'queued' AND attempts >= ?`,
        MAX_ATTEMPTS,
      )
    })
  }

  // The start URL's redirects (to find the crawl's origin), robots.txt, the
  // sitemaps it lists (or /sitemap.xml) and the start URL itself.
  private async seed(wake: Wake, run: Run, site: Site): Promise<void> {
    const { meter } = wake
    const gap = () => sleep(Math.max(1000 / MAX_RPS, run.crawl_delay_ms))
    const start = startOf(site.property)
    if (!site.origin) {
      const home = await get(start.href, 'follow')
      wake.requests += 1
      await home.body?.cancel()
      const scope = scopeOf(site.property, home.url || start.href)
      if (!scope) {
        throw new Error(
          `${start.href} redirects to ${home.url}, outside ${site.property}`,
        )
      }
      meter.run(
        'UPDATE site SET origin = ?, scope = ?',
        scope.origin,
        scope.scope,
      )
      site.origin = scope.origin
      site.scope = scope.scope
      await gap()
    }
    const origin = site.origin
    const response = await get(`${origin}/robots.txt`, 'follow')
    wake.requests += 1
    // RFC 9309: a server error means the crawl must wait and try again.
    if (response.status >= 500) {
      await response.body?.cancel()
      throw new Error(`robots.txt returned ${response.status}`)
    }
    const text = response.ok
      ? (await response.text()).slice(0, MAX_ROBOTS_CHARS)
      : ''
    if (!response.ok) await response.body?.cancel()
    const robots = robotsParser(`${origin}/robots.txt`, text)
    const delaySeconds = Number(robots.getCrawlDelay(PRODUCT_TOKEN) ?? 0)
    run.crawl_delay_ms = Math.min(delaySeconds * 1000, MAX_CRAWL_DELAY_MS)
    run.robots_txt = text
    const first = site.scope === '/' ? `${origin}/` : `${origin}${site.scope}`
    meter.transaction(() => {
      meter.run(
        'UPDATE run SET robots_status = ?, robots_txt = ?, crawl_delay_ms = ?',
        response.status,
        text,
        run.crawl_delay_ms,
      )
      this.enqueue(wake, run, site, robots, [first], 0)
      const listed = robots
        .getSitemaps()
        .map((loc) => resolveUrl(loc, origin))
        .filter((url): url is URL => url?.origin === origin)
      for (const url of listed.length
        ? listed
        : [new URL(`${origin}/sitemap.xml`)]) {
        meter.run(
          "INSERT INTO sitemaps (url, state) VALUES (?, 'queued') ON CONFLICT DO NOTHING",
          url.href,
        )
      }
    })

    for (let index = 0; index < MAX_SITEMAPS; index += 1) {
      const sitemap = meter.one<{ url: string }>(
        "SELECT url FROM sitemaps WHERE state = 'queued' ORDER BY rowid LIMIT 1",
      )
      if (!sitemap) break
      // Sitemaps keep to the same pace as pages.
      await gap()
      await this.fetchSitemap(wake, run, site, robots, sitemap.url)
    }
    await gap()
    const llms = await fetchLlms(origin, robots, get, wake, meter)
    this.enqueue(wake, run, site, robots, llms?.links ?? [], 1)
    meter.run('UPDATE run SET seeded = 1')
    run.seeded = 1
  }

  private async fetchSitemap(
    wake: Wake,
    run: Run,
    site: Site,
    robots: Robots,
    url: string,
  ): Promise<void> {
    const { meter } = wake
    const origin = site.origin as string
    let response: Response
    try {
      response = await get(url, 'follow')
      wake.requests += 1
    } catch (caught) {
      meter.run(
        "UPDATE sitemaps SET state = 'failed', error = ? WHERE url = ?",
        message(caught),
        url,
      )
      return
    }
    if (!response.ok) {
      await response.body?.cancel()
      meter.run(
        "UPDATE sitemaps SET state = 'failed', status = ? WHERE url = ?",
        response.status,
        url,
      )
      return
    }
    const sitemap = await readSitemap(response)
    const found = sitemap.locs
      .map((loc) => resolveUrl(loc, origin))
      .filter((loc): loc is URL => loc?.origin === origin)
      .map((loc) => loc.href)
    meter.transaction(() => {
      meter.run(
        "UPDATE sitemaps SET state = 'fetched', status = ?, urls = ? WHERE url = ?",
        response.status,
        sitemap.locs.length,
        url,
      )
      if (sitemap.kind === 'index') {
        for (const loc of found) {
          meter.run(
            "INSERT INTO sitemaps (url, state) VALUES (?, 'queued') ON CONFLICT DO NOTHING",
            loc,
          )
        }
        return
      }
      this.enqueue(wake, run, site, robots, found, 1, 1)
      // Every sitemap URL in scope is checked with Google, crawled or not.
      addKnown(
        meter,
        found.filter((href) => new URL(href).pathname.startsWith(site.scope)),
        run.id,
        1,
      )
      // New URLs were inserted marked; this marks URLs already known (the
      // start URL, or a URL in two sitemaps), one row per URL changed.
      for (let index = 0; index < found.length; index += 1000) {
        meter.run(
          `UPDATE pages SET in_sitemap = 1 WHERE in_sitemap = 0
             AND url IN (SELECT value FROM json_each(?))`,
          JSON.stringify(found.slice(index, index + 1000)),
        )
      }
    })
  }

  // Adds new URLs in one statement. A URL already known costs no row. URLs
  // past the cap (twice the run's max_pages) are counted, not stored, so the
  // table and memory stay bounded. Only URLs in the site's origin and scope are kept.
  private enqueue(
    wake: Wake,
    run: Run,
    site: Site,
    robots: Robots,
    urls: string[],
    depth: number,
    inSitemap: 0 | 1 = 0,
  ): void {
    const { meter } = wake
    const rows = urls
      .filter((href) => {
        const url = new URL(href)
        return (
          url.origin === site.origin &&
          url.pathname.startsWith(site.scope) &&
          !ASSET.test(url.pathname) &&
          !url.pathname.startsWith('/cdn-cgi/')
        )
      })
      .map((href) => [
        href,
        robots.isAllowed(href, PRODUCT_TOKEN) === false ? 'blocked' : 'queued',
      ])
    if (rows.length === 0) return
    const cap = run.max_pages * 2
    for (let index = 0; index < rows.length; index += 1000) {
      const chunk = rows.slice(index, index + 1000)
      if (cap - run.known_urls - wake.known >= chunk.length) {
        wake.known += meter.all(
          `INSERT INTO pages (url, state, depth, in_sitemap)
           SELECT j.value ->> 0, j.value ->> 1, ?, ? FROM json_each(?) j WHERE true
           ON CONFLICT (url) DO NOTHING RETURNING 1 AS n`,
          depth,
          inSitemap,
          JSON.stringify(chunk),
        ).length
        continue
      }
      // Near the cap: only URLs already known, and count the rest.
      const known = new Set(
        meter
          .all<{ url: string }>(
            'SELECT url FROM pages WHERE url IN (SELECT j.value ->> 0 FROM json_each(?) j)',
            JSON.stringify(chunk),
          )
          .map((row) => row.url),
      )
      for (const [href, state] of chunk) {
        if (known.has(href as string)) continue
        if (cap - run.known_urls - wake.known > 0) {
          meter.run(
            'INSERT INTO pages (url, state, depth, in_sitemap) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
            href,
            state,
            depth,
            inSitemap,
          )
          wake.known += 1
        } else {
          wake.dropped += 1
        }
      }
    }
  }

  // Fetches up to BATCH_PAGES queued URLs, at most `concurrency` at once and
  // MAX_RPS a second (or one per crawl-delay), until the wake's time is up.
  // Returns false when the crawl has nothing left to fetch.
  private async crawlBatch(
    wake: Wake,
    run: Run,
    site: Site,
    robots: Robots,
    started: number,
  ): Promise<boolean> {
    const { meter } = wake
    // Pages left in the crawl size; none left claims nothing below.
    const room = Math.max(0, run.max_pages - run.fetched)
    const alarmWait = run.crawl_delay_ms > ALARM_WAIT_ABOVE_MS
    const limit = Math.min(alarmWait ? 1 : BATCH_PAGES, room)
    const claimed = meter.all<{ url: string; depth: number }>(
      "SELECT url, depth FROM pages WHERE state = 'queued' ORDER BY depth, rowid LIMIT ?",
      limit,
    )
    if (claimed.length === 0) return false
    meter.run(
      'UPDATE run SET inflight = ?',
      JSON.stringify(claimed.map((page) => page.url)),
    )

    const gap = Math.max(1000 / MAX_RPS, alarmWait ? 0 : run.crawl_delay_ms)
    // A crawl-delay means one request at a time.
    const concurrency = () => (run.crawl_delay_ms > 0 ? 1 : run.concurrency)
    const deadline = started + WAKE_MS
    const active = new Set<Promise<void>>()
    // One gap first, after the seed's or the last wake's final request.
    let nextStart = Date.now() + gap
    let healthy = 0
    let latencyTotal = 0
    let stop = false

    for (const page of claimed) {
      while (active.size >= concurrency()) await Promise.race(active)
      if (stop || Date.now() >= deadline) break
      const wait = nextStart - Date.now()
      if (wait > 0) await sleep(wait)
      nextStart = Math.max(nextStart + gap, Date.now())
      const task = this.fetchPage(wake, run, site, robots, page).then(
        (result) => {
          if (result.kind !== 'done') {
            // 429 or 503: halve concurrency and pause the whole crawl. A
            // busy Browser Run only pauses it: the site is not at fault.
            stop = true
            if (result.kind === 'throttled') {
              run.concurrency = Math.max(1, Math.floor(run.concurrency / 2))
              healthy = 0
            }
            run.pause_until = Date.now() + result.retryAfterMs
            return
          }
          healthy += 1
          latencyTotal += result.ms
          // Twenty quick, clean answers in a row earn one more connection.
          if (healthy >= 20) {
            if (
              latencyTotal / healthy < 1000 &&
              run.concurrency < MAX_CONCURRENCY
            ) {
              run.concurrency += 1
            }
            healthy = 0
            latencyTotal = 0
          }
        },
      )
      const tracked: Promise<void> = task.finally(() => active.delete(tracked))
      active.add(tracked)
    }
    await Promise.all(active)
    if (run.fetched + wake.fetched >= run.max_pages) return false
    return Boolean(
      meter.one<{ n: number }>(
        "SELECT count(*) AS n FROM (SELECT 1 FROM pages WHERE state = 'queued' LIMIT 1)",
      )?.n,
    )
  }

  private async fetchPage(
    wake: Wake,
    run: Run,
    site: Site,
    robots: Robots,
    page: { url: string; depth: number },
  ): Promise<
    | { kind: 'done'; ms: number }
    | { kind: 'throttled'; retryAfterMs: number }
    | { kind: 'busy'; retryAfterMs: number }
  > {
    const { meter } = wake
    const origin = site.origin as string
    const begin = Date.now()
    let response: Response
    try {
      wake.requests += 1
      response = await get(page.url, 'manual')
    } catch (caught) {
      wake.fetched += 1
      meter.transaction(() => {
        meter.run(
          "UPDATE pages SET state = 'failed', error = ?, ms = ? WHERE url = ?",
          message(caught),
          Date.now() - begin,
          page.url,
        )
        this.flush(wake, run)
      })
      return { kind: 'done', ms: Date.now() - begin }
    }
    if (response.status === 429 || response.status === 503) {
      await response.body?.cancel()
      wake.throttled += 1
      const header = Number(response.headers.get('retry-after'))
      const retryAfterMs =
        Number.isFinite(header) && header > 0
          ? Math.min(header * 1000, MAX_PAUSE_MS)
          : 30_000
      return { kind: 'throttled', retryAfterMs }
    }

    const contentType = response.headers.get('content-type')
    const location = response.headers.get('location')
    const target = location ? resolveUrl(location, page.url) : null
    const html =
      response.status === 200 && /^\s*text\/html/i.test(contentType ?? '')
    const rawFacts = html ? await extractPage(response, page.url, origin) : null
    if (!html) await response.body?.cancel()
    const ms = Date.now() - begin

    const rendered = rawFacts
      ? await renderForRun(
          meter,
          this.env.BROWSER,
          run,
          page.url,
          origin,
          rawFacts,
          USER_AGENT,
        )
      : null
    if (rendered?.kind === 'busy') return rendered
    const facts = rendered?.facts ?? rawFacts
    const xRobots = response.headers.get('x-robots-tag') ?? undefined
    const noindex = hasXRobotsDirective(xRobots, 'noindex')
    // The tags' answer counts as one more tag, so nocache in either wins.
    const bingAi = bingAiControl(facts?.bing_ai ? [facts.bing_ai] : [], xRobots)

    meter.transaction(() => {
      if (rendered) saveRendering(meter, run)
      meter.run(
        `UPDATE pages SET state = 'fetched', status = ?, location = ?, content_type = ?,
           x_robots = ?, title = ?, description = ?, h1 = ?, canonical = ?, robots = ?,
           google_noindex = ?, bing_ai = ?, jsonld_invalid = ?, published = ?, words = ?, bytes = ?, ms = ?,
           links = ?, external = ?, render = ?, render_error = ?, raw = ? WHERE url = ?`,
        response.status,
        target?.href ?? location,
        contentType,
        xRobots ?? null,
        facts?.title ?? null,
        facts?.description ?? null,
        facts?.h1 ?? null,
        facts?.canonical ?? null,
        facts?.robots ?? null,
        Number(facts?.google_noindex || noindex),
        bingAi,
        facts?.jsonld_invalid ?? null,
        rawFacts?.published ?? facts?.published ?? null,
        facts?.words ?? null,
        facts?.bytes ?? null,
        ms,
        facts?.internal.length ? JSON.stringify(facts.internal) : null,
        facts?.external ?? null,
        rendered?.render ?? null,
        rendered?.error ?? null,
        rendered?.raw ? JSON.stringify(rendered.raw) : null,
        page.url,
      )
      wake.fetched += 1
      const found = (facts?.internal ?? []).map((link) => link.u)
      if (target) {
        this.enqueue(wake, run, site, robots, [target.href], page.depth)
      }
      // Pages that ask not to be followed add no new URLs.
      if (!facts?.nofollow) {
        this.enqueue(wake, run, site, robots, found, page.depth + 1)
      }
      this.flush(wake, run)
    })
    return { kind: 'done', ms }
  }

  // Works out findings and the week's changes, keeps a capped history and
  // pushes the summary to D1.
  private async finish(site: Site, status: 'done' | 'failed'): Promise<void> {
    const meter = new Meter(this.ctx.storage)
    const run = this.run(meter)
    if (!run) return
    if (status === 'done') await this.askAgents(meter, run, site)
    const now = Date.now()
    const summary = await analyse(meter, run, status, now, this.env, site)
    meter.transaction(() => {
      syncKnown(meter, run.id, summary.complete, now)
      // New and changed URLs are checked from the next wake.
      const next = state(meter)?.next_at
      if (next === null || next === undefined || next > now + 1000) {
        saveState(meter, { next_at: now + 1000 })
      }
      meter.run(
        "UPDATE run SET status = ?, finished_at = ?, summary = ? WHERE status = 'running'",
        summary.status,
        now,
        JSON.stringify(summary),
      )
      meter.run(
        `INSERT INTO runs (id, started_at, finished_at, status, summary) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        run.id,
        run.started_at,
        now,
        summary.status,
        JSON.stringify(summary),
      )
      meter.run(
        'DELETE FROM runs WHERE id NOT IN (SELECT id FROM runs ORDER BY started_at DESC LIMIT ?)',
        RUNS_KEPT,
      )
      meter.run(
        "DELETE FROM findings WHERE state = 'resolved' AND resolved_at < ?",
        now - RESOLVED_KEPT_MS,
      )
    })
    // A weekly crawl's new pages, redirects and stated published dates go
    // to the account's history; a one-off order's do not.
    if (status === 'done' && run.weekly === 1) {
      await recordCrawlHistory(this.env, meter, site, run.id, now)
    }
    meter.run(
      'UPDATE run SET rows_written = rows_written + ?, rows_read = rows_read + ?',
      meter.rowsWritten + 1,
      meter.rowsRead,
    )
    const finished = this.run(meter)
    if (finished) await this.pushSummary(site, finished)
    await recordBrokenCrawl(this.env, site.user_id, run, summary)
  }

  // Once a run, after the crawl: the key pages asked for as AI agents, then
  // loaded raw and in Browser Run for text only JavaScript adds. A retried
  // finish reads the saved answers instead of asking again.
  private async askAgents(meter: Meter, run: Run, site: Site): Promise<void> {
    const saved = meter.one<{
      agents: string | null
      js_only: string | null
    }>('SELECT agents, js_only FROM run')
    if (saved?.agents && saved.js_only) return
    const origin = site.origin as string
    const start = site.scope === '/' ? `${origin}/` : `${origin}${site.scope}`
    const pages = agentPages(
      meter,
      start,
      await conversionOf(this.env, site),
      htmlOk(run.render),
    )
    const gap = async () => {
      await sleep(Math.max(run.crawl_delay_ms, 1000 / MAX_RPS))
    }
    if (!saved?.agents) {
      const robots = robotsParser(`${origin}/robots.txt`, run.robots_txt ?? '')
      await fetchAgents(meter, pages, robots, gap)
    }
    if (!saved?.js_only) {
      await checkJsOnly(meter, this.env.BROWSER, pages, USER_AGENT, gap)
    }
  }

  // seo_index: coverage, the queue and the time left, from the store.
  async checks(offset: number, limit: number): Promise<AuditChecks | null> {
    const meter = new Meter(this.ctx.storage)
    const site = meter.one<Site>('SELECT * FROM site')
    if (!site) return null
    const view = checksView(meter, site, offset, Math.min(limit, 50))
    view.rows = await withLiveChecks(this.env, meter, site, view.rows)
    return view
  }

  // seo_page and the hosted seo_index: one URL's Google result, from the
  // store when it is fresh, else inspected now and stored.
  async inspect(url: string): Promise<unknown | null> {
    const meter = new Meter(this.ctx.storage)
    const site = meter.one<Site>('SELECT * FROM site')
    if (!site) return null
    return inspectThrough(meter, site, await this.google(site), url).finally(
      () => flushUnmetered(this.env, meter, site.user_id),
    )
  }

  // The weekly summary's part of this site for one week [start, end): the
  // last crawl that finished before the week ended, the issues it first
  // saw or saw again in the week, the week's drops and returns, and search
  // clicks over the latest 7 final days against the 7 before (two Search
  // Console calls; null when they fail).
  async week(
    start: number,
    end: number,
  ): Promise<Pick<WeekSite, 'crawl' | 'index' | 'clicks'> | null> {
    const meter = new Meter(this.ctx.storage)
    const site = meter.one<Site>('SELECT * FROM site')
    if (!site) return null
    const summary = weekSummary(meter, start, end, MAX_DROPPED_PAGES)
    const clicks = await this.google(site)
      .then((google) => weekClicks(google.searchAnalytics(), site.property))
      .catch(() => null)
    return { ...summary, clicks }
  }

  // The person's Google accounts, read from D1 each time so a refreshed or
  // removed sign-in counts at once.
  private async google(site: Site): Promise<Google> {
    return directory(this.env, await accountsOf(this.env, site.user_id))
  }

  // The background Google checks, when due, while the owner is still in the
  // beta, after the competitor check (competitors.ts) and the AI answer
  // check (ai-answers.ts). They share the one alarm with the crawl: each
  // sets it to its next wake only when sooner.
  private async checkWake(): Promise<void> {
    const meter = new Meter(this.ctx.storage)
    if (orders.oneOff(meter)) return
    let loaded: Promise<Awaited<ReturnType<typeof accountsOf>>> | null = null
    const getAccounts = (userId: string) => {
      loaded ??= accountsOf(this.env, userId)
      return loaded
    }
    const site = await gapWake<Site>(
      this.env,
      meter,
      this.ctx.storage,
      getAccounts,
    )
    if (!site) return
    await aiWake(this.env, meter, this.ctx.storage, site, getAccounts)
    const saved = state(meter)
    // A new site's checks start at once.
    let at = saved ? saved.next_at : Date.now()
    if (at !== null && at <= Date.now()) {
      const outcome = (await hasWeeklyAudit(this.env, site.user_id))
        ? await runChecks(
            meter,
            site,
            directory(this.env, await getAccounts(site.user_id)),
            Date.now(),
          )
        : { next: null, changed: false }
      at = outcome.next
      saveState(meter, {
        next_at: at,
        ...(outcome.changed ? { monitor_pushed_at: null } : {}),
      })
      await flushUnmetered(this.env, meter, site.user_id)
      const current = state(meter)
      if (outcome.changed || !current?.monitor_pushed_at) {
        await this.pushMonitor(meter, site)
      }
      // A new day's plan goes to D1 for the account page.
      if (current?.day && current.day !== saved?.day) {
        await this.pushCoverage(site)
      }
    }
    if (at === null) return
    const current = await this.ctx.storage.getAlarm()
    if (current === null || at < current) await this.ctx.storage.setAlarm(at)
  }

  // The drops out of and returns to the index not in a daily roundup yet
  // (audit/index-roundup.ts), and marking them sent once it is queued. A
  // failed queue leaves them for the next day's roundup.
  async unalertedIndex(limit: number) {
    const meter = new Meter(this.ctx.storage)
    const site = meter.one<Site>('SELECT * FROM site')
    if (!site) return null
    const changes = unalertedChanges(meter, limit)
    changes.pages = await withLiveChecks(this.env, meter, site, changes.pages)
    return changes
  }

  async markIndexAlerted(upto: number): Promise<void> {
    markAlerted(new Meter(this.ctx.storage), upto)
  }

  // Properties added in Search Console count from the next wake: the day's
  // plan is worked out again at once.
  async refreshProperties(): Promise<void> {
    const meter = new Meter(this.ctx.storage)
    if (!state(meter)) return
    saveState(meter, { day: null, next_at: Date.now() })
    await this.ctx.storage.setAlarm(Date.now())
  }

  // What the checks are doing, for the account page's Sites tab. A failed
  // push is tried again after the next run of the checks.
  private async pushMonitor(meter: Meter, site: Site): Promise<void> {
    const saved = await this.env.DB.prepare(
      'UPDATE audit_sites SET monitor = ? WHERE user_id = ? AND property = ?',
    )
      .bind(JSON.stringify(monitorOf(meter, site)), site.user_id, site.property)
      .run()
      .then(() => true)
      .catch(() => false)
    if (saved) saveState(meter, { monitor_pushed_at: Date.now() })
  }

  // The day's properties and suggested folders, for the account page. A
  // failed push is tried again with the next day's plan.
  private async pushCoverage(site: Site): Promise<void> {
    const saved = state(new Meter(this.ctx.storage))
    const coverage = {
      perDay: PER_DAY,
      properties: (
        JSON.parse(saved?.properties ?? '[]') as {
          property: string
          urls: number
        }[]
      ).map(({ property, urls }) => ({ property, urls })),
      suggestions: JSON.parse(saved?.suggestions ?? '[]') as {
        property: string
        added?: string
      }[],
    }
    // Folders already created from the Sites tab keep their mark.
    const before = await this.env.DB.prepare(
      'SELECT coverage FROM audit_sites WHERE user_id = ? AND property = ?',
    )
      .bind(site.user_id, site.property)
      .first<{ coverage: string | null }>()
      .catch(() => null)
    const marks = new Map(
      (
        (
          JSON.parse(before?.coverage ?? 'null') as {
            suggestions?: { property: string; added?: string }[]
          } | null
        )?.suggestions ?? []
      )
        .filter((item) => item.added)
        .map((item) => [item.property, item.added]),
    )
    for (const item of coverage.suggestions) {
      const mark = marks.get(item.property)
      if (mark) item.added = mark
    }
    await this.env.DB.prepare(
      'UPDATE audit_sites SET coverage = ? WHERE user_id = ? AND property = ?',
    )
      .bind(JSON.stringify(coverage), site.user_id, site.property)
      .run()
      .catch(() => null)
  }

  // One row per site in D1, so the account page and the scheduler never
  // wake site objects. On failure the alarm retries in a minute.
  private async pushSummary(site: Site, run: Run): Promise<void> {
    if (run.summary_pushed_at || run.status === 'running' || !run.summary) {
      return
    }
    const summary = JSON.parse(run.summary) as RunSummary
    try {
      await this.env.DB.prepare(
        `UPDATE audit_sites SET last_finished_at = ?, last_status = ?, complete = ?,
           pages_fetched = ?, open_findings = ?, new_findings = ?, resolved_findings = ?
         WHERE user_id = ? AND property = ?`,
      )
        .bind(
          run.finished_at,
          run.status,
          summary.complete ? 1 : 0,
          summary.pages.fetched,
          summary.findings.open,
          summary.findings.new + summary.findings.reopened,
          summary.findings.resolved,
          site.user_id,
          site.property,
        )
        .run()
      this.ctx.storage.sql.exec(
        'UPDATE run SET summary_pushed_at = ?',
        Date.now(),
      )
    } catch {
      await this.ctx.storage.setAlarm(Date.now() + RETRY_DELAY_MS)
    }
  }

  private run(meter: Meter): Run | null {
    return meter.one<Run>('SELECT * FROM run')
  }
}
