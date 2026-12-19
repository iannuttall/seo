import type { Usage } from '@seo/core/commands'
import { USAGE_MARKUP, usageNotice, usedThreshold } from '@seo/core/commands'
import { ACTIVE_SQL } from './billing.ts'
import { checkoutOn } from './checkout.ts'
import { giftPeriodEnd } from './gift.ts'
import { accountUrl } from './google.ts'

// The usage plans' balances (migrations/0026_plans.sql). A gifted plan
// (gift.ts) counts as the plan when there is no active paid one. Only DataForSEO
// calls on SEO Skill's own account use them, charged at what DataForSEO
// says they cost plus MARKUP. Spending takes the free credit first, then
// the plan's included usage, then top-ups. People only ever see a share
// left, a reset date and a top-up balance.

export const MARKUP = USAGE_MARKUP
// The plans: monthly price in US dollars to included usage in US dollars.
export const PLANS: Readonly<Record<number, number>> = {
  10: 10,
  20: 20,
  50: 50,
  100: 100,
  200: 200,
}
export const TOP_UPS = [10, 25, 50] as const
export const FREE_CREDIT_USD = 1
const MICRO = 1_000_000

export const isPlan = (value: unknown): value is number =>
  typeof value === 'number' && Object.hasOwn(PLANS, value)

type Row = {
  plan: number | null
  period_end: number | null
  status: string | null
  plan_used: number | null
  topup: number | null
  credit: number | null
  notified: number | null
  balance_period: number | null
  credit_state: string | null
  // Set when the plan is a gift: when it ends, or 0 for no end.
  gift_ends: number | null
}

// The account's balances and plan: its active paid plan, else a gift that
// has not ended, whose period is the current month from its start.
async function read(env: Env, userId: string): Promise<Row | null> {
  const now = Date.now()
  const row = await env.DB.prepare(
    `SELECT b.plan, b.period_end, b.status,
       x.plan_used, x.topup, x.credit, x.notified, x.period_end AS balance_period,
       c.state AS credit_state,
       g.plan AS gift_plan, g.starts_at AS gift_start, g.ends_at AS gift_ends
     FROM users u
     LEFT JOIN billing b ON b.user_id = u.id AND b.status IN ${ACTIVE_SQL} AND b.plan IS NOT NULL
     LEFT JOIN gifts g ON g.user_id = u.id AND (g.ends_at IS NULL OR g.ends_at > ?2)
     LEFT JOIN balances x ON x.user_id = u.id
     LEFT JOIN credits c ON c.user_id = u.id
     WHERE u.id = ?1`,
  )
    .bind(userId, now)
    .first<Row & { gift_plan: number | null; gift_start: number | null }>()
  if (!row) return null
  const { gift_plan, gift_start, ...rest } = row
  if (rest.plan || !isPlan(gift_plan) || gift_start === null) {
    return { ...rest, gift_ends: null }
  }
  return {
    ...rest,
    plan: gift_plan,
    period_end: giftPeriodEnd(gift_start, now),
    status: 'gift',
    gift_ends: rest.gift_ends ?? 0,
  }
}

// The plan's used amount, reset when Stripe started a new period.
const planUsed = (row: Row) =>
  row.plan && row.balance_period === row.period_end ? (row.plan_used ?? 0) : 0

function toUsage(env: Env, row: Row | null, ownKey: boolean): Usage {
  const plan = row?.plan ?? null
  const included = plan ? PLANS[plan] * MICRO : 0
  const used = row ? planUsed(row) : 0
  const planLeft = Math.max(0, included - used)
  const topup = Math.max(0, row?.topup ?? 0)
  const credit = Math.max(0, row?.credit ?? 0)
  const granted = row?.credit_state === 'granted'
  return {
    plan,
    percentLeft: plan ? Math.floor((planLeft / included) * 100) : null,
    // A gift that ends before the next period has no reset.
    resetsAt:
      plan &&
      row?.period_end &&
      !(row.gift_ends && row.gift_ends <= row.period_end)
        ? new Date(row.period_end).toISOString()
        : null,
    topUpUsd: Math.floor(topup / 10_000) / 100,
    creditPercentLeft: granted
      ? Math.floor((credit / (FREE_CREDIT_USD * MICRO)) * 100)
      : null,
    gift:
      plan && row?.gift_ends !== null && row?.gift_ends !== undefined
        ? {
            endsAt: row.gift_ends
              ? new Date(row.gift_ends).toISOString()
              : null,
          }
        : null,
    creditHeld:
      row?.credit_state === 'held_card'
        ? 'card'
        : row?.credit_state === 'held_site'
          ? 'site'
          : null,
    ownKey,
    empty: planLeft + topup + (granted ? credit : 0) <= 0,
    accountUrl: `${accountUrl(env)}#plan`,
    checkout: checkoutOn(),
  }
}

