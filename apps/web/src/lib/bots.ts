// The crawlers the bot guides (/bots) and their checks cover: each one's
// robots.txt token, the user agent it sends, and where its owner publishes
// the addresses it crawls from. The Worker reads the same lists for the
// "can this bot reach my site" check and the crawler IP checker, so a page
// and its check never disagree. User agents are the ones the owner
// documents, or, where the live crawler sends a different string, the one
// seen from the owner's own addresses.

export type CrawlerJob = 'search' | 'training' | 'user' | 'seo'

export type Crawler = {
  token: string
  owner: string
  job: CrawlerJob
  // What the crawler is for, in a few words.
  purpose: string
  userAgent: string
}

const GOOGLE_CHROME = '158.0.8127.107'

export const CRAWLERS = {
  googlebot: {
    token: 'Googlebot',
    owner: 'Google',
    job: 'search',
    purpose: 'Google Search, Images, News and Discover',
    userAgent: `Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${GOOGLE_CHROME} Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`,
  },
  'google-extended': {
    token: 'Google-Extended',
    owner: 'Google',
    job: 'training',
    purpose: 'Gemini training and grounding (a token, not a crawler)',
    userAgent: '',
  },
  claudebot: {
    token: 'ClaudeBot',
    owner: 'Anthropic',
    job: 'training',
    purpose: 'Claude model training',
    userAgent:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  },
  'claude-searchbot': {
    token: 'Claude-SearchBot',
    owner: 'Anthropic',
    job: 'search',
    purpose: 'Claude search results',
    userAgent:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +searchbot@anthropic.com)',
  },
  'claude-user': {
    token: 'Claude-User',
    owner: 'Anthropic',
    job: 'user',
    purpose: 'Pages Claude opens when a person asks',
    userAgent:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +claude-user@anthropic.com)',
  },
  gptbot: {
    token: 'GPTBot',
    owner: 'OpenAI',
    job: 'training',
    purpose: 'OpenAI model training',
    userAgent:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.4; +https://openai.com/gptbot)',
  },
  'oai-searchbot': {
    token: 'OAI-SearchBot',
    owner: 'OpenAI',
    job: 'search',
    purpose: 'ChatGPT search results',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot',
  },
  'chatgpt-user': {
    token: 'ChatGPT-User',
    owner: 'OpenAI',
    job: 'user',
    purpose: 'Pages ChatGPT opens when a person asks',
    userAgent:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  },
  ahrefsbot: {
    token: 'AhrefsBot',
    owner: 'Ahrefs',
    job: 'seo',
    purpose: 'Ahrefs link and keyword data, and the Yep search engine',
    userAgent:
      'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
  },
  ahrefssiteaudit: {
    token: 'AhrefsSiteAudit',
    owner: 'Ahrefs',
    job: 'seo',
    purpose: 'Ahrefs Site Audit crawls that Ahrefs users start',
    userAgent:
      'Mozilla/5.0 (compatible; AhrefsSiteAudit/6.1; +http://ahrefs.com/robot/site-audit)',
  },
} as const satisfies Record<string, Crawler>

export type CrawlerId = keyof typeof CRAWLERS

// The crawlers each guide's reach check tests. The first one also fetches
// the page; the rest are robots.txt checks only.
export const BOT_FAMILIES = {
  googlebot: ['googlebot', 'google-extended'],
  claudebot: ['claudebot', 'claude-searchbot', 'claude-user'],
  gptbot: ['gptbot', 'oai-searchbot', 'chatgpt-user'],
  ahrefsbot: ['ahrefsbot', 'ahrefssiteaudit'],
} as const satisfies Record<string, readonly CrawlerId[]>

export type BotFamily = keyof typeof BOT_FAMILIES

export const isBotFamily = (value: unknown): value is BotFamily =>
  typeof value === 'string' && Object.hasOwn(BOT_FAMILIES, value)

// Every published IP list the crawler IP checker reads. `covers` names what
// a match means, in the owner's words where they give them.
export type IpSource = {
  id: string
  owner: string
  covers: string
  url: string
  // The guide or crawler a match points to, when there is one.
  family?: BotFamily
}

