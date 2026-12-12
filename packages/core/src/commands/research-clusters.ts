import {
  type DecisionModel,
  type DecisionQuestion,
  DecisionRunner,
  type DecisionUsage,
} from '../decision-model.js'
import { type QueueInbox, readTasks, sendTasks } from './dataforseo-queue.js'
import type { Detail } from './present.js'
import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
} from './research-cache.js'
import {
  DATAFORSEO_NO_RESULTS,
  dataForSeoKeys,
  dataForSeoLanguage,
  dataForSeoMarket,
} from './research-providers.js'
import { CHECKED_SERP, dataForSeoSerp, overlapKey } from './research-serp.js'
import { rowsText } from './rows.js'
import type { ToolSurface } from './tools.js'
import type { CommandResult } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage } from './usage.js'

// serp_overlap with more than 10 keywords: one Google search per keyword on
// DataForSEO's standard queue, then keywords grouped by the pages that rank
// for them, each group one page to build. Code does the grouping; a
// decision model (Jev), where there is one, labels each group's intent and
// page type and, with a business context, whether it fits the business.

export const CLUSTER_KEYWORDS = 1000
// A keyword joins a cluster when at least this many of its top 10 pages are
// also in the top 10 of the cluster's first keyword.
export const CLUSTER_SHARED = 3
const DEPTH = 10
// Labels read at most this much of the business context.
const BUSINESS_CHARACTERS = 4000

// One run's state, kept for a day so later calls read it back at no cost:
// each keyword's queued task, then its top pages once read. An alias
// (written by the hosted guard when usage covered only the first keywords)
// points at the run of those first keywords.
type RunState = {
  alias?: number
  refs: Record<string, string>
  tops: Record<string, string[]>
  failed: string[]
}

// What a tool surface gives clustering: the hosted inbox for DataForSEO's
// queue, how long to wait for it (default 20 seconds) and the model that
// labels clusters.
export type ClusterSurface = {
  queueInbox?: QueueInbox
  queueWaitMs?: number
  decisionModel?: () => Promise<DecisionModel | null>
}

// What seo_research passes runResearch for clustering, from the surface:
// nothing for any other call.
export async function clusterOptions(
  input: {
    action: string
    keywords: string[]
    target: string
    resolve?: boolean
  },
  surface: ClusterSurface & Pick<ToolSurface, 'resolveSite' | 'deps'>,
) {
  // outlines and serp with resolve run on the same queue.
  if (
    input.action === 'outlines' ||
    (input.action === 'serp' && input.resolve)
  ) {
    return { queueInbox: surface.queueInbox, queueWaitMs: surface.queueWaitMs }
  }
  if (input.action !== 'serp_overlap' || input.keywords.length <= 10) {
    return {}
  }
  const site = input.target
    ? await surface.resolveSite(input.target).catch(() => null)
    : null
  const context =
    site && surface.deps.context
      ? await surface.deps.context.read(site).catch(() => null)
      : null
  return {
    queueInbox: surface.queueInbox,
    queueWaitMs: surface.queueWaitMs,
    decisionModel: (await surface.decisionModel?.()) ?? null,
    business: context?.text ?? null,
    // A site with no business context gets no fits label; say why.
    ...(site && !context?.text
      ? {
          fitsNote: `fits is empty: ${site} has no business context saved, which fits is judged against. Write it with ${surface.deps.call('next', { site })}, then call again with the same keywords: the searches are read back at no cost and each cluster gets fits.`,
        }
      : {}),
  }
}

export const clusterRunKey = (
  credential: string,
  scope: string,
  country: string,
  keywords: string[],
) => researchKey(['clusters', credential, scope, country, keywords])

// How many of the first keywords an earlier run of this list already paid
// for: all of them, the alias's count, or 0.
export async function clusterRunCovers(
  store: ResearchStore | null | undefined,
  credential: string,
  scope: string,
  country: string,
  keywords: string[],
): Promise<number> {
  if (!store) return 0
  const raw = await store
    .get(await clusterRunKey(credential, scope, country, keywords))
    .catch(() => null)
  if (!raw) return 0
  const state = JSON.parse(raw) as RunState
  return state.alias ?? keywords.length
}

export async function saveClusterAlias(
  store: ResearchStore,
  credential: string,
  scope: string,
  country: string,
  keywords: string[],
  kept: number,
): Promise<void> {
  const state: RunState = { alias: kept, refs: {}, tops: {}, failed: [] }
  await store.put(
    await clusterRunKey(credential, scope, country, keywords),
    JSON.stringify(state),
    RESEARCH_TTL_SECONDS,
  )
}

// Keywords in the order given, each joining the first cluster whose first
// keyword shares at least `shared` of its top pages. Comparing with the
// first keyword only, never with any member, keeps clusters from chaining
// into one through keywords that each share a little with the next.
export function clusterKeywords(
  keywords: string[],
  tops: Record<string, string[]>,
  shared = CLUSTER_SHARED,
): string[][] {
  const clusters: { head: Set<string>; members: string[] }[] = []
  for (const keyword of keywords) {
    const pages = tops[keyword]
    if (!pages) continue
    const own = new Set(pages)
    const home = own.size
      ? clusters.find(
          (cluster) =>
            [...cluster.head].filter((page) => own.has(page)).length >= shared,
        )
      : undefined
    if (home) home.members.push(keyword)
    else clusters.push({ head: own, members: [keyword] })
  }
  return clusters
    .map((cluster, index) => ({ members: cluster.members, index }))
    .sort((a, b) => b.members.length - a.members.length || a.index - b.index)
    .map((cluster) => cluster.members)
}

