import { conversionOf, type Llms, llmsMissing } from './llms.ts'
import type { Meter } from './meter.ts'
import type { Run } from './site-audit.ts'

// Turns a finished crawl into findings and a one-row summary. All grouping
// is done in SQL over the pages table, so memory holds findings, not pages.
//
// A finding's id is a hash of its rule and subject, so the same problem
// keeps its id each week. An open finding is one the latest run saw. Rows are
// written only when a finding is new, comes back, changes or is resolved, so
// a quiet week costs almost no writes.

const MAX_PER_RULE = 1000
const MAX_EXAMPLES = 5
const MAX_CHANGES = 200
const MAX_FINISHES = 3
// The same threshold as the crawl's slow_response rule in seo crawl.
const SLOW_RESPONSE_MS = 2000

export type RunSummary = {
  status: 'done' | 'failed'
  complete: boolean
  pages: {
    known: number
    fetched: number
    failed: number
    blocked: number
    queued: number
    links_past_cap: number
    // The crawl size the person chose: pages it fetches at most.
    limit: number
  }
  findings: {
    open: number
    new: number
    reopened: number
    resolved: number
    by_rule: Record<string, number>
    capped_rules: string[]
    resolution: 'all' | 'crawled-pages-only'
  }
  // JavaScript rendering: 'on' when a section of the site needed it, 'off'
  // when the sections checked read the same raw, 'unavailable' when
  // rendering only failed, null when no section was decided.
  rendering: {
    mode: 'on' | 'off' | 'unavailable' | null
    rendered: number
    failed: number
    browser_ms: number
  }
  changes: {
    compared: boolean
    new_urls: number
    gone_urls: number
    status_changed: number
    title_changed: number
    examples: {
      url: string
      change: string
      before: string | null
      after: string | null
    }[]
  }
  usage: {
    wakes: number
    requests: number
    throttled: number
    alarms: number
    rows_written: number
    rows_read: number
    wall_ms: number
  }
}

type Detected = { rule: string; subject: string; details: string }

