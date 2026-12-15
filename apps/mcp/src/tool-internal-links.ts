import { dateWindow, usageNextSteps } from '@seo/core/commands'
import { z } from 'zod'
import { includedOn, settle } from './included.ts'
import type { LinksResult } from './internal-links/result.ts'
import type { Billing, RunState } from './internal-links/run.ts'
import { MARKUP, release, reserve, spendable, usageOf } from './meter.ts'
import {
  defineTool,
  type Tool,
  type ToolContext,
  ToolError,
} from './tools/registry.ts'

// Drops the person's saved results, for Delete everything and for removing
// a Google account. Only destroys Durable Objects that actually started a
// run for this user, instead of waking a DO for every GSC property.
export async function forgetInternalLinks(
  env: Env,
  userId: string,
): Promise<void> {
  const { results } = await env.DB.prepare(
    'SELECT property FROM internal_links_sites WHERE user_id = ?',
  )
    .bind(userId)
    .all<{ property: string }>()
  if (!results.length) return
  await Promise.all(
    results.map(({ property }) =>
      env.INTERNAL_LINKS.get(
        env.INTERNAL_LINKS.idFromName(JSON.stringify([userId, property])),
      ).destroy(),
    ),
  )
  await env.DB.prepare('DELETE FROM internal_links_sites WHERE user_id = ?')
    .bind(userId)
    .run()
}

// --- seo_internal_links on the hosted MCP ------------------------------------
// The same cloud run, started from the MCP for a site the person's Google
// accounts can read. It needs a plan. Jev runs on SEO Skill's TypeSafe key,
// charged to usage at TypeSafe's cost plus MARKUP after the run, or on the
// person's own saved TypeSafe key with no charge.

export const PAID_PAGES = { default: 500, max: 5000, min: 10 } as const
export const PAID_RUNS_PER_DAY = 3
// Jev's worst case for one crawled page, to hold usage before a run. Jev
// bills input tokens at $0.042 a million; a page is classified once and
// judged against at most ten other pages, well under 24,000 tokens. Runs
// usually cost far less, and only the real cost is charged.
export const JEV_CEILING_PER_PAGE_USD = 0.001
const LINKS_SHOWN = 25

// About how many pages the site has, so a run that would read only part of
// it is not started without the person knowing: the most of the weekly
// crawl's pages and the URLs Search Console checks for it, else the pages
// with Google impressions in 90 days. Null when neither is known.
async function siteSize(
  context: ToolContext,
  property: string,
): Promise<number | null> {
  const row = await context.env.DB.prepare(
    'SELECT pages_fetched, coverage FROM audit_sites WHERE user_id = ? AND property = ?',
  )
    .bind(context.userId, property)
    .first<{ pages_fetched: number | null; coverage: string | null }>()
    .catch(() => null)
  const urls = row?.coverage
    ? (
        (JSON.parse(row.coverage) as { properties?: { urls: number }[] })
          .properties ?? []
      ).reduce((most, item) => Math.max(most, item.urls), 0)
    : 0
  const audited = Math.max(row?.pages_fetched ?? 0, urls)
  if (audited) return audited
  const found = await context.directory
    .searchAnalytics()(property, {
      ...dateWindow({}, 90),
      dimensions: ['page'],
      type: 'web',
      maxRows: PAID_PAGES.max + 1,
    })
    .catch(() => null)
  return found ? found.rows.length : null
}

const pathOf = (url: string) => {
  try {
    const parsed = new URL(url)
    return `${parsed.pathname}${parsed.search}` || '/'
  } catch {
    return url
  }
}
const cell = (text: string | number | null | undefined) =>
  String(text ?? '')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')

function runningText(property: string, run: RunState): string {
  return `An internal links run for ${property} is ${run.status}: ${run.pagesCrawled} of up to ${run.pageLimit} pages read so far, started ${new Date(run.startedAt).toISOString().slice(11, 16)} UTC. Crawling takes about a minute for 100 pages, longer for a big site or one that asks crawlers to slow down. Call seo_internal_links with the same site again in a minute or two for the result; it costs nothing.`
}

