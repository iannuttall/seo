import { usageNextSteps } from '@seo/core/commands'
import { z } from 'zod'
import { propertyChoices } from './audit/choices.ts'
import { inWeeklyAudit } from './audit/schedule.ts'
import { includedOn, settle } from './included.ts'
import type { LinksResult } from './internal-links/result.ts'
import type { Billing, Plan, RunState } from './internal-links/run.ts'
import { MARKUP, release, reserve, spendable, usageOf } from './meter.ts'
import { accountsOf } from './store.ts'
import { defineTool, type Tool, ToolError } from './tools/registry.ts'

// The internal linking tool page on seoskill.dev, run in the cloud for a
// signed-in account (src/internal-links/run.ts does the work):
//   GET  /account/tools/internal-links?property=...  the latest run and result
//   POST /account/tools/internal-links  {"property": "..."}  starts a run
// Only on a Search Console property one of the person's linked Google
// accounts can read, so nobody can point it at someone else's site.

// The defaults, in one place. A site in the account's weekly site audit
// gets the audit plan; any other property the person can read gets free.
export const INTERNAL_LINKS_LIMITS: Record<
  Exclude<Plan, 'paid'>,
  { pages: number; runsPerDay: number }
> = {
  // Runs a day per account, on SEO Skill's TypeSafe key.
  free: { pages: 100, runsPerDay: 3 },
  // Runs a day per site.
  audit: { pages: 5000, runsPerDay: 3 },
}

const PATH = '/account/tools/internal-links'
const MAX_BODY_BYTES = 2048
const FREE_RUNS = 'internal_links_free_runs'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

// The session cookie goes with any request to /account, so a start must
// come from the site's own pages.
function sameOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get('origin')
  if (origin) return origin === new URL(env.PUBLIC_URL).origin
  return request.headers.get('sec-fetch-site') === 'same-origin'
}

async function propertyOf(request: Request): Promise<string> {
  if (request.method === 'GET') {
    return new URL(request.url).searchParams.get('property') ?? ''
  }
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return ''
  }
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return ''
  try {
    const body = JSON.parse(text) as { property?: unknown }
    return typeof body.property === 'string' ? body.property : ''
  } catch {
    return ''
  }
}

// Drops the person's saved results, for Delete everything and for removing
// a Google account. Reads the property list before the accounts go.
export async function forgetInternalLinks(
  env: Env,
  userId: string,
): Promise<void> {
  const found = await propertyChoices(
    env,
    userId,
    await accountsOf(env, userId),
  )
  await Promise.all(
    found.choices.map(({ property }) =>
      env.INTERNAL_LINKS.get(
        env.INTERNAL_LINKS.idFromName(JSON.stringify([userId, property])),
      ).destroy(),
    ),
  )
}

const today = () => new Date().toISOString().slice(0, 10)

async function freeRunsToday(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare(
    'SELECT amount FROM usage WHERE user_id = ? AND day = ? AND kind = ?',
  )
    .bind(userId, today(), FREE_RUNS)
    .first<{ amount: number }>()
  return row?.amount ?? 0
}

// Counts one free run unless the account has used today's; false when it
// has. One statement, so two starts at once cannot both get the last run.
async function takeFreeRun(env: Env, userId: string): Promise<boolean> {
  const result = await env.DB.prepare(
    `INSERT INTO usage (user_id, day, kind, amount) VALUES (?, ?, ?, 1)
     ON CONFLICT (user_id, day, kind) DO UPDATE SET amount = amount + 1
     WHERE amount < ?`,
  )
    .bind(userId, today(), FREE_RUNS, INTERNAL_LINKS_LIMITS.free.runsPerDay)
    .run()
  return result.meta.changes > 0
}

