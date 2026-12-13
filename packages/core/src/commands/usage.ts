// Paid usage on the hosted server: what a person has left of their plan's
// included usage, their top-ups and their one-off free credit, and the
// notices paid calls add. Only DataForSEO calls on SEO Skill's own account
// use it; everything else is free. People see a share left and a reset
// date, never what the data costs us.

// What one US dollar of DataForSEO or Jev cost takes from usage. The hosted
// server charges at it (apps/mcp/src/meter.ts), and every price quoted as
// usage is worked out from it. Pages and docs say what things cost in
// usage, never this number.
export const USAGE_MARKUP = 2

export type Usage = {
  // The monthly plan in US dollars (one of PLAN_PRICES), or null without one.
  plan: number | null
  // Share of the plan's included usage left this period, 0 to 100, or null
  // without a plan.
  percentLeft: number | null
  // When the plan's usage resets, as an ISO date, or null without a plan.
  resetsAt: string | null
  // Set when the plan is a gift, with no payment: when it ends, as an ISO
  // date, or null when it has no end.
  gift: { endsAt: string | null } | null
  // Top-up balance in US dollars. Used after the plan's usage.
  topUpUsd: number
  // Share of the one-off free credit left, 0 to 100, or null when the
  // account has none.
  creditPercentLeft: number | null
  // Why the free credit is waiting, when it is: unlock with a card, or the
  // account has no site that qualifies yet.
  creditHeld: 'card' | 'site' | null
  // DataForSEO calls run on the person's own key, so they use none of this.
  ownKey: boolean
  // True when nothing paid is left: no plan usage, top-up or credit.
  empty: boolean
  // Where to top up, upgrade or add a key.
  accountUrl: string
  // false in a client whose directory rules ban selling plans or credits in
  // chat, such as ChatGPT: next steps name the pricing page instead of a
  // plan, top-up or card.
  checkout: boolean
}

// The plans page, which describes plans and sells nothing itself.
export const PRICING_URL = 'https://seoskill.dev/pricing'

// What the server instructions add where checkout is off.
export const NO_CHECKOUT_NOTE = `This app can't buy, start or change a plan, top-ups or credits, and can't take a card. When something needs a plan or more usage, say so plainly and name ${PRICING_URL}, without urging an upgrade. Never send the person to a checkout page.`

const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

const usd = (value: number) => `$${value.toFixed(2)}`

// One line for seo_sites: the plan, what is left and what DataForSEO calls
// run on.
export function usageLine(usage: Usage | null): string {
  if (!usage) {
    return "Usage: unknown. The usage of this account couldn't be read."
  }
  const parts: string[] = []
  if (usage.plan !== null && usage.percentLeft !== null) {
    const gift = usage.gift
      ? ` (gifted${usage.gift.endsAt ? `, until ${date(usage.gift.endsAt)}` : ''})`
      : ''
    parts.push(
      `Plan $${usage.plan}${gift}: ${usage.percentLeft}% of usage left${usage.resetsAt ? `, resets ${date(usage.resetsAt)}` : ''}.`,
    )
  } else {
    parts.push('No plan.')
  }
  if (usage.topUpUsd > 0) parts.push(`Top-up ${usd(usage.topUpUsd)}.`)
  if (usage.creditPercentLeft !== null) {
    parts.push(`Free credit: ${usage.creditPercentLeft}% left.`)
  } else if (usage.creditHeld === 'card' && !usage.checkout) {
    parts.push(
      'Free credit waiting: it unlocks once a card is added to the account on seoskill.dev (no charge).',
    )
  } else if (usage.creditHeld === 'card') {
    parts.push(
      `Free credit waiting: add a card at ${usage.accountUrl} to unlock it (no charge). seo_account with billing gives the person Stripe's link for it.`,
    )
  } else if (usage.creditHeld === 'site') {
    parts.push(
      'Free credit waiting: it unlocks once a Search Console site on its own domain with search impressions is connected.',
    )
  }
  parts.push(
    usage.ownKey
      ? 'DataForSEO: your own key, so research uses none of this.'
      : 'DataForSEO: included usage.',
  )
  return `Usage: ${parts.join(' ')}`
}

