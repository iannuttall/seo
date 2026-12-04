import { latestFinalGscDate, readJson, shiftIsoDate } from '@seo/core/hosted'
import { propertyChoices } from './audit/choices.ts'
import { stripe } from './billing.ts'
import { reportProblem } from './feedback.ts'
import { freshAccess } from './google.ts'
import { escapeHtml } from './oauth.ts'
import { page } from './page.ts'
import { sendTelegram } from './signup-report.ts'
import { accountsOf } from './store.ts'

// The one-off paid audit (seoskill.dev/audit), ported from ian.is/audit.
//
// 1. Order: a signed-in person (Google sign-in, which already reads Search
//    Console, with no plan needed) picks a property and writes a brief at
//    /account/audit/order, then pays through Stripe Checkout on SEO Skill's
//    account. The price is set in the session, as top-ups are, so there is
//    no Stripe product to make.
// 2. Paid: Stripe's signed webhook marks the order paid and hands it to
//    Ian's support intake as a contact form, the same queue ian.is used.
//    The hourly cron retries a failed handoff, then tells Ian on Telegram.
// 3. Research: at payment the property's site object (audit/site-audit.ts,
//    the weekly audit's crawler) saves a copy of its Search Console data and
//    crawls the site once, the way the weekly audit does. The drafting agent
//    reads both from /account/audit/data with AUDIT_ADMIN_TOKEN. The copy is
//    deleted DATA_DAYS after payment, or with the account.

export const AUDIT_PRICE_USD = 500
const PURPOSE = 'audit'
export const MAX_BRIEF = 4_500
const MAX_HANDOFF_ATTEMPTS = 10
const SENDS_PER_TICK = 10
const ORDER_PATH = '/account/audit/order'
const DATA_DAYS = 90

// The site object that holds an order's research: the same one the weekly
// audit uses for this person and property (audit/schedule.ts).
const siteObject = (env: Env, userId: string, property: string) =>
  env.SITE_AUDIT.get(
    env.SITE_AUDIT.idFromName(JSON.stringify([userId, property])),
  )

export type AuditOrder = {
  id: string
  userId: string
  property: string
  brief: string
  status: 'checkout' | 'paid' | 'sent'
  email: string | null
  name: string | null
  createdAt: number
  paidAt: number | null
  sentAt: number | null
}

type Row = {
  id: string
  user_id: string
  property: string
  brief: string
  status: AuditOrder['status']
  email: string | null
  name: string | null
  created_at: number
  paid_at: number | null
  // Cents.
  amount: number | null
  sent_at: number | null
  handoff_attempts: number
}

const fromRow = (row: Row): AuditOrder => ({
  id: row.id,
  userId: row.user_id,
  property: row.property,
  brief: row.brief,
  status: row.status,
  email: row.email,
  name: row.name,
  createdAt: row.created_at,
  paidAt: row.paid_at,
  sentAt: row.sent_at,
})

// A Search Console property as a website: sc-domain:example.com is
// https://example.com; a URL-prefix property is its URL.
export const propertySite = (property: string) =>
  property.startsWith('sc-domain:')
    ? `https://${property.slice('sc-domain:'.length)}`
    : property.replace(/\/$/, '')

export const auditOn = (env: Env) =>
  Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET)

