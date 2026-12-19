// The AI visibility checker's first step: read the site's home page and
// suggest three questions a buyer would ask an AI assistant before they
// know the brand. A small model on Workers AI writes them; code checks each
// one and fills any gap with a template the visitor completes. Any model or
// fetch failure gives the templates, never an error, so the check can
// always go on.
import { jsonResponse } from './http.ts'
import {
  parsePublicUrl,
  readPageSignals,
  stripInert,
  tracePage,
} from './page-signals.ts'
import {
  derivePaidToolIdentityFromRequest,
  identityLimitFor,
  paidToolIdentityLimit,
  paidToolQuotaObjectName,
  utcDay,
} from './paid-tool-guard-core.ts'
import { dailyLimit } from './paid-tool-routes.ts'
import {
  type ProtectedToolGuardNamespace,
  reservePaidToolQuota,
} from './protected-tool-handler.ts'
import { readRequest, ToolInputError } from './serp-preview.ts'
import { isBrowserRequestFromSameSite, type SitemapFetcher } from './sitemap.ts'

export const QUESTION_LIMITS = Object.freeze({
  pageBytes: 1_000_000,
  fetchMilliseconds: 8_000,
  modelMilliseconds: 20_000,
  pageCharacters: 5_000,
  questionCharacters: 200,
  cacheSeconds: 86_400,
})

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

// The visitor fills in the bracketed parts; the page refuses to ask a
// question that still has brackets in it.
export const TEMPLATE_QUESTIONS = [
  'What is the best [what you sell] for [who it is for]?',
  'How do I [the job your product does]?',
  'What are the best alternatives to [a well-known competitor]?',
] as const

const PROMPT = `You write the questions a buyer would type into ChatGPT or Google's AI Mode while choosing a product like the one on this home page, before they know the brand.

Write exactly three questions:
1. A "best" question for the product's category and main audience, such as "What is the best SOC 2 compliance software for a startup?"
2. A question about the main job the product does or the problem it solves, as a buyer would ask it.
3. A question that compares options in the category or asks for alternatives to a well-known competitor named on the page or obvious for the category.

Never use the brand's own name or domain in a question, because the check looks for answers that recommend the brand on their own. Write each question in plain words, in the page's language, under 120 characters, ending with a question mark.

Return only JSON: {"questions": ["...", "...", "..."]}`

export type QuestionSuggestion = {
  domain: string
  questions: string[]
  // How many of the three came from the model; the rest are templates.
  suggested: number
  // Why the page or the model gave fewer than three, in plain words.
  note: string | null
}

export type QuestionsEnv = {
  AI?: {
    run(model: string, input: Record<string, unknown>): Promise<unknown>
  }
  AI_QUESTIONS_MODEL?: string
  AI_QUESTIONS_DAILY_LIMIT?: string
  TOOL_QUOTA_HASH_KEY?: string
  PAID_TOOL_GUARD?: ProtectedToolGuardNamespace
}

const squash = (value: string) => value.replace(/\s+/gu, ' ').trim()
const plain = (html: string) =>
  squash(
    stripInert(html)
      .replace(/<(style|svg|head)\b[\s\S]*?<\/\1\s*>/giu, ' ')
      .replace(/<[^>]+>/gu, ' ')
      .replace(/&nbsp;/gu, ' ')
      .replace(/&amp;/gu, '&')
      .replace(/&#39;|&rsquo;|&apos;/gu, "'")
      .replace(/&quot;|&ldquo;|&rdquo;/gu, '"')
      .replace(/&[a-z]+;|&#\d+;/giu, ' '),
  )

// The words that would name the brand: the domain's name, such as "linear"
// for linear.app, and the site name the page declares.
export function brandTerms(domain: string, siteName: string | null): string[] {
  const label = domain.replace(/^www\./u, '').split('.')[0] ?? ''
  return [
    ...new Set(
      [label, siteName ?? '']
        .map((term) => term.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''))
        .filter((term) => term.length >= 3),
    ),
  ]
}

// The model's questions that are safe to show, in order, at most three.
export function checkQuestions(raw: unknown, brands: string[]): string[] {
  const list =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as { questions?: unknown }).questions
      : raw
  if (!Array.isArray(list)) return []
  const kept: string[] = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const question = squash(item)
    const compact = question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
    if (
      question.length < 10 ||
      question.length > QUESTION_LIMITS.questionCharacters ||
      !question.endsWith('?') ||
      /[[\]{}<>]/u.test(question) ||
      brands.some((brand) => compact.includes(brand)) ||
      kept.some((other) => other.toLowerCase() === question.toLowerCase())
    ) {
      continue
    }
    kept.push(question)
    if (kept.length === 3) break
  }
  return kept
}

