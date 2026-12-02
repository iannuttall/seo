import { ACTIVE_SQL } from './billing.ts'

// Gifted plans (migrations/0034_gifts.sql): a maintainer gives an account a
// usage plan with scripts/gift.mjs, and it gets that plan's included usage
// each month as if it paid, with no Stripe subscription. An active Stripe
// plan always comes first, so a gift never adds to one or changes it.

// The time now in ms, in SQL.
const NOW_SQL = `CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)`

// SQL that is true when the account in column has a gift that has not ended.
export const hasGift = (column: string) =>
  `EXISTS (SELECT 1 FROM gifts g WHERE g.user_id = ${column} AND (g.ends_at IS NULL OR g.ends_at > ${NOW_SQL}))`

// SQL for the account in column's usage plan in US dollars: its active
// Stripe plan, else its gift, else NULL.
export const planSql = (column: string) =>
  `COALESCE(
    (SELECT b.plan FROM billing b WHERE b.user_id = ${column} AND b.status IN ${ACTIVE_SQL} AND b.plan IS NOT NULL),
    (SELECT g.plan FROM gifts g WHERE g.user_id = ${column} AND (g.ends_at IS NULL OR g.ends_at > ${NOW_SQL})))`

// ms plus whole calendar months in UTC, on the same day or the month's last.
function addMonths(ms: number, months: number): number {
  const date = new Date(ms)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + months
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return Date.UTC(
    year,
    month,
    Math.min(date.getUTCDate(), last),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  )
}

// When the gift's current monthly period ends: the first monthly
// anniversary of its start after now. Its included usage resets then, as a
// paid plan's does at Stripe's period end.
export function giftPeriodEnd(startsAt: number, now = Date.now()): number {
  let months = 1
  while (addMonths(startsAt, months) <= now) months += 1
  return addMonths(startsAt, months)
}
