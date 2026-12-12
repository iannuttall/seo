import { z } from 'zod'
import { aiQueriesReport } from '../analyze/ai-queries.js'
import { queryShape } from '../analyze/query-shape.js'
import { brandTerms, isBrandQuery, registrableDomain } from '../brand.js'
import type { Detail } from './present.js'
import type { AnswerKeep } from './progress-answers.js'
import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
  workersResearchStore,
} from './research-cache.js'
import { marketLanguage } from './research-location.js'
import { dataForSeoCountry } from './research-place.js'
import {
  DATAFORSEO_ENGINE_FAILED,
  DATAFORSEO_NO_RESULTS,
  DATAFORSEO_NOT_READY,
  type DataForSeoQueued,
  dataForSeoGet,
  dataForSeoKeys,
  dataForSeoLanguage,
  dataForSeoList,
  dataForSeoPost,
} from './research-providers.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import { dateWindow } from './shared.js'
import { type CommandDeps, CommandError, type CommandResult } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage, USAGE_MARKUP } from './usage.js'

// Whether AI answers cite or mention a site, for the questions people
// already ask AI about it: the top AI-shaped questions in the site's own
// Search Console, or up to 10 questions the person gives. One answer per
// question and engine, from the person's own DataForSEO account.
//
// Questions go in DataForSEO's queue (one request per engine), not its live
// endpoints: a live answer takes up to a minute, and a Cloudflare Worker can
// only wait on six requests at once, so 30 live calls outlast any MCP
// client. Queued answers are read back until waitSeconds runs out; any
// still in the queue are returned as task ids, already paid for, to read
// later at no cost. A run is remembered for the UTC day by its questions,
// country and key, so asking the same questions again that day reads the
// first run back for free instead of paying twice.

export const AI_ANSWER_QUESTIONS = 10
// The most questions one run asks when they are given: more than the
// default only when the person chooses to pay for them.
export const AI_ANSWER_MAX_QUESTIONS = 30
// DataForSEO takes at most this many tasks in one request, and each engine
// is one request, so questions times samples stays within it.
const ASKS_PER_ENGINE = 100
// DataForSEO's queue price for one question across the four engines, and
// the same on SEO Skill's usage.
export const AI_ANSWER_QUESTION_USD = 0.0096
export const AI_ANSWER_QUESTION_USAGE_USD =
  AI_ANSWER_QUESTION_USD * USAGE_MARKUP

// What a check of this many questions costs, once and weekly for a month,
// for the agent to tell the person before it runs.
export function aiAnswerCostLine(questions: number): string {
  const usd = (n: number) => `$${n.toFixed(2)}`
  const run = questions * AI_ANSWER_QUESTION_USD
  const usage = questions * AI_ANSWER_QUESTION_USAGE_USD
  return `${questions} questions cost about ${usd(run)} a check on the person's own DataForSEO key, or ${usd(usage)} of SEO Skill usage, so about ${usd(run * 4.33)} or ${usd(usage * 4.33)} a month checked weekly. A check of the same questions and country is read back free for 6 days, so the weekly audit and a scheduled report never both pay for it.`
}
// The typical error, in points, of a share of answers measured on this many
// different questions: SISTRIX's measure from 10,826 series (±9.5 points at
// 20 prompts, ±4.2 at 100), about two checks in three within it. It is the
// spread of a share near 25%, so it shrinks only with more questions, not
// more runs of the same ones.
export const marginPoints = (questions: number) =>
  questions ? Math.round(43 / Math.sqrt(questions)) : null

// The line under a share comparison that says what its margin means.
export const MARGIN_NOTE =
  '±: the typical error of a share measured on that many questions (SISTRIX: about ±10 points at 20 questions, ±8 at 30, ±5 at 70). A change smaller than it is not a trend; more questions narrow it, asking the same ones again does not.'

// The most times one question is asked of each engine in a run.
export const AI_ANSWER_SAMPLES = 5
// The most domains one brand is checked under: the target and the rest.
export const AI_ANSWER_DOMAINS = 5
const QUESTION_DAYS = 90

// What an engine showed: the answer as Markdown, the URLs it cited (never
// pages it only looked at), the model DataForSEO says answered, and the web
// searches it ran (null when the engine does not report them).
type Shown = {
  markdown: string
  sources: string[]
  model: string | null
  searches: string[] | null
}

// Where and in which language an engine is asked: the location code from
// DataForSEO's own list.
type Market = { language_code: string; location_code: number }

type Engine = {
  name: string
  // What the engine name means here, for the notes.
  means: string
  // Queues tasks; get + id reads one back.
  post: string
  get: string
  // DataForSEO's free list of the languages this engine takes.
  languages: string
  // An app scraper's own free list of countries; it is asked only in
  // those. Google's engines take any country.
  locations?: string
  task: (question: string, market: Market) => Record<string, unknown>
  // What the engine showed, or null when it showed no AI answer.
  shown: (result: Record<string, unknown>) => Shown | null
  // Whether DataForSEO reports the searches the engine ran.
  searches: boolean
}

type Item = Record<string, unknown>
const list = (value: unknown) => (Array.isArray(value) ? (value as Item[]) : [])
const urls = (items: Item[]) =>
  items.map((item) => item.url).filter((url) => typeof url === 'string')

// Google AI Mode and AI Overviews: the ai_overview block, its Markdown, and
// the references on it and on each of its parts.
const overview = (result: Item): Shown | null => {
  const block = list(result.items).find((item) => item.type === 'ai_overview')
  if (!block) return null
  const parts = list(block.items)
  return {
    markdown:
      typeof block.markdown === 'string'
        ? block.markdown
        : parts.map((part) => String(part.markdown ?? '')).join('\n'),
    sources: urls([
      ...list(block.references),
      ...parts.flatMap((part) => list(part.references)),
    ]),
    model: null,
    searches: null,
  }
}

