import {
  type AiAnswersFound,
  type AiBreakdown,
  type AiPageReadiness,
  type AiReferrals,
  type AiSearchFree,
  type AiSearchPaid,
  type AiShareOfVoice,
  aiBotFetch,
  aiCrawlerAccess,
  aiSearchFixes,
  aiSearchQuestions,
  analyticsBeside,
  CommandError,
  type ContextStore,
  checkPages,
  dateWindow,
  earlierRange,
  indexStatusFrom,
  mcpCall,
  type PageFacts,
  pageReadiness,
  readPageText,
  SHARED_TOOLS,
  siteName,
} from '@seo/core/commands'
import { postEmail, takeEmailPlace } from './alerts/deliver.ts'
import { renderEmail } from './alerts/email.ts'
import { startOf } from './audit/scope.ts'
import { betaFlags, hasWeeklyAudit } from './beta.ts'
import { siteContext } from './context.ts'
import { settleCredit } from './credit.ts'
import { accountUrl, directory, signInHint } from './google.ts'
import { includedOn } from './included.ts'
import { spendable } from './meter.ts'
import { researchStore } from './research-store.ts'
import { runShared } from './shared-tool.ts'
import { accountsOf, keysOf } from './store.ts'

// The AEO readiness checker page
// (seoskill.dev/tools/aeo-readiness-checker). The free part reads the
// person's Search Console, Google Analytics and robots.txt. The paid part
// asks ChatGPT, Gemini, AI Mode and AI Overviews live and reads Google's AI
// Overview citations and the AI mentions database, through seo_research on
// the account's usage, so the $1 free credit pays for it as it would for an
// agent. A finished paid report is emailed once a day per site.

const RESEARCH = SHARED_TOOLS.find((tool) => tool.name === 'seo_research')
// Search Console questions and Google Analytics visits, against the 28
// days before.
const QUESTION_DAYS = 28
const CITATIONS = 10
// ai_answers pages of rows, read back free once the run is paid for.
const MAX_PAGES = 3
// Pages read live and inspected in Google for readiness, one URL
// Inspection call each from the property's 2,000 a day.
const READ_PAGES = 8
// The free report for a person and property, kept in this Worker's
// memory for a few minutes so the live check does not read the same pages
// and inspect them again. Never written anywhere.
const FREE_TTL_MS = 10 * 60_000
const FREE_MAX = 100
const freeCache = new Map<string, { at: number; parts: FreeParts }>()
type FreeParts = { free: AiSearchFree; pages: AiPageReadiness[] }

export async function aiSearchFree(
  env: Env,
  userId: string,
  property: string,
  breakdown: AiBreakdown | null,
): Promise<AiSearchFree> {
  return (await freeParts(env, userId, property, breakdown)).free
}

// The free report, with the pages read for it, for the live check to
// reuse.
async function freeParts(
  env: Env,
  userId: string,
  property: string,
  breakdown: AiBreakdown | null,
): Promise<FreeParts> {
  const key = `${userId} ${property}`
  const hit = freeCache.get(key)
  if (hit && Date.now() - hit.at < FREE_TTL_MS) {
    const left = includedOn(env)
      ? (await spendable(env, userId)) / 1_000_000
      : 0
    return {
      ...hit.parts,
      free: { ...hit.parts.free, usage: { ...hit.parts.free.usage, left } },
    }
  }
  const parts = await readFree(env, userId, property, breakdown)
  freeCache.delete(key)
  if (freeCache.size >= FREE_MAX) {
    freeCache.delete(freeCache.keys().next().value ?? '')
  }
  freeCache.set(key, { at: Date.now(), parts })
  return parts
}

// After a Google account is removed, its data stops showing at once.
export function forgetAiSearch(userId: string): void {
  for (const key of freeCache.keys()) {
    if (key.startsWith(`${userId} `)) freeCache.delete(key)
  }
}