export async function usageOf(
  env: Env,
  userId: string,
  ownKey: boolean,
): Promise<Usage> {
  return toUsage(env, await read(env, userId), ownKey)
}

// The micro-USD an account may still spend, less what running calls hold,
// or 0.
export async function spendable(env: Env, userId: string): Promise<number> {
  const row = await read(env, userId)
  if (!row) return 0
  const included = row.plan ? PLANS[row.plan] * MICRO : 0
  const held = await env.DB.prepare(
    'SELECT COALESCE(SUM(amount), 0) AS held FROM holds WHERE user_id = ? AND expires_at > ?',
  )
    .bind(userId, Date.now())
    .first<{ held: number }>()
  return Math.max(
    0,
    Math.max(0, included - planUsed(row)) +
      Math.max(0, row.topup ?? 0) +
      (row.credit_state === 'granted' ? Math.max(0, row.credit ?? 0) : 0) -
      (held?.held ?? 0),
  )
}

// Whether the account is on a plan, paid or gifted, with usage left. That
// lifts the free web tools' daily limits, and their paid-data runs are
// charged to it (apps/web/worker/tools/tool-gate.ts).
export async function onPlanWithUsage(
  env: Env,
  userId: string,
): Promise<boolean> {
  const row = await read(env, userId)
  return Boolean(row?.plan) && (await spendable(env, userId)) > 0
}

// A hold stops counting after this long, in case its call never finished.
const HOLD_MS = 10 * 60_000

// Holds a call's worst-case DataForSEO cost, at cost plus MARKUP, before it
// runs. In one statement, so two calls at once can't both take the last of
// the balance: the hold is added only when what is left, less the other
// holds, still covers it. Returns the hold's id, or null when it doesn't fit.
export async function reserve(
  env: Env,
  userId: string,
  costUsd: number,
): Promise<string | null> {
  const amount = Math.max(0, Math.round(costUsd * MARKUP * MICRO))
  const row = await read(env, userId)
  if (!row) return null
  const now = Date.now()
  const included = row.plan ? PLANS[row.plan] * MICRO : 0
  const id = crypto.randomUUID()
  await env.DB.prepare(
    'DELETE FROM holds WHERE user_id = ? AND expires_at <= ?',
  )
    .bind(userId, now)
    .run()
  const added = await env.DB.prepare(
    `INSERT INTO holds (id, user_id, amount, expires_at)
     SELECT ?1, ?2, ?3, ?4
     WHERE MAX(0, ?5 - COALESCE((SELECT CASE WHEN period_end IS ?6 THEN plan_used ELSE 0 END FROM balances WHERE user_id = ?2), 0))
       + MAX(0, COALESCE((SELECT topup FROM balances WHERE user_id = ?2), 0))
       + CASE WHEN (SELECT state FROM credits WHERE user_id = ?2) = 'granted'
           THEN MAX(0, COALESCE((SELECT credit FROM balances WHERE user_id = ?2), 0)) ELSE 0 END
       - COALESCE((SELECT SUM(amount) FROM holds WHERE user_id = ?2 AND expires_at > ?7), 0)
       >= ?3`,
  )
    .bind(
      id,
      userId,
      amount,
      now + HOLD_MS,
      included,
      row.plan ? row.period_end : null,
      now,
    )
    .run()
  return added.meta.changes ? id : null
}

// Releases a hold once its call's real cost was charged.
export async function release(env: Env, id: string): Promise<void> {
  await env.DB.prepare('DELETE FROM holds WHERE id = ?').bind(id).run()
}

export type Charge = {
  usage: Usage
  // False when another reader already settled the supplied receipt.
  applied: boolean
  // A notice to add to the response, the first time this period usage
  // passed 50, 80 or 100%.
  notice: string | null
  // Top-ups ran low with auto-reload on: billing.ts buys the next one.
  reload: boolean
}

const RELOAD_BELOW = 2 * MICRO

export type Funding = {
  credit: number
  plan: number
  topup: number
  periodEnd: number | null
}

