import { ACTIVE_SQL } from './billing.ts'
import { hasGift } from './gift.ts'

// Flags a maintainer grants one account at a time (the beta_flags table):
// early access to a feature before it launches, or a paid feature for free.
// A granted account sees the feature on its account page and in the tools;
// every other account sees nothing of it. Paying never adds a flag: what a
// plan gives is checked on its own, as hasWeeklyAudit does.

export const BETA = {
  'weekly-audit': {
    title: 'Weekly site audit',
    text: 'Crawls your sites every week, checks Google indexing every day, and adds what is new since last week to the report and seo index.',
  },
  // For the maintainer's own accounts: the weekly audit on up to 100 sites
  // without a plan.
  'unlimited-sites': {
    title: 'Sites without a plan',
    text: 'The weekly site audit runs on up to 100 of your sites at no charge.',
  },
  // For the maintainer's own accounts: the free tools on seoskill.dev
  // without the sign-in gate's daily limits or a charge. Turnstile and the
  // tools' daily provider budgets still apply.
  'unlimited-tools': {
    title: 'Free tools without limits',
    text: 'The free tools on seoskill.dev run up to 100 times a day each, at no charge.',
  },
} as const

export type BetaFlag = keyof typeof BETA

const isFlag = (flag: string): flag is BetaFlag => Object.hasOwn(BETA, flag)

// SQL that is true when the account in column has the weekly audit: a paid
// subscription that is still active (the per-site plan or a usage plan), a
// gifted plan, or a granted weekly-audit or unlimited-sites flag.
export const weeklyAuditSql = (column: string) =>
  `(EXISTS (SELECT 1 FROM beta_flags f WHERE f.user_id = ${column} AND f.flag IN ('weekly-audit', 'unlimited-sites'))
    OR EXISTS (SELECT 1 FROM billing b WHERE b.user_id = ${column} AND b.status IN ${ACTIVE_SQL})
    OR ${hasGift(column)})`

// The flags granted to the account. Unknown flags are ignored.
export async function betaFlags(
  env: Env,
  userId: string,
): Promise<ReadonlySet<BetaFlag>> {
  const rows = await env.DB.prepare(
    'SELECT flag FROM beta_flags WHERE user_id = ?1',
  )
    .bind(userId)
    .all<{ flag: string }>()
  return new Set(rows.results.map((row) => row.flag).filter(isFlag))
}

// Whether the account has the weekly site audit (weeklyAuditSql).
export async function hasWeeklyAudit(
  env: Env,
  userId: string,
): Promise<boolean> {
  return Boolean(
    await env.DB.prepare(`SELECT 1 AS yes WHERE ${weeklyAuditSql('?1')}`)
      .bind(userId)
      .first(),
  )
}