async function findingId(rule: string, subject: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${rule}\n${subject}`),
  )
  return [...new Uint8Array(digest).slice(0, 16)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

// When the site needs JavaScript, a page whose rendering failed holds raw
// HTML facts, which say nothing reliable about its tags or text.
function htmlOk(rendering: Run['render'], table = ''): string {
  const t = table ? `${table}.` : ''
  const base = `${t}state = 'fetched' AND ${t}status = 200 AND ${t}content_type LIKE 'text/html%'`
  return rendering === 'on'
    ? `${base} AND coalesce(${t}render, '') != 'failed'`
    : base
}

// Whether Google is asked not to index the page. Pages fetched before the
// google_noindex column existed fall back to the old text match.
const NOINDEX = `coalesce(google_noindex,
  lower(coalesce(robots, '') || ' ' || coalesce(x_robots, '')) LIKE '%noindex%')`

// Every rule, as SQL that returns rule, subject and a JSON details string,
// ordered by subject so the cap keeps the same rows each week. Joins over a
// page's links are CROSS JOINs, so SQLite looks up each link's target by
// URL; left to choose, it scanned every target against every page's links,
// which on a 5,000-page crawl ran past the Worker's CPU limit.
function rules(
  rendering: Run['render'],
  llms: Llms | null,
): { rule: string; sql: string; bindings?: unknown[] }[] {
  const HTML_OK = htmlOk(rendering)
  const linkTargets = (where: string) => `
    SELECT t.url AS subject, json_object('status', t.status, 'location', t.location,
      'linking_pages', count(DISTINCT p.url),
      'examples', json_group_array(DISTINCT p.url)) AS details
    FROM pages p CROSS JOIN json_each(p.links) j
    CROSS JOIN pages t ON t.url = j.value ->> 'u'
    WHERE p.state = 'fetched' AND j.value ->> 'm' IS NULL AND ${where}
    GROUP BY t.url ORDER BY t.url`
  return [
    { rule: 'link_to_error', sql: linkTargets('t.status >= 400') },
    {
      rule: 'link_to_redirect',
      sql: linkTargets('t.status BETWEEN 300 AND 399'),
    },
    {
      rule: 'link_failed',
      sql: linkTargets("t.state = 'failed'"),
    },
    {
      rule: 'title_missing',
      sql: `SELECT url AS subject, '{}' AS details FROM pages
        WHERE ${HTML_OK} AND title IS NULL ORDER BY url`,
    },
    {
      rule: 'title_empty',
      sql: `SELECT url AS subject, '{}' AS details FROM pages
        WHERE ${HTML_OK} AND title = '' ORDER BY url`,
    },
    {
      rule: 'title_duplicate',
      sql: `SELECT title AS subject, json_object('pages', count(*),
          'examples', json_group_array(url)) AS details
        FROM pages WHERE ${HTML_OK} AND coalesce(title, '') != ''
          AND NOT ${NOINDEX}
        GROUP BY title HAVING count(*) > 1 ORDER BY title`,
    },
    {
      rule: 'description_duplicate',
      sql: `SELECT description AS subject, json_object('pages', count(*),
          'examples', json_group_array(url)) AS details
        FROM pages WHERE ${HTML_OK} AND coalesce(description, '') != ''
          AND NOT ${NOINDEX}
        GROUP BY description HAVING count(*) > 1 ORDER BY description`,
    },
    {
      // A redirect whose target is itself a redirect: two or more hops, and
      // a loop shows here too. Only targets the crawl fetched count.
      rule: 'redirect_chain',
      sql: `SELECT p.url AS subject, json_object('status', p.status,
          'location', p.location, 'next', t.location) AS details
        FROM pages p CROSS JOIN pages t ON t.url = p.location
        WHERE p.state = 'fetched' AND p.status BETWEEN 300 AND 399
          AND t.state = 'fetched' AND t.status BETWEEN 300 AND 399
        ORDER BY p.url`,
    },
    {
      // A redirect to a page whose canonical names the redirecting URL, such
      // as /page to /page/ with a canonical back to /page.
      rule: 'redirect_canonical_loop',
      sql: `SELECT p.url AS subject, json_object('status', p.status,
          'location', p.location, 'canonical', t.canonical) AS details
        FROM pages p CROSS JOIN pages t ON t.url = p.location
        WHERE p.state = 'fetched' AND p.status BETWEEN 300 AND 399
          AND ${htmlOk(rendering, 't')}
          AND t.canonical = p.url
        ORDER BY p.url`,
    },
    {
      // Time to read the whole HTML response, not a Core Web Vitals metric.
      rule: 'slow_response',
      sql: `SELECT url AS subject, json_object('ms', ms) AS details FROM pages
        WHERE ${HTML_OK} AND ms > ${SLOW_RESPONSE_MS} ORDER BY url`,
    },
    {
      rule: 'jsonld_invalid',
      sql: `SELECT url AS subject, json_object('blocks', jsonld_invalid) AS details
        FROM pages WHERE ${HTML_OK} AND jsonld_invalid > 0 ORDER BY url`,
    },
    {
      rule: 'description_missing',
      sql: `SELECT url AS subject, '{}' AS details FROM pages
        WHERE ${HTML_OK} AND description IS NULL ORDER BY url`,
    },
    {
      rule: 'description_empty',
      sql: `SELECT url AS subject, '{}' AS details FROM pages
        WHERE ${HTML_OK} AND description = '' ORDER BY url`,
    },
    {
      rule: 'h1_missing',
      sql: `SELECT url AS subject, '{}' AS details FROM pages
        WHERE ${HTML_OK} AND coalesce(h1, '') = '' ORDER BY url`,
    },
    {
      rule: 'noindex',
      sql: `SELECT url AS subject, json_object('meta', robots, 'header', x_robots,
          'in_sitemap', in_sitemap) AS details FROM pages
        WHERE ${HTML_OK} AND ${NOINDEX} ORDER BY url`,
    },
    {
      rule: 'canonical_elsewhere',
      sql: `SELECT url AS subject, json_object('canonical', canonical) AS details FROM pages
        WHERE ${HTML_OK} AND canonical IS NOT NULL AND canonical != url ORDER BY url`,
    },
    {
      rule: 'sitemap_url_not_ok',
      sql: `SELECT url AS subject, json_object('status', status, 'state', state,
          'location', location) AS details FROM pages
        WHERE in_sitemap = 1 AND (state IN ('failed', 'blocked')
          OR (state = 'fetched' AND status != 200)) ORDER BY url`,
    },
    {
      // Heuristic: in a sitemap, but no crawled page links to it.
      rule: 'sitemap_page_unlinked',
      sql: `SELECT p.url AS subject, '{}' AS details FROM pages p
        WHERE p.in_sitemap = 1 AND p.state = 'fetched' AND p.status = 200
          AND p.content_type LIKE 'text/html%' AND p.url NOT IN (
            SELECT j.value ->> 'u' FROM pages s CROSS JOIN json_each(s.links) j
            WHERE s.state = 'fetched' AND j.value ->> 'u' != s.url
              AND j.value ->> 'u' IS NOT NULL)
        ORDER BY p.url`,
    },
    {
      // The raw HTML says another title, canonical or robots than the
      // rendered page: crawlers that do not run JavaScript see the raw one.
      rule: 'js_changed_tags',
      sql: `SELECT url AS subject, json_object('raw', json(raw)) AS details FROM pages
        WHERE ${HTML_OK} AND render = 'rendered' AND raw IS NOT NULL
          AND (json_type(raw, '$.title') IS NOT NULL
            OR json_type(raw, '$.canonical') IS NOT NULL
            OR json_type(raw, '$.robots') IS NOT NULL)
        ORDER BY url`,
    },
    {
      // A Markdown copy a page links to that does not load as Markdown:
      // an error, a failed fetch, or an HTML page in its place.
      rule: 'markdown_copy_broken',
      sql: `SELECT t.url AS subject, json_object('status', t.status, 'state', t.state,
          'content_type', t.content_type, 'pages', count(DISTINCT p.url),
          'examples', json_group_array(DISTINCT p.url)) AS details
        FROM pages p CROSS JOIN json_each(p.links) j
        CROSS JOIN pages t ON t.url = j.value ->> 'u'
        WHERE p.state = 'fetched' AND j.value ->> 'm' = 1 AND ( t.state = 'failed' OR (t.state = 'fetched' AND (t.status >= 400
          OR (t.status = 200 AND t.content_type LIKE 'text/html%'))))
        GROUP BY t.url ORDER BY t.url`,
    },
    ...(llms && llms.status === 200 && !llms.html
      ? [
          {
            rule: 'llms_txt_broken_link',
            sql: `SELECT t.url AS subject, json_object('status', t.status, 'state', t.state,
                'llms_txt', ?) AS details
              FROM json_each(?) j CROSS JOIN pages t ON t.url = j.value
              WHERE t.state = 'failed' OR (t.state = 'fetched' AND t.status >= 400)
              ORDER BY t.url`,
            bindings: [llms.url, JSON.stringify(llms.links)],
          },
        ]
      : []),
    ...(llms && (llms.status !== 200 || llms.html)
      ? [
          {
            rule: 'llms_txt_missing',
            sql: `SELECT ? AS subject, json_object('status', ?, 'html', ?) AS details`,
            bindings: [llms.url, llms.status, Number(llms.html)],
          },
        ]
      : []),
    {
      rule: 'thin_page',
      sql: `SELECT url AS subject, json_object('words', words) AS details FROM pages
        WHERE ${HTML_OK} AND words < 100 AND NOT ${NOINDEX}
        ORDER BY url`,
    },
  ]
}

export async function analyse(
  meter: Meter,
  run: Run,
  status: 'done' | 'failed',
  now: number,
  // Where the business context's conversion pages, which llms.txt should
  // list, are read from.
  env: Env,
  site: { user_id: string; property: string },
): Promise<RunSummary> {
  // A try the runtime kills (CPU or memory) never returns, so after
  // MAX_FINISHES of them the run fails without findings: no rule runs, and
  // open findings stay as the last run left them, instead of the alarm
  // retrying forever and starving the index checks.
  const tries = meter.one<{ n: number }>('SELECT finishes AS n FROM run')?.n
  // Saved before the work, so a try the runtime kills still counts.
  meter.run('UPDATE run SET finishes = finishes + 1')
  await meter.sync()
  const skipFindings = (tries ?? 0) >= MAX_FINISHES
  if (skipFindings) {
    status = 'failed'
    meter.run(
      'UPDATE run SET error = ?',
      `Its findings could not be worked out after ${MAX_FINISHES} tries, so this run lists none`,
    )
  }
  const conversion = skipFindings ? [] : await conversionOf(env, site)
  const counts = { queued: 0, fetched: 0, failed: 0, blocked: 0 }
  const renders = { rendered: 0, failed: 0 }
  for (const row of meter.all<{ render: keyof typeof renders; n: number }>(
    'SELECT render, count(*) AS n FROM pages WHERE render IS NOT NULL GROUP BY render',
  )) {
    renders[row.render] = row.n
  }
  // Pages that could not be rendered on a site that needs it cannot show
  // that their findings are gone.
  const unrendered = run.render === 'on' && renders.failed > 0
  for (const row of meter.all<{ state: keyof typeof counts; n: number }>(
    'SELECT state, count(*) AS n FROM pages GROUP BY state',
  )) {
    counts[row.state] = row.n
  }
  // Complete: the crawl ended on its own, with nothing left queued and no
  // links past the URL cap. Only then can a missing finding mean fixed.
  const complete =
    status === 'done' && counts.queued === 0 && run.dropped_urls === 0

  const detected: Detected[] = []
  const byRule: Record<string, number> = {}
  const cappedRules: string[] = []
  const saved = meter.one<{ llms: string | null }>('SELECT llms FROM run')
  const llms = saved?.llms ? (JSON.parse(saved.llms) as Llms) : null
  const listed =
    llms && llms.status === 200 && !llms.html && conversion.length
      ? [
          {
            rule: 'llms_txt_conversion_page_missing',
            rows: llmsMissing(llms, conversion),
          },
        ]
      : []
  for (const { rule, sql, bindings } of skipFindings
    ? []
    : rules(run.render, llms)) {
    listed.push({
      rule,
      rows: meter.all<{ subject: string; details: string }>(
        `${sql} LIMIT ${MAX_PER_RULE + 1}`,
        ...(bindings ?? []),
      ),
    })
  }
  for (const { rule, rows } of listed) {
    if (rows.length > MAX_PER_RULE) {
      cappedRules.push(rule)
      rows.length = MAX_PER_RULE
    }
    byRule[rule] = rows.length
    for (const row of rows) {
      detected.push({ rule, subject: row.subject, details: trim(row.details) })
    }
  }

  const ids = await Promise.all(
    detected.map((finding) => findingId(finding.rule, finding.subject)),
  )
  const stored = new Map(
    meter
      .all<{
        id: string
        rule: string
        subject: string
        state: string
        details: string
      }>('SELECT id, rule, subject, state, details FROM findings')
      .map((row) => [row.id, row]),
  )
  const seen = new Set<string>()
  let added = 0
  let reopened = 0
  let resolved = 0

  meter.transaction(() => {
    detected.forEach((finding, index) => {
      const id = ids[index] as string
      seen.add(id)
      const before = stored.get(id)
      if (!before) {
        added += 1
        meter.run(
          `INSERT INTO findings (id, rule, subject, details, state, first_seen_run, first_seen_at)
           VALUES (?, ?, ?, ?, 'open', ?, ?)`,
          id,
          finding.rule,
          finding.subject,
          finding.details,
          run.id,
          now,
        )
      } else if (before.state === 'resolved') {
        reopened += 1
        meter.run(
          `UPDATE findings SET state = 'open', details = ?, reopened_at = ?, resolved_at = NULL
           WHERE id = ?`,
          finding.details,
          now,
          id,
        )
      } else if (before.details !== finding.details) {
        meter.run(
          'UPDATE findings SET details = ? WHERE id = ?',
          finding.details,
          id,
        )
      }
    })

    // A capped or failed crawl cannot show that a problem is gone, except
    // for findings about a page this run fetched again.
    const fetchedNow =
      complete && !unrendered
        ? null
        : new Set(
            meter
              .all<{ url: string }>(
                `SELECT url FROM pages WHERE state = 'fetched'${unrendered ? " AND coalesce(render, '') != 'failed'" : ''}`,
              )
              .map((row) => row.url),
          )
    for (const [id, before] of stored) {
      if (skipFindings) break
      if (before.state !== 'open' || seen.has(id)) continue
      // llms.txt could not be read this run, so its findings stand.
      if (!llms && before.rule.startsWith('llms_txt_')) continue
      // A finding resolves only after a complete crawl, or when this run
      // fetched its page again.
      if (
        fetchedNow &&
        (before.rule === 'title_duplicate' ||
          cappedRules.includes(before.rule) ||
          !fetchedNow.has(before.subject))
      ) {
        continue
      }
      resolved += 1
      meter.run(
        "UPDATE findings SET state = 'resolved', resolved_at = ? WHERE id = ?",
        now,
        id,
      )
    }
  })

  const open =
    meter.one<{ n: number }>(
      "SELECT count(*) AS n FROM findings WHERE state = 'open'",
    )?.n ?? 0

  return {
    status,
    complete,
    pages: {
      known: counts.queued + counts.fetched + counts.failed + counts.blocked,
      ...counts,
      links_past_cap: run.dropped_urls,
      limit: run.max_pages,
    },
    findings: {
      open,
      new: added,
      reopened,
      resolved,
      by_rule: byRule,
      capped_rules: cappedRules,
      resolution: complete && !unrendered ? 'all' : 'crawled-pages-only',
    },
    rendering: {
      mode: run.render,
      ...renders,
      browser_ms: run.browser_ms,
    },
    changes: compare(meter),
    usage: {
      wakes: run.wakes,
      requests: run.requests,
      throttled: run.throttled,
      alarms: run.alarms,
      rows_written: run.rows_written,
      rows_read: run.rows_read,
      wall_ms: now - run.started_at,
    },
  }
}

// Caps the example lists inside a finding's details.
function trim(details: string): string {
  const value = JSON.parse(details) as Record<string, unknown>
  for (const key of ['examples']) {
    const list = value[key]
    if (Array.isArray(list) && list.length > MAX_EXAMPLES) {
      value[key] = [...list].sort().slice(0, MAX_EXAMPLES)
      value[`${key}_total`] = list.length
    } else if (Array.isArray(list)) {
      value[key] = [...list].sort()
    }
  }
  return JSON.stringify(value)
}

// What changed since the previous run, from last week's pages table.
function compare(meter: Meter): RunSummary['changes'] {
  const previous = meter.one<{ n: number }>(
    "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'pages_prev'",
  )?.n
  const empty = {
    compared: false,
    new_urls: 0,
    gone_urls: 0,
    status_changed: 0,
    title_changed: 0,
    examples: [],
  }
  if (!previous) return empty
  const totals = meter.one<{
    new_urls: number
    gone_urls: number
    status_changed: number
    title_changed: number
  }>(`SELECT
      (SELECT count(*) FROM pages p WHERE p.state = 'fetched'
        AND NOT EXISTS (SELECT 1 FROM pages_prev o WHERE o.url = p.url AND o.state = 'fetched')) AS new_urls,
      (SELECT count(*) FROM pages_prev o WHERE o.state = 'fetched'
        AND NOT EXISTS (SELECT 1 FROM pages p WHERE p.url = o.url AND p.state = 'fetched')) AS gone_urls,
      (SELECT count(*) FROM pages p JOIN pages_prev o ON o.url = p.url
        WHERE p.state = 'fetched' AND o.state = 'fetched' AND p.status != o.status) AS status_changed,
      (SELECT count(*) FROM pages p JOIN pages_prev o ON o.url = p.url
        WHERE p.status = 200 AND o.status = 200
          AND coalesce(p.title, '') != coalesce(o.title, '')) AS title_changed`)
  const examples = meter.all<{
    url: string
    change: string
    before: string | null
    after: string | null
  }>(
    `SELECT p.url, 'status' AS change, CAST(o.status AS TEXT) AS before,
       CAST(p.status AS TEXT) AS after
     FROM pages p JOIN pages_prev o ON o.url = p.url
     WHERE p.state = 'fetched' AND o.state = 'fetched' AND p.status != o.status
     UNION ALL
     SELECT p.url, 'title', o.title, p.title FROM pages p JOIN pages_prev o ON o.url = p.url
     WHERE p.status = 200 AND o.status = 200 AND coalesce(p.title, '') != coalesce(o.title, '')
     ORDER BY 1, 2 LIMIT ${MAX_CHANGES}`,
  )
  return { compared: true, ...(totals ?? empty), examples }
}
