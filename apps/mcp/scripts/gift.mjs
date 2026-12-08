// Gifts, changes and revokes usage plans on hosted accounts (src/gift.ts).
// Maintainers only; nothing a person does on seoskill.dev writes a gift.
//
// pnpm --filter @seo/hosted-mcp gift list
// pnpm --filter @seo/hosted-mcp gift grant <google email> <10|20|50|100|200> [--until YYYY-MM-DD]
// pnpm --filter @seo/hosted-mcp gift revoke <google email>
//
// A gift gives the plan's included usage each month from the day it starts,
// the weekly audit and the plan's site limit, with no Stripe subscription.
// --until ends it after that day (UTC); without it the gift has no end.
// Granting again changes the plan or end and keeps the month it started, so
// the usage used this month still counts. An account paying for a plan
// can't be gifted one. The account is found by a Google email linked to it.
// Runs against the remote seo-mcp D1 database with wrangler; add --local
// for the local one.

import { spawnSync } from 'node:child_process'

const PLANS = [10, 20, 50, 100, 200]
const ACTIVE = "('active', 'trialing', 'past_due')"

const argv = process.argv.slice(2)
const where = argv.includes('--local') ? '--local' : '--remote'
const untilAt = argv.indexOf('--until')
const until = untilAt === -1 ? undefined : argv[untilAt + 1]
const args = argv.filter(
  (arg, index) =>
    arg !== '--local' &&
    index !== untilAt &&
    (untilAt === -1 || index !== untilAt + 1),
)
const [action, email, plan] = args

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

function sql(command) {
  const run = spawnSync(
    'wrangler',
    ['d1', 'execute', 'seo-mcp', where, '--json', '--command', command],
    { encoding: 'utf8' },
  )
  if (run.status !== 0) fail(run.stderr || run.stdout || 'wrangler failed')
  return JSON.parse(run.stdout)[0]?.results ?? []
}

// wrangler d1 execute takes no bound values, so text is quoted here. Emails
// are checked first, so this only ever doubles a quote.
const quote = (value) => `'${value.replaceAll("'", "''")}'`
const day = (ms) => new Date(ms).toISOString().slice(0, 10)

if (action === 'list') {
  console.table(
    sql(`SELECT g.plan, g.user_id,
       (SELECT group_concat(a.label, ', ') FROM accounts a
        WHERE a.user_id = g.user_id AND a.provider = 'google') AS google,
       date(g.starts_at / 1000, 'unixepoch') AS started,
       CASE WHEN g.ends_at IS NULL THEN 'no end'
         ELSE date((g.ends_at - 1) / 1000, 'unixepoch') END AS through,
       EXISTS (SELECT 1 FROM billing b WHERE b.user_id = g.user_id
         AND b.status IN ${ACTIVE}) AS paying
     FROM gifts g ORDER BY g.starts_at, g.user_id`),
  )
  process.exit(0)
}

const usage =
  'Usage: gift.mjs list | grant <google email> <10|20|50|100|200> [--until YYYY-MM-DD] | revoke <google email> [--local]'
if (action !== 'grant' && action !== 'revoke') fail(usage)
if (!email || !/^[^\s@']+@[^\s@']+$/.test(email)) fail(usage)

const users = sql(
  `SELECT DISTINCT user_id FROM accounts
   WHERE provider = 'google' AND lower(label) = lower(${quote(email)})`,
)
if (users.length !== 1) {
  fail(
    users.length
      ? `${email} is linked to ${users.length} accounts; gift by hand.`
      : `No account has the Google account ${email}.`,
  )
}
const userId = users[0].user_id

if (action === 'revoke') {
  const gone = sql(
    `DELETE FROM gifts WHERE user_id = ${quote(userId)} RETURNING plan`,
  )
  console.log(
    gone.length
      ? `Revoked the $${gone[0].plan} gift from ${email} (${userId}).`
      : `${email} (${userId}) has no gift.`,
  )
  process.exit(0)
}

if (!PLANS.includes(Number(plan))) fail(usage)
let endsAt = 'NULL'
if (until !== undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(until ?? '')
  const end = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1)
    : Number.NaN
  if (!Number.isFinite(end) || end <= Date.now()) {
    fail(`--until needs a date from today on, as YYYY-MM-DD.`)
  }
  endsAt = String(end)
}
// In one statement with the check, so a plan paid for at the same moment
// is never gifted on top.
const saved = sql(
  `INSERT INTO gifts (user_id, plan, starts_at, ends_at)
   SELECT ${quote(userId)}, ${Number(plan)}, ${Date.now()}, ${endsAt}
   WHERE NOT EXISTS (SELECT 1 FROM billing WHERE user_id = ${quote(userId)}
     AND status IN ${ACTIVE})
   ON CONFLICT (user_id) DO UPDATE SET plan = excluded.plan,
     ends_at = excluded.ends_at
   RETURNING plan, starts_at, ends_at`,
)
if (!saved.length) {
  fail(
    `${email} (${userId}) pays for a plan with Stripe, so it can't be gifted one.`,
  )
}
console.log(
  `Gifted the $${saved[0].plan} plan to ${email} (${userId}), monthly from ${day(saved[0].starts_at)}, ${saved[0].ends_at ? `through ${day(saved[0].ends_at - 1)} (UTC)` : 'with no end'}.`,
)