// Reads the model's reply: plain JSON, JSON in a code fence, or an
// OpenAI-shaped answer, whichever the model returns.
export function replyJson(result: unknown): unknown {
  const value = result as {
    response?: unknown
    choices?: { message?: { content?: unknown } }[]
  }
  const text =
    value?.response ?? value?.choices?.[0]?.message?.content ?? undefined
  if (text && typeof text === 'object') return text
  if (typeof text !== 'string') return null
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

const withTemplates = (
  domain: string,
  questions: string[],
  note: string | null,
): QuestionSuggestion => ({
  domain,
  questions: [...questions, ...TEMPLATE_QUESTIONS.slice(questions.length)],
  suggested: questions.length,
  note,
})

async function allowed(request: Request, env: QuestionsEnv): Promise<boolean> {
  const limit = dailyLimit(env.AI_QUESTIONS_DAILY_LIMIT)
  if (!limit || !env.TOOL_QUOTA_HASH_KEY || !env.PAID_TOOL_GUARD) return false
  try {
    const day = utcDay()
    const identityHash = await derivePaidToolIdentityFromRequest(
      request,
      day,
      env.TOOL_QUOTA_HASH_KEY,
    )
    if (!identityHash) return false
    const reservation = await reservePaidToolQuota(
      env.PAID_TOOL_GUARD.getByName(paidToolQuotaObjectName(day)),
      {
        day,
        identityHash,
        tool: 'ai-visibility-questions',
        providerDailyLimit: limit,
        identityLimit: identityLimitFor(
          request,
          paidToolIdentityLimit('ai-visibility-questions'),
        ),
      },
    )
    return reservation.allowed
  } catch {
    return false
  }
}

export async function suggestQuestions(
  domain: string,
  env: QuestionsEnv,
  fetcher: SitemapFetcher,
  mayAsk: () => Promise<boolean>,
): Promise<QuestionSuggestion> {
  const home = new URL(`https://${domain}/`)
  const trace = await tracePage(home, fetcher, {
    userAgent: BROWSER_UA,
    readBody: true,
    maxBytes: QUESTION_LIMITS.pageBytes,
    timeoutMilliseconds: QUESTION_LIMITS.fetchMilliseconds,
  }).catch(() => null)
  const html = trace?.finalStatus === 200 ? trace.html : null
  if (!html) {
    return withTemplates(
      domain,
      [],
      trace?.finalStatus
        ? `Your home page answered with a ${trace.finalStatus}, so we couldn't read it. Fill in the questions below.`
        : "We couldn't reach your home page, so fill in the questions below.",
    )
  }
  const signals = readPageSignals(html, trace?.finalUrl ?? home.toString(), {
    robots: null,
    link: null,
  })
  const siteName =
    html.match(
      /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{1,80})["']/iu,
    )?.[1] ?? null
  const text = plain(html).slice(0, QUESTION_LIMITS.pageCharacters)
  if (text.length < 200) {
    return withTemplates(
      domain,
      [],
      'Your home page has almost no text before JavaScript runs, so we couldn’t suggest questions from it. Fill them in below.',
    )
  }
  if (!env.AI || !env.AI_QUESTIONS_MODEL || !(await mayAsk())) {
    return withTemplates(
      domain,
      [],
      'Suggestions are used up for today. Fill in the questions below.',
    )
  }
  const page = [
    `Home page: ${home}`,
    `Title: ${signals.title.value ?? ''}`,
    `Description: ${signals.description.value ?? ''}`,
    `Main heading: ${signals.h1 ?? ''}`,
    `Page text:\n${text}`,
  ].join('\n')
  let reply: unknown = null
  try {
    reply = await Promise.race([
      env.AI.run(env.AI_QUESTIONS_MODEL, {
        messages: [
          { role: 'system', content: PROMPT },
          { role: 'user', content: page },
        ],
        max_tokens: 400,
        temperature: 0.3,
      }),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error('timeout')),
          QUESTION_LIMITS.modelMilliseconds,
        ),
      ),
    ])
  } catch {
    reply = null
  }
  const questions = checkQuestions(
    replyJson(reply),
    brandTerms(domain, siteName),
  )
  return withTemplates(
    domain,
    questions,
    questions.length === 3
      ? null
      : questions.length
        ? 'We suggested what we could from your home page. Fill in the rest below.'
        : "We couldn't suggest questions this time. Fill them in below.",
  )
}

export async function handleAiVisibilityQuestions(
  request: Request,
  env: QuestionsEnv,
  fetcher: SitemapFetcher = fetch,
): Promise<Response> {
  if (request.method !== 'POST')
    return jsonResponse({ error: 'Method not allowed' }, 405)
  if (!isBrowserRequestFromSameSite(request))
    return jsonResponse({ error: 'Not found' }, 404)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return jsonResponse({ error: 'Send a JSON request.' }, 400)
  let domain: string
  try {
    const body = await readRequest(request)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new ToolInputError('Enter your site, such as example.com.')
    const { domain: value, ...rest } = body as Record<string, unknown>
    if (Object.keys(rest).length)
      throw new ToolInputError('Send only the site.')
    domain = parsePublicUrl(value).hostname.replace(/^www\./u, '')
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof ToolInputError
            ? error.message
            : 'Enter your site, such as example.com.',
      },
      400,
    )
  }

  // The same site gets the same suggestions for a day, without asking the
  // model again.
  const cacheKey = new Request(
    `https://seoskill.dev/api/tools/ai-visibility/questions/cache/v1/${encodeURIComponent(domain)}`,
  )
  const cache = typeof caches === 'undefined' ? undefined : caches.default
  const cached = await cache?.match(cacheKey)
  if (cached) return jsonResponse({ result: await cached.json() })

  const result = await suggestQuestions(domain, env, fetcher, () =>
    allowed(request, env),
  )
  if (result.suggested === 3 && cache) {
    await cache.put(
      cacheKey,
      new Response(JSON.stringify(result), {
        headers: {
          'content-type': 'application/json',
          'cache-control': `max-age=${QUESTION_LIMITS.cacheSeconds}`,
        },
      }),
    )
  }
  return jsonResponse({ result })
}
