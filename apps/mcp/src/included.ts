import {
  accountTag,
  type CeilingInput,
  CommandError,
  type CommandResult,
  clusterRunCovers,
  DATAFORSEO_TAG_HEADER,
  fitResearch,
  INCLUDED_HEADER,
  mapsGridRunKept,
  OVERLAP_KEYWORDS,
  outlineRunKept,
  READBACK_HEADER,
  RESEARCH_LABEL,
  researchCeilingUsd,
  saveClusterAlias,
  usageLimitMessage,
  usageNextSteps,
} from '@seo/core/commands'
import { autoReload } from './billing.ts'
import { settleCredit } from './credit.ts'
import { reportProblem } from './feedback.ts'
import {
  charge,
  MARKUP,
  release,
  reserve,
  spendable,
  usageOf,
} from './meter.ts'
import { researchStore } from './research-store.ts'
import type { ToolContext } from './tools/registry.ts'
import { addUsage } from './usage.ts'

// Research on SEO Skill's own DataForSEO account, metered against the
// account's paid usage (meter.ts). It is on once the usage plans have
// prices and the server has a DataForSEO login; until then research needs
// the person's own key, as before.

export function includedOn(env: Env): boolean {
  return Boolean(
    env.STRIPE_PLAN_PRICES?.trim() &&
      env.DATAFORSEO_LOGIN &&
      env.DATAFORSEO_PASSWORD,
  )
}

// The person saved a DataForSEO key, or sent one with the request.
export const ownKey = (headers: Headers): boolean =>
  Boolean(headers.get('x-dataforseo-login'))

// Actions that run on DataForSEO whatever keys are saved.
const DATAFORSEO_ONLY = new Set(['ai_answers', 'mentions', 'index_check'])

// Whether a seo_research call would run on DataForSEO: asked for, or
// without a provider when no Ahrefs key would take it.
export function usesDataForSeo(input: unknown, headers: Headers): boolean {
  const { provider, action, pages } = (input ?? {}) as {
    provider?: unknown
    action?: unknown
    pages?: unknown
  }
  if (provider !== undefined) return provider === 'dataforseo'
  if (!headers.get('x-ahrefs-key')) return true
  return (
    DATAFORSEO_ONLY.has(String(action)) ||
    (pages === true && (action === 'backlinks' || action === 'link_gap'))
  )
}

// The label the agent passed for research on its own key, when it fits.
const ownLabel = (input: unknown): string => {
  const label = (input as { label?: unknown } | null)?.label
  return typeof label === 'string' && RESEARCH_LABEL.test(label) ? label : ''
}

// Own-key research cost by account, label and UTC day
// (migrations/0052_own_research_costs.sql). shared marks a key with SEO
// Skill's own DataForSEO login, which is Ian's: the weekly cost report
// splits only those by label.
function recordOwnCost(context: ToolContext, label: string, usd: number) {
  if (!usd) return
  const { env, headers, userId } = context
  const shared = headers.get('x-dataforseo-login') === env.DATAFORSEO_LOGIN
  context.waitUntil(
    env.DB.prepare(
      `INSERT INTO own_research_costs (user_id, day, label, shared, microusd, calls)
       VALUES (?1, ?2, ?3, ?4, ?5, 1)
       ON CONFLICT (user_id, day, label) DO UPDATE SET
         microusd = microusd + excluded.microusd, calls = calls + 1,
         shared = excluded.shared`,
    )
      .bind(
        userId,
        new Date().toISOString().slice(0, 10),
        label,
        shared ? 1 : 0,
        Math.round(usd * 1_000_000),
      )
      .run()
      .catch(() => undefined),
  )
}

// Settles the free credit once per request, before usage is read.
const settled = new WeakMap<ToolContext, Promise<void>>()
export function settle(context: ToolContext): Promise<void> {
  let done = settled.get(context)
  if (!done) {
    done = settleCredit(context.env, context.userId, context.directory).catch(
      () => undefined,
    )
    settled.set(context, done)
  }
  return done
}

// What a result or an error says DataForSEO charged, in US dollars.
const costOf = (value: unknown): number => {
  const cost = (value as { costUsd?: unknown; cost?: unknown } | null) ?? {}
  const usd = typeof cost.costUsd === 'number' ? cost.costUsd : cost.cost
  return typeof usd === 'number' && Number.isFinite(usd) && usd > 0 ? usd : 0
}

// What each tool call charged the account, in micro-USD, so a failed run
// records it (mcp.ts) and can be credited.
const chargedIn = new WeakMap<ToolContext, number>()
export const chargedBy = (context: ToolContext): number =>
  chargedIn.get(context) ?? 0
// Adds to what the call charged, for a charge made outside research, such
// as Google submissions (submissions.ts). A refund in the same call lowers
// it.
export const addCharged = (context: object, micro: number): void => {
  chargedIn.set(
    context as ToolContext,
    Math.max(0, chargedBy(context as ToolContext) + Math.round(micro)),
  )
}

