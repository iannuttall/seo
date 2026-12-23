import {
  isSameHostTemporaryRedirect,
  SHORT_DESCRIPTION_CHARACTERS,
  SHORT_TITLE_CHARACTERS,
} from '@seo/core/commands'
import { type AgentFetches, agentsTurnedAway } from './agents.ts'
import { recordCrawlHistory } from './history.ts'
import { type JsOnlyPage, jsOnlyFindings } from './js-only.ts'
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
export function htmlOk(rendering: Run['render'], table = ''): string {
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

// Link-graph rules in one pass over pages(url, links) instead of five
// CROSS JOIN json_each(p.links) SQL explosions, keeping DO row reads and
// Worker CPU proportional to pages rather than 5x total links.
function linkRules(
  meter: Meter,
): { rule: string; rows: { subject: string; details: string }[] }[] {
  type Target = {
    url: string
    state: string
    status: number | null
    location: string | null
    content_type: string | null
    in_sitemap: number
  }
  const badTargets = new Map<string, Target>()
  const html200 = new Map<string, string | null>()
  const sitemapUnlinked = new Set<string>()
  // Same-host 302 and 307 redirects, which a permanent move should not use.
  const temporary: { subject: string; details: string }[] = []
  for (const row of meter.all<Target>(
    `SELECT url, state, status, location, content_type, in_sitemap FROM pages
     WHERE state = 'failed' OR status >= 300
       OR (state = 'fetched' AND status = 200 AND content_type LIKE 'text/html%')`,
  )) {
    const isHtml = (row.content_type ?? '')
      .toLowerCase()
      .startsWith('text/html')
    if (row.state === 'failed' || (row.status != null && row.status >= 300)) {
      badTargets.set(row.url, row)
    }
    if (isSameHostTemporaryRedirect(row.status, row.url, row.location)) {
      temporary.push({
        subject: row.url,
        details: JSON.stringify({ status: row.status, location: row.location }),
      })
    }
    if (row.state === 'fetched' && row.status === 200 && isHtml) {
      html200.set(row.url, row.content_type)
      if (row.in_sitemap === 1) sitemapUnlinked.add(row.url)
    }
  }

  type Hit = { count: number; examples: string[] }
  const addHit = (map: Map<string, Hit>, target: string, source: string) => {
    let hit = map.get(target)
    if (!hit) {
      hit = { count: 0, examples: [] }
      map.set(target, hit)
    }
    hit.count += 1
    // Keep only the lexicographically smallest MAX_EXAMPLES sources so
    // trim() produces the exact same sorted list without unbounded memory.
    if (hit.examples.length < MAX_EXAMPLES) {
      hit.examples.push(source)
      hit.examples.sort()
    } else if (source < (hit.examples[MAX_EXAMPLES - 1] as string)) {
      hit.examples[MAX_EXAMPLES - 1] = source
      hit.examples.sort()
    }
  }

  const linkToError = new Map<string, Hit>()
  const linkToRedirect = new Map<string, Hit>()
  const linkFailed = new Map<string, Hit>()
  const markdownBroken = new Map<string, Hit>()

  // One page at a time: every page's links together can pass the Worker's
  // 128 MB of memory.
  for (const page of meter.each<{ url: string; links: string }>(
    "SELECT url, links FROM pages WHERE state = 'fetched' AND links IS NOT NULL",
  )) {
    let links: { u?: unknown; m?: unknown }[]
    try {
      links = JSON.parse(page.links) as { u?: unknown; m?: unknown }[]
    } catch {
      continue
    }
    const seenNormal = new Set<string>()
    const seenMd = new Set<string>()
    for (const link of links) {
      if (typeof link.u !== 'string') continue
      const target = link.u
      if (target !== page.url) sitemapUnlinked.delete(target)
      if (link.m == null) {
        if (seenNormal.has(target)) continue
        seenNormal.add(target)
        const info = badTargets.get(target)
        if (!info) continue
        if (info.status != null && info.status >= 400) {
          addHit(linkToError, target, page.url)
        }
        if (info.status != null && info.status >= 300 && info.status <= 399) {
          addHit(linkToRedirect, target, page.url)
        }
        if (info.state === 'failed') {
          addHit(linkFailed, target, page.url)
        }
      } else if (link.m === 1) {
        if (seenMd.has(target)) continue
        seenMd.add(target)
        const bad = badTargets.get(target)
        const isBrokenBad =
          bad &&
          (bad.state === 'failed' ||
            (bad.state === 'fetched' &&
              bad.status != null &&
              bad.status >= 400))
        if (isBrokenBad || html200.has(target)) {
          addHit(markdownBroken, target, page.url)
        }
      }
    }
  }

  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  const formatLinkRule = (hits: Map<string, Hit>) =>
    [...hits.entries()]
      .sort(([a], [b]) => cmp(a, b))
      .slice(0, MAX_PER_RULE + 1)
      .map(([url, hit]) => {
        const info = badTargets.get(url) as Target
        return {
          subject: url,
          details: JSON.stringify({
            status: info.status,
            location: info.location,
            linking_pages: hit.count,
            examples: hit.examples,
            ...(hit.count > MAX_EXAMPLES ? { examples_total: hit.count } : {}),
          }),
        }
      })

  const formatMarkdownRule = () =>
    [...markdownBroken.entries()]
      .sort(([a], [b]) => cmp(a, b))
      .slice(0, MAX_PER_RULE + 1)
      .map(([url, hit]) => {
        const bad = badTargets.get(url)
        const status = bad ? bad.status : 200
        const state = bad ? bad.state : 'fetched'
        const contentType = bad ? bad.content_type : (html200.get(url) ?? null)
        return {
          subject: url,
          details: JSON.stringify({
            status,
            state,
            content_type: contentType,
            pages: hit.count,
            examples: hit.examples,
            ...(hit.count > MAX_EXAMPLES ? { examples_total: hit.count } : {}),
          }),
        }
      })

  const unlinkedRows = [...sitemapUnlinked]
    .sort(cmp)
    .slice(0, MAX_PER_RULE + 1)
    .map((url) => ({ subject: url, details: '{}' }))

  return [
    { rule: 'link_to_error', rows: formatLinkRule(linkToError) },
    { rule: 'link_to_redirect', rows: formatLinkRule(linkToRedirect) },
    { rule: 'link_failed', rows: formatLinkRule(linkFailed) },
    { rule: 'sitemap_page_unlinked', rows: unlinkedRows },
    { rule: 'markdown_copy_broken', rows: formatMarkdownRule() },
    {
      rule: 'temporary_redirect',
      rows: temporary
        .sort((a, b) => cmp(a.subject, b.subject))
        .slice(0, MAX_PER_RULE + 1),
    },
  ]
}

// Every remaining rule, as SQL that returns rule, subject and a JSON details
// string, ordered by subject so the cap keeps the same rows each week.
function rules(
  rendering: Run['render'],
  llms: Llms | null,
): { rule: string; sql: string; bindings?: unknown[] }[] {
  const HTML_OK = htmlOk(rendering)
  return [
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
      rule: 'title_short',
      sql: `SELECT url AS subject, json_object('title', title,
          'characters', length(title)) AS details FROM pages
        WHERE ${HTML_OK} AND length(title) BETWEEN 1 AND ?
        ORDER BY url`,
      bindings: [SHORT_TITLE_CHARACTERS - 1],
    },
    {
      rule: 'description_short',
      sql: `SELECT url AS subject, json_object('description', description,
          'characters', length(description)) AS details FROM pages
        WHERE ${HTML_OK} AND length(description) BETWEEN 1 AND ?
        ORDER BY url`,
      bindings: [SHORT_DESCRIPTION_CHARACTERS - 1],
    },
    {
      // A noindex page is out of Bing too, so its noindex finding says it.
      rule: 'bing_grounding_disallow',
      sql: `SELECT url AS subject, json_object('meta', robots, 'header', x_robots) AS details
        FROM pages WHERE ${HTML_OK} AND bing_ai = 'grounding_disallow' AND NOT ${NOINDEX}
        ORDER BY url`,
    },
    {
      rule: 'bing_grounding_disallowextended',
      sql: `SELECT url AS subject, json_object('meta', robots, 'header', x_robots) AS details
        FROM pages WHERE ${HTML_OK} AND bing_ai = 'grounding_disallowextended' AND NOT ${NOINDEX}
        ORDER BY url`,
    },
    {
      rule: 'bing_noarchive',
      sql: `SELECT url AS subject, json_object('meta', robots, 'header', x_robots) AS details
        FROM pages WHERE ${HTML_OK} AND bing_ai = 'noarchive' AND NOT ${NOINDEX}
        ORDER BY url`,
    },
    {
      rule: 'bing_nocache',
      sql: `SELECT url AS subject, json_object('meta', robots, 'header', x_robots) AS details
        FROM pages WHERE ${HTML_OK} AND bing_ai = 'nocache' AND NOT ${NOINDEX}
        ORDER BY url`,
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
  const agentsRow = meter.one<{ agents: string | null }>(
    'SELECT agents FROM run',
  )
  const agents = agentsRow?.agents
    ? (JSON.parse(agentsRow.agents) as AgentFetches)
    : null
  if (agents && !skipFindings)
    listed.push({
      rule: 'ai_agent_turned_away',
      rows: agentsTurnedAway(agents),
    })
  const jsOnlyRow = meter.one<{ js_only: string | null }>(
    'SELECT js_only FROM run',
  )
  const jsOnly = jsOnlyRow?.js_only
    ? (JSON.parse(jsOnlyRow.js_only) as JsOnlyPage[])
    : null
  if (jsOnly && !skipFindings)
    listed.push({ rule: 'js_only_content', rows: jsOnlyFindings(jsOnly) })
  if (!skipFindings) listed.push(...linkRules(meter))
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
      // A page counts as fixed only when this run asked for it as the
      // agents again.
      if (
        before.rule === 'ai_agent_turned_away' &&
        !agents?.some((page) => page.url === before.subject)
      )
        continue
      // The same for text only JavaScript adds: the page must have been
      // loaded both ways this run.
      if (
        before.rule === 'js_only_content' &&
        !jsOnly?.some(
          (page) => page.url === before.subject && 'content' in page,
        )
      )
        continue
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

  // Pages, redirects and published dates new to the account's history.
  await recordCrawlHistory(env, meter, site, run.id, status, now)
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