const ENGINES: Engine[] = [
  {
    name: 'chatgpt',
    means: 'a ChatGPT search, read by DataForSEO',
    post: 'v3/ai_optimization/chat_gpt/llm_scraper/task_post',
    get: 'v3/ai_optimization/chat_gpt/llm_scraper/task_get/advanced/',
    languages: 'v3/ai_optimization/chat_gpt/llm_scraper/languages',
    locations: 'v3/ai_optimization/chat_gpt/llm_scraper/locations',
    // Web search is not forced: a forced search costs the same but makes
    // ChatGPT search, and cite, questions it answers from memory for a
    // person. With no search it reports no fan-out searches.
    task: (question, market) => ({ keyword: question, ...market }),
    shown: (result) => {
      const markdown =
        typeof result.markdown === 'string' ? result.markdown : ''
      const sources = urls(list(result.sources))
      if (!markdown && !sources.length) return null
      return {
        markdown,
        sources,
        model: typeof result.model === 'string' ? result.model : null,
        searches: [
          ...new Set(
            (Array.isArray(result.fan_out_queries)
              ? result.fan_out_queries
              : []
            )
              .filter((query): query is string => typeof query === 'string')
              .map((query) => query.trim())
              .filter(Boolean),
          ),
        ],
      }
    },
    searches: true,
  },
  {
    name: 'gemini',
    means: 'the Gemini app, read by DataForSEO',
    post: 'v3/ai_optimization/gemini/llm_scraper/task_post',
    get: 'v3/ai_optimization/gemini/llm_scraper/task_get/advanced/',
    languages: 'v3/ai_optimization/gemini/llm_scraper/languages',
    locations: 'v3/ai_optimization/gemini/llm_scraper/locations',
    task: (question, market) => ({ keyword: question, ...market }),
    // The answer as Markdown and the sources Gemini cited.
    shown: (result) => {
      const markdown =
        typeof result.markdown === 'string' ? result.markdown : ''
      const sources = urls(list(result.sources))
      if (!markdown && !sources.length) return null
      return {
        markdown,
        sources,
        model: typeof result.model === 'string' ? result.model : null,
        searches: null,
      }
    },
    searches: false,
  },
  {
    name: 'google_ai_mode',
    means: 'Google AI Mode',
    post: 'v3/serp/google/ai_mode/task_post',
    get: 'v3/serp/google/ai_mode/task_get/advanced/',
    languages: 'v3/serp/google/ai_mode/languages',
    task: (question, market) => ({ keyword: question, ...market }),
    shown: overview,
    searches: false,
  },
  {
    name: 'google_ai_overview',
    means: 'the AI Overview on a Google search',
    post: 'v3/serp/google/organic/task_post',
    get: 'v3/serp/google/organic/task_get/advanced/',
    languages: 'v3/serp/google/languages',
    task: (question, market) => ({
      keyword: question,
      depth: 10,
      load_async_ai_overview: true,
      // On high priority DataForSEO leaves the Overview's sources as
      // Google redirect links unless asked, and a citation can't be read
      // from those. Same price; the answer takes up to 40 seconds longer.
      resolve_goto_urls: true,
      ...market,
    }),
    shown: overview,
    searches: false,
  },
]

// How many engines each question is asked of.
export const AI_ANSWER_ENGINES = ENGINES.length
// Their names, to ask only some of them.
export const AI_ANSWER_ENGINE_NAMES = ENGINES.map((engine) => engine.name) as [
  string,
  ...string[],
]

// seo_research's ai_answers options.
export const AI_ANSWER_INPUTS = {
  samples: z
    .number()
    .int()
    .min(1)
    .max(AI_ANSWER_SAMPLES)
    .optional()
    .describe(
      'ai_answers only: how many times to ask each question, to report how often answers cite or mention the site. Each sample costs a full run.',
    ),
  engines: z
    .array(z.enum(AI_ANSWER_ENGINE_NAMES))
    .min(1)
    .max(AI_ANSWER_ENGINES)
    .optional()
    .describe(
      `ai_answers only: ask only these engines (${AI_ANSWER_ENGINE_NAMES.join(', ')}), such as the ones an answer failed on. Default: all four.`,
    ),
}

// The answer's own words: citation pills such as [1](url) or
// [example.com](url) and bare links go, so a citation is never also counted
// as a mention by name.
function prose(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\(https?:\/\/[^)]*\)/g, (_, label: string) =>
      /^\s*(\d+|[\w-]+(\.[\w-]+)+)\s*$/.test(label) ? ' ' : label,
    )
    .replace(/https?:\/\/\S+/g, ' ')
}

function onSite(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === domain || host.endsWith(`.${domain}`)
  } catch {
    return false
  }
}

type Answer = {
  // Each other site's result for the same answer, by its domain, when the
  // run was asked to judge others.
  others?: Record<string, AnswerResult>
  result: AnswerResult
  cited_url: string | null
  // For a mentioned answer, the domain or brand name its text names.
  mentioned_as: string | null
  // Where the answer's text first mentions the site, as a character
  // offset, to order it among the other sites judged on the same answer.
  mentioned_at?: number | null
  // The old name of mentioned_at, kept with the same value until 1.0.0.
  named_at?: number | null
  // The sites judged on this answer that its text mentions, first
  // mentioned first, by domain.
  order?: string[]
  // The other sites the answer cites, by host, up to MAX_SOURCES, and the
  // first page it cites on each, in the same order.
  sources: string[]
  source_urls: string[]
  // The model DataForSEO reports for the answer, when it reports one.
  model: string | null
  // The start of the answer's own words, up to EXCERPT_CHARS, to check
  // what it says about the business, such as a price or a feature.
  excerpt: string | null
  // The web searches the engine ran for the answer: [] when it reported
  // none, null when it was not read or the engine does not report them.
  searches: string[] | null
  answered_at: string | null
  error?: string
}

