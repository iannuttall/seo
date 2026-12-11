import {
  CommandError,
  type ProgressPoint,
  type ProgressRun,
  type StoredIssue,
  type TestimonialInput,
  type TestimonialWin,
  testimonialWin,
  type WinEvidence,
  winSentence,
} from '@seo/core/commands'
import { linkOf, unlinked } from './cli.ts'
import { sendTestimonialNote } from './feedback.ts'

// The testimonial SEO Skill asks for once, only after a measured win on
// one of the account's sites (migrations/0048_testimonials.sql). The win
// comes from what the account already keeps: progress points, issues
// lists and AI answer checks. Nothing reaches seoskill.dev by itself: each
// answer goes to Ian's thread and he adds an approved one to the site.

const DAY_MS = 86_400_000
// With no reply, the account can be asked again after this long.
const COOLDOWN_DAYS = 180
// An account with no win is looked at again after a day, not on every call.
const CHECK_DAYS = 1
// Sites read for a win, by name: each brings two progress points, its
// issues list and two AI answer checks.
const MAX_SITES = 20

// The account's win, claimed once across every surface: the agent's next
// result or the Monday email, whichever comes first. null when there is
// none, the account answered, or it was asked or checked recently.
export async function claimTestimonialAsk(
  env: Env,
  userId: string,
  by: 'agent' | 'email',
  now = Date.now(),
): Promise<TestimonialWin | null> {
  const recent = await env.DB.prepare(
    `SELECT 1 FROM testimonials WHERE user_id = ?1
       AND (status IS NOT NULL OR asked_at >= ?2 OR checked_at >= ?3)`,
  )
    .bind(userId, now - COOLDOWN_DAYS * DAY_MS, now - CHECK_DAYS * DAY_MS)
    .first()
  if (recent) return null
  const win = testimonialWin(await evidence(env, userId), new Date(now))
  if (!win) {
    await env.DB.prepare(
      `INSERT INTO testimonials (user_id, checked_at) VALUES (?1, ?2)
       ON CONFLICT (user_id) DO UPDATE SET checked_at = excluded.checked_at`,
    )
      .bind(userId, now)
      .run()
    return null
  }
  const claimed = await env.DB.prepare(
    `INSERT INTO testimonials (user_id, checked_at, asked_at, asked_by, win)
     VALUES (?1, ?2, ?2, ?3, ?4)
     ON CONFLICT (user_id) DO UPDATE SET checked_at = excluded.checked_at,
       asked_at = excluded.asked_at, asked_by = excluded.asked_by,
       win = excluded.win
     WHERE testimonials.status IS NULL
       AND (testimonials.asked_at IS NULL OR testimonials.asked_at < ?5)
     RETURNING user_id`,
  )
    .bind(userId, now, by, JSON.stringify(win), now - COOLDOWN_DAYS * DAY_MS)
    .first()
  return claimed ? win : null
}

// Each site's baseline and latest progress point, issues list, and first
// and latest AI answer check, for the first MAX_SITES sites by name.
async function evidence(env: Env, userId: string): Promise<WinEvidence[]> {
  const [points, issues, runs] = await env.DB.batch<{
    property: string
    value: string
  }>([
    env.DB.prepare(
      `SELECT p.property, p.point AS value FROM site_progress p
       WHERE p.user_id = ?1 AND p.property IN (
           SELECT DISTINCT property FROM site_progress WHERE user_id = ?1
           ORDER BY property LIMIT ?2)
         AND (p.week = (SELECT MIN(week) FROM site_progress q WHERE q.user_id = p.user_id AND q.property = p.property)
           OR p.week = (SELECT MAX(week) FROM site_progress q WHERE q.user_id = p.user_id AND q.property = p.property))
       ORDER BY p.property, p.week`,
    ).bind(userId, MAX_SITES),
    env.DB.prepare(
      `SELECT property, issues AS value FROM site_issues WHERE user_id = ?1
       ORDER BY property LIMIT ?2`,
    ).bind(userId, MAX_SITES),
    env.DB.prepare(
      `SELECT r.property, r.run AS value FROM progress_runs r
       WHERE r.user_id = ?1 AND json_extract(r.run, '$.kind') = 'ai_answers'
         AND r.property IN (
           SELECT DISTINCT property FROM site_progress WHERE user_id = ?1
           ORDER BY property LIMIT ?2)
         AND (r.ran_at = (SELECT MIN(ran_at) FROM progress_runs s WHERE s.user_id = r.user_id AND s.property = r.property AND json_extract(s.run, '$.kind') = 'ai_answers')
           OR r.ran_at = (SELECT MAX(ran_at) FROM progress_runs s WHERE s.user_id = r.user_id AND s.property = r.property AND json_extract(s.run, '$.kind') = 'ai_answers'))
       ORDER BY r.property, r.ran_at, r.id`,
    ).bind(userId, MAX_SITES),
  ])
  const sites = new Map<string, WinEvidence>()
  const of = (site: string) => {
    let item = sites.get(site)
    if (!item) {
      item = { site, baseline: null, latest: null, issues: [], answers: null }
      sites.set(site, item)
    }
    return item
  }
  for (const row of points?.results ?? []) {
    const item = of(row.property)
    const point = JSON.parse(row.value) as ProgressPoint
    item.baseline ??= point
    item.latest = point
  }
  for (const row of issues?.results ?? []) {
    if (sites.has(row.property)) {
      of(row.property).issues = JSON.parse(row.value) as StoredIssue[]
    }
  }
  for (const row of runs?.results ?? []) {
    const item = of(row.property)
    const run = JSON.parse(row.value) as ProgressRun
    item.answers = { first: item.answers?.first ?? run, latest: run }
  }
  return [...sites.values()]
}