// Charges what a call spent, and records SEO Skill's cost.
async function spend(context: ToolContext, costUsd: number, ceiling: number) {
  const { env, userId } = context
  // The ceiling is DataForSEO's published prices; a cost past it means the
  // price table in research-ceiling.ts needs updating.
  if (costUsd > ceiling + 1e-9) {
    console.error('research cost past its ceiling', { costUsd, ceiling })
  }
  const result = await charge(env, userId, costUsd)
  chargedIn.set(
    context,
    chargedBy(context) + Math.round(costUsd * MARKUP * 1_000_000),
  )
  context.waitUntil(
    addUsage(env, userId, {
      included_research_microusd: Math.round(costUsd * 1_000_000),
    }).catch(() => undefined),
  )
  if (result.reload) {
    context.waitUntil(autoReload(env, userId).catch(() => undefined))
  }
  return result
}

// ai_answers on included usage records what each task it queued charged,
// and gives the charge back as a top-up, once, for a task the engine
// failed on: DataForSEO does not charge for those. A failure found in the
// call that queued the task is not charged at all (ai-answers.ts), so only
// one found by a later read-back has a charge to give back.
async function settleAnswers(
  context: ToolContext,
  data: unknown,
  charged: boolean,
): Promise<void> {
  const { taskCosts, failedTasks } = (data ?? {}) as {
    taskCosts?: Record<string, number>
    failedTasks?: string[]
  }
  const { env, userId } = context
  const now = Date.now()
  const statements = [
    ...(charged ? Object.entries(taskCosts ?? {}) : []).map(([task, usd]) =>
      env.DB.prepare(
        `INSERT INTO answer_charges (task, user_id, micro, at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (task) DO NOTHING`,
      ).bind(task, userId, Math.round(usd * MARKUP * 1_000_000), now),
    ),
    ...(failedTasks ?? []).flatMap((task) => [
      env.DB.prepare(
        `UPDATE answer_charges SET refunded_at = ?3
         WHERE task = ?1 AND user_id = ?2 AND refunded_at IS NULL`,
      ).bind(task, userId, now),
      env.DB.prepare(
        `UPDATE balances SET
           topup = topup + (SELECT micro FROM answer_charges WHERE task = ?2),
           updated_at = ?3
         WHERE user_id = ?1 AND changes() = 1`,
      ).bind(userId, task, now),
    ]),
  ]
  if (!statements.length) return
  await env.DB.batch(statements).catch((error: unknown) =>
    reportProblem(env, { kind: 'ai answer refund', error, userId }),
  )
}