type AnswerResult =
  | 'cited'
  | 'mentioned'
  | 'neither'
  | 'no_answer'
  | 'pending'
  | 'unavailable'

const MAX_SOURCES = 8
const EXCERPT_CHARS = 600
// Results that say what the answer showed.
const READ = new Set(['cited', 'mentioned', 'neither', 'no_answer'])
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

// Placeholder domains answers write into examples, such as
// https://yourdomain.com/llms.txt. They are never a cited site, a citation
// or a mention.
const PLACEHOLDERS = ['example.com', 'example.org', 'example.net']
const PLACEHOLDER = /^your-?(domain|site|url|website|company|blog)(\.[a-z]+)?$/
const isPlaceholder = (host: string) =>
  PLACEHOLDER.test(host) ||
  PLACEHOLDERS.some((name) => host === name || host.endsWith(`.${name}`))

// Hosts that show up in answers without being a source: DataForSEO's own
// API, image hosts and CDNs, and placeholder domains.
const NOT_SOURCES = [
  'dataforseo.com',
  'images.openai.com',
  'gstatic.com',
  'googleusercontent.com',
  'ggpht.com',
]
// An image, or a Google redirect link DataForSEO did not follow, which
// hides the cited site.
const NOT_PAGE =
  /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)|^https?:\/\/(www\.)?google\.[a-z.]+\/(goto|url)\?/i
const isSource = (url: string) => {
  const host = hostOf(url)
  if (!host || NOT_PAGE.test(url) || isPlaceholder(host)) return false
  return !NOT_SOURCES.some((name) => host === name || host.endsWith(`.${name}`))
}

const empty = {
  cited_url: null,
  mentioned_as: null,
  sources: [],
  source_urls: [],
  model: null,
  excerpt: null,
  searches: null,
  answered_at: null,
}

// The start of an answer's own words, cut at a word.
function excerptOf(text: string): string | null {
  const clean = text
    .replace(/[#*_>`|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return null
  if (clean.length <= EXCERPT_CHARS) return clean
  const cut = clean.slice(0, EXCERPT_CHARS)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), EXCERPT_CHARS / 2))}…`
}

// The site an answer is judged for: every domain a citation can be on, and
// the domains and brand names its text can mention it by.
export type Site = { domains: string[]; names: string[]; terms: string[] }

// The site an answer is judged for, from its domain, its other domains and
// the brand names that count as a mention (default: each domain's name).
export function siteFor(target: string, also: string[], brand: string[]): Site {
  const domain = registrableDomain(target)?.domain
  if (!domain) {
    throw new CommandError(
      'INVALID_INPUT',
      `ai_answers needs a site with a domain, not "${target}".`,
    )
  }
  const domains = [domain]
  for (const value of also) {
    const other = registrableDomain(value)?.domain
    if (!other) {
      throw new CommandError(
        'INVALID_INPUT',
        `ai_answers takes domains in also, not "${value}".`,
      )
    }
    if (!domains.includes(other)) domains.push(other)
  }
  if (domains.length > AI_ANSWER_DOMAINS) {
    throw new CommandError(
      'INVALID_INPUT',
      `ai_answers takes up to ${AI_ANSWER_DOMAINS - 1} other domains in also.`,
    )
  }
  // A placeholder, such as example.com, is never cited or mentioned.
  const names = domains.filter((name) => !isPlaceholder(name))
  return {
    domains,
    names,
    terms: brandTerms({ domains: names, names: brand }).terms,
  }
}

// The competitors in the business context of the target's site, or none
// when it is not one of the person's sites or has no business context.
async function contextCompetitors(
  input: { site: string; resolveSite?: (target: string) => Promise<string> },
  deps: Pick<CommandDeps, 'context'>,
) {
  if (!input.resolveSite || !deps.context || !input.site) return []
  // Loaded here: progress.js imports this module, and context.js reads
  // AI_ANSWER_QUESTIONS when it loads, so a static import is a cycle.
  const { contextDefinition } = await import('./progress.js')
  const site = await input.resolveSite(input.site).catch(() => null)
  const context = site ? await deps.context.read(site).catch(() => null) : null
  return site && context
    ? (contextDefinition(site, context).definition.competitors ?? [])
    : []
}

// The site's place among the sites an answer names, such as "2 of 3".
function placeOf(order: string[] | undefined, domain: string): string | null {
  const at = order?.indexOf(domain) ?? -1
  return order && at >= 0 ? `${at + 1} of ${order.length}` : null
}

// What a finished task says about the site.
function judge(engine: Engine, task: DataForSeoQueued, site: Site): Answer {
  if (task.status_code === DATAFORSEO_NO_RESULTS) {
    return { result: 'no_answer', ...empty }
  }
  if (task.status_code >= 40000 || !task.result) {
    return {
      result: 'unavailable',
      ...empty,
      error: `dataforseo: ${task.status_message}`.slice(0, 200),
    }
  }
  const answered_at = String(task.result.datetime ?? '').slice(0, 10) || null
  const shown = engine.shown(task.result)
  if (!shown) return { result: 'no_answer', ...empty, answered_at }
  // Links written into the answer count as sources too, without the
  // punctuation around them, such as a closing backtick or full stop.
  const linked = (shown.markdown.match(/https?:\/\/[^\s)\]]+/g) ?? []).map(
    (url) => url.replace(/[`'"‘’“”()[\]{}<>.,;:!?*]+$/, ''),
  )
  // Every citation, for the site or another, comes from this one list, so
  // an image, a CDN or a placeholder link (such as a ChatGPT thumbnail on
  // images.openai.com) is never one.
  const all = [...shown.sources, ...linked].filter(isSource)
  const onTarget = (url: string) =>
    site.domains.some((domain) => onSite(url, domain))
  const cited = all.find(onTarget) ?? null
  // A text fragment (#:~:text=) only highlights a passage, so the same
  // page with another fragment is the same page.
  const pages = new Map<string, string>()
  for (const url of all) {
    const host = hostOf(url)
    if (host && !onTarget(url) && !pages.has(host)) {
      pages.set(host, url.replace(/#:~:.*$/, ''))
    }
  }
  const sources = [...pages.keys()].slice(0, MAX_SOURCES)
  const text = prose(shown.markdown)
  const base = {
    cited_url: cited,
    mentioned_as: null,
    sources,
    source_urls: sources.map((host) => pages.get(host) as string),
    model: shown.model,
    excerpt: excerptOf(text),
    searches: shown.searches,
    answered_at,
  }
  const lower = text.toLowerCase()
  const mentioned_at = firstMentioned(text, lower, site)
  const at = { mentioned_at, named_at: mentioned_at }
  if (cited) return { result: 'cited', ...base, ...at }
  const mentioned_as =
    site.names.find((name) => lower.includes(name)) ??
    site.terms.find((term) => isBrandQuery(text, [term])) ??
    null
  return {
    result: mentioned_as ? 'mentioned' : 'neither',
    ...base,
    mentioned_as,
    ...at,
  }
}

// Where the text first mentions the site: a domain, or a brand term as a
// word of its own. A name the brand check finds only another way, such as
// a plural, counts as mentioned at the end.
export function firstMentioned(
  text: string,
  lower: string,
  site: Site,
): number | null {
  const found = [
    ...site.names.map((name) => lower.indexOf(name)),
    ...site.terms.map((term) =>
      lower.search(
        new RegExp(
          `(?<![\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
          'u',
        ),
      ),
    ),
  ].filter((at) => at >= 0)
  if (found.length) return Math.min(...found)
  return site.terms.some((term) => isBrandQuery(text, [term]))
    ? lower.length
    : null
}

// The market for each engine, checked against DataForSEO's free location
// and language lists before any paid call. A string says why an engine
// cannot be asked.
async function marketsFor(
  keys: string[],
  country: string,
): Promise<Map<string, Market | string>> {
  const code = country.toUpperCase()
  const language = marketLanguage(country, dataForSeoLanguage(country))
  // Engines without their own list use Google's, read here only when
  // ChatGPT's list lacks the country.
  const google = async () =>
    dataForSeoCountry(keys, country).catch((error: unknown) => {
      if (error instanceof CommandError && error.code === 'INVALID_INPUT') {
        return null
      }
      throw error
    })
  const [locations, languages] = await Promise.all([
    Promise.all(
      ENGINES.map((engine) =>
        engine.locations ? dataForSeoList(keys, engine.locations) : [],
      ),
    ),
    Promise.all(
      ENGINES.map((engine) => dataForSeoList(keys, engine.languages)),
    ),
  ])
  const placeIn = (rows: Record<string, unknown>[] | undefined) =>
    rows?.find(
      (row) => row.location_type === 'Country' && row.country_iso_code === code,
    )
  // Google's engines use ChatGPT's location code when it has the country.
  const shared =
    placeIn(locations[0]) ??
    (ENGINES.some((engine) => !engine.locations) ? await google() : null)
  return new Map(
    ENGINES.map((engine, index) => {
      const place = engine.locations ? placeIn(locations[index]) : shared
      if (!place) {
        return [
          engine.name,
          `DataForSEO's ${engine.means.replace(/, read by DataForSEO$/, '')} has no data for country "${country}".`,
        ]
      }
      const where = { location_code: Number(place.location_code) }
      const known = (languages[index] ?? []).some(
        (row) => row.language_code === language,
      )
      return [
        engine.name,
        known
          ? { ...where, language_code: language }
          : `DataForSEO's ${engine.name} has no "${language}" language, the language used for country "${country}".`,
      ]
    }),
  )
}

