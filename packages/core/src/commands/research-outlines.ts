import {
  type DataForSeoMode,
  type QueueInbox,
  readTasks,
  sendTasks,
} from './dataforseo-queue.js'
import { outlinesText, type SerpOutline, serpOutlines } from './page-outline.js'
import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
} from './research-cache.js'
import {
  DATAFORSEO_NO_RESULTS,
  type DataForSeoQueued,
  dataForSeoKeys,
  dataForSeoLanguage,
  dataForSeoMarket,
  type ResearchDevice,
  research,
} from './research-providers.js'
import { CHECKED_SERP, dataForSeoSerp } from './research-serp.js'
import type { CommandResult } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage } from './usage.js'

// The outlines action: the H1 to H3 headings and word count of each
// keyword's top OUTLINE_TOP organic pages, for a content brief.
//
// DataForSEO returns Google's results as redirect links, and only it can
// follow them: Google answers most of them with HTTP 400 for anyone else.
// Following them in a live search takes 20 seconds to two minutes, longer
// than an MCP client waits. So each keyword is one search on DataForSEO's
// standard queue, which follows the links by default at 30% of the live
// price. A call waits a short while, then returns what is ready; the next
// call with the same keywords reads the rest back at no cost. Ahrefs
// returns real page URLs, so with provider ahrefs the pages are read now.

export const OUTLINE_KEYWORDS = 5
// Organic results asked for per search: enough for the top OUTLINE_TOP
// once AI Overviews and other blocks take a place.
const DEPTH = 10

// One run's state, kept for a day: each keyword's queued search, then its
// outlines once read, or the keyword in failed or none.
type RunState = {
  refs: Record<string, string>
  outlines: Record<string, SerpOutline[]>
  failed: string[]
  none: string[]
}

// The keywords a run reads: trimmed, each once, the first few.
export const outlineKeywords = (keywords: string[]) =>
  [...new Set(keywords.map((k) => k.trim()).filter(Boolean))].slice(
    0,
    OUTLINE_KEYWORDS,
  )

export const outlineRunKey = (
  credential: string,
  scope: string,
  country: string,
  device: ResearchDevice,
  keywords: string[],
) => researchKey(['outlines', credential, scope, country, device, keywords])

// Whether an earlier call queued and paid for this run, so this one only
// reads it back.
export async function outlineRunKept(
  store: ResearchStore | null | undefined,
  credential: string,
  scope: string,
  country: string,
  device: ResearchDevice,
  keywords: string[],
): Promise<boolean> {
  if (!store) return false
  const key = await outlineRunKey(
    credential,
    scope,
    country,
    device,
    outlineKeywords(keywords),
  )
  return Boolean(await store.get(key).catch(() => null))
}

// The queued Google search an outline is read from: real pages instead of
// Google's redirect links, and the Web-tab check every SERP task sends.
export function outlineTask(
  keyword: string,
  market: Record<string, unknown>,
  device: ResearchDevice = 'desktop',
): Record<string, unknown> {
  return {
    keyword,
    depth: DEPTH,
    device,
    ...market,
    ...CHECKED_SERP,
    resolve_goto_urls: true,
  }
}

// Queues one outline search per keyword. refs holds each one's reference,
// null where DataForSEO refused the task.
export async function queueOutlines(
  keys: string[],
  keywords: string[],
  country: string,
  options: {
    device?: ResearchDevice
    inbox?: QueueInbox | null
    mode?: DataForSeoMode
  } = {},
): Promise<{ refs: (string | null)[]; cost: number }> {
  const market = await dataForSeoMarket(
    keys,
    country,
    dataForSeoLanguage(country),
  )
  const sent = await sendTasks(
    keys,
    'organic',
    keywords.map((keyword) => outlineTask(keyword, market, options.device)),
    { mode: options.mode ?? 'standard', inbox: options.inbox, waitMs: 0 },
  )
  return { refs: sent.refs, cost: sent.cost }
}

// The outlines from a finished search: its top organic pages, each read
// live. none when Google showed no results, null when the search failed.
export async function outlinesFromTask(
  keyword: string,
  task: DataForSeoQueued,
): Promise<SerpOutline[] | 'none' | null> {
  if (task.status_code === DATAFORSEO_NO_RESULTS) return 'none'
  if (task.status_code >= 40000) return null
  const items =
    (task.result?.items as Record<string, unknown>[] | undefined) ?? []
  return serpOutlines(dataForSeoSerp(keyword, items).rows, [keyword])
}

