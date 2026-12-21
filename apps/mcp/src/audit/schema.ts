import { CRAWL_PAGES } from '@seo/core/commands'
import {
  AI_ANSWERS_ADDED,
  AI_STATE_ADDED,
  TABLES as AI_TABLES,
} from './ai-answers.ts'
import { GAP_STATE_ADDED, TABLES as GAP_TABLES } from './competitors.ts'
import { HISTORY_TABLE } from './history.ts'

// Pages a crawl reads when no size was chosen, such as a one-off order.
export const DEFAULT_CRAWL_PAGES: number = CRAWL_PAGES.default
export const PRODUCT_TOKEN = 'SEOSkillBot'

// The site object's tables. Two kinds:
//
// Kept between runs, small and capped: the site, the current run, run
// history (52 runs), findings (resolved ones removed after 90 days) and the
// store of Google URL Inspection results.
//
// Disposable, one crawl only: pages and sitemaps. A new run renames pages to
// pages_prev (for "what changed since last week") and drops the older
// pages_prev, because DROP and RENAME are not billed per row and DELETE is.

export const KEPT = `
CREATE TABLE IF NOT EXISTS site (
  user_id TEXT NOT NULL,
  -- The Search Console property: sc-domain:example.com or a URL prefix.
  property TEXT PRIMARY KEY,
  -- Where the crawl starts and what it may fetch: one origin, and for a
  -- URL-prefix property only paths under its prefix.
  origin TEXT,
  scope TEXT NOT NULL DEFAULT '/'
);

CREATE TABLE IF NOT EXISTS run (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed')),
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  concurrency INTEGER NOT NULL,
  seeded INTEGER NOT NULL DEFAULT 0,
  robots_status INTEGER,
  robots_txt TEXT,
  -- JSON: /llms.txt at the start of the run (site-audit.ts llmsOf), or
  -- null when it could not be read conclusively.
  llms TEXT,
  -- JSON: the key pages asked for as AI agents when the crawl ended
  -- (agents.ts), or null before then.
  agents TEXT,
  -- JSON: the same key pages loaded raw and in Browser Run, with the text
  -- only the rendered page has (js-only.ts), or null before then.
  js_only TEXT,
  crawl_delay_ms INTEGER NOT NULL DEFAULT 0,
  pause_until INTEGER NOT NULL DEFAULT 0,
  -- URLs claimed by a wake that has not finished; retried, then given up.
  inflight TEXT,
  known_urls INTEGER NOT NULL DEFAULT 0,
  dropped_urls INTEGER NOT NULL DEFAULT 0,
  fetched INTEGER NOT NULL DEFAULT 0,
  -- Usage counters, written with each page.
  wakes INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  rows_written INTEGER NOT NULL DEFAULT 0,
  rows_read INTEGER NOT NULL DEFAULT 0,
  alarms INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  consecutive_errors INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  summary_pushed_at INTEGER,
  -- JavaScript rendering for this run: 'on' when any section needed it,
  -- 'off' when the sections checked read the same raw, 'unavailable' when
  -- rendering only failed, null before any section was decided.
  render TEXT,
  render_probes INTEGER NOT NULL DEFAULT 0,
  render_errors INTEGER NOT NULL DEFAULT 0,
  browser_ms INTEGER NOT NULL DEFAULT 0,
  -- Tries at working out the finished crawl's findings (site-audit.ts).
  finishes INTEGER NOT NULL DEFAULT 0,
  -- Pages this crawl fetches at most, the size the person chose.
  max_pages INTEGER NOT NULL DEFAULT ${DEFAULT_CRAWL_PAGES},
  -- 1 for a weekly start, which a usage plan pays for (schedule.ts), 0 for
  -- a one-off order's crawl, which it does not.
  weekly INTEGER NOT NULL DEFAULT 1
);

-- Whether each section of the site (its first folder, or / for pages at
-- the top) needs JavaScript rendering, as the last check found, so the next
-- crawls skip the check for 28 days (render.ts). Capped at 200 sections.
CREATE TABLE IF NOT EXISTS render_sections (
  section TEXT PRIMARY KEY,
  needs INTEGER NOT NULL,
  decided_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  finished_at INTEGER NOT NULL,
  status TEXT NOT NULL,
  summary TEXT NOT NULL
);

-- The id is a hash of rule and subject, so the same problem keeps its id
-- from week to week. first_seen_run is how "new this week" is worked out.
-- An open finding is one the latest run saw, so a quiet week writes nothing.
CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  rule TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open', 'resolved')),
  first_seen_run TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  reopened_at INTEGER,
  resolved_at INTEGER
);

-- The site's one store of Google URL Inspection results. Every hosted call
-- that inspects a URL of this site (the daily checks, seo index, seo page)
-- reads it first and writes its answer here. Known URLs come from the
-- sitemap and the weekly crawl (up to 50,000) and from Search Console pages
-- with clicks or impressions (up to 25,000 a 28-day window). A result is
-- fresh for 7 days, or until the weekly crawl sees the page change (live).
CREATE TABLE IF NOT EXISTS checks (
  url TEXT PRIMARY KEY,
  in_sitemap INTEGER NOT NULL DEFAULT 0,
  -- The last crawl that found it; a complete crawl drops URLs it did not
  -- find that have no Search Console clicks or impressions.
  seen_run TEXT,
  -- Search Console, refreshed once a day: the last 28 days, the 28 before,
  -- and whether the page lost its clicks (the seo index rule).
  clicks INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  prev_clicks INTEGER NOT NULL DEFAULT 0,
  lost INTEGER NOT NULL DEFAULT 0,
  -- Status, redirect, canonical and noindex at the last crawl, and when
  -- they last changed.
  live TEXT,
  live_changed_at INTEGER,
  checked_at INTEGER,
  -- The Search Console property whose quota checked it.
  property TEXT,
  verdict TEXT,
  coverage TEXT,
  -- Google's indexStatusResult as JSON, capped.
  result TEXT,
  -- Google's reason before it last changed, and when it changed.
  prev_coverage TEXT,
  changed_at INTEGER,
  error TEXT,
  -- When to check it next (see checks.ts), and whether it is a top page
  -- (checked daily), worked out once a day.
  due_at INTEGER,
  top INTEGER NOT NULL DEFAULT 0,
  -- Indexed at the last check (verdict PASS), a top page's drop waiting for
  -- its confirming check, and the last drop out of or return to the index.
  indexed INTEGER,
  pending_drop_at INTEGER,
  transition TEXT,
  transition_at INTEGER,
  -- The transition_at an alert last covered (src/alerts).
  alerted_at INTEGER,
  -- For a "Page with redirect" URL, its last live redirect trace as JSON,
  -- kept a day (checks.ts followRedirects).
  redirect TEXT
);

-- Checks used per property on the current Search Console day (Pacific
-- time); other days' rows are removed once a day.
-- Metered use not yet added to the account's usage in D1, by kind
-- (src/usage.ts). Added to in the same transaction as the work it counts,
-- and lowered by what each flush sent, so an eviction loses nothing.
CREATE TABLE IF NOT EXISTS unmetered (
  kind TEXT PRIMARY KEY,
  amount INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quota (
  property TEXT NOT NULL,
  day TEXT NOT NULL,
  used INTEGER NOT NULL,
  PRIMARY KEY (property, day)
);

-- One row: the properties that check this site's URLs, the folders worth
-- adding as properties (both worked out once a day), why checks last
-- stopped, and when the checks wake next.
CREATE TABLE IF NOT EXISTS check_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  day TEXT,
  properties TEXT,
  suggestions TEXT,
  stopped TEXT,
  next_at INTEGER,
  updated_at INTEGER,
  monitor_pushed_at INTEGER
);

-- A one-off paid audit (src/audit-order.ts). one_off is 1 while the object
-- exists only for the order, so it runs no background checks; the weekly
-- audit starting here sets it to 0. gsc_rows is the saved copy of the
-- property's Search Console data, deleted with the order's data.
CREATE TABLE IF NOT EXISTS audit_order (
  id TEXT PRIMARY KEY,
  one_off INTEGER NOT NULL,
  captured_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  meta TEXT
);

CREATE TABLE IF NOT EXISTS gsc_rows (
  dataset TEXT NOT NULL,
  n INTEGER NOT NULL,
  row TEXT NOT NULL,
  PRIMARY KEY (dataset, n)
);
`

