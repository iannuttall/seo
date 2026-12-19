import { type QuestionsEnv, replyJson } from './ai-visibility-questions.ts'
import type { DataForSeoCompetitorTraffic } from './dataforseo-traffic.ts'

const MODEL_MILLISECONDS = 20_000

const PROMPT = `You decide which competitor pages are worth copying the topic of for one website.

You get the website's domain, the searches that bring it traffic and its top pages, then a numbered list of pages from its competitors, each with the searches it wins.

A page fits when a page on the same topic would serve the website's own buyers: the problem its product solves, a feature it has or could reasonably cover, a use case, a template, a comparison, or a question those buyers ask. A page does not fit when it only shares a word with the product, such as general trivia, a random fact, a local service, a news story, or a free tool for a job the website's buyers don't have.

Reply with JSON only: {"fit": [the numbers of the pages that fit]}`

type Own = {
  domain: string
  keywords: string[]
  pages: string[]
}

export type GapFitResult = {
  competitors: Array<
    DataForSeoCompetitorTraffic & {
      gapPages: Array<
        DataForSeoCompetitorTraffic['gapPages'][number] & {
          fits: boolean | null
        }
      >
    }
  >
  // Whether the model judged the pages. When it didn't, every page shows.
  gapFitChecked: boolean
}

// Marks each competitor page to write as fitting the site or not, from the
// searches and pages that already bring the site traffic. One model call
// per traffic check, which the check's own Turnstile and daily cap guard.
export async function markGapFit(
  own: Own,
  competitors: DataForSeoCompetitorTraffic[],
  env: QuestionsEnv,
): Promise<GapFitResult> {
  const fits = await judgeGapPages(
    own,
    competitors.flatMap((competitor) => competitor.gapPages),
    env,
  )
  let index = 0
  return {
    competitors: competitors.map((competitor) => ({
      ...competitor,
      gapPages: competitor.gapPages.map((page) => ({
        ...page,
        fits: fits ? (fits[index++] ?? false) : null,
      })),
    })),
    gapFitChecked: fits !== null,
  }
}

// Whether each competitor page fits the site, in the order given, or null
// when the model couldn't judge them, so the caller shows every page.
export async function judgeGapPages(
  own: Own,
  pages: Array<{ url: string; topKeywords: Array<{ keyword: string }> }>,
  env: QuestionsEnv,
): Promise<boolean[] | null> {
  if (
    !pages.length ||
    !own.keywords.length ||
    !env.AI ||
    !env.AI_QUESTIONS_MODEL
  ) {
    return null
  }
  const list = pages
    .map(
      (page, index) =>
        `${index + 1}. ${page.url}: ${page.topKeywords.map((keyword) => keyword.keyword).join(', ')}`,
    )
    .join('\n')
  const input = [
    `Website: ${own.domain}`,
    `Searches that bring it traffic: ${own.keywords.join(', ')}`,
    `Its top pages: ${own.pages.join(', ')}`,
    '',
    'Competitor pages:',
    list,
  ].join('\n')
  let reply: unknown = null
  try {
    reply = await Promise.race([
      env.AI.run(env.AI_QUESTIONS_MODEL, {
        messages: [
          { role: 'system', content: PROMPT },
          { role: 'user', content: input },
        ],
        max_tokens: 200,
        temperature: 0,
        // With reasoning on, the model spends its whole budget thinking
        // about 16 short items and adds 10 seconds or more to the check.
        reasoning_effort: 'none',
        response_format: { type: 'json_object' },
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), MODEL_MILLISECONDS),
      ),
    ])
  } catch {
    return null
  }
  const raw = replyJson(reply)
  const fit =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as { fit?: unknown }).fit
      : undefined
  if (!Array.isArray(fit)) return null
  const chosen = new Set(
    fit.filter(
      (value): value is number =>
        Number.isInteger(value) && value >= 1 && value <= pages.length,
    ),
  )
  return pages.map((_, index) => chosen.has(index + 1))
}