const usd = (value: number) => Math.round(value * 10_000) / 10_000

// The same tasks are read back in rounds: the first after FIRST_WAIT_MS
// (queued answers took 13 to 18 seconds in testing), then every
// ROUND_WAIT_MS until waitSeconds is used up.
const FIRST_WAIT_MS = 10_000
const ROUND_WAIT_MS = 5_000
export const AI_ANSWER_WAIT_SECONDS = 40
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

// A queued answer, as "<engine>:<DataForSEO task id>".
const TASK_PATTERN = /^([a-z_]+):([0-9a-f-]{20,64})$/
export const AI_ANSWER_TASK_PATTERN = TASK_PATTERN

type Row = {
  question: string
  impressions: number | null
  engine: string
  task: string | null
  // The answer's task, kept after it is read, so later pages read it back
  // for free instead of asking again.
  ref: string | null
  cost_usd: number
} & Answer

const TOP_SEARCHES = 15

// The searches column: the searches, "none returned" when the engine
// reported none, "not available" for an engine that never reports them,
// and blank for an answer not read.
function searchesText(row: Row): string | null {
  const engine = ENGINES.find((item) => item.name === row.engine)
  if (engine && !engine.searches) return 'not available'
  if (row.searches === null) return null
  return row.searches.length ? row.searches.join('; ') : 'none returned'
}

type Waiting = {
  row: Row
  engine: Engine
  id: string
}

// Names the answers the engine failed on and how to ask just those again.
function failedNote(failed: Row[]): string {
  const pairs = failed.map((row) => `"${row.question}" in ${row.engine}`)
  const questions = [...new Set(failed.map((row) => row.question))]
  const engines = [...new Set(failed.map((row) => String(row.engine)))]
  return `${failed.length === 1 ? 'One answer' : `${failed.length} answers`} failed on the engine's side after DataForSEO's own retries: ${pairs.slice(0, 10).join(', ')}${pairs.length > 10 ? `, and ${pairs.length - 10} more` : ''}. DataForSEO does not charge for them, so they cost nothing. To ask just these again, call ai_answers with the same target, keywords ${JSON.stringify(questions)}, engines ${JSON.stringify(engines)} and refresh true${questions.length > 1 && engines.length > 1 ? '; that asks each of these questions on each of these engines' : ''}.`
}

