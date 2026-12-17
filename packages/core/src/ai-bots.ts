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

// The published user agents of five AI crawlers and assistants, to ask for
// a page as each one would. Googlebot and Bingbot are left out: many
// firewalls block anyone who claims to be them from other addresses.
// Google-Lens is the fetcher AI Mode uses when a person gives it a URL.
export const AI_FETCH_AGENTS: ReadonlyArray<readonly [string, string]> = [
  [
    'OAI-SearchBot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot',
  ],
  [
    'ChatGPT-User',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  ],
  [
    'PerplexityBot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  ],
  [
    'Claude-SearchBot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)',
  ],
  ['Google-Lens', 'Google-Lens'],
]

// How much of a page to read to spot a bot check.
export const AI_FETCH_BYTES = 64_000

// Pages bot checks and firewalls answer with. A heuristic.
const CHALLENGE =
  /<title>[^<]*(just a moment|attention required|security checkpoint|access denied|captcha|are you a robot|verify you are human)/i

// How a page answered one fetch: a bot check, a refusal or the page. head
// is the start of the body.
export function aiFetchResult(
  status: number,
  headers: Headers,
  head: string,
): 'ok' | 'blocked' | 'challenge' {
  if (headers.get('cf-mitigated') === 'challenge' || CHALLENGE.test(head))
    return 'challenge'
  return status >= 400 ? 'blocked' : 'ok'
}

// A page an agent opens to check a business for a buyer, such as pricing,
// docs or sign-up, by its path, optionally after a language folder. A
// heuristic, for sites whose conversion pages are not known.
const BUYER_PAGE =
  /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:pricing|plans|docs|documentation|getting-started|get-started|quickstart|help|support|signup|sign-up|register|demo|contact|contact-us|features|integrations)\/?$/i

export function isBuyerPath(pathname: string): boolean {
  return BUYER_PAGE.test(pathname)
}