export const DISPOSABLE = `
CREATE TABLE IF NOT EXISTS pages (
  url TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('queued', 'fetched', 'failed', 'blocked')),
  depth INTEGER NOT NULL,
  in_sitemap INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  status INTEGER,
  location TEXT,
  content_type TEXT,
  x_robots TEXT,
  title TEXT,
  description TEXT,
  h1 TEXT,
  canonical TEXT,
  robots TEXT,
  -- 1 when the robots or googlebot meta tag or an X-Robots-Tag for Google
  -- says noindex; a header scoped to another crawler does not count.
  google_noindex INTEGER,
  -- Bing's noarchive or nocache from the robots or bingbot meta tags or an
  -- X-Robots-Tag for Bing, nocache when both.
  bing_ai TEXT,
  -- application/ld+json blocks whose JSON does not parse.
  jsonld_invalid INTEGER,
  -- The day the page says it was published (extract.ts), YYYY-MM-DD.
  published TEXT,
  words INTEGER,
  bytes INTEGER,
  ms INTEGER,
  -- JSON array of {u, a, n?}: one row per page, not one per link.
  links TEXT,
  external INTEGER,
  error TEXT,
  -- JavaScript rendering: 'rendered' when the facts above come from the
  -- rendered page, 'failed' when they are the raw HTML's because rendering
  -- failed (render_error says why), null when the page was not rendered.
  render TEXT,
  render_error TEXT,
  -- JSON: the raw HTML's values where rendering changed them (render.ts).
  raw TEXT
);
CREATE INDEX IF NOT EXISTS pages_state_depth ON pages (state, depth);

-- This crawl's check of each section: pages compared raw and rendered,
-- how many of those failed, and the result (1 needs rendering, 0 does not,
-- -1 rendering failed on every page compared, null still checking).
CREATE TABLE IF NOT EXISTS render_probes (
  section TEXT PRIMARY KEY,
  probes INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  needs INTEGER
);

CREATE TABLE IF NOT EXISTS sitemaps (
  url TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('queued', 'fetched', 'failed')),
  status INTEGER,
  urls INTEGER,
  error TEXT
);
`