async function readFree(
  env: Env,
  userId: string,
  property: string,
  breakdown: AiBreakdown | null,
): Promise<FreeParts> {
  const accounts = await accountsOf(env, userId)
  const linked = directory(env, accounts)
  const read = linked.searchAnalytics()
  const home = startOf(property).toString()
  const range = dateWindow({}, QUESTION_DAYS)
  const before = earlierRange(range)
  const [questions, crawlers, fetches, referrals] = await Promise.all([
    aiSearchQuestions(read, property, range).catch(() => []),
    aiCrawlerAccess(home),
    aiBotFetch(home),
    referralsOf(linked, siteContext(env, userId), property, range, before),
  ])
  // The pages that matter most in AI search: the ones the AI numbers flag,
  // then the ones with the most AI clicks, then the pages Google showed
  // for the questions from AI chats, then the home page.
  const urls = [
    ...new Set([
      ...(breakdown?.actions ?? []).map((action) => action.page),
      ...(breakdown?.pages ?? []).map((page) => page.page),
      ...questions.map((question) => question.page),
      home,
    ]),
  ]
    .filter(Boolean)
    .slice(0, READ_PAGES)
  const pages = await readinessOf(linked, property, urls)
  await settleCredit(env, userId, linked).catch(() => undefined)
  const on = includedOn(env)
  const free: AiSearchFree = {
    site: siteName(property),
    questions,
    crawlers,
    fetches,
    referrals,
    pages,
    fixes: aiSearchFixes({
      breakdown,
      crawlers,
      fetches,
      pages,
      answers: null,
      site: siteName(property),
    }),
    usage: {
      on,
      left: on ? (await spendable(env, userId)) / 1_000_000 : 0,
    },
  }
  return { free, pages }
}

// Each page read live, its main text measured and its index status read
// from Google, all at once. A failed read stays unknown.
async function readinessOf(
  linked: ReturnType<typeof directory>,
  property: string,
  urls: string[],
): Promise<AiPageReadiness[]> {
  if (!urls.length) return []
  const [facts, texts, indexes] = await Promise.all([
    checkPages(urls).catch(() => [] as PageFacts[]),
    Promise.all(
      urls.map((url) =>
        readPageText(url)
          .then((read) => ('error' in read ? null : read))
          .catch(() => null),
      ),
    ),
    Promise.all(
      urls.map((url) =>
        linked
          .inspect(property, url)
          .then(indexStatusFrom)
          .catch(() => null),
      ),
    ),
  ])
  return urls.flatMap((url, index) => {
    const fact = facts.find((item) => item.url === url)
    return fact
      ? [pageReadiness(fact, indexes[index] ?? null, texts[index] ?? null)]
      : []
  })
}

async function referralsOf(
  linked: ReturnType<typeof directory>,
  context: ContextStore,
  property: string,
  range: { startDate: string; endDate: string },
  before: { startDate: string; endDate: string },
): Promise<AiReferrals | null> {
  const found = await analyticsBeside(
    {
      accounts: async () => linked.accounts(),
      signIn: signInHint(),
      call: mcpCall,
      context,
    },
    property,
    range,
    before,
  ).catch(() => null)
  const ai = (
    found?.data as {
      aiAssistants?: {
        sessions: number
        previousSessions: number
        keyEvents: number
        previousKeyEvents: number
        bySource: { source?: unknown; sessions: number }[]
      }
    } | null
  )?.aiAssistants
  if (!ai) return null
  return {
    sessions: ai.sessions,
    previous: ai.previousSessions,
    keyEvents: ai.keyEvents || ai.previousKeyEvents ? ai.keyEvents : null,
    bySource: ai.bySource.map((row) => ({
      source: String(row.source ?? ''),
      sessions: row.sessions,
    })),
  }
}

type AnswerRow = {
  question: string
  engine: string
  result: string
  others?: Record<string, string>
  sources?: string[]
}