export async function runAiAnswers(
  input: {
    site: string
    country: string
    detail: Detail
    offset: number
    // Questions to ask instead of the site's Search Console questions. With
    // these, the site can be any domain, such as a competitor's.
    questions?: string[]
    // Answers queued by an earlier run, to read back instead of asking.
    tasks?: string[]
    // How long to wait for queued answers before returning the rest as
    // tasks. Default AI_ANSWER_WAIT_SECONDS.
    waitSeconds?: number
    // Other domains of the same brand, such as claude.ai beside
    // claude.com: a citation to any of them counts as citing the site.
    also?: string[]
    // The names that count as a mention. Default: each domain's name, such
    // as "datadoghq" for datadoghq.com.
    brand?: string[]
    // Other sites, such as competitors, to judge on the same answers: each
    // row's others has their result by domain.
    others?: { domain: string; brand?: string[] }[]
    // Finds the target's site, so the competitors in its business context
    // are judged on the same answers when others is not given.
    resolveSite?: (target: string) => Promise<string>
    // Where today's runs are remembered. Default: the Workers cache, where
    // there is one.
    store?: ResearchStore | null
    // Ask again and pay, even when the same questions were asked today.
    refresh?: boolean
    // How many times each question is asked of each engine, to report how
    // often an answer cites or mentions the site. Default 1; each costs a run.
    samples?: number
    // Only these engines, by name, such as ['chatgpt']. Default: all four.
    engines?: string[]
    // DataForSEO's standard queue: cheaper, but answers take minutes, so
    // only for a caller that reads them back later, such as a scheduled
    // check. Default: high priority.
    standard?: boolean
    // Every row in data, not one page, for a caller that keeps the whole
    // run, such as a tracking check of up to 30 questions.
    allRows?: boolean
    // Keeps the check in the site's history and returns lines that say how
    // it compares with the checks before it (answerKeeper).
    keep?: AnswerKeep
  },
  headers: Headers,
  deps: Pick<CommandDeps, 'searchAnalytics' | 'context'>,
  // How to ask for the next page: the same target with these tasks, which
  // reads every answer back at no cost instead of asking again.
  more: (offset: number, tasks: string[]) => string,
): Promise<CommandResult> {
  const keys = dataForSeoKeys(headers)
  const site = siteFor(input.site, input.also ?? [], input.brand ?? [])
  const { domains, names } = site
  const brand = [
    ...new Set((input.brand ?? []).map((b) => b.trim()).filter(Boolean)),
  ]
  // Other sites judged on the same answers, at no extra cost.
  const others = (input.others ?? (await contextCompetitors(input, deps))).map(
    (other) => ({
      domain: other.domain,
      site: siteFor(other.domain, [], other.brand ?? []),
    }),
  )
  const given = [
    ...new Set((input.questions ?? []).map((q) => q.trim()).filter(Boolean)),
  ]
  if (given.length > AI_ANSWER_MAX_QUESTIONS) {
    throw new CommandError(
      'INVALID_INPUT',
      `ai_answers takes up to ${AI_ANSWER_MAX_QUESTIONS} questions, not ${given.length}.`,
    )
  }
  const samples = input.samples ?? 1
  if (
    !Number.isInteger(samples) ||
    samples < 1 ||
    samples > AI_ANSWER_SAMPLES
  ) {
    throw new CommandError(
      'INVALID_INPUT',
      `ai_answers takes 1 to ${AI_ANSWER_SAMPLES} samples, not ${samples}.`,
    )
  }
  if (given.length * samples > ASKS_PER_ENGINE) {
    throw new CommandError(
      'INVALID_INPUT',
      `ai_answers asks at most ${ASKS_PER_ENGINE} questions times samples in one run; ${given.length} questions take up to ${Math.floor(ASKS_PER_ENGINE / given.length)} samples.`,
    )
  }
  // Tasks the person passed, to read back.
  const asked = [...new Set(input.tasks ?? [])]
  const range = dateWindow({}, QUESTION_DAYS)
  const rows: Row[] = []
  const waiting: Waiting[] = []
  // Answers the engine failed on, which DataForSEO does not charge for.
  const failed: Row[] = []
  const blank = (question: string, impressions: number | null) => ({
    question,
    impressions,
    task: null,
    ref: null,
    cost_usd: 0,
    ...empty,
  })

  let questions: { query: string; impressions: number | null }[] = []
  if (!asked.length) {
    if (given.length) {
      questions = given.map((query) => ({ query, impressions: null }))
    } else {
      const report = await aiQueriesReport(
        { site: input.site, ...range },
        deps.searchAnalytics,
      )
      // Only questions that stand on their own (the report's askable rows)
      // and do not use the brand's name, which may mean something else.
      const items = (report.items ?? []) as {
        query: string
        askable: boolean
        branded: boolean
        impressions: number
      }[]
      questions = items
        .filter((item) => item.askable && !item.branded)
        .slice(0, AI_ANSWER_QUESTIONS)
    }
  }
  // Today's run of the same questions, when there is one: its tasks are
  // read back at no cost instead of asking and paying again.
  const store = input.store === undefined ? workersResearchStore() : input.store
  const runKey = questions.length
    ? await researchKey([
        'ai_answers',
        keys,
        input.country,
        questions.map((question) => question.query).sort(),
        // One sample keeps the earlier key.
        ...(samples > 1 ? [samples] : []),
        // All four engines keeps the earlier key.
        ...(input.engines ? [[...input.engines].sort()] : []),
        new Date().toISOString().slice(0, 10),
      ])
    : null
  const earlier =
    runKey && store && !input.refresh
      ? await store
          .get(runKey)
          .then((text) => (text ? (JSON.parse(text) as string[]) : null))
          .catch(() => null)
      : null
  const reused = Boolean(earlier?.length)
  const tasks = reused ? (earlier as string[]) : asked
  const impressionsOf = new Map(
    questions.map((question) => [question.query, question.impressions]),
  )

  if (tasks.length) {
    // Reading back costs nothing; the tasks were paid for when queued.
    for (const value of tasks) {
      const match = TASK_PATTERN.exec(value)
      const engine = ENGINES.find((item) => item.name === match?.[1])
      if (!match || !engine) {
        throw new CommandError(
          'INVALID_INPUT',
          `"${value}" is not an ai_answers task. Tasks look like <engine>:<id>, with the engine one of ${ENGINES.map((item) => item.name).join(', ')}.`,
        )
      }
      const row: Row = {
        ...blank('', null),
        engine: engine.name,
        result: 'pending',
        task: value,
        ref: value,
      }
      rows.push(row)
      waiting.push({ row, engine, id: match[2] as string })
    }
  } else {
    const markets = questions.length
      ? await marketsFor(keys, input.country)
      : new Map<string, Market | string>()
    // Each question once per sample.
    const asks = questions.flatMap((question) =>
      Array.from({ length: samples }, () => question),
    )
    await Promise.all(
      ENGINES.filter(
        (engine) => !input.engines || input.engines.includes(engine.name),
      ).map(async (engine) => {
        const engineRows: Row[] = asks.map((question) => ({
          ...blank(question.query, question.impressions),
          engine: engine.name,
          result: 'unavailable',
        }))
        rows.push(...engineRows)
        if (!questions.length) return
        const market = markets.get(engine.name) ?? 'no market'
        // A market DataForSEO does not support is never sent, so it costs
        // nothing.
        if (typeof market === 'string') {
          for (const row of engineRows) row.error = market
          return
        }
        let queuedTasks: DataForSeoQueued[]
        try {
          queuedTasks = await dataForSeoPost(
            keys,
            engine.post,
            asks.map((question) => ({
              ...engine.task(question.query, market),
              // High priority: about 15 seconds instead of minutes.
              priority: input.standard ? 1 : 2,
            })),
          )
        } catch (error) {
          // A missing or rejected key stops the run; one engine failing
          // does not.
          if (error instanceof CommandError && error.code === 'NO_KEY') {
            throw error
          }
          for (const row of engineRows) {
            row.error =
              error instanceof Error ? error.message.slice(0, 200) : 'failed'
          }
          return
        }
        engineRows.forEach((row, index) => {
          const task = queuedTasks[index]
          row.cost_usd = task?.cost ?? 0
          if (!task || task.status_code >= 40000 || !task.id) {
            row.error = `dataforseo: ${task?.status_message ?? 'no task'}`
            return
          }
          row.result = 'pending'
          row.task = `${engine.name}:${task.id}`
          row.ref = row.task
          waiting.push({ row, engine, id: task.id })
        })
      }),
    )
    // Remembered before the wait, so a call the client gives up on is
    // still read back by the next one.
    if (runKey && store && waiting.length) {
      await store
        .put(
          runKey,
          JSON.stringify(waiting.map((item) => item.row.task)),
          RESEARCH_TTL_SECONDS,
        )
        .catch(() => undefined)
    }
  }

  // Read back in rounds until every answer is in or the wait is used up.
  const deadline =
    Date.now() + (input.waitSeconds ?? AI_ANSWER_WAIT_SECONDS) * 1000
  let pending = waiting
  let first = !tasks.length
  while (pending.length) {
    const pause = first ? FIRST_WAIT_MS : ROUND_WAIT_MS
    first = false
    if (!tasks.length || pending !== waiting) {
      if (Date.now() + pause > deadline) break
      await sleep(pause)
    }
    const still: Waiting[] = []
    await Promise.all(
      pending.map(async (item) => {
        try {
          const task = await dataForSeoGet(keys, `${item.engine.get}${item.id}`)
          if (!item.row.question) {
            item.row.question = String(task.data.keyword ?? '')
            item.row.impressions = impressionsOf.get(item.row.question) ?? null
          }
          if (DATAFORSEO_NOT_READY.has(task.status_code)) {
            still.push(item)
            return
          }
          const own = judge(item.engine, task, site)
          const judged = others.map(
            (other) =>
              [other.domain, judge(item.engine, task, other.site)] as const,
          )
          Object.assign(item.row, own, {
            task: null,
            ...(others.length
              ? {
                  others: Object.fromEntries(
                    judged.map(([domain, answer]) => [domain, answer.result]),
                  ),
                  order: [[domains[0] as string, own] as const, ...judged]
                    .filter(
                      ([, answer]) => typeof answer.mentioned_at === 'number',
                    )
                    .sort(
                      ([a, x], [b, y]) =>
                        (x.mentioned_at as number) -
                          (y.mentioned_at as number) || a.localeCompare(b),
                    )
                    .map(([domain]) => domain),
                }
              : {}),
          })
          if (DATAFORSEO_ENGINE_FAILED.has(task.status_code)) {
            item.row.cost_usd = 0
            failed.push(item.row)
          }
        } catch (error) {
          if (error instanceof CommandError && error.code === 'NO_KEY') {
            throw error
          }
          // A read that fails can be tried again later, so the task stays.
          still.push(item)
        }
      }),
    )
    pending = still
    if (tasks.length && Date.now() >= deadline) break
  }

  rows.sort(
    (a, b) =>
      a.question.localeCompare(b.question) ||
      ENGINES.findIndex((e) => e.name === a.engine) -
        ENGINES.findIndex((e) => e.name === b.engine),
  )
  const cost = usd(rows.reduce((sum, row) => sum + row.cost_usd, 0))
  const included = onIncludedUsage(headers)
  const count = (result: Answer['result']) =>
    rows.filter((row) => row.result === result).length
  const left = rows.filter((row) => row.task).map((row) => row.task as string)
  const refs = rows.flatMap((row) => (row.ref ? [row.ref] : []))
  // Every check joins the site's history, however the questions were
  // chosen; a failed write never fails the check.
  const kept =
    input.keep && rows.length
      ? await input
          .keep({
            country: input.country,
            questions: questions.map((question) => question.query),
            costUsd: cost,
            rows,
            tasks,
          })
          .catch((error: unknown) => ({
            lines: [
              `This check could not be kept in the site's history: ${error instanceof Error ? error.message : 'failed'}.`,
            ],
            kept: null,
          }))
      : null
  // Which other sites the answers cite, by how many answers cite each.
  const cites = new Map<string, number>()
  for (const row of rows) {
    for (const host of row.sources) cites.set(host, (cites.get(host) ?? 0) + 1)
  }
  const topCited = [...cites]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
  // The searches ChatGPT ran, by how many answers ran each.
  const searched = new Map<string, number>()
  for (const row of rows) {
    for (const query of row.searches ?? []) {
      const key = query.toLowerCase()
      searched.set(key, (searched.get(key) ?? 0) + 1)
    }
  }
  const topSearches = [...searched]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP_SEARCHES)
  const reporting = rows.filter((row) => row.searches !== null)
  const noSearches = reporting.filter((row) => !row.searches?.length).length
  const silent = ENGINES.filter((engine) => !engine.searches)
  const searchesNote = reporting.length
    ? `Searches ChatGPT ran, across ${reporting.length} ${reporting.length === 1 ? 'answer' : 'answers'}${noSearches ? ` (${noSearches} returned none: ChatGPT answered without searching)` : ''}: ${
        topSearches.length
          ? `${topSearches.map(([query, n]) => `"${query}" (${n})`).join(', ')}${searched.size > TOP_SEARCHES ? `, and ${searched.size - TOP_SEARCHES} more in the rows` : ''}.`
          : 'none returned.'
      } ${silent.map((engine) => engine.name).join(', ')} do not report their searches, so their searches column says not available.`
    : null
  // Share of voice: for the site and each other site judged on the same
  // answers, how many answers read cite it or name it, most first after
  // the site itself.
  const read = rows.filter((row) => READ.has(row.result))
  const voice = (domain: string, result: (row: Row) => string | undefined) => {
    const results = read.map(result).filter((r) => r && READ.has(r))
    return {
      domain,
      read: results.length,
      cited: results.filter((r) => r === 'cited').length,
      mentioned: results.filter((r) => r === 'mentioned').length,
      first: read.filter((row) => row.order?.[0] === domain).length,
    }
  }
  const named = (v: { cited: number; mentioned: number }) =>
    v.cited + v.mentioned
  const shareOfVoice = others.length
    ? [
        voice(domains[0] as string, (row) => row.result),
        ...others
          .map((other) =>
            voice(other.domain, (row) => row.others?.[other.domain]),
          )
          .sort(
            (a, b) => named(b) - named(a) || a.domain.localeCompare(b.domain),
          ),
      ]
    : []
  // With several samples of a question, how often each question and
  // engine's answers cite or mention the site: a rate, not one sample.
  const groups = new Map<string, Row[]>()
  for (const row of read) {
    const key = `${row.question}|${row.engine}`
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  const appears = (row: Row) =>
    row.result === 'cited' || row.result === 'mentioned'
  const rates = [...groups.values()].some((group) => group.length > 1)
    ? [...groups.values()].map((group) => ({
        question: group[0]?.question as string,
        engine: group[0]?.engine as string,
        read: group.length,
        appeared: group.filter(appears).length,
        cited: group.filter((row) => row.result === 'cited').length,
      }))
    : []
  const mixed = rates.filter((r) => r.appeared > 0 && r.appeared < r.read)
  const appeared = read.filter(appears).length
  const ratesNote = rates.length
    ? `Rate over the samples: cited or mentioned in ${appeared} of ${read.length} answers read (${Math.round((appeared / read.length) * 100)}%). ${
        mixed.length
          ? `The samples disagreed for ${mixed.length} of ${rates.length} question and engine pairs: ${mixed
              .slice(0, 10)
              .map(
                (r) =>
                  `"${r.question}" in ${r.engine} ${r.appeared} of ${r.read}`,
              )
              .join(
                ', ',
              )}${mixed.length > 10 ? `, and ${mixed.length - 10} more` : ''}.`
          : 'Every question and engine gave the same result in each sample.'
      }`
    : null
  const voiceNote = shareOfVoice.length
    ? `Share of voice, in ${read.length} ${read.length === 1 ? 'answer' : 'answers'} read: ${shareOfVoice.map((v) => `${v.domain} in ${named(v)} (cited ${v.cited}, mentioned ${v.mentioned}, mentioned first ${v.first})`).join(', ')}. place in each row is where the answer's text first mentions ${domains[0]} among these sites, such as 2 of 3; it counts only these sites, not every brand the answer mentions, and it is empty when the text doesn't mention ${domains[0]}. Competitors are judged on the same answers at no extra cost, by domain and the name beside it in the business context's "## Competitors".`
    : null
  const questionCount = new Set(rows.map((row) => row.question)).size
  const picked = `The top ${questionCount} askable questions in Search Console’s AI-shaped queries for ${range.startDate} to ${range.endDate}, by impressions. They are picked again on each call, so they can change; to check the same questions every time, list them under "## AI questions" in the site's business context.`
  const notes = [
    ...(kept?.lines ?? []),
    reused
      ? `${given.length ? 'These questions were' : `${picked} They were`} already asked today (UTC) with this DataForSEO key, so the ${tasks.length} answers from that run were read back at no cost. Pass refresh to ask again and pay.`
      : asked.length
        ? `${asked.length === 1 ? 'One answer' : `${asked.length} answers`} queued by an earlier run, read back at no cost.`
        : given.length
          ? `The ${given.length} questions you gave, asked as written. Impressions are blank because they don't come from Search Console.`
          : questionCount
            ? `${picked} No calls were made for other questions.`
            : `No askable questions in Search Console’s AI-shaped queries for ${range.startDate} to ${range.endDate}, so no answers were checked and nothing was spent.`,
    ...(rows.length
      ? [
          `Cited ${count('cited')}, mentioned ${count('mentioned')}, neither ${count('neither')}, no answer shown ${count('no_answer')}, unavailable ${count('unavailable')}, not ready ${count('pending')}. ${included ? INCLUDED_NOTE : `DataForSEO cost: $${cost}.`}`,
          ...(failed.length ? [failedNote(failed)] : []),
          ...(questionCount
            ? [
                `${questionCount} ${questionCount === 1 ? 'question' : 'questions'}: a share of these answers that cite or mention the site is accurate to about ±${marginPoints(questionCount)} points. ${MARGIN_NOTE}`,
              ]
            : []),
          ...(ratesNote ? [ratesNote] : []),
          ...(voiceNote ? [voiceNote] : []),
          ...(searchesNote ? [searchesNote] : []),
          ...(topCited.length
            ? [
                `Other sites these answers cite: ${topCited.map(([host, n]) => `${host} (${n})`).join(', ')}.`,
              ]
            : []),
          ...domains
            .filter((name) => !names.includes(name))
            .map(
              (name) =>
                `${name} is a placeholder domain that answers write into examples, so no answer counts as citing or mentioning it.`,
            ),
          'Each row is one sample of an answer that changes from run to run, not a ranking.',
          `cited: the answer lists or links a page on ${domains.join(', ')} or a subdomain. mentioned: no such source, but the answer text mentions ${[...names, ...site.terms].join(' or ') || 'nothing to match'}, a text match (brand names ${brand.length ? 'as given' : 'from the domain names; pass brand names to match others'}); mentioned_as is the one found. no_answer: the engine showed no AI answer for the question. sources: the other sites the answer cites, up to ${MAX_SOURCES}. model: the model DataForSEO reports for the answer, when it reports one.`,
          `Engines: ${ENGINES.map((engine) => `${engine.name} is ${engine.means}`).join('; ')}.`,
        ]
      : []),
  ]
  // First in every detail, full included, so the free read-back is never
  // missed and the questions are never asked and paid for again.
  const notReady = left.length
    ? `${left.length === 1 ? "One answer isn't" : `${left.length} answers aren't`} ready yet. They're paid for: in a minute, call ai_answers again with the same target and tasks ${JSON.stringify(left)} to read them at no cost (DataForSEO keeps them for 30 days).`
    : null
  const shown = rows.map((row) => ({
    question: row.question,
    shape: queryShape(row.question),
    impressions: row.impressions,
    engine: row.engine,
    result: row.result,
    cited_url: row.cited_url,
    mentioned_as: row.mentioned_as,
    ...(others.length
      ? {
          place: placeOf(row.order, domains[0] as string),
          competitors:
            Object.entries(row.others ?? {})
              .filter(([, r]) => r === 'cited' || r === 'mentioned')
              .map(([domain, r]) => `${domain} ${r}`)
              .join(', ') || null,
        }
      : {}),
    sources: row.sources.join(', '),
    searches: searchesText(row),
    model: row.model,
    // The answer's words only with detail full, to check its facts.
    ...(input.detail === 'full' ? { excerpt: row.excerpt } : {}),
    answered_at: row.answered_at,
    // Left out on included usage, which never shows what data costs.
    ...(included ? {} : { cost_usd: row.cost_usd }),
    task: row.task,
    error: row.error ?? null,
  }))
  return {
    text: rowsText({
      title: [`AI answers for ${input.site}, ${input.country}.`, notReady]
        .filter(Boolean)
        .join('\n\n'),
      rows: shown,
      offset: input.offset,
      limit: PAGE_SIZE,
      detail: input.detail,
      notes,
      more: (offset) => more(offset, refs),
    }),
    data: {
      provider: 'dataforseo',
      action: 'ai_answers',
      site: input.site,
      country: input.country,
      questionsFrom: asked.length
        ? { section: 'tasks' }
        : given.length
          ? { section: 'given' }
          : { section: 'ai-queries', ...range },
      questions: [...new Set(rows.map((row) => row.question))],
      // Where a citation counts as citing the site, and the brand names a
      // mention is matched by, with where they came from.
      domains,
      brandTerms: site.terms,
      brandTermsFrom: brand.length ? 'given' : 'domains',
      costUsd: cost,
      // Whether this read back today's earlier run of the same questions.
      reused,
      // The run this check was kept as in the site's history, and how many
      // checks of the same questions and country it has.
      kept: kept?.kept ?? null,
      pendingTasks: left,
      // Every answer's task: pass them as tasks to page through these
      // answers again at no cost.
      tasks: refs,
      // What each task queued by this call cost, and the tasks the engine
      // failed on, so the hosted server can give back a charge for a task
      // that failed after the call that paid for it.
      taskCosts: Object.fromEntries(
        rows.flatMap((row) =>
          row.ref && row.cost_usd > 0 ? [[row.ref, row.cost_usd]] : [],
        ),
      ),
      failedTasks: failed.flatMap((row) => (row.ref ? [row.ref] : [])),
      // The site and each competitor judged on the same answers.
      shareOfVoice,
      // With several samples: each question and engine's answers read, and
      // how many cite or mention the site.
      rates,
      citedSites: topCited.map(([host, answers]) => ({ host, answers })),
      searches: topSearches.map(([query, answers]) => ({ query, answers })),
      total: rows.length,
      offset: input.offset,
      rows: (input.allRows
        ? rows
        : rows.slice(input.offset, input.offset + PAGE_SIZE)
      ).map(({ error, ...row }) => (error ? { ...row, error } : row)),
    },
  }
}
