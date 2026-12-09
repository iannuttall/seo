import {
  AI_ANSWER_MAX_QUESTIONS,
  aiAnswerCostLine,
  marginPoints,
} from './ai-answers.js'
import { BUYING_QUESTIONS } from './context.js'
import type { Caller } from './types.js'

// The AI questions a site tracks are chosen with the person, from what
// buyers really ask, and saved under "## AI questions" in its business
// context only once they approve them. Every check asks that set, so the
// trend compares like with like.

// How many questions to draft: a share measured on fewer is too rough to
// follow (SISTRIX: about ±10 points at 20, ±8 at 30).
export const AI_QUESTION_SET = AI_ANSWER_MAX_QUESTIONS
export const AI_QUESTION_MIN = 20

// A query of five or more words, as an RE2 regex.
const LONG_QUERY = '^(\\S+\\s+){4,}\\S+'

export function aiQuestionsGuide(
  site: string,
  call: Caller,
  input: { research: boolean; brandRegex?: string; have: number },
): string {
  const keep = input.have
    ? `Keep the ${input.have} questions already under "## AI questions" in the set, word for word, so their trend carries on. `
    : ''
  return [
    `Draft the AI questions with the person: about ${AI_QUESTION_SET} buying questions that every AI answers check asks. ${input.have ? `The business context has ${input.have}, so a share of answers is only accurate to about ±${marginPoints(input.have)} points; ` : 'A share of answers is accurate to about '}±${marginPoints(AI_QUESTION_SET)} points at ${AI_QUESTION_SET} questions. ${keep}${BUYING_QUESTIONS}`,
    `Take real buyer wording first, in this order: (1) ${call('report', { site, section: 'ai-queries', detail: 'rows' })}: the askable questions that are not branded; (2) long searches of five or more words with ${call('data', { site, dimensions: 'query', query_regex: LONG_QUERY, ...(input.brandRegex ? { exclude_query_regex: input.brandRegex } : {}), min_impressions: 2 })}, reworded as a question only when they read as a search; ${input.research ? `(3) the People Also Ask questions for the tracked searches with ${call('research', { action: 'serp', keywords: '<up to 5 tracked searches>' })}; ` : '(3) the People Also Ask questions Google shows for the tracked searches; '}(4) Reddit and forum threads in the category, and the questions customers ask support or sales, which only the person knows.`,
    `Leave out: searches that use the brand's name in another sense, such as a film or theatre search for a brand named after an ordinary word; pasted prompts and agent text; bare follow-ups such as "yes" or "are they free"; questions about the business by name, which the monthly facts check asks; how-to questions; and persona prompts that read like another visibility tool's test, such as one with far more impressions than the site's other long searches. Keep one question for each intent: questions that ask the same thing in other words, such as "where to buy running shoes" and "running shoes online store", get the same answers, so keep the wording buyers use most and leave out the rest, which would make the margin look narrower than it is.`,
    `Send the person the draft grouped by intent, such as best for the job, alternatives and comparisons, use cases and integrations, with each question's source and its Search Console impressions where it has them, and the cost: ${aiAnswerCostLine(AI_QUESTION_SET)} Once they approve the set, save it in one step with ${call('next', { site, questions: '<the approved questions>' })}: it keeps the questions already saved first, adds the new ones after them and says how many it saved, so tell the person that number. Once saved the wording is fixed: a changed question starts a new trend.`,
  ].join(' ')
}