const INTENTS = {
  buy: 'To buy, hire, book, sign up for or compare options to choose one now',
  learn: 'To learn about a topic, place, cost or how something works',
  navigate: 'To reach one named company, brand, person or website',
}
const PAGE_TYPES = {
  landing:
    'A product, service or conversion page that sells or leads to contact',
  hub: 'A hub or listing page that groups many items, places or products',
  guide: 'An article or guide that answers a question in depth',
  comparison: 'A comparison, alternatives page, review or best-of list',
  tool: 'A calculator, generator, checker or other interactive tool',
  brand: "One named company or site's own page, which another site can't win",
}

function questions(business: boolean): Record<string, DecisionQuestion> {
  return {
    intent: {
      type: 'choice',
      instructions:
        'What do people who search the keywords in `cluster.keywords` mostly want?',
      criteria: INTENTS,
    },
    page_type: {
      type: 'choice',
      instructions:
        'Which kind of page best answers the keywords in `cluster.keywords`, judging by the pages that rank for them in `cluster.top_pages`?',
      criteria: PAGE_TYPES,
    },
    ...(business
      ? {
          fits: {
            type: 'noul',
            instructions:
              'Would a page for the keywords in `cluster.keywords` on the site described in `business` bring searchers who could become its customers?',
          } satisfies DecisionQuestion,
        }
      : {}),
  }
}

const round = (value: number) => Math.round(value * 100) / 100