// Columns added to checks after it first shipped, for objects created
// before them. SQLite adds a column without rewriting rows.
export const CHECKS_ADDED: [string, string][] = [
  ['due_at', 'INTEGER'],
  ['top', 'INTEGER NOT NULL DEFAULT 0'],
  ['indexed', 'INTEGER'],
  ['pending_drop_at', 'INTEGER'],
  ['transition', 'TEXT'],
  ['transition_at', 'INTEGER'],
  ['alerted_at', 'INTEGER'],
  ['redirect', 'TEXT'],
]

// The same for run and for a pages table made before rendering, which a
// crawl running at deploy time still uses.
export const RUN_ADDED: [string, string][] = [
  ['render', 'TEXT'],
  ['render_probes', 'INTEGER NOT NULL DEFAULT 0'],
  ['render_errors', 'INTEGER NOT NULL DEFAULT 0'],
  ['browser_ms', 'INTEGER NOT NULL DEFAULT 0'],
  ['llms', 'TEXT'],
  ['finishes', 'INTEGER NOT NULL DEFAULT 0'],
  ['max_pages', `INTEGER NOT NULL DEFAULT ${DEFAULT_CRAWL_PAGES}`],
  ['weekly', 'INTEGER NOT NULL DEFAULT 1'],
  ['agents', 'TEXT'],
  ['js_only', 'TEXT'],
]

export const PAGES_ADDED: [string, string][] = [
  ['render', 'TEXT'],
  ['render_error', 'TEXT'],
  ['raw', 'TEXT'],
  ['google_noindex', 'INTEGER'],
  ['jsonld_invalid', 'INTEGER'],
  ['bing_ai', 'TEXT'],
  ['published', 'TEXT'],
]

export const CHECK_STATE_ADDED: [string, string][] = [
  ['monitor_pushed_at', 'INTEGER'],
]

// Secondary indexes for KEPT tables, created after column migrations so older
// objects get new columns before indexing them.
const KEPT_INDEXES = `
CREATE INDEX IF NOT EXISTS checks_due ON checks (due_at) WHERE due_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS checks_checked ON checks (checked_at);
CREATE INDEX IF NOT EXISTS checks_live_changed ON checks (live_changed_at) WHERE live_changed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS checks_top ON checks (top) WHERE top = 1;
CREATE INDEX IF NOT EXISTS checks_transition ON checks (transition_at) WHERE transition_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS checks_changed ON checks (changed_at) WHERE changed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS findings_state ON findings (state);
`

// Creates the tables and adds columns an older object lacks. Run when the
// object starts, before anything reads them.
export function migrate(sql: SqlStorage): void {
  sql.exec(KEPT)
  sql.exec(GAP_TABLES)
  sql.exec(AI_TABLES)
  sql.exec(HISTORY_TABLE)
  sql.exec(DISPOSABLE)
  const columns = (table: string) =>
    new Set(
      sql
        .exec<{ name: string }>(
          `SELECT name FROM pragma_table_info('${table}')`,
        )
        .toArray()
        .map((row) => row.name),
    )
  const add = (table: string, added: [string, string][]) => {
    const existing = columns(table)
    for (const [name, type] of added) {
      if (!existing.has(name)) {
        sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
      }
    }
    return existing
  }
  const have = add('checks', CHECKS_ADDED)
  add('check_state', CHECK_STATE_ADDED)
  add('run', RUN_ADDED)
  add('pages', PAGES_ADDED)
  add('gap_state', GAP_STATE_ADDED)
  add('ai_state', AI_STATE_ADDED)
  add('ai_answers', AI_ANSWERS_ADDED)
  sql.exec(KEPT_INDEXES)
  // Changes from before alerts existed are not alerted.
  if (!have.has('alerted_at')) {
    sql.exec('UPDATE checks SET alerted_at = transition_at')
  }
  // Results from before index monitoring are its baseline.
  if (!have.has('indexed')) {
    sql.exec(
      "UPDATE checks SET indexed = (verdict = 'PASS') WHERE verdict IS NOT NULL",
    )
  }
}