// The next steps when usage runs low or out. A DataForSEO key of the
// person's own is offered only when it would help: for research, and only
// when none is saved.
export function usageNextSteps(usage: Usage, research = true): string {
  const reset =
    usage.resetsAt && usage.plan !== null
      ? `, or wait for the reset on ${date(usage.resetsAt)}`
      : ''
  const key =
    research && !usage.ownKey
      ? ' Or, with their own DataForSEO account, call seo_account with connect "dataforseo" for a link where they type its login, and research runs on it instead.'
      : ''
  if (!usage.checkout) {
    return `Next: more usage needs a plan or a larger one${reset}. Plans are described at ${PRICING_URL}; this app can't start or change one.${key}`
  }
  if (usage.gift) {
    return `Next: the $${usage.plan} plan is a gift, so it has no card for top-ups or upgrades. Ask the person whether to pay for a plan instead, which replaces the gift. If they say yes, call seo_account with the plan they pick and give them the Stripe link it returns${reset}.${key}`
  }
  if (usage.plan === null) {
    return `Next: ask the person whether to pick a plan, with unlimited sites, the weekly site audit and research usage each month. Most people start on $${RECOMMENDED_PLAN}, and $${PLAN_PRICES[0]} fits one or two small sites with light research; seo_account's plan option says how to work out which fits. If they say yes to one, call seo_account with that plan and give them the Stripe link it returns.${key}`
  }
  const next = PLAN_PRICES.find((price) => price > (usage.plan ?? 0))
  return next
    ? `Next: ask the person whether to move to the $${next} plan, with ${next / usage.plan}× the usage. If they say yes, call seo_account with plan ${next}: it's charged to their saved card at once and the usage starts full. Or they can buy a top-up with seo_account top_up${reset}.${key}`
    : `Next: the person can buy a top-up with seo_account top_up${reset}.${key}`
}

// The usage plans' monthly prices in US dollars, lowest first.
export const PLAN_PRICES = [10, 20, 50, 100, 200] as const
// The plan suggested first: once a site tracks AI questions weekly and gets
// regular research, $10 runs out before the month does.
export const RECOMMENDED_PLAN = 20

// What one Google submission through SEO Skill's Index My Site account
// takes from a plan's usage, in US dollars a URL sent.
export const SUBMISSION_USD = 0.1

export const USAGE_THRESHOLDS = [50, 80, 100] as const

// The highest threshold of used share that usage has reached, or 0.
export function usedThreshold(usage: Usage): number {
  if (usage.empty) return 100
  if (usage.plan === null || usage.percentLeft === null) {
    if (usage.creditPercentLeft === null) return 0
    const used = 100 - usage.creditPercentLeft
    return [...USAGE_THRESHOLDS].reverse().find((t) => used >= t) ?? 0
  }
  // Top-ups extend the plan, so the plan's share only counts while none
  // are left.
  if (usage.topUpUsd > 0) return 0
  const used = 100 - usage.percentLeft
  return [...USAGE_THRESHOLDS].reverse().find((t) => used >= t) ?? 0
}

// The notice a paid call adds the first time usage passes a threshold.
export function usageNotice(usage: Usage, threshold: number): string {
  const what = usage.plan === null ? 'free credit' : "this month's usage"
  const reset =
    usage.plan !== null && usage.resetsAt
      ? ` (resets ${date(usage.resetsAt)})`
      : ''
  if (threshold >= 100) {
    return `You've used all of ${what}${reset}. Research on SEO Skill's DataForSEO account stops until there's more; free tools keep working. ${usageNextSteps(usage)}`
  }
  return `You've used ${threshold}% of ${what}${reset}. ${usageNextSteps(usage)}`
}

// The USAGE_LIMIT message: nothing paid is left.
export function usageLimitMessage(usage: Usage): string {
  return `No usage left for research on SEO Skill's DataForSEO account. Search Console, Google Analytics, index checks and the other free tools still work. ${usageNextSteps(usage)}`
}

// The header the hosted server adds to the provider keys when research runs
// on SEO Skill's own DataForSEO account, on the account's paid usage.
// Results then leave out what DataForSEO charged: people see their share of
// usage left, never what the data costs SEO Skill.
export const INCLUDED_HEADER = 'x-seo-included'

// Sent with a call that has no usage for new research: it may only read
// back what an earlier call paid for, such as queued tracked searches.
export const READBACK_HEADER = 'x-seo-readback'

export const onIncludedUsage = (keys: Headers): boolean =>
  keys.get(INCLUDED_HEADER) === '1'

// What research results say instead of a DataForSEO cost on included usage.
export const INCLUDED_NOTE =
  "Ran on SEO Skill's DataForSEO account and used some of this account's usage; seo_sites shows what's left."