export function linksText(
  result: LinksResult,
  input: { url?: string; offset?: number },
): string {
  const links = input.url
    ? result.links.filter(
        (link) =>
          link.target.replace(/\/$/, '') === input.url?.replace(/\/$/, ''),
      )
    : result.links
  const offset = input.offset ?? 0
  const shown = links.slice(offset, offset + LINKS_SHOWN)
  const s = result.summary
  const judge =
    result.judge.status === 'used' || result.judge.status === 'partial'
      ? `Jev judged ${result.judge.pairsJudged} links on ${result.judge.pagesClassified} pages.`
      : 'Jev was not used, so these links come from text matching: it finds pages that share words and sentences that name the target, and cannot tell a helpful link from a forced one.'
  return [
    `Internal links for ${result.property}${input.url ? `, to ${input.url}` : ''}, from the run at ${result.generatedAt.slice(0, 16).replace('T', ' ')} UTC (${result.dataStatus}). Results are kept for a day; refresh true starts a new run.`,
    result.verdict,
    `Crawl: ${result.crawl.pagesCrawled} pages (limit ${result.crawl.pageLimit}${result.crawl.capReached ? ', reached' : ''}), ${s.existingContextualLinks} links in body copy, ${result.orphans.total} pages nothing links to, ${result.weak.total} pages with fewer than 3 body-copy links in. ${judge}`,
    shown.length
      ? `Links ${offset + 1} to ${offset + shown.length} of ${links.length}. Position is the target's average Google position over 90 days, blank without Search Console data:\n\nsource | anchor | target | position | sentence\n--- | --- | --- | --- | ---\n${shown
          .map(
            (link) =>
              `${cell(pathOf(link.source))} | ${cell(link.anchor)} | ${cell(pathOf(link.target))} | ${cell(link.targetPosition)} | ${cell(link.sentence ?? 'no sentence: needs new text')}`,
          )
          .join('\n')}`
      : 'No links passed the rules.',
    offset + shown.length < links.length
      ? `More: seo_internal_links with site "${result.property}"${input.url ? `, url "${input.url}"` : ''}, offset ${offset + shown.length}.`
      : '',
    'Before you edit anything, show the person these links as a table of source, anchor, target and position, and add only the ones they approve. Each anchor is a real phrase from the named sentence in the page body: link those words, and write no new text. A page takes at most 3 new links at a time.',
    result.warnings.length ? `Warnings: ${result.warnings.join(' ')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export const internalLinksTool: Tool = defineTool({
  name: 'seo_internal_links',
  title: 'Internal links',
  // Spends plan usage on Jev, so it is not read-only.
  writes: true,
  description: `Internal links to add across a site in the person's Search Console, each placed in a real sentence from a page's body copy with a real phrase from it as the anchor, plus pages nothing links to. It crawls the site on SEO Skill's servers (no JavaScript), uses Search Console for shared queries and each target's position, and Jev judges each link. The first call starts a run and returns at once; call again with the same site for the result, which is kept for a day and costs nothing to read. url narrows the result to links pointing at one page. Needs a plan: Jev on SEO Skill's key is charged to the plan's usage after the run, at most about $${(PAID_PAGES.default * JEV_CEILING_PER_PAGE_USD * MARKUP).toFixed(2)} for ${PAID_PAGES.default} pages and usually much less; with the person's own TypeSafe key saved on the account it uses that and charges nothing. max_pages ${PAID_PAGES.min} to ${PAID_PAGES.max}, default ${PAID_PAGES.default}; without max_pages, a site with more pages than that starts nothing and returns its size and what a full run costs, for the person to choose. ${PAID_RUNS_PER_DAY} runs a day per site.`,
  input: z.object({
    site: z
      .string()
      .min(1)
      .max(300)
      .describe('The Search Console property or its domain.'),
    url: z
      .string()
      .url()
      .optional()
      .describe('Only the links that point at this page.'),
    max_pages: z
      .number()
      .int()
      .min(PAID_PAGES.min)
      .max(PAID_PAGES.max)
      .optional()
      .describe(`Pages to crawl, default ${PAID_PAGES.default}.`),
    refresh: z
      .boolean()
      .optional()
      .describe("Start a new run even when today's result is kept."),
    offset: z.number().int().min(0).optional(),
  }),
  async run(context, input) {
    const { env, userId } = context
    const property = await context.directory.resolve(input.site)
    const object = env.INTERNAL_LINKS.get(
      env.INTERNAL_LINKS.idFromName(JSON.stringify([userId, property])),
    )
    const before = await object.status()
    if (before.run && RUNNING.has(before.run.status)) {
      return runningText(property, before.run)
    }
    if (before.result && !input.refresh) return linksText(before.result, input)
    // A run that failed is reported, not replaced by a new paid run unasked.
    if (before.run?.status === 'failed' && !input.refresh) {
      const why = before.run.error?.replace(/[.\s]*$/, '')
      return `The last internal links run for ${property} stopped on an error${why ? `: ${why}` : ''}. It wasn't charged. Tell the person, and call seo_internal_links again with refresh true if they want a new run.`
    }
    const own = Boolean(context.headers.get('x-typesafe-key'))
    // A site bigger than the default run is not started at the default
    // size unasked: the agent tells the person what a full run costs and
    // calls again with the max_pages they chose.
    if (input.max_pages === undefined) {
      const size = await siteSize(context, property)
      if (size !== null && size > PAID_PAGES.default) {
        const full = Math.min(size, PAID_PAGES.max)
        const cost = (pages: number) =>
          own
            ? 'no plan usage (it runs on their own TypeSafe key)'
            : `at most about $${(pages * JEV_CEILING_PER_PAGE_USD * MARKUP).toFixed(2)} of usage, usually much less`
        return `Nothing started yet. ${property} has about ${size.toLocaleString('en-US')}${size > PAID_PAGES.max ? '+' : ''} pages, and a run reads ${PAID_PAGES.default} by default, which would leave most of the site unchecked. Ask the person which they want, then call seo_internal_links again with max_pages:\n- ${full.toLocaleString('en-US')} pages${size > PAID_PAGES.max ? ', the most a run reads' : ', the whole site'}: ${cost(full)}.\n- ${PAID_PAGES.default} pages: ${cost(PAID_PAGES.default)}.`
      }
    }
    const asked = input.max_pages ?? PAID_PAGES.default
    let maxPages = asked
    let holdId: string | null = null
    let billing: Billing = 'free'
    if (includedOn(env)) {
      await settle(context)
      const usage = await usageOf(env, userId, false)
      if (!usage.plan) {
        throw new ToolError(
          'USAGE_LIMIT',
          `Internal links on SEO Skill need a plan. ${usageNextSteps(usage, false)}`,
        )
      }
      billing = own ? 'own' : 'usage'
      if (!own) {
        const left = (await spendable(env, userId)) / 1_000_000 / MARKUP
        maxPages = Math.min(asked, Math.floor(left / JEV_CEILING_PER_PAGE_USD))
        if (maxPages < PAID_PAGES.min) {
          throw new ToolError(
            'USAGE_LIMIT',
            `Not enough usage left for an internal links run. ${usageNextSteps(usage, false)}`,
          )
        }
        holdId = await reserve(env, userId, maxPages * JEV_CEILING_PER_PAGE_USD)
        if (!holdId) {
          throw new ToolError(
            'USAGE_LIMIT',
            `Not enough usage left for an internal links run. ${usageNextSteps(usage, false)}`,
          )
        }
      }
    }
    await env.DB.prepare(
      `INSERT INTO internal_links_sites (user_id, property, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id, property) DO UPDATE SET updated_at = excluded.updated_at`,
    )
      .bind(userId, property, Date.now())
      .run()
    const outcome = await object
      .start({
        userId,
        property,
        plan: 'paid',
        maxPages,
        runsPerDay: PAID_RUNS_PER_DAY,
        billing,
        holdId,
      })
      .catch(async (error: unknown) => {
        if (holdId) await release(env, holdId)
        throw error
      })
    if (outcome !== 'started' && holdId) await release(env, holdId)
    if (outcome === 'limit') {
      throw new ToolError(
        'RATE_LIMITED',
        `${property} has had today's ${PAID_RUNS_PER_DAY} internal links runs. More from midnight UTC${before.result ? '; the last result is still kept, so call again without refresh to read it' : ''}.`,
      )
    }
    const state = await object.status()
    if (outcome === 'running' && state.run) {
      return runningText(property, state.run)
    }
    const pays =
      billing === 'usage'
        ? `Jev runs on SEO Skill's key and the run's real cost goes to the plan's usage when it ends: at most about $${(maxPages * JEV_CEILING_PER_PAGE_USD * MARKUP).toFixed(2)}, usually much less.`
        : billing === 'own'
          ? "Jev runs on the person's own TypeSafe key, so it uses no plan usage."
          : ''
    return `Started an internal links run for ${property}, up to ${maxPages} pages${maxPages < asked ? ` (${asked} asked; the usage left covers ${maxPages})` : ''}. ${pays} Call seo_internal_links with the same site in a minute or two for the result; reading it costs nothing.`
  },
})

const RUNNING = new Set(['crawling', 'checking', 'analysing'])