async function giveBackFreeRun(env: Env, userId: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE usage SET amount = amount - 1
     WHERE user_id = ? AND day = ? AND kind = ? AND amount > 0`,
  )
    .bind(userId, today(), FREE_RUNS)
    .run()
}

export async function internalLinksRoute(
  request: Request,
  env: Env,
  path: string,
  userId: string | null,
): Promise<Response> {
  if (path !== PATH) return json({ error: 'not_found' }, 404)
  if (request.method !== 'GET' && request.method !== 'POST') {
    return json({ error: 'not_found' }, 404)
  }
  if (request.method === 'POST' && !sameOrigin(request, env)) {
    return json({ error: 'Start a run from the tool page.' }, 403)
  }
  if (!userId) return json({ error: 'not_signed_in' }, 401)
  const property = await propertyOf(request)
  if (!property || property.length > 300) {
    return json({ error: 'Pick a Search Console property.' }, 400)
  }
  const found = await propertyChoices(
    env,
    userId,
    await accountsOf(env, userId),
  )
  if (!found.choices.some((choice) => choice.property === property)) {
    return json(
      {
        error:
          'None of your linked Google accounts can read that Search Console property.',
      },
      403,
    )
  }
  const plan: Exclude<Plan, 'paid'> = (await inWeeklyAudit(
    env,
    userId,
    property,
  ))
    ? 'audit'
    : 'free'
  const limits = INTERNAL_LINKS_LIMITS[plan]
  const object = env.INTERNAL_LINKS.get(
    env.INTERNAL_LINKS.idFromName(JSON.stringify([userId, property])),
  )

  let status = 200
  if (request.method === 'POST') {
    const before = await object.status()
    const running =
      before.run?.status === 'crawling' ||
      before.run?.status === 'checking' ||
      before.run?.status === 'analysing'
    if (!running) {
      if (plan === 'free' && !(await takeFreeRun(env, userId))) {
        return json(
          {
            error: `You have used today's ${limits.runsPerDay} free runs. More from midnight UTC.`,
          },
          429,
        )
      }
      const outcome = await object
        .start({
          userId,
          property,
          plan,
          maxPages: limits.pages,
          runsPerDay: limits.runsPerDay,
        })
        .catch(async (error: unknown) => {
          if (plan === 'free') await giveBackFreeRun(env, userId)
          throw error
        })
      if (outcome !== 'started' && plan === 'free') {
        await giveBackFreeRun(env, userId)
      }
      if (outcome === 'limit') {
        return json(
          {
            error: `This site has had today's ${limits.runsPerDay} runs. More from midnight UTC.`,
          },
          429,
        )
      }
      status = 202
    }
  }
  const state = await object.status()
  const used =
    plan === 'free' ? await freeRunsToday(env, userId) : state.runsToday.audit
  return json(
    {
      property,
      plan,
      pages: limits.pages,
      runsPerDay: limits.runsPerDay,
      runsLeft: Math.max(0, limits.runsPerDay - used),
      run: state.run,
      result: state.result,
    },
    status,
  )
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
  description: `Internal links to add across a site in the person's Search Console, each placed in a real sentence from a page's body copy with a real phrase from it as the anchor, plus pages nothing links to. It crawls the site on SEO Skill's servers (no JavaScript), uses Search Console for shared queries and each target's position, and Jev judges each link. The first call starts a run and returns at once; call again with the same site for the result, which is kept for a day and costs nothing to read. url narrows the result to links pointing at one page. Needs a plan: Jev on SEO Skill's key is charged to the plan's usage after the run, at most about $${(PAID_PAGES.default * JEV_CEILING_PER_PAGE_USD * MARKUP).toFixed(2)} for ${PAID_PAGES.default} pages and usually much less; with the person's own TypeSafe key saved on the account it uses that and charges nothing. max_pages ${PAID_PAGES.min} to ${PAID_PAGES.max}, default ${PAID_PAGES.default}. ${PAID_RUNS_PER_DAY} runs a day per site.`,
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
    const own = Boolean(context.headers.get('x-typesafe-key'))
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
          `Internal links on SEO Skill need a plan. ${usageNextSteps(usage)}`,
        )
      }
      billing = own ? 'own' : 'usage'
      if (!own) {
        const left = (await spendable(env, userId)) / 1_000_000 / MARKUP
        maxPages = Math.min(asked, Math.floor(left / JEV_CEILING_PER_PAGE_USD))
        if (maxPages < PAID_PAGES.min) {
          throw new ToolError(
            'USAGE_LIMIT',
            `Not enough usage left for an internal links run. ${usageNextSteps(usage)}`,
          )
        }
        holdId = await reserve(env, userId, maxPages * JEV_CEILING_PER_PAGE_USD)
        if (!holdId) {
          throw new ToolError(
            'USAGE_LIMIT',
            `Not enough usage left for an internal links run. ${usageNextSteps(usage)}`,
          )
        }
      }
    }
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