export async function aiSearchPaid(
  env: Env,
  userId: string,
  property: string,
  country: string,
  breakdown: AiBreakdown | null,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<AiSearchPaid> {
  if (!RESEARCH || !includedOn(env)) {
    throw new CommandError(
      'INVALID_INPUT',
      'Live AI answer checks are not available on this server.',
    )
  }
  const [accounts, keys, beta, weeklyAudit] = await Promise.all([
    accountsOf(env, userId),
    keysOf(env, userId),
    betaFlags(env, userId),
    hasWeeklyAudit(env, userId),
  ])
  // Always SEO Skill's DataForSEO account and the plan's usage, never a key
  // the person saved for their agent.
  const headers = new Headers(
    Object.entries(keys).filter(([name]) => !name.startsWith('x-dataforseo')),
  )
  const context = {
    env,
    userId,
    beta,
    weeklyAudit,
    directory: directory(env, accounts),
    headers,
    waitUntil,
  }
  const target = siteName(property)
  const run = (input: Record<string, unknown>) =>
    runShared(RESEARCH, context, { country, detail: 'full', ...input })
  const errors: AiSearchPaid['errors'] = []
  const failed =
    (part: AiSearchPaid['errors'][number]['part']) => (error: unknown) => {
      if (!(error instanceof CommandError)) throw error
      errors.push({ part, message: error.message.split('\n')[0] ?? '' })
      return null
    }
  const before = (await spendable(env, userId)) / 1_000_000
  // The live answers first: they matter most. The mentions counts wait for
  // them, so a small balance pays for the answers before the counts.
  const [answered, cited] = await Promise.all([
    run({ action: 'ai_answers', target })
      .then(async (first) => {
        const data = first.data as {
          rows: AnswerRow[]
          total: number
          tasks: string[]
          pendingTasks: string[]
          shareOfVoice: AiShareOfVoice[]
          citedSites: { host: string; answers: number }[]
          searches: { query: string; answers: number }[]
        }
        const rows = [...data.rows]
        for (
          let page = 1;
          page < MAX_PAGES && rows.length < data.total;
          page++
        ) {
          const more = await run({
            action: 'ai_answers',
            target,
            tasks: data.tasks,
            offset: rows.length,
          })
          const next = (more.data as { rows: AnswerRow[] }).rows
          if (!next.length) break
          rows.push(...next)
        }
        return { ...data, rows }
      })
      .catch(failed('answers'))
      .then(async (answers) => ({
        answers,
        counts: answers?.pendingTasks.length
          ? null
          : await run({ action: 'ai_answers', target, counts: true }).catch(
              failed('counts'),
            ),
      })),
    run({
      action: 'ranked_keywords',
      target,
      ai_overview: true,
      sort: 'volume',
    }).catch(failed('citations')),
  ])
  const answers = answered.answers
  const pending = Boolean(answers?.pendingTasks.length)
  const found: AiSearchPaid['answers'] = answers
    ? {
        answers: answers.rows
          .filter((row) =>
            ['cited', 'mentioned', 'neither', 'no_answer'].includes(row.result),
          )
          .map((row) => ({
            question: row.question,
            engine: row.engine,
            result: row.result as AiAnswersFound['answers'][number]['result'],
            competitors: Object.entries(row.others ?? {})
              .filter(
                ([, result]) => result === 'cited' || result === 'mentioned',
              )
              .map(([domain]) => domain)
              .sort(),
            sources: row.sources ?? [],
          })),
        citedSites: answers.citedSites,
        searches: answers.searches.slice(0, 10),
        shareOfVoice: answers.shareOfVoice,
      }
    : null
  const citations = cited
    ? ((cited.data as { rows?: Record<string, unknown>[] }).rows ?? [])
        .slice(0, CITATIONS)
        .map((row) => ({
          keyword: String(row.keyword ?? ''),
          url: String(row.url ?? ''),
          volume:
            typeof row.search_volume === 'number' ? row.search_volume : null,
        }))
    : null
  const counts = answered.counts
    ? (
        (
          answered.counts.data as {
            rows?: {
              engine: string
              site: string
              mentions: number
              share_pct: number | null
            }[]
          }
        ).rows ?? []
      ).map((row) => ({
        engine: row.engine,
        site: row.site,
        mentions: row.mentions,
        share: row.share_pct,
      }))
    : null
  const { free, pages } = await freeParts(env, userId, property, breakdown)
  const fixes = aiSearchFixes({
    breakdown,
    crawlers: free.crawlers,
    fetches: free.fetches,
    pages,
    answers: found,
    site: free.site,
  })
  const spent = Math.max(0, before - free.usage.left)
  const report: AiSearchPaid = {
    pending,
    answers: found,
    citations,
    counts,
    errors,
    spent: Math.round(spent * 100) / 100,
    fixes,
    emailed: false,
  }
  if (!pending && found) {
    report.emailed = await emailReport(env, userId, property, free, report)
  }
  return report
}

// One email per person, site and UTC day, inside the shared daily email
// allowance. A sent marker in the research store stops a second.
async function emailReport(
  env: Env,
  userId: string,
  property: string,
  free: AiSearchFree,
  paid: AiSearchPaid,
): Promise<boolean> {
  if (!env.POSTSHIBA_API_KEY) return false
  const to = (await accountsOf(env, userId)).find(
    (account) => account.provider === 'google',
  )?.label
  if (!to?.includes('@')) return false
  const day = new Date().toISOString().slice(0, 10)
  const key = `ai-search-email ${userId} ${property} ${day}`
  const store = researchStore(env)
  if (await store.get(key)) return true
  if (!(await takeEmailPlace(env, Date.now()))) return false
  const message = aiSearchEmail(free, paid, accountUrl(env))
  const { html, text } = renderEmail({
    ...message,
    footer: {
      why: `You got this because you ran the AEO readiness checker for ${free.site} on seoskill.dev. It is sent once a day at most.`,
    },
  })
  const sent = await postEmail(env, {
    key: `ai-search-${userId}-${property}-${day}`,
    to,
    subject: message.subject,
    text,
    html,
    args: { category: 'ai-search-report' },
  })
  if (sent.state !== 'sent') return false
  await store.put(key, '1', 86_400).catch(() => undefined)
  return true
}

const ENGINE_NAMES: Record<string, string> = {
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  google_ai_mode: 'AI Mode',
  google_ai_overview: 'AI Overviews',
}

export function aiSearchEmail(
  free: AiSearchFree,
  paid: AiSearchPaid,
  account: string,
): { subject: string; preview: string; markdown: string } {
  const site = free.site
  const read = paid.answers?.answers ?? []
  const named = read.filter(
    (answer) => answer.result === 'cited' || answer.result === 'mentioned',
  )
  const byEngine = Object.entries(ENGINE_NAMES)
    .map(([engine, name]) => {
      const rows = read.filter((answer) => answer.engine === engine)
      const hit = rows.filter(
        (answer) => answer.result === 'cited' || answer.result === 'mentioned',
      ).length
      return rows.length ? `- ${name}: ${hit} of ${rows.length} answers` : ''
    })
    .filter(Boolean)
  const fixes = paid.fixes
    .slice(0, 5)
    .map(
      (fix, index) =>
        `${index + 1}. **${fix.title}.**${fix.page ? ` ${fix.page}.` : ''} ${fix.text}`,
    )
  const others = (paid.answers?.shareOfVoice ?? []).slice(1, 4)
  return {
    subject: `How ${site} does in AI search`,
    preview: `AI answers named ${site} in ${named.length} of ${read.length} answers.`,
    markdown: [
      'Hi,',
      '',
      `Here is the AI search report you ran for ${site}. AI answers cited or mentioned ${site} in ${named.length} of the ${read.length} answers we read, to questions your visitors already ask in Google.`,
      '',
      ...byEngine,
      '',
      ...(others.length
        ? [
            `On the same answers: ${others.map((other) => `${other.domain} in ${other.cited + other.mentioned}`).join(', ')}.`,
            '',
          ]
        : []),
      ...(fixes.length ? ['**What to change first**', '', ...fixes, ''] : []),
      'Each answer is one sample, so a single run can swing. To check the same questions every week and fix these pages with you, send your agent this:',
      '',
      '```',
      `Run seo_next for ${site} and do the step it gives you.`,
      '```',
      '',
      `Your [account page](${account}) shows the usage left.`,
      '',
      'Ian',
    ].join('\n'),
  }
}