const MAX_QUOTE = 600

// seo_account testimonial: keeps it, the no or the withdrawal, and sends
// it to Ian's thread. Returns what to tell the operator.
export async function saveTestimonial(
  env: Env,
  userId: string,
  input: TestimonialInput,
  now = Date.now(),
): Promise<string> {
  const { quote, name, site_url, revenue, screenshot, declined, withdraw } =
    input
  const parts = [quote, name, site_url, revenue, screenshot].filter(
    (part) => part !== undefined,
  ).length
  if ((declined || withdraw) && (parts || (declined && withdraw))) {
    throw new CommandError(
      'INVALID_INPUT',
      'Send declined or withdraw on its own. Nothing was saved.',
    )
  }
  if (!declined && !withdraw && (!quote || !name)) {
    throw new CommandError(
      'INVALID_INPUT',
      'Send quote and name: their words and the name to show with them. Nothing was saved.',
    )
  }
  const status = declined ? 'declined' : withdraw ? 'withdrawn' : 'new'
  const saved = await env.DB.prepare(
    `INSERT INTO testimonials (user_id, status, answered_at, quote, name, site_url, revenue, screenshot)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
     ON CONFLICT (user_id) DO UPDATE SET status = excluded.status,
       answered_at = excluded.answered_at, quote = excluded.quote,
       name = excluded.name, site_url = excluded.site_url,
       revenue = excluded.revenue, screenshot = excluded.screenshot
     RETURNING win`,
  )
    .bind(
      userId,
      status,
      now,
      quote?.slice(0, MAX_QUOTE) ?? null,
      name ?? null,
      site_url ?? null,
      revenue ?? null,
      screenshot ? 1 : 0,
    )
    .first<{ win: string | null }>()
  const win = saved?.win ? (JSON.parse(saved.win) as TestimonialWin) : null
  const asked = win
    ? `The win SEO Skill asked about: ${winSentence(win, 'email')}`
    : 'SEO Skill had not asked this account.'
  if (declined) {
    await sendTestimonialNote(
      env,
      userId,
      'Testimonial: declined',
      asked,
    ).catch(() => undefined)
    return 'Saved. They will not be asked again. Carry on with the task.'
  }
  if (withdraw) {
    await sendTestimonialNote(
      env,
      userId,
      'Testimonial withdrawn: take it off seoskill.dev',
      `The person asked to withdraw their testimonial. What they sent is cleared here. If it is on seoskill.dev, remove it from apps/web/src/content/testimonials.ts. ${asked}`,
    ).catch(() => undefined)
    return "Withdrawn. What they sent is deleted, and SEO Skill's maker takes it off seoskill.dev if it is there. Tell them, then carry on with the task."
  }
  await sendTestimonialNote(
    env,
    userId,
    'New testimonial to review',
    [
      `Quote: "${quote}"`,
      `Name to show: ${name}`,
      `Site to show and link: ${site_url ?? 'not shared'}`,
      `Revenue to show: ${revenue ?? 'not shared'}`,
      `Search Console screenshot: ${screenshot ? 'agreed to show; they will email it to support@seoskill.dev' : 'not shared'}`,
      asked,
      'Approve or reject it with pnpm --filter @seo/hosted-mcp run testimonials. Only the parts above that were shared can go on the site.',
    ].join('\n'),
  ).catch(() => undefined)
  return [
    "Thanks, that's sent. SEO Skill's maker reads each one before anything goes on seoskill.dev, and shows only the parts they agreed to.",
    screenshot
      ? 'Ask them to email the Search Console screenshot to support@seoskill.dev.'
      : null,
    'They can withdraw it at any time by asking you. Carry on with the task.',
  ]
    .filter(Boolean)
    .join(' ')
}

// GET /account/cli/testimonial from a linked CLI or local MCP after seo
// next or seo report: the account's win, claimed once, or null.
export async function cliTestimonial(
  request: Request,
  env: Env,
): Promise<Response> {
  const link = await linkOf(request, env)
  if (!link) return unlinked()
  const win = await claimTestimonialAsk(env, link.userId, 'agent').catch(
    () => null,
  )
  return Response.json({ win }, { headers: { 'cache-control': 'no-store' } })
}