async function ordersOf(env: Env, userId: string): Promise<AuditOrder[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM audit_orders WHERE user_id = ? AND status != 'checkout'
     ORDER BY created_at DESC, id LIMIT 20`,
  )
    .bind(userId)
    .all<Row>()
  return results.map(fromRow)
}

// ---- The order page ----

const signedOutBody = (env: Env) => `
<h1>Order your SEO and AI search audit</h1>
<p>Sign in to SEO Skill with the Google account that can read your site's Search Console. Google asks for read-only access, and you don't need a paid plan.</p>
<form method="post" action="${new URL(env.PUBLIC_URL).pathname.replace(/\/$/, '')}/account/signin">
<input type="hidden" name="next" value="${ORDER_PATH}">
<button type="submit">Sign in with Google</button>
</form>
<p class="small">Next you'll pick your site, tell Ian about your business and pay $${AUDIT_PRICE_USD} once.</p>`

const STATUS: Record<Exclude<AuditOrder['status'], 'checkout'>, string> = {
  paid: 'Paid. The agent is starting on your data.',
  sent: 'With Ian. Your playbook arrives by email within 3 days.',
}

// The order page: sign in first, then the brief, then Checkout. Shows the
// person's paid orders above the form.
export async function orderPage(
  env: Env,
  userId: string | null,
  form: string,
  message = '',
  paid = false,
): Promise<Response> {
  if (!userId) return page('Order your audit', signedOutBody(env))
  const [found, orders] = await Promise.all([
    propertyChoices(env, userId, await accountsOf(env, userId)),
    ordersOf(env, userId),
  ])
  const notice = paid
    ? '<p class="notice saved">Thanks, your order is in. Stripe emails your receipt, and Ian emails your playbook within 3 days.</p>'
    : message
      ? `<p class="notice">${escapeHtml(message)}</p>`
      : ''
  const list = orders.length
    ? `<h2>Your audits</h2><ul>${orders
        .map(
          (order) =>
            `<li><span>${escapeHtml(propertySite(order.property))}</span><span class="small">${STATUS[order.status as 'paid' | 'sent']}</span></li>`,
        )
        .join('')}</ul>`
    : ''
  const choices = found.choices
  const options = choices
    .map(
      (choice) =>
        `<option value="${escapeHtml(choice.property)}">${escapeHtml(propertySite(choice.property))} (${escapeHtml(choice.property.startsWith('sc-domain:') ? 'domain' : 'URL prefix')})</option>`,
    )
    .join('')
  const formHtml = !auditOn(env)
    ? '<p class="notice">Orders are not open yet.</p>'
    : choices.length
      ? `<form method="post" action="${ORDER_PATH}">
<input type="hidden" name="form" value="${escapeHtml(form)}">
<label>Your site in Search Console<select name="property" required>${options}</select></label>
<label>Tell Ian about your business: what you sell, who buys it, the competitors you know of and what you want from search.<textarea name="brief" rows="8" maxlength="${MAX_BRIEF}" required></textarea></label>
<button type="submit">Pay $${AUDIT_PRICE_USD} with Stripe</button>
</form>
<p class="small">One payment, no subscription. No refunds once Ian has started on your audit.</p>`
      : `<p class="notice">None of your Google accounts can read a site in Search Console. <a href="/account">Add the Google account</a> that can, then come back here.</p>`
  return page(
    'Order your audit',
    `<h1>Order your SEO and AI search audit</h1>${notice}${list}${formHtml}`,
  )
}

// ---- Checkout and payment ----

// Saves the brief and opens Checkout for it. Returns the Checkout link, or
// a message to show on the order page.
export async function startOrder(
  env: Env,
  userId: string,
  data: FormData | null,
): Promise<{ url: string } | { error: string }> {
  if (!auditOn(env)) return { error: 'Orders are not open yet.' }
  const property = String(data?.get('property') ?? '')
  const brief = String(data?.get('brief') ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
  if (!brief) return { error: 'Tell Ian about your business.' }
  if (brief.length > MAX_BRIEF) {
    return {
      error: `That's over ${MAX_BRIEF.toLocaleString('en-GB')} characters. Trim it a little.`,
    }
  }
  const { choices } = await propertyChoices(
    env,
    userId,
    await accountsOf(env, userId),
  )
  if (!choices.some((choice) => choice.property === property)) {
    return { error: 'Choose a site from your Search Console.' }
  }
  const id = crypto.randomUUID()
  const home = `${env.PUBLIC_URL}${ORDER_PATH}`
  const session = await stripe<{ id: string; url: string | null }>(
    env,
    'POST',
    'checkout/sessions',
    {
      mode: 'payment',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(AUDIT_PRICE_USD * 100),
      'line_items[0][price_data][product_data][name]':
        'SEO and AI search audit',
      'line_items[0][quantity]': '1',
      client_reference_id: userId,
      'metadata[user_id]': userId,
      'metadata[purpose]': PURPOSE,
      'metadata[order]': id,
      'payment_intent_data[metadata][purpose]': PURPOSE,
      // A one-off payment makes no invoice unless asked: this is the receipt.
      'invoice_creation[enabled]': 'true',
      'invoice_creation[invoice_data][description]': 'SEO and AI search audit',
      success_url: `${home}?paid=1`,
      cancel_url: home,
    },
    `audit:${id}`,
  )
  if (!session.url) return { error: 'Stripe did not return a checkout link.' }
  await env.DB.prepare(
    `INSERT INTO audit_orders (id, user_id, property, brief, checkout, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, userId, property, brief, session.id, Date.now())
    .run()
  return { url: session.url }
}

export type AuditSession = {
  id: string
  mode?: string
  payment_status?: string
  amount_total?: number | null
  metadata?: { user_id?: string; purpose?: string; order?: string }
  customer_details?: { email?: string | null; name?: string | null } | null
}

export const isAuditSession = (session: AuditSession) =>
  session.mode === 'payment' && session.metadata?.purpose === PURPOSE

// checkout.session.completed for an audit: marks the order paid, once, and
// hands it to the intake. A failed handoff is left for the hourly cron.
export async function auditPaid(
  env: Env,
  session: AuditSession,
): Promise<void> {
  const order = session.metadata?.order
  const userId = session.metadata?.user_id
  if (
    !order ||
    !userId ||
    session.payment_status !== 'paid' ||
    session.amount_total !== AUDIT_PRICE_USD * 100
  ) {
    return
  }
  const marked = await env.DB.prepare(
    `UPDATE audit_orders SET status = 'paid', paid_at = ?, amount = ?, email = ?, name = ?
     WHERE id = ? AND user_id = ? AND checkout = ? AND status = 'checkout'`,
  )
    .bind(
      Date.now(),
      session.amount_total,
      session.customer_details?.email ?? null,
      session.customer_details?.name ?? null,
      order,
      userId,
      session.id,
    )
    .run()
  if (!marked.meta.changes) return
  await startResearch(env, order).catch((error) =>
    console.error(
      'audit research did not start, the cron will retry',
      String(error),
    ),
  )
  await handoff(env, order).catch((error) =>
    console.error('audit handoff failed, the cron will retry', String(error)),
  )
}

// Starts the order's crawl and Search Console copy. Safe to repeat.
async function startResearch(env: Env, id: string): Promise<void> {
  const order = await orderById(env, id)
  if (!order || order.status === 'checkout') return
  await siteObject(env, order.userId, order.property).startOrder(
    order.userId,
    order.property,
    order.id,
  )
  await env.DB.prepare(
    'UPDATE audit_orders SET started_at = ? WHERE id = ? AND started_at IS NULL',
  )
    .bind(Date.now(), id)
    .run()
}

// ---- The handoff to Ian's intake ----

async function orderById(env: Env, id: string): Promise<AuditOrder | null> {
  const row = await env.DB.prepare('SELECT * FROM audit_orders WHERE id = ?')
    .bind(id)
    .first<Row>()
  return row ? fromRow(row) : null
}

// The intake's contact form (support-intake plugin): its fixed fields, all
// strings, with the order id as the Idempotency-Key, so a retry is kept once.
export function intakePayload(env: Env, order: AuditOrder) {
  const site = propertySite(order.property)
  return {
    type: 'contact_form',
    id: order.id,
    site: 'seoskill-audit',
    topic: 'SEO and AI search audit',
    name: (order.name || order.email?.split('@')[0] || 'Buyer').slice(0, 200),
    email: order.email ?? '',
    organisation: site.slice(0, 200),
    message: `Website: ${site}\n\n${order.brief}`.slice(0, 5000),
    path: '/audit',
    submitted_at: new Date(order.paidAt ?? order.createdAt).toISOString(),
    context: {
      order: order.id,
      data: `Search Console: ${order.property}`.slice(0, 200),
      files:
        `curl -H "Authorization: Bearer $AUDIT_ADMIN_TOKEN" '${env.PUBLIC_URL}/account/audit/data?order=${order.id}'`.slice(
          0,
          200,
        ),
    },
  }
}

async function handoff(env: Env, id: string): Promise<void> {
  if (!env.AUDIT_INTAKE_URL) throw new Error('AUDIT_INTAKE_URL is not set')
  const order = await orderById(env, id)
  if (order?.status !== 'paid') return
  const payload = intakePayload(env, order)
  const response = await fetch(env.AUDIT_INTAKE_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': payload.id,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  })
  await response.body?.cancel()
  if (!response.ok) throw new Error(`intake answered ${response.status}`)
  await env.DB.prepare(
    `UPDATE audit_orders SET status = 'sent', sent_at = ?, handoff_error = NULL
     WHERE id = ? AND status = 'paid'`,
  )
    .bind(Date.now(), id)
    .run()
}

// The hourly cron: retries each paid order whose handoff failed, up to
// MAX_HANDOFF_ATTEMPTS, then tells Ian on Telegram.
export async function sendAuditOrders(env: Env): Promise<void> {
  const unstarted = await env.DB.prepare(
    `SELECT id FROM audit_orders WHERE status != 'checkout' AND started_at IS NULL
     ORDER BY paid_at, id LIMIT ?`,
  )
    .bind(SENDS_PER_TICK)
    .all<{ id: string }>()
  for (const row of unstarted.results) {
    await startResearch(env, row.id).catch((error) =>
      reportProblem(env, { kind: 'audit order research', error }),
    )
  }
  // The research copy is kept DATA_DAYS after payment.
  const old = await env.DB.prepare(
    `SELECT * FROM audit_orders WHERE paid_at < ? AND data_deleted_at IS NULL
     ORDER BY paid_at, id LIMIT ?`,
  )
    .bind(Date.now() - DATA_DAYS * 86_400_000, SENDS_PER_TICK)
    .all<Row>()
  for (const row of old.results) await forgetOrderData(env, fromRow(row))
  if (!env.AUDIT_INTAKE_URL) return
  const { results } = await env.DB.prepare(
    `SELECT * FROM audit_orders WHERE status = 'paid' AND handoff_attempts < ?
     ORDER BY paid_at, id LIMIT ?`,
  )
    .bind(MAX_HANDOFF_ATTEMPTS, SENDS_PER_TICK)
    .all<Row>()
  for (const row of results) {
    try {
      await handoff(env, row.id)
    } catch (error) {
      const attempts = row.handoff_attempts + 1
      await env.DB.prepare(
        'UPDATE audit_orders SET handoff_attempts = ?, handoff_error = ? WHERE id = ?',
      )
        .bind(attempts, String(error).slice(0, 300), row.id)
        .run()
      if (attempts >= MAX_HANDOFF_ATTEMPTS) {
        // A paid order nobody will see: sent every time.
        await reportProblem(env, {
          kind: 'audit order handoff',
          error,
          userId: row.user_id,
          charged: (row.amount ?? 0) * 10_000,
          always: true,
        })
        await sendTelegram(
          env,
          async () =>
            `Audit order ${row.id} could not reach the intake after ${attempts} tries: ${String(error).slice(0, 300)}`,
        ).catch(() => null)
      }
    }
  }
}

async function forgetOrderData(env: Env, order: AuditOrder): Promise<void> {
  await siteObject(env, order.userId, order.property).forgetOrder(order.id)
  await env.DB.prepare(
    'UPDATE audit_orders SET data_deleted_at = ? WHERE id = ?',
  )
    .bind(Date.now(), order.id)
    .run()
}

// Deletes every order's research, for a deleted account. The order rows go
// with the account (store.ts deleteUser).
export async function forgetAuditOrders(
  env: Env,
  userId: string,
): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM audit_orders WHERE user_id = ? AND status != 'checkout'
       AND data_deleted_at IS NULL`,
  )
    .bind(userId)
    .all<Row>()
  for (const row of results) await forgetOrderData(env, fromRow(row))
}

// ---- The buyer's data, for the drafting agent ----

const GSC = 'https://www.googleapis.com/webmasters/v3'
// Rows per breakdown: one Search Console page each, so memory stays bounded.
const ROWS = 25_000
const MAX_BYTES = 20_000_000

// The property's data for the audit: daily totals for 16 months, and the
// last 3 months by query, by page, and by query and page (web search).
// Rows are [...keys, clicks, impressions, position].
async function snapshot(token: string, property: string, now: Date) {
  const end = latestFinalGscDate(now)
  const recent = shiftIsoDate(end, -90)
  const year = shiftIsoDate(end, -486)
  const rows = async (dimensions: string[], startDate: string) => {
    const response = await fetch(
      `${GSC}/sites/${encodeURIComponent(property)}/searchAnalytics/query`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          startDate,
          endDate: end,
          dimensions,
          type: 'web',
          rowLimit: ROWS,
          dataState: 'final',
        }),
        signal: AbortSignal.timeout(60_000),
      },
    )
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Search Console answered ${response.status}`)
    }
    const json = await readJson<{
      rows?: {
        keys: string[]
        clicks: number
        impressions: number
        position: number
      }[]
    }>(response, 'Search Console', { maxBytes: MAX_BYTES })
    const list = (json.rows ?? []).map((row) => [
      ...row.keys,
      row.clicks,
      row.impressions,
      Math.round(row.position * 10) / 10,
    ])
    return { from: startDate, to: end, capped: list.length >= ROWS, rows: list }
  }
  return {
    columns: '[...keys, clicks, impressions, position]',
    datasets: {
      daily: await rows(['date'], year),
      queries: await rows(['query'], recent),
      pages: await rows(['page'], recent),
      queryPages: await rows(['query', 'page'], recent),
    },
  }
}

// The copy the site object saves for an order, read with the buyer's own
// Google account that can read the property. Throws when none can.
export async function searchConsoleCopy(
  env: Env,
  userId: string,
  property: string,
) {
  const accounts = (await accountsOf(env, userId)).filter(
    (account) => account.provider === 'google',
  )
  const { choices } = await propertyChoices(env, userId, accounts)
  const owner = choices.find((choice) => choice.property === property)
  const account = accounts.find((item) => item.label === owner?.email)
  if (!account) {
    throw new Error(
      'None of the buyer’s linked Google accounts can read this property. Ask them to sign in to SEO Skill again.',
    )
  }
  const { token } = await freshAccess(env, account)
  return snapshot(token, property, new Date())
}

const sameToken = async (a: string, b: string) => {
  const enc = new TextEncoder()
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  return crypto.subtle.timingSafeEqual(x, y)
}

// GET /account/audit/data?order=<id>, for the drafting agent only: the
// order, and the property's Search Console data read with the buyer's own
// Google grant. Off without AUDIT_ADMIN_TOKEN.
export async function auditData(request: Request, env: Env): Promise<Response> {
  const secret = env.AUDIT_ADMIN_TOKEN ?? ''
  const given = (request.headers.get('authorization') ?? '').replace(
    /^Bearer\s+/i,
    '',
  )
  if (secret.length < 32 || !(await sameToken(given, secret))) {
    return new Response('Not found', { status: 404 })
  }
  const order = await orderById(
    env,
    new URL(request.url).searchParams.get('order') ?? '',
  )
  if (!order || order.status === 'checkout') {
    return Response.json(
      { error: 'No paid order with that id.' },
      { status: 404 },
    )
  }
  // Asking an object that never started would create an empty one.
  const state = await env.DB.prepare(
    'SELECT started_at, data_deleted_at FROM audit_orders WHERE id = ?',
  )
    .bind(order.id)
    .first<{ started_at: number | null; data_deleted_at: number | null }>()
  const research =
    state?.started_at && !state.data_deleted_at
      ? await siteObject(env, order.userId, order.property).orderExport(
          order.id,
        )
      : null
  return Response.json(
    {
      order: { ...order, site: propertySite(order.property) },
      ...(research ?? {
        searchConsole: null,
        searchConsoleProblem: state?.data_deleted_at
          ? 'This order’s research was deleted.'
          : 'The research has not started yet. The hourly cron starts it.',
        crawl: null,
      }),
    },
    { headers: { 'cache-control': 'no-store' } },
  )
}
