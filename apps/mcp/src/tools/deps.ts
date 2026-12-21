import {
  type CommandDeps,
  CommandError,
  checkPages,
  exampleMemory,
  indexStatusFrom,
  liveCheck,
  mcpCall,
  readPageMarkdown,
} from '@seo/core/commands'
import { auditAccess, siteIssues } from '../audit/schedule.ts'
import { weekData } from '../audit/week.ts'
import {
  billingOf,
  billingOn,
  buyTopUp,
  choosePlan,
  plansOn,
  setAutoReload,
  setPlanCancel,
  startAuditSite,
} from '../billing.ts'
import { checkoutOn } from '../checkout.ts'
import { accountAccess } from '../connect.ts'
import { siteContext } from '../context.ts'
import { settleCredit } from '../credit.ts'
import { hostedFeedback } from '../feedback.ts'
import { connectHint, signInHint } from '../google.ts'
import { siteHistory } from '../history.ts'
import { addCharged, includedOn, ownKey } from '../included.ts'
import { hostedSubmitAccess } from '../indexmysite.ts'
import { usageOf } from '../meter.ts'
import { clientNameOf } from '../oauth.ts'
import { siteProgress } from '../progress.ts'
import { updateLog } from '../update-log.ts'
import { addUsage } from '../usage.ts'
import type { ToolContext } from './registry.ts'

// The core commands' functions for the hosted MCP: Search Console and Bing
// through the person's linked accounts, the shared live page checks, and
// calls written as MCP tool names.

export function deps(
  context: Pick<
    ToolContext,
    'env' | 'userId' | 'directory' | 'weeklyAudit' | 'waitUntil' | 'headers'
  >,
): CommandDeps {
  const { env, userId, directory, weeklyAudit, waitUntil, headers } = context
  const audit = weeklyAudit ? auditAccess(env, userId) : null
  return {
    searchAnalytics: directory.searchAnalytics(),
    examples: { ...exampleMemory, fetch: (request) => env.SITE.fetch(request) },
    checkPages,
    liveCheck,
    // seo lint with a url and seo page detail full read the page's main
    // content here too, with a lighter extraction than the CLI's.
    pageMarkdown: (url, limit = 20_000) => readPageMarkdown(url, limit),
    // An audited site's URLs go through its store of results, so a fresh
    // one is never inspected again. A property with no checks left today
    // stops the run like Google's own quota does.
    inspect: async (site, url) => {
      const stored = audit ? await audit.inspect(site, url) : null
      if (!stored) {
        const raw = await directory.inspect(site, url)
        // The audited path counts its own checks in the site's object.
        waitUntil(
          addUsage(env, userId, { url_inspections: 1 }).catch(() => undefined),
        )
        return indexStatusFrom(raw)
      }
      if (stored.result === null) {
        throw new CommandError(
          'RATE_LIMITED',
          `This server has used today's URL Inspection quota for ${site}.`,
        )
      }
      return indexStatusFrom(stored.result)
    },
    call: mcpCall,
    ...(checkoutOn() ? {} : { checkout: false as const }),
    ...(env.CRUX_API_KEY ? { cruxKey: env.CRUX_API_KEY } : {}),
    // Every account: audited sites keep the list here, others get it back
    // to save.
    issues: siteIssues(env, userId),
    context: siteContext(env, userId),
    siteProgress: siteProgress(env, userId),
    history: siteHistory(env, userId),
    updateLog: updateLog(env, userId),
    // What Google submissions on a plan charge counts in the call's
    // failed-run record, like research.
    submit: hostedSubmitAccess(env, userId, (micro) =>
      addCharged(context, micro),
    ),
    account: accountAccess(env, userId),
    feedback: async (report) =>
      hostedFeedback(
        env,
        userId,
        (await clientNameOf(env, headers)) ?? headers.get('user-agent'),
        report,
      ),
    analytics: {
      accounts: async () => directory.accounts(),
      signIn: signInHint(env),
      call: mcpCall,
      context: siteContext(env, userId),
    },
    // What is left of the account's paid usage, once research can run on
    // it. Best effort: the free credit is settled first.
    ...(includedOn(env)
      ? {
          usage: async () => {
            await settleCredit(env, userId, directory).catch(() => undefined)
            return usageOf(env, userId, ownKey(headers))
          },
        }
      : {}),
    ...(audit
      ? {
          audit,
          week: () => weekData(env, userId),
        }
      : {}),
    ...(audit || billingOn(env) || plansOn(env)
      ? {
          startAudit: (site, pages) => startAuditSite(env, userId, site, pages),
        }
      : {}),
    ...(plansOn(env)
      ? {
          choosePlan: (plan) => choosePlan(env, userId, plan),
          topUp: (usd, token) => buyTopUp(env, userId, usd, token),
          // Auto-reload only buys top-ups on an active plan, so it's only
          // saved on one, as on the account page.
          autoReload: async (amount, cap) => {
            const paid = await billingOf(env, userId)
            if (!paid?.active || paid.plan === null) {
              throw new CommandError(
                'INVALID_INPUT',
                'Auto-reload needs a plan. Ask the person whether to pick one, then call seo_account with plan.',
              )
            }
            await setAutoReload(env, userId, amount, cap)
          },
          cancelPlan: async (cancel) => {
            const end = await setPlanCancel(env, userId, cancel)
            return end === null ? null : new Date(end).toISOString()
          },
        }
      : {}),
    // Bing answers from here directly. Its own failures are reported
    // (google.ts hostedBing), to show whether it needs a relay again.
    bing: async () => directory.bing,
    bingConnect: connectHint('bing', 'sign in to Bing Webmaster Tools'),
  }
}