// Runs a research call on SEO Skill's DataForSEO account when this is
// included usage, or as it is otherwise. Included usage prices the call at
// its worst case before it runs (research-ceiling.ts) and holds that much:
// a call that doesn't fit runs on the keywords that do, first first, or
// stops with USAGE_LIMIT, so nothing ever spends more than is left. After
// it, the account is charged what DataForSEO says the call cost (on a
// thrown error too, when it carries a cost), the hold is released, and the
// usage notice is added the first time usage passes 50, 80 or 100%.
export async function runResearch(
  context: ToolContext,
  input: CeilingInput,
  run: (keys: Headers, input: CeilingInput) => Promise<CommandResult>,
): Promise<{ result: CommandResult; included: boolean }> {
  const { env, headers } = context
  if (!includedOn(env) || ownKey(headers) || !usesDataForSeo(input, headers)) {
    if (!ownKey(headers) || !usesDataForSeo(input, headers)) {
      return { result: await run(headers, input), included: false }
    }
    // On the person's own DataForSEO key: what DataForSEO says it cost is
    // recorded by label, never charged.
    const label = ownLabel(input)
    try {
      const result = await run(headers, input)
      recordOwnCost(context, label, costOf(result.data))
      return { result, included: false }
    } catch (error) {
      recordOwnCost(context, label, costOf(error))
      throw error
    }
  }
  // The tool checks the input itself; this only reads the keywords right.
  const raw = input as CeilingInput & { country?: unknown; device?: unknown }
  const asked: CeilingInput = {
    ...raw,
    keywords: Array.isArray(raw.keywords)
      ? raw.keywords.filter((k): k is string => typeof k === 'string')
      : [],
  }
  const country = typeof raw.country === 'string' ? raw.country : 'us'
  const keys = new Headers(headers)
  keys.set('x-dataforseo-login', env.DATAFORSEO_LOGIN)
  keys.set('x-dataforseo-password', env.DATAFORSEO_PASSWORD)
  keys.set(INCLUDED_HEADER, '1')
  keys.set(DATAFORSEO_TAG_HEADER, await accountTag('research', context.userId))
  await settle(context)
  // Clustering a list an earlier call already queued reads it back at no
  // cost, even with no usage left.
  const clustering =
    asked.action === 'serp_overlap' && asked.keywords.length > OVERLAP_KEYWORDS
  const store = researchStore(env)
  const covered = clustering
    ? await clusterRunCovers(
        store,
        env.DATAFORSEO_LOGIN,
        context.userId,
        country,
        asked.keywords,
      )
    : 0
  if (covered) {
    const readBack = { ...asked, keywords: asked.keywords.slice(0, covered) }
    return { result: await run(keys, readBack), included: true }
  }
  // So do outlines an earlier call queued.
  if (
    asked.action === 'outlines' &&
    (await outlineRunKept(
      store,
      env.DATAFORSEO_LOGIN,
      context.userId,
      country,
      raw.device === 'mobile' ? 'mobile' : 'desktop',
      asked.keywords,
    ))
  ) {
    return { result: await run(keys, asked), included: true }
  }
  // And a Maps grid an earlier call queued, also for another target.
  if (
    asked.action === 'maps_grid' &&
    (await mapsGridRunKept(store, env.DATAFORSEO_LOGIN, context.userId, raw))
  ) {
    return { result: await run(keys, asked), included: true }
  }
  const limit = async (message?: string) => {
    const usage = await usageOf(env, context.userId, false)
    return new CommandError(
      'USAGE_LIMIT',
      message
        ? `${message} ${usageNextSteps(usage)}`
        : usageLimitMessage(usage),
    )
  }
  const left = await spendable(env, context.userId)
  // A check of the tracked searches or AI questions that the usage left
  // can't pay for still reads back what an earlier check paid for: queued
  // searches, or a check of the same AI questions from the last few days.
  const extra = raw as {
    counts?: unknown
    competitors?: unknown
    tasks?: unknown
  }
  const tracking =
    !asked.keywords.length &&
    Boolean(raw.target) &&
    (asked.action === 'serp' ||
      (asked.action === 'ai_answers' &&
        !extra.counts &&
        !(Array.isArray(extra.competitors) && extra.competitors.length) &&
        !(Array.isArray(extra.tasks) && extra.tasks.length)))
  if (tracking && researchCeilingUsd(asked) > left / 1_000_000 / MARKUP) {
    keys.set(READBACK_HEADER, '1')
    try {
      const result = await run(keys, asked)
      await settleAnswers(context, result.data, false)
      return { result, included: true }
    } catch (error) {
      if (error instanceof CommandError && error.code === 'USAGE_LIMIT') {
        throw await limit()
      }
      throw error
    }
  }
  if (left <= 0) throw await limit()
  const fit = fitResearch(asked, left / 1_000_000 / MARKUP)
  const tooBig =
    'This research call could use more than the usage left, so it did not run. Search Console, Google Analytics, index checks and the other free tools still work.'
  if (!fit) throw await limit(tooBig)
  const ceiling = researchCeilingUsd(fit.input)
  const hold = await reserve(env, context.userId, ceiling)
  if (!hold) throw await limit(tooBig)
  let result: CommandResult
  try {
    try {
      result = await run(keys, fit.input)
    } catch (error) {
      const lost = costOf(error)
      if (lost) {
        await spend(context, lost, ceiling).catch((failed: unknown) =>
          reportProblem(context.env, {
            kind: 'research charge',
            error: failed,
            userId: context.userId,
          }),
        )
      }
      throw error
    }
    const costUsd = costOf(result.data)
    let charged = false
    // The data is fetched and paid for, so a failed charge still returns it.
    const notice = costUsd
      ? await spend(context, costUsd, ceiling).then(
          (spent) => {
            charged = true
            return spent.notice
          },
          async (error: unknown) => {
            await reportProblem(context.env, {
              kind: 'research charge',
              error,
              userId: context.userId,
            })
            return null
          },
        )
      : null
    if (asked.action === 'ai_answers') {
      await settleAnswers(context, result.data, charged)
    }
    // A later call with the whole list reads this run back.
    if (clustering && fit.kept < fit.asked) {
      await saveClusterAlias(
        store,
        env.DATAFORSEO_LOGIN,
        context.userId,
        country,
        asked.keywords,
        fit.kept,
      ).catch(() => undefined)
    }
    const cut =
      fit.kept < fit.asked
        ? `The usage left covered the first ${fit.kept} of the ${fit.asked} keywords, in the order given, so only those ran. ${usageNextSteps(await usageOf(env, context.userId, false))}`
        : null
    const extra = [cut, notice].filter(Boolean).join('\n\n')
    return {
      result: extra
        ? { ...result, text: `${result.text}\n\n${extra}` }
        : result,
      included: true,
    }
  } finally {
    await release(env, hold).catch((error: unknown) =>
      reportProblem(env, {
        kind: 'research hold release',
        error,
        userId: context.userId,
      }),
    )
  }
}