export async function runClusters(
  input: {
    keywords: string[]
    country: string
    offset: number
    detail: Detail
    // The target site's business context, for the fits label.
    business?: string | null
    // Why fits is empty when the target has no business context.
    fitsNote?: string
  },
  headers: Headers,
  options: {
    store?: ResearchStore | null
    inbox?: QueueInbox | null
    model?: DecisionModel | null
    // How long to wait for queued searches before saying to call again.
    waitMs?: number
    call: (offset: number) => string
  },
): Promise<CommandResult> {
  const keys = dataForSeoKeys(headers)
  const included = onIncludedUsage(headers)
  const keywords = [
    ...new Set(input.keywords.map((k) => k.trim()).filter(Boolean)),
  ].slice(0, CLUSTER_KEYWORDS)
  const store = options.store ?? null
  const scope = options.inbox?.scope ?? ''
  const key = await clusterRunKey(
    keys[0] ?? '',
    scope,
    input.country,
    input.keywords,
  )
  const saved = store ? await store.get(key).catch(() => null) : null
  const kept = saved ? (JSON.parse(saved) as RunState) : null
  const fresh = !kept || kept.alias !== undefined
  const state: RunState =
    kept && !fresh ? kept : { refs: {}, tops: {}, failed: [] }
  let cost = 0
  if (fresh) {
    const market = await dataForSeoMarket(
      keys,
      input.country,
      dataForSeoLanguage(input.country),
    )
    const sent = await sendTasks(
      keys,
      'organic',
      keywords.map((keyword) => ({
        keyword,
        depth: DEPTH,
        device: 'desktop',
        ...market,
        ...CHECKED_SERP,
        // Free on the queue, and gives real pages for Google's redirect
        // links, which otherwise only have a breadcrumb.
        resolve_goto_urls: true,
      })),
      { mode: 'standard', inbox: options.inbox, waitMs: 0 },
    )
    cost = sent.cost
    keywords.forEach((keyword, index) => {
      const ref = sent.refs[index]
      if (ref) state.refs[keyword] = ref
      else state.failed.push(keyword)
    })
    // Kept before the wait, so a call the client gives up on is still
    // read back by the next one.
    await store
      ?.put(key, JSON.stringify(state), RESEARCH_TTL_SECONDS)
      .catch(() => undefined)
  }
  const unread = keywords.filter(
    (k) => state.refs[k] && !state.tops[k] && !state.failed.includes(k),
  )
  if (unread.length) {
    const read = await readTasks(
      keys,
      unread.map((k) => state.refs[k] as string),
      {
        inbox: options.inbox,
        waitMs: options.waitMs ?? 20_000,
        ...(fresh ? { postedAt: Date.now() } : {}),
      },
    )
    for (const keyword of unread) {
      const task = read.ready.get(state.refs[keyword] as string)
      if (!task) continue
      if (task.status_code === DATAFORSEO_NO_RESULTS) {
        state.tops[keyword] = []
      } else if (task.status_code >= 40000) {
        state.failed.push(keyword)
      } else {
        const items =
          (task.result?.items as Record<string, unknown>[] | undefined) ?? []
        const rows = dataForSeoSerp(keyword, items)
          .rows.filter((row) => row.type !== 'featured_snippet')
          .slice(0, DEPTH)
        // Real URLs only: a breadcrumb such as "example.com › us › city"
        // can name many pages, so it would join keywords that share none.
        state.tops[keyword] = [
          ...new Set(
            rows
              .map((row) => overlapKey(row))
              .filter((key) => key.key && !key.breadcrumb)
              .map((key) => key.key),
          ),
        ]
      }
    }
    if (read.ready.size) {
      await store
        ?.put(key, JSON.stringify(state), RESEARCH_TTL_SECONDS)
        .catch(() => undefined)
    }
  }
  const costNote = included
    ? INCLUDED_NOTE
    : `DataForSEO cost: $${Math.round(cost * 10_000) / 10_000}.`
  const waiting = keywords.filter(
    (k) => state.refs[k] && !state.tops[k] && !state.failed.includes(k),
  )
  if (waiting.length) {
    const done = keywords.length - waiting.length
    return {
      text: [
        `Clustering ${keywords.length} keywords: ${done} of ${keywords.length} Google searches are back. They run on DataForSEO's standard queue, about 5 minutes on average and up to 45.`,
        `Call again with the same keywords to read the rest and get the clusters, at no cost: ${options.call(0)}.`,
        fresh ? costNote : 'This read cost nothing.',
      ].join('\n\n'),
      data: {
        provider: 'dataforseo',
        action: 'serp_overlap',
        costUsd: cost,
        keywords: keywords.length,
        ready: done,
        waiting: waiting.length,
      },
    }
  }

  const clusters = clusterKeywords(keywords, state.tops)
  const business = input.business?.trim().slice(0, BUSINESS_CHARACTERS) || null
  const runner = options.model ? new DecisionRunner(options.model) : null
  const labels = runner
    ? await Promise.all(
        clusters.map((members) =>
          runner.ask({
            state: {
              ...(business ? { business } : {}),
              cluster: {
                keywords: members.slice(0, 20),
                top_pages: state.tops[members[0] as string] ?? [],
              },
            },
            questions: questions(Boolean(business)),
          }),
        ),
      )
    : []
  const rows = clusters.map((members, index) => {
    const answers = labels[index]?.answers ?? {}
    const choice = (id: string) => {
      const answer = answers[id]
      return answer?.type === 'choice' ? answer : null
    }
    const fits = answers.fits
    return {
      cluster: index + 1,
      head: members[0] as string,
      keywords: members.length,
      intent: choice('intent')?.choice ?? null,
      intent_confidence: choice('intent')
        ? round(choice('intent')?.confidence ?? 0)
        : null,
      page_type: choice('page_type')?.choice ?? null,
      page_type_confidence: choice('page_type')
        ? round(choice('page_type')?.confidence ?? 0)
        : null,
      fits: fits?.type === 'noul' ? round(fits.noul) : null,
      members: members.join('; '),
    }
  })
  const usage: DecisionUsage | null = runner?.usage() ?? null
  const failedLabels = runner ? labels.filter((label) => !label).length : 0
  const noResults = keywords.filter((k) => state.tops[k]?.length === 0)
  const singles = rows.filter((row) => row.keywords === 1).length
  const notes = [
    `${clusters.length} clusters from ${keywords.length - state.failed.length - noResults.length} keywords, from Google's top ${DEPTH} results on desktop. A keyword joins a cluster when at least ${CLUSTER_SHARED} of its top ${DEPTH} pages are the same as the cluster's first keyword's, so each cluster is one page to build and its keywords are sections or wordings of it. Each cluster is named after its first keyword in the order given, so pass keywords by search volume, highest first. ${singles} ${singles === 1 ? 'keyword shares' : 'keywords share'} too few pages with any other to join a cluster. Search results are one snapshot, so treat a keyword near the line as a judgement call.`,
    ...(noResults.length
      ? [`Google showed no results for: ${noResults.join(', ')}.`]
      : []),
    ...(state.failed.length
      ? [`Not clustered, the search failed: ${state.failed.join(', ')}.`]
      : []),
    runner
      ? `intent, page_type${business ? ' and fits' : ''} are TypeSafe's Jev judgements from each cluster's keywords and top pages${business ? ' and the business context' : ''}, with how sure it was (fits is the probability, 0 to 1). They are labels to review, not data.${failedLabels ? ` ${failedLabels} clusters have no labels: the model did not answer.` : ''}`
      : 'No decision model is set up here, so the clusters have no intent or page type labels.',
    ...(runner && !business && input.fitsNote ? [input.fitsNote] : []),
    fresh ? costNote : 'Read back from the earlier run at no cost.',
  ]
  return {
    text: rowsText({
      title: `dataforseo serp_overlap clusters, ${input.country}.`,
      rows,
      offset: input.offset,
      limit: input.detail === 'full' ? Math.max(rows.length, 1) : 50,
      detail: input.detail,
      notes,
      more: options.call,
    }),
    data: {
      provider: 'dataforseo',
      action: 'serp_overlap',
      costUsd: cost,
      keywords: keywords.length,
      failed: state.failed,
      noResults,
      rows,
      ...(usage ? { decisionUsage: usage } : {}),
    },
  }
}