export async function runOutlines(
  input: {
    keywords: string[]
    country: string
    device: ResearchDevice
    provider: string
  },
  headers: Headers,
  options: {
    store?: ResearchStore | null
    inbox?: QueueInbox | null
    // How long to wait for the queue before saying to call again.
    waitMs?: number
    call: (offset: number) => string
  },
): Promise<CommandResult> {
  const keywords = outlineKeywords(input.keywords)
  const { country, device } = input
  const title = `${input.provider} outlines, ${country} (${device}).`
  if (input.provider === 'ahrefs') {
    const found = await research('ahrefs', headers, {
      action: 'serp',
      keywords,
      target: '',
      country,
      depth: DEPTH,
      limit: DEPTH * keywords.length,
    })
    const outlines = await serpOutlines(found.rows, keywords)
    return {
      text: [
        title,
        outlinesText(outlines),
        "The pages are Ahrefs' last record of each results page, which can be some days old.",
        ...(found.missed.length
          ? [`Partial: Ahrefs failed for ${found.missed.join(', ')}.`]
          : []),
      ].join('\n\n'),
      data: { provider: 'ahrefs', action: 'outlines', country, outlines },
    }
  }
  const keys = dataForSeoKeys(headers)
  const store = options.store ?? null
  const scope = options.inbox?.scope ?? ''
  const key = await outlineRunKey(
    keys[0] ?? '',
    scope,
    country,
    device,
    keywords,
  )
  const saved = store ? await store.get(key).catch(() => null) : null
  const fresh = !saved
  const state: RunState = saved
    ? (JSON.parse(saved) as RunState)
    : { refs: {}, outlines: {}, failed: [], none: [] }
  const keep = () =>
    store
      ?.put(key, JSON.stringify(state), RESEARCH_TTL_SECONDS)
      .catch(() => undefined)
  let cost = 0
  if (fresh) {
    const sent = await queueOutlines(keys, keywords, country, {
      device,
      inbox: options.inbox,
    })
    cost = sent.cost
    keywords.forEach((keyword, index) => {
      const ref = sent.refs[index]
      if (ref) state.refs[keyword] = ref
      else state.failed.push(keyword)
    })
    // Kept before the wait, so a call the client gives up on is still
    // read back by the next one.
    await keep()
  }
  const open = () =>
    keywords.filter(
      (k) =>
        state.refs[k] &&
        !state.outlines[k] &&
        !state.failed.includes(k) &&
        !state.none.includes(k),
    )
  const unread = open()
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
    await Promise.all(
      unread.map(async (keyword) => {
        const task = read.ready.get(state.refs[keyword] as string)
        if (!task) return
        const outlines = await outlinesFromTask(keyword, task)
        if (outlines === 'none') state.none.push(keyword)
        else if (!outlines) state.failed.push(keyword)
        else state.outlines[keyword] = outlines
      }),
    )
    if (read.ready.size) await keep()
  }
  const costNote = onIncludedUsage(headers)
    ? INCLUDED_NOTE
    : `DataForSEO cost: $${Math.round(cost * 10_000) / 10_000}.`
  const outlines = keywords.flatMap((k) => state.outlines[k] ?? [])
  const waiting = open()
  const done = keywords.length - waiting.length
  return {
    text: [
      title,
      ...(outlines.length ? [outlinesText(outlines)] : []),
      ...(waiting.length
        ? [
            `${done} of ${keywords.length} Google searches are back. Still waiting: ${waiting.join(', ')}. The searches run on DataForSEO's queue so Google's redirect links can be followed to the real pages, which usually takes one to two minutes and can take longer. Call again with the same keywords to read the rest at no cost: ${options.call(0)}.`,
          ]
        : []),
      ...(state.none.length
        ? [`Google showed no results for: ${state.none.join(', ')}.`]
        : []),
      ...(state.failed.length
        ? [`No outlines, the search failed: ${state.failed.join(', ')}.`]
        : []),
      fresh ? costNote : 'Read back from the earlier call at no cost.',
    ].join('\n\n'),
    data: {
      provider: 'dataforseo',
      action: 'outlines',
      country,
      device,
      costUsd: cost,
      keywords: keywords.length,
      ready: done,
      waiting,
      failed: state.failed,
      noResults: state.none,
      outlines,
    },
  }
}
