import {
  type CeilingInput,
  CLI_LINK,
  type CommandResult,
  runSharedTool,
  type SharedTool,
} from '@seo/core/commands'
import { typesafeDecisionModel } from '@seo/core/hosted'
import { refreshClicky } from './clicky.ts'
import { signInHint } from './google.ts'
import { runResearch } from './included.ts'
import { queueInbox } from './queue-inbox.ts'
import { researchStore } from './research-store.ts'
import { deps } from './tools/deps.ts'
import type { ToolContext } from './tools/registry.ts'
import { addUsage } from './usage.ts'

// One shared tool call with the person's accounts and keys. seo_research
// runs on included usage here, as for an agent; the site's tool pages call
// it too (ai-search.ts).
export async function runShared(
  shared: SharedTool,
  context: ToolContext,
  input: unknown,
): Promise<CommandResult> {
  const runWith = (keys: Headers, args: unknown = input) =>
    runSharedTool(
      shared,
      {
        // Conversions read Clicky and Simple Analytics from these keys.
        deps: { ...deps(context), analyticsKeys: async () => keys },
        resolveSite: (site) => context.directory.resolve(site),
        keys: async () => keys,
        refreshClicky: async () => {
          const change = await refreshClicky(context.env, context.userId)
          if (!change) return null
          const keys = new Headers(context.headers)
          for (const name of change.removed) keys.delete(name)
          for (const [name, value] of Object.entries(change.set)) {
            keys.set(name, value)
          }
          return keys
        },
        drKey: context.env.AHREFS_DR_KEY,
        researchStore: researchStore(context.env),
        queueInbox: queueInbox(context.env, context.userId),
        decisionModel: async () =>
          context.env.TYPESAFE_API_KEY
            ? typesafeDecisionModel({
                apiKey: context.env.TYPESAFE_API_KEY,
              })
            : null,
        accounts: async () => context.directory.accounts(),
        signIn: signInHint(context.env),
        connect: `seo_account with connect, which returns a link for the person. Crawls run in the CLI. ${CLI_LINK}`,
      },
      args,
    )
  // seo_research is the one shared tool that spends DataForSEO money on
  // the keys it is given, so it alone can run on included usage.
  const { result, included } =
    shared.name === 'seo_research'
      ? await runResearch(context, input as CeilingInput, runWith)
      : { result: await runWith(context.headers), included: false }
  // Jev's labels on keyword clusters run on SEO Skill's TypeSafe key and
  // are not charged to the account; their cost is recorded.
  const jev = (result.data as { decisionUsage?: { costUsd?: number } } | null)
    ?.decisionUsage?.costUsd
  if (shared.name === 'seo_research' && jev && jev > 0) {
    context.waitUntil(
      addUsage(context.env, context.userId, {
        included_typesafe_microusd: jev * 1_000_000,
      }).catch(() => undefined),
    )
  }
  // Research on the person's own key; this counts logical calls that
  // returned, by provider: one per seo_research call, or one per serp
  // keyword. Never per fetch, so a retry is not counted twice. Included
  // usage is recorded by its cost instead (included.ts).
  const { provider, action, keywords } = (input ?? {}) as {
    provider?: unknown
    action?: unknown
    keywords?: unknown
  }
  if (
    shared.name === 'seo_research' &&
    !included &&
    (provider === 'dataforseo' || provider === 'ahrefs')
  ) {
    const calls =
      action === 'serp' && Array.isArray(keywords)
        ? Math.max(1, keywords.length)
        : 1
    context.waitUntil(
      addUsage(context.env, context.userId, {
        [`research_${provider}_calls`]: calls,
      }).catch(() => undefined),
    )
  }
  return result
}
