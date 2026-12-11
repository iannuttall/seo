// AI user agents by what they fetch pages for. training: collects pages
// to train models. search: indexes pages for AI search. user: fetches a
// page because a person asked the assistant a question. other: none of
// these. Applebot and Bingbot index for classic search as well.
export type AiBotPurpose = 'search' | 'training' | 'user' | 'other'

export const AI_BOTS: ReadonlyArray<readonly [string, AiBotPurpose]> = [
  ['OAI-SearchBot', 'search'],
  ['ChatGPT-User', 'user'],
  ['Claude-SearchBot', 'search'],
  ['Claude-User', 'user'],
  ['PerplexityBot', 'search'],
  ['Perplexity-User', 'user'],
  ['DuckAssistBot', 'search'],
  ['MistralAI-User', 'user'],
  ['Meta-ExternalFetcher', 'user'],
  ['Applebot', 'search'],
  ['Bingbot', 'search'],
  ['GPTBot', 'training'],
  ['ClaudeBot', 'training'],
  ['Google-Extended', 'training'],
  ['Applebot-Extended', 'training'],
  ['Meta-ExternalAgent', 'training'],
  ['CCBot', 'training'],
  ['Bytespider', 'training'],
  ['cohere-ai', 'training'],
  ['Amazonbot', 'other'],
  ['Diffbot', 'other'],
]