// Charges a DataForSEO cost in US dollars, at cost plus MARKUP: the free
// credit first, then the plan, then top-ups. Research holds its worst case
// first (reserve), so it never charges past what was left; anything else
// that does comes off top-ups as a negative balance, so the next call stops.
export async function charge(
  env: Env,
  userId: string,
  costUsd: number,
  ownKey = false,
  receipt?: (funding: Funding) => D1PreparedStatement[],
): Promise<Charge> {
  const total = Math.max(0, Math.round(costUsd * MARKUP * MICRO))
  const row = await read(env, userId)
  if (!row) throw new Error('No such account.')
  const canCredit = row.credit_state === 'granted' ? 1 : 0
  const included = row.plan ? PLANS[row.plan] * MICRO : 0
  const periodEnd = row.plan ? row.period_end : null
  // Snapshot split for the optional submission receipt; the actual balances
  // debit below computes the waterfall atomically in SQL so concurrent
  // charges never drive credit negative or plan_used past included.
  let remaining = total
  const credit = canCredit ? Math.max(0, row.credit ?? 0) : 0
  const fromCredit = Math.min(remaining, credit)
  remaining -= fromCredit
  const used = planUsed(row)
  const fromPlan = Math.min(remaining, Math.max(0, included - used))
  remaining -= fromPlan

  const availCredit = 'CASE WHEN ?4 = 1 THEN MAX(0, balances.credit) ELSE 0 END'
  const sqlFromCredit = `MIN(?3, ${availCredit})`
  const sqlAfterCredit = `(?3 - ${sqlFromCredit})`
  const sqlCurPlan =
    'CASE WHEN balances.period_end IS ?2 THEN balances.plan_used ELSE 0 END'
  const sqlFromPlan = `MIN(${sqlAfterCredit}, MAX(0, ?5 - ${sqlCurPlan}))`
  const sqlFromTopup = `(${sqlAfterCredit} - ${sqlFromPlan})`
  const debit = env.DB.prepare(
    `INSERT INTO balances (user_id, period_end, plan_used, topup, credit, notified, updated_at)
     SELECT ?1, ?2, MIN(?3, ?5), -(MAX(0, ?3 - ?5)), 0, 0, ?6 WHERE ${receipt ? 'changes() = 1' : '1'}
     ON CONFLICT (user_id) DO UPDATE SET
       plan_used = ${sqlCurPlan} + ${sqlFromPlan},
       notified = CASE WHEN balances.period_end IS ?2 THEN balances.notified ELSE 0 END,
       period_end = ?2,
       topup = balances.topup - ${sqlFromTopup},
       credit = balances.credit - ${sqlFromCredit},
       updated_at = ?6`,
  ).bind(userId, periodEnd, total, canCredit, included, Date.now())
  const applied = receipt
    ? Boolean(
        (
          await env.DB.batch([
            ...receipt({
              credit: fromCredit,
              plan: fromPlan,
              topup: remaining,
              periodEnd,
            }),
            debit,
          ])
        )[0]?.meta.changes,
      )
    : Boolean((await debit.run()).meta.changes)
  const after = await read(env, userId)
  const usage = toUsage(env, after, ownKey)
  const reached = usedThreshold(usage)
  const shown = after?.notified ?? 0
  let notice: string | null = null
  if (applied && reached > shown) {
    const claimed = await env.DB.prepare(
      'UPDATE balances SET notified = ?2 WHERE user_id = ?1 AND notified < ?2',
    )
      .bind(userId, reached)
      .run()
    if (claimed.meta.changes) notice = usageNotice(usage, reached)
  }
  return {
    usage,
    applied,
    notice,
    reload: Boolean(row.plan) && (after?.topup ?? 0) < RELOAD_BELOW,
  }
}

// Restores the funding an earlier charge actually took, atomically with
// its receipt. Plan usage from an ended period becomes a top-up rather
// than erasing unrelated usage in the new period.
export async function refund(
  env: Env,
  userId: string,
  funding: Funding,
  receipt: D1PreparedStatement[],
): Promise<boolean> {
  const [updated] = await env.DB.batch([
    ...receipt,
    env.DB.prepare(
      `UPDATE balances SET
         plan_used = CASE WHEN period_end IS ?5 THEN MAX(0, plan_used - ?2) ELSE plan_used END,
         topup = topup + ?3 + CASE WHEN period_end IS ?5 THEN 0 ELSE ?2 END,
         credit = credit + ?4,
         updated_at = ?6
       WHERE user_id = ?1 AND changes() = 1`,
    ).bind(
      userId,
      funding.plan,
      funding.topup,
      funding.credit,
      funding.periodEnd,
      Date.now(),
    ),
  ])
  return Boolean(updated?.meta.changes)
}

// Adds a paid top-up, in US dollars, to the account's balance.
export async function addTopUp(
  env: Env,
  userId: string,
  usd: number,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO balances (user_id, topup, updated_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (user_id) DO UPDATE SET topup = balances.topup + ?2, updated_at = ?3`,
  )
    .bind(userId, Math.round(usd * MICRO), Date.now())
    .run()
}

// Gives micro-USD back as a top-up, only when the statement before it in
// the same batch changed a row, so a refund keyed on its receipt runs once.
export function topUpAfterReceipt(
  env: Env,
  userId: string,
  micro: number,
): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE balances SET topup = topup + ?2, updated_at = ?3
     WHERE user_id = ?1 AND changes() = 1`,
  ).bind(userId, micro, Date.now())
}

// Puts the free credit on the account's balance. Called once, when
// credit.ts grants it.
export async function addFreeCredit(env: Env, userId: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO balances (user_id, credit, updated_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (user_id) DO UPDATE SET credit = ?2, updated_at = ?3`,
  )
    .bind(userId, FREE_CREDIT_USD * MICRO, Date.now())
    .run()
}