export const IP_SOURCES: readonly IpSource[] = [
  {
    id: 'google-common',
    owner: 'Google',
    covers: 'Googlebot and Google’s other common crawlers',
    url: 'https://developers.google.com/static/crawling/ipranges/common-crawlers.json',
    family: 'googlebot',
  },
  {
    id: 'google-special',
    owner: 'Google',
    covers: 'Google’s special-case crawlers, such as AdsBot',
    url: 'https://developers.google.com/static/crawling/ipranges/special-crawlers.json',
  },
  {
    id: 'google-user',
    owner: 'Google',
    covers:
      'Google fetchers a user starts, run on Google Cloud for other sites',
    url: 'https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers.json',
  },
  {
    id: 'google-user-google',
    owner: 'Google',
    covers: 'Google’s own fetchers a user starts',
    url: 'https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers-google.json',
  },
  {
    id: 'google-agents',
    owner: 'Google',
    covers: 'Google-Agent, which acts for a user',
    url: 'https://developers.google.com/static/crawling/ipranges/user-triggered-agents.json',
  },
  {
    id: 'anthropic',
    owner: 'Anthropic',
    covers: 'ClaudeBot, Claude-SearchBot and Claude-User',
    url: 'https://claude.com/crawling/bots.json',
    family: 'claudebot',
  },
  {
    id: 'openai-gptbot',
    owner: 'OpenAI',
    covers: 'GPTBot',
    url: 'https://openai.com/gptbot.json',
    family: 'gptbot',
  },
  {
    id: 'openai-searchbot',
    owner: 'OpenAI',
    covers: 'OAI-SearchBot',
    url: 'https://openai.com/searchbot.json',
    family: 'gptbot',
  },
  {
    id: 'openai-user',
    owner: 'OpenAI',
    covers: 'ChatGPT-User',
    url: 'https://openai.com/chatgpt-user.json',
    family: 'gptbot',
  },
  {
    id: 'openai-adsbot',
    owner: 'OpenAI',
    covers: 'OAI-AdsBot',
    url: 'https://openai.com/adsbot.json',
  },
  {
    id: 'ahrefs',
    owner: 'Ahrefs',
    covers: 'AhrefsBot and AhrefsSiteAudit',
    url: 'https://api.ahrefs.com/v3/public/crawler-ip-ranges',
    family: 'ahrefsbot',
  },
  {
    id: 'bing',
    owner: 'Microsoft',
    covers: 'Bingbot',
    url: 'https://www.bing.com/toolbox/bingbot.json',
  },
  {
    id: 'apple',
    owner: 'Apple',
    covers: 'Applebot',
    url: 'https://search.developer.apple.com/applebot.json',
  },
  {
    id: 'perplexity',
    owner: 'Perplexity',
    covers: 'PerplexityBot',
    url: 'https://www.perplexity.ai/perplexitybot.json',
  },
  {
    id: 'perplexity-user',
    owner: 'Perplexity',
    covers: 'Perplexity-User',
    url: 'https://www.perplexity.ai/perplexity-user.json',
  },
  {
    id: 'amazon',
    owner: 'Amazon',
    covers: 'Amazonbot',
    url: 'https://amzndevresources.com/amazonbot/amazonbot-ip-addresses.json',
  },
  {
    id: 'amazon-search',
    owner: 'Amazon',
    covers: 'Amzn-SearchBot',
    url: 'https://amzndevresources.com/amazonbot/searchbot-ip-addresses.json',
  },
  {
    id: 'amazon-user',
    owner: 'Amazon',
    covers: 'Amzn-User',
    url: 'https://amzndevresources.com/amazonbot/amznuser-ip-addresses.json',
  },
]

// The host names owners say their crawlers' addresses resolve to. A match
// counts only when the name also resolves back to the same address. Google's
// are its exact masks: any Google Cloud customer's machine resolves to a
// googleusercontent.com name, and Google Global Cache servers inside other
// networks to cache.google.com, so the bare domains prove nothing.
export const REVERSE_DNS: ReadonlyArray<{
  owner: string
  covers: string
  hosts: readonly RegExp[]
  family?: BotFamily
}> = [
  {
    owner: 'Google',
    covers: 'Googlebot and Google’s other common crawlers',
    hosts: [/^(?:geo-)?crawl-[\da-f-]+\.(?:geo\.)?googlebot\.com$/],
    family: 'googlebot',
  },
  {
    owner: 'Google',
    covers: 'Google’s special-case crawlers',
    hosts: [/^rate-limited-proxy-[\da-f-]+\.google\.com$/],
  },
  {
    owner: 'Google',
    covers: 'Google fetchers a user starts',
    hosts: [
      /^google-proxy-[\da-f-]+\.google\.com$/,
      /^[\da-f-]+\.gae\.googleusercontent\.com$/,
    ],
  },
  {
    owner: 'Ahrefs',
    covers: 'AhrefsBot and AhrefsSiteAudit',
    hosts: [/\.ahrefs\.(?:com|net)$/],
    family: 'ahrefsbot',
  },
  { owner: 'Microsoft', covers: 'Bingbot', hosts: [/\.search\.msn\.com$/] },
  { owner: 'Apple', covers: 'Applebot', hosts: [/\.applebot\.apple\.com$/] },
  { owner: 'Semrush', covers: 'SemrushBot', hosts: [/\.semrush\.com$/] },
]

// The owner each guide's IP check expects.
export const FAMILY_OWNER: Record<BotFamily, string> = {
  googlebot: 'Google',
  claudebot: 'Anthropic',
  gptbot: 'OpenAI',
  ahrefsbot: 'Ahrefs',
}

// "Google’s", but "Ahrefs’".
export const possessive = (name: string) =>
  name.endsWith('s') ? `${name}’` : `${name}’s`
