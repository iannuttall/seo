// The tools on /guides/ai-visibility-tools. Every fact comes from the
// vendor's own pricing, feature and help pages, re-read before each change
// (the list is in `sources`, kept for whoever re-checks them; the page does
// not link smaller vendors, decision eab15fa4). Google, Microsoft and OpenAI
// facts come from their own docs, which the page links. Prices are the
// cheapest plan that tracks AI, in the currency the vendor shows. AI SEO
// Tracker is left out on purpose (decision c4a5b8bb).

import { PLAN_PRICES } from '@seo/core/commands'
import { COST, usage, usageUsd } from '@/lib/usage-price'

export const engines = [
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'aio', label: 'AI Overviews' },
  { id: 'aimode', label: 'AI Mode' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'perplexity', label: 'Perplexity' },
  { id: 'copilot', label: 'Copilot' },
  { id: 'claude', label: 'Claude' },
  { id: 'grok', label: 'Grok' },
] as const

export type Engine = (typeof engines)[number]['id']
/** yes: on the cheapest plan that tracks AI. more: a higher plan, an add-on or extra credits. */
export type Cover = 'yes' | 'more'
export type Kind = 'measured' | 'keyword' | 'prompt'

export const kinds: { id: Kind; label: string; text: string }[] = [
  {
    id: 'measured',
    label: 'Free counts from the engine',
    text: 'Google, Microsoft and OpenAI count the AI answers that showed or cited your site. They are real numbers, for your own site only.',
  },
  {
    id: 'keyword',
    label: 'Keyword trackers',
    text: 'Rank trackers that record, for each keyword you track, whether Google shows an AI Overview and whether it cites you. Most now track prompts too.',
  },
  {
    id: 'prompt',
    label: 'Prompt trackers',
    text: 'Tools that ask ChatGPT, Gemini and the rest your buyer questions on a schedule and record who gets mentioned and cited. They are samples, and work for any brand.',
  },
]

export type Tracker = {
  id: string
  name: string
  kind: Kind
  /** seoskill.dev's own page about the tool, when there is one. */
  href?: string
  engines: Partial<Record<Engine, Cover>>
  engineNote: string
  measures: string
  cadence: string
  price: string
  /** Monthly entry price at face value, for the budget filter. null when priced on request. */
  priceFrom: number | null
  /** The free way to try it, or null when the vendor states none. */
  free: string | null
  api: string
  /** Finishes the sentence "Pick {name} if". */
  pickIf: string
}

export const trackers: Tracker[] = [
  {
    id: 'search-console',
    name: 'Google Search Console',
    kind: 'measured',
    href: '/tools/ai-overview-traffic-checker',
    engines: { aio: 'yes', aimode: 'yes' },
    engineNote:
      'AI Overviews and AI Mode in Google Search, plus AI features in Discover. Not the Gemini app.',
    measures:
      'Google’s own clicks, impressions and click-through rate from AI Overviews and AI Mode, by page, country, device and date. Its Insights report adds AI query groups with your impression share, rolling out to some sites first. No queries or positions on AI rows, and no competitors.',
    cadence: 'Daily, with an hourly view, from 18 May 2026.',
    price: 'Free',
    priceFrom: 0,
    free: 'Free for any site you verify.',
    api: 'The Search Analytics API returns the same AI numbers.',
    pickIf:
      'you want Google’s real AI Overview and AI Mode clicks for your own pages',
  },
  {
    id: 'bing',
    name: 'Bing Webmaster Tools',
    kind: 'measured',
    engines: { copilot: 'yes' },
    engineNote:
      'Microsoft Copilot, AI summaries in Bing and some partner AI products.',
    measures:
      'How often each page was shown as a source in AI answers, grouped versions of the searches the AI ran, and in preview, intents, topics and citation share. The data is sampled, rare citations can be missing, and it has no clicks.',
    cadence: 'Refreshed daily, with up to 3 months of history.',
    price: 'Free',
    priceFrom: 0,
    free: 'Free for any site you verify.',
    api: 'Export to CSV or Excel.',
    pickIf:
      'you want Microsoft’s own count of your citations in Copilot and Bing',
  },
  {
    id: 'chatgpt-business',
    name: 'ChatGPT Business Hub',
    kind: 'measured',
    engines: { chatgpt: 'yes' },
    engineNote: 'ChatGPT only.',
    measures:
      'Mentions, which count when ChatGPT links to or cites your website, and website clicks. Metrics stay blank until activity reaches a reporting threshold.',
    cadence: 'The last 7 or 28 days.',
    price: 'Free',
    priceFrom: 0,
    free: 'Free once you claim and verify your business.',
    api: 'Not stated.',
    pickIf: 'you want OpenAI’s own count of the ChatGPT answers that cite you',
  },
  {
    id: 'semrush',
    name: 'Semrush',
    kind: 'keyword',
    href: '/alternatives/semrush-ai-toolkit',
    engines: { aio: 'yes', chatgpt: 'yes', aimode: 'yes', gemini: 'yes' },
    engineNote:
      'AI Overviews in Position Tracking on any plan. ChatGPT, AI Mode and Gemini in Prompt Tracking, with the AI Visibility Toolkit or Semrush One.',
    measures:
      'Which tracked keywords show an AI Overview and whether your domain is a source, which Position Tracking counts as a number one ranking. For prompts, visibility, mentions, average position, cited sources and topic volume.',
    cadence: 'Prompts run daily and brand performance reports weekly.',
    price:
      'AI Visibility Toolkit $99 a month for 25 prompts. Semrush One Starter $199 a month for 50 daily prompts.',
    priceFrom: 99,
    free: 'A free plan with one demo project, and a 7-day trial of the main plans. The toolkit alone has no trial.',
    api: 'MCP from Semrush One Starter, API from Advanced.',
    pickIf:
      'you already use Semrush and want AI Overviews next to your rankings',
  },
  {
    id: 'ahrefs',
    name: 'Ahrefs Brand Radar',
    kind: 'keyword',
    href: '/alternatives/ahrefs-brand-radar',
    engines: {
      aio: 'yes',
      aimode: 'yes',
      chatgpt: 'yes',
      perplexity: 'yes',
      gemini: 'yes',
      copilot: 'yes',
      grok: 'more',
      claude: 'more',
    },
    engineNote:
      'Your own prompts on AI Overviews, AI Mode, ChatGPT, Perplexity, Gemini and Copilot. Grok, Claude and Muse Spark use extra checks for each run.',
    measures:
      'Brand mentions, citations, sentiment and competitors in AI answers, plus an index of 624 million prompts to look up any brand without choosing prompts. Rank Tracker marks the keywords that show an AI Overview.',
    cadence:
      'Your prompts run daily, weekly or monthly. The index re-tests chatbots monthly and AI Overviews every few days. Rank Tracker weekly.',
    price:
      'Prompt packages from $50 a month for 2,500 checks. Lite at $129 a month includes 5 prompts on one engine. The index is $199 a month per platform, or $699 for all.',
    priceFrom: 50,
    free: 'Ahrefs Free for site owners, and a free AI Overviews tracker with no signup.',
    api: 'API and MCP from Lite.',
    pickIf:
      'you want any competitor’s AI visibility without choosing prompts first',
  },
  {
    id: 'se-ranking',
    name: 'SE Ranking',
    kind: 'keyword',
    href: '/alternatives/se-ranking',
    engines: {
      chatgpt: 'yes',
      aio: 'yes',
      aimode: 'yes',
      gemini: 'yes',
      copilot: 'yes',
      claude: 'yes',
    },
    engineNote:
      'ChatGPT, AI Overviews, AI Mode, Gemini and Copilot in a real browser, and Claude through its API.',
    measures:
      'AI Overviews for each tracked keyword and whether they link to you. For prompts, visibility score, share of voice, average position, sentiment and cited sources.',
    cadence: 'Daily.',
    price:
      'SE Visible from $89 a month for 75 prompts. SE Ranking Core at $129 a month includes 25 daily prompts and 2,000 daily keywords.',
    priceFrom: 89,
    free: 'A 14-day trial with no card, and 5 free AI checks a day.',
    api: 'API and MCP on every plan.',
    pickIf:
      'you want daily keyword rankings and AI prompts in one mid-priced suite',
  },
  {
    id: 'awr',
    name: 'Advanced Web Ranking',
    kind: 'keyword',
    engines: {
      chatgpt: 'yes',
      gemini: 'yes',
      aio: 'yes',
      aimode: 'yes',
      perplexity: 'yes',
    },
    engineNote:
      'ChatGPT, Gemini, AI Overviews and AI Mode for prompts, and Perplexity as a search engine in 13 countries. Gemini covers 4 countries.',
    measures:
      'AI Overviews for each keyword, whether you’re cited, your place among the sources and the competitors cited beside you. For prompts, it scores visibility and share of voice. It also reports each answer’s position and sentiment, and your share of citations.',
    cadence: 'On demand, daily, weekly, every two weeks or monthly.',
    price:
      'Pro $139 a month for 7,000 weekly units, with AI tracking included.',
    priceFrom: 139,
    free: 'A 7-day trial with no card, and a 30-day money-back guarantee.',
    api: 'API and MCP from Agency, at $279 a month.',
    pickIf: 'you need to know where your link sits inside the AI Overview',
  },
  {
    id: 'sistrix',
    name: 'SISTRIX',
    kind: 'keyword',
    engines: {
      aio: 'yes',
      aimode: 'yes',
      chatgpt: 'yes',
      perplexity: 'yes',
      gemini: 'yes',
      copilot: 'more',
      grok: 'more',
    },
    engineNote:
      'All seven on every plan. Copilot uses 2 credits an answer and Grok 3.',
    measures:
      'Keywords where an AI Overview cites your domain and your position inside it, in the SEO module. For prompts, mentions, sources, competitors and sentiment, with a daily AI visibility index.',
    cadence: 'Prompts daily or weekly. AI Overview keyword data weekly.',
    price:
      'GEO from €59 a month for 53 daily prompts on 3 chatbots. SEO and GEO together from €149.',
    priceFrom: 59,
    free: 'A 14-day trial covering SEO and GEO.',
    api: 'API and MCP on every plan.',
    pickIf:
      'you work in European markets and want keywords and prompts on one credit pool',
  },
  {
    id: 'accuranker',
    name: 'AccuRanker',
    kind: 'keyword',
    href: '/alternatives/accuranker',
    engines: {
      chatgpt: 'yes',
      aio: 'yes',
      aimode: 'yes',
      gemini: 'yes',
      copilot: 'yes',
    },
    engineNote:
      'AccuLLM asks ChatGPT, AI Overviews, AI Mode, Gemini and Copilot Search. You pick the engines for each prompt.',
    measures:
      'Keywords where your domain owns a link in the AI Overview, with the top cited URLs and domains. AccuLLM adds visibility, sentiment, rank, citations and share of citations.',
    cadence: 'Daily.',
    price:
      'AccuLLM Lite €149 a month for 500 prompts, sold apart from the rank tracker (from €269 for 2,000 keywords).',
    priceFrom: 149,
    free: null,
    api: 'MCP on every plan, API on LLM Pro.',
    pickIf:
      'you track thousands of keywords daily and want AI Overview ownership beside them',
  },
  {
    id: 'peec',
    name: 'Peec AI',
    kind: 'prompt',
    href: '/alternatives/peec-ai',
    engines: {
      chatgpt: 'yes',
      perplexity: 'yes',
      aio: 'yes',
      aimode: 'yes',
      gemini: 'yes',
      claude: 'more',
      grok: 'more',
    },
    engineNote:
      'Pick 3 of ChatGPT, Perplexity, AI Overviews, AI Mode, Gemini, Bing AI Mode, Meta AI and others, and add more for a fee. Claude and Grok are on Enterprise.',
    measures:
      'Visibility, position, sentiment and share of voice against competitors, cited sources, prompt volume, AI crawler visits and AI referrals.',
    cadence: 'Daily.',
    price:
      'Starter $95 a month for 50 prompts on 3 engines, with unlimited users.',
    priceFrom: 95,
    free: 'A 7-day trial with no card.',
    api: 'MCP on every plan, API from Pro at $245.',
    pickIf:
      'a marketing team wants a daily dashboard with sentiment and unlimited seats',
  },
  {
    id: 'profound',
    name: 'Profound',
    kind: 'prompt',
    href: '/alternatives/profound',
    engines: {
      chatgpt: 'yes',
      perplexity: 'yes',
      aimode: 'yes',
      gemini: 'yes',
      grok: 'yes',
      claude: 'yes',
      aio: 'yes',
    },
    engineNote:
      'Up to 11, set by your contract, including ChatGPT, Perplexity, AI Mode, Gemini, Grok, DeepSeek, Claude, AI Overviews and Qwen.',
    measures:
      'Citations, sentiment, ranking and share of voice, ChatGPT Shopping, prompt volumes from real conversations, and AI agent visits read from your server logs.',
    cadence: 'Daily, and custom for large prompt sets.',
    price: 'Only an Enterprise plan, priced on request.',
    priceFrom: null,
    free: null,
    api: 'API and MCP on Enterprise.',
    pickIf:
      'you’re a large brand that wants server-log agent analytics and drafts published to your CMS',
  },
  {
    id: 'otterly',
    name: 'Otterly.AI',
    kind: 'prompt',
    href: '/alternatives/otterly-ai',
    engines: {
      chatgpt: 'yes',
      aio: 'yes',
      perplexity: 'yes',
      aimode: 'yes',
      gemini: 'yes',
      claude: 'more',
      grok: 'more',
    },
    engineNote:
      '4 of 11 engines on self-serve plans, paid in credits, including Bing AI Mode. Claude uses 3 credits a check and Grok 8. Copilot isn’t listed.',
    measures:
      'Brand visibility, sentiment, share of voice and cited sources, with a GEO audit of crawlability and content.',
    cadence: 'Daily, or weekly on Premium.',
    price: 'Lite €29 a month for 2,000 credits, about 16 prompts on 4 engines.',
    priceFrom: 29,
    free: 'A 7-day trial with no card.',
    api: 'API and MCP from Standard, at €189 a month.',
    pickIf: 'you want the cheapest daily start',
  },
  {
    id: 'scrunch',
    name: 'Scrunch',
    kind: 'prompt',
    href: '/alternatives/scrunch',
    engines: {
      chatgpt: 'yes',
      perplexity: 'yes',
      gemini: 'yes',
      aio: 'yes',
      aimode: 'yes',
      copilot: 'yes',
      grok: 'yes',
      claude: 'more',
    },
    engineNote:
      '8 on Core, including Copilot, Grok and Meta AI. Claude is an Enterprise add-on.',
    measures:
      'Brand presence, position, sentiment and citations, AI referrals and AI agent traffic, plus pages it optimizes and generates.',
    cadence: 'Daily for the first 14 days, then every 72 hours by default.',
    price: 'Core $250 a month for 15,000 responses.',
    priceFrom: 250,
    free: 'A 7-day trial that needs a card.',
    api: 'MCP on every plan, API keys on Enterprise.',
    pickIf:
      'you want Grok, Meta AI and Copilot tracked, plus pages written for the gaps',
  },
  {
    id: 'athenahq',
    name: 'AthenaHQ',
    kind: 'prompt',
    href: '/alternatives/athenahq',
    engines: {
      chatgpt: 'yes',
      perplexity: 'yes',
      aio: 'yes',
      gemini: 'yes',
      copilot: 'yes',
      aimode: 'more',
      claude: 'more',
      grok: 'more',
    },
    engineNote:
      'ChatGPT, Perplexity, AI Overviews, Gemini and Copilot on the free plan. AI Mode, Claude, Grok and others on Starter.',
    measures:
      'Mention rate, citation rate, share of voice, position and sentiment, with Search Console and Google Analytics connected.',
    cadence: 'On your schedule, weekly to monthly, or on demand.',
    price: 'A free plan with 300 credits. Starter $295 a month.',
    priceFrom: 0,
    free: 'A free plan, at 1 credit an answer.',
    api: 'An MCP server, and the API as an add-on on Starter.',
    pickIf: 'you want to try prompt tracking free before you pay',
  },
  {
    id: 'rankscale',
    name: 'Rankscale',
    kind: 'prompt',
    engines: {
      chatgpt: 'yes',
      aimode: 'yes',
      aio: 'yes',
      gemini: 'yes',
      claude: 'yes',
      perplexity: 'yes',
    },
    engineNote:
      '17 or more on every plan. ChatGPT, AI Mode, AI Overviews, Bing AI Mode and Gemini from their apps, and Claude, Perplexity, DeepSeek and Mistral through APIs.',
    measures:
      'Visibility score, share of voice, mentions, citations, sentiment and position, plus AI crawler visits and AI referrals from Google Analytics.',
    cadence: 'Hourly to every two months, set for each prompt.',
    price: 'Pro €99 a month for 1,200 credits, up to 4,800 answers.',
    priceFrom: 99,
    free: 'A 7-day trial.',
    api: 'MCP on every plan, API from Pro+ at €229.',
    pickIf:
      'you need Claude, DeepSeek or Mistral, in any country, on the entry plan',
  },
  {
    id: 'surfer',
    name: 'Surfer AI Tracker',
    kind: 'prompt',
    href: '/alternatives/surfer-seo',
    engines: {
      chatgpt: 'yes',
      gemini: 'yes',
      perplexity: 'yes',
      aimode: 'yes',
      aio: 'yes',
    },
    engineNote:
      'All five on AI Search Analytics, asked in the apps rather than through APIs. The Standard plan tracks ChatGPT only.',
    measures:
      'Visibility score, mention rate, average position, cited sources and share of voice, with a mention gap report.',
    cadence: 'Daily, or weekly on Standard.',
    price:
      'AI Search Analytics $95 a month ($82 billed yearly) for 50 prompts.',
    priceFrom: 95,
    free: 'A free AI visibility audit. A trial isn’t stated.',
    api: 'MCP on AI Search Analytics, API from Peace of Mind.',
    pickIf: 'you write in Surfer and want tracking beside the editor',
  },
  {
    id: 'ziptie',
    name: 'ZipTie',
    kind: 'prompt',
    engines: {
      chatgpt: 'yes',
      aio: 'yes',
      perplexity: 'yes',
      aimode: 'yes',
      gemini: 'yes',
    },
    engineNote:
      'Any of 7, priced by how many you run, including Bing AI Mode and Bing AI Overview.',
    measures:
      'Mention rate, citations with their position and sentiment, competitors in the same answers, and the Google and Bing top 10.',
    cadence: 'Every 1, 7 or 30 days.',
    price:
      'From $25.65 a month for 30 daily prompts on 3 engines, at $0.01 a check.',
    priceFrom: 25.65,
    free: 'A 7-day trial with 25 daily prompts and no card.',
    api: 'API and MCP for $10 a month.',
    pickIf: 'you want to pay per check with nothing bundled',
  },
  {
    id: 'llmrefs',
    name: 'LLMrefs',
    kind: 'prompt',
    engines: {
      chatgpt: 'yes',
      aio: 'yes',
      aimode: 'yes',
      gemini: 'yes',
      perplexity: 'yes',
      claude: 'yes',
      grok: 'yes',
      copilot: 'yes',
    },
    engineNote:
      'All major engines on its one plan, including Claude, Grok and Copilot.',
    measures:
      'Mentions, sources, fan-out queries, share of voice and position, grouped by keyword.',
    cadence: 'Weekly to daily.',
    price: 'One plan at $79 a month.',
    priceFrom: 79,
    free: 'A 7-day trial with no card.',
    api: 'API on the plan. MCP isn’t stated.',
    pickIf: 'you think in keywords and want every engine at one flat price',
  },
  {
    id: 'seo-skill',
    name: 'SEO Skill',
    kind: 'prompt',
    href: '/features/ai-visibility-checker',
    engines: { chatgpt: 'yes', gemini: 'yes', aimode: 'yes', aio: 'yes' },
    engineNote:
      'ChatGPT search, the Gemini app, AI Mode and AI Overviews, plus Google’s and Microsoft’s own AI numbers read from Search Console and Bing Webmaster Tools.',
    measures:
      'Whether each answer cites you, mentions you or neither, competitors on the same answers, the searches ChatGPT ran, and Google’s own AI clicks and impressions for your pages.',
    cadence:
      'When you or your agent asks, weekly in the site audit and monthly in the SEO loop, 1 to 5 samples a question.',
    price: `Plans from $${PLAN_PRICES[0]} a month of usage. 10 questions on four engines use about ${usage(10 * COST.aiQuestion)}.`,
    priceFrom: PLAN_PRICES[0],
    free: 'A free checker for 3 questions on four engines.',
    api: 'It is an MCP server and a CLI.',
    pickIf:
      'your own coding agent should change the pages, then check the same questions again',
  },
]

/**
 * AI answers a month on each tool's entry plan, from the same vendor pages,
 * for the sample size calculator. perAnswer is for tools billed by the check.
 */
export const allowances: {
  id: string
  plan: string
  price: number
  currency: '$' | '€'
  answers?: number
  perAnswer?: number
}[] = [
  { id: 'otterly', plan: 'Lite', price: 29, currency: '€', answers: 2000 },
  {
    id: 'ahrefs',
    plan: 'Basic prompt package',
    price: 50,
    currency: '$',
    answers: 2500,
  },
  { id: 'peec', plan: 'Starter', price: 95, currency: '$', answers: 4500 },
  { id: 'rankscale', plan: 'Pro', price: 99, currency: '€', answers: 4800 },
  {
    id: 'se-ranking',
    plan: 'SE Visible Basic',
    price: 89,
    currency: '$',
    answers: 11250,
  },
  { id: 'scrunch', plan: 'Core', price: 250, currency: '$', answers: 15000 },
  {
    id: 'ziptie',
    plan: 'Pay by the check',
    price: 25.65,
    currency: '$',
    perAnswer: 0.01,
  },
  // One question asked of four engines is four answers.
  {
    id: 'seo-skill',
    plan: 'Usage on any plan',
    price: PLAN_PRICES[0],
    currency: '$',
    perAnswer: usageUsd(COST.aiQuestion) / 4,
  },
]

export const trackerById = (id: string) => {
  const tracker = trackers.find((item) => item.id === id)
  if (!tracker) throw new Error(`Unknown tracker ${id}`)
  return tracker
}

export type Budget = 'free' | 'low' | 'mid' | 'high'
export const budgets: { id: Budget; label: string }[] = [
  { id: 'free', label: 'Free' },
  { id: 'low', label: 'Under 100' },
  { id: 'mid', label: '100 to 300' },
  { id: 'high', label: 'Over 300' },
]

/** The budget band a tool's entry price falls in. Euro prices count at face value. */
export const budgetOf = (tracker: Tracker): Budget =>
  tracker.priceFrom === null
    ? 'high'
    : tracker.priceFrom === 0
      ? 'free'
      : tracker.priceFrom < 100
        ? 'low'
        : tracker.priceFrom <= 300
          ? 'mid'
          : 'high'

export const quiz = [
  {
    id: 'need',
    question: 'What do you need to see?',
    options: [
      { id: 'google', label: 'Google AI Overviews for my keywords' },
      { id: 'assistants', label: 'ChatGPT and other assistants' },
      { id: 'both', label: 'Both' },
    ],
  },
  {
    id: 'stack',
    question: 'Which SEO suite do you already pay for?',
    options: [
      { id: 'semrush', label: 'Semrush' },
      { id: 'ahrefs', label: 'Ahrefs' },
      { id: 'seranking', label: 'SE Ranking' },
      { id: 'none', label: 'None of these' },
    ],
  },
  {
    id: 'budget',
    question: 'What can you spend a month, in dollars or euros?',
    options: budgets.map((budget) => ({ id: budget.id, label: budget.label })),
  },
  {
    id: 'team',
    question: 'Who acts on the numbers?',
    options: [
      { id: 'agent', label: 'Me and my AI agent' },
      { id: 'team', label: 'A marketing team' },
      { id: 'clients', label: 'Clients, as reports' },
    ],
  },
] as const

export type Answers = {
  need: 'google' | 'assistants' | 'both'
  stack: 'semrush' | 'ahrefs' | 'seranking' | 'none'
  budget: Budget
  team: 'agent' | 'team' | 'clients'
}

/** The quiz's pick and runner-up, by tracker id. Every path is written out here. */
export const pickTracker = ({
  need,
  stack,
  budget,
  team,
}: Answers): [string, string] => {
  if (budget === 'free') {
    if (need === 'google') return ['search-console', 'athenahq']
    if (need === 'assistants') return ['athenahq', 'chatgpt-business']
    return ['search-console', 'athenahq']
  }
  // A Google-only runner-up that fits the budget.
  const google = budget === 'low' ? 'ziptie' : 'awr'
  if (stack === 'semrush')
    return ['semrush', need === 'google' ? google : 'peec']
  if (stack === 'ahrefs') return ['ahrefs', need === 'google' ? google : 'peec']
  if (stack === 'seranking')
    return ['se-ranking', need === 'google' ? google : 'otterly']
  if (budget === 'high')
    return need === 'google' ? ['awr', 'accuranker'] : ['profound', 'scrunch']
  if (budget === 'low') {
    if (need === 'google') return ['ziptie', 'search-console']
    if (need === 'assistants')
      return team === 'agent'
        ? ['seo-skill', 'peec']
        : team === 'team'
          ? ['peec', 'surfer']
          : ['rankscale', 'peec']
    return team === 'agent'
      ? ['seo-skill', 'ziptie']
      : team === 'team'
        ? ['surfer', 'peec']
        : ['rankscale', 'ziptie']
  }
  if (need === 'google') return ['awr', 'se-ranking']
  if (need === 'assistants')
    return team === 'agent'
      ? ['rankscale', 'seo-skill']
      : team === 'team'
        ? ['scrunch', 'peec']
        : ['rankscale', 'otterly']
  return team === 'agent'
    ? ['seo-skill', 'se-ranking']
    : team === 'team'
      ? ['se-ranking', 'awr']
      : ['awr', 'rankscale']
}

export const sources = [
  {
    fact: 'Search Console generative AI report',
    url: 'https://support.google.com/webmasters/answer/16984139',
  },
  {
    fact: 'Search Console generative AI reports launch',
    url: 'https://developers.google.com/search/blog/2026/06/gen-ai-performance-reports',
  },
  {
    fact: 'Search Console AI clicks and query groups',
    url: 'https://developers.google.com/search/blog/2026/12/search-generative-ai-insights',
  },
  {
    fact: 'Search Analytics API',
    url: 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query',
  },
  {
    fact: 'Bing AI Performance',
    url: 'https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c',
  },
  {
    fact: 'ChatGPT Business Hub insights',
    url: 'https://help.openai.com/en/articles/20001635-setting-up-your-business-on-chatgpt',
  },
  {
    fact: 'Semrush plans',
    url: 'https://www.semrush.com/pricing/seo-ai-search/',
  },
  {
    fact: 'Semrush AI Visibility Toolkit',
    url: 'https://www.semrush.com/kb/1493-ai-visibility-toolkit',
  },
  {
    fact: 'Semrush AI Overviews in Position Tracking',
    url: 'https://www.semrush.com/knowledge-base/en/articles/18624113-serp-features-ai-overview',
  },
  { fact: 'Ahrefs Brand Radar', url: 'https://ahrefs.com/brand-radar' },
  {
    fact: 'Ahrefs custom prompts',
    url: 'https://help.ahrefs.com/en/articles/13192745-how-to-set-up-custom-prompts-to-track-brand-visibility-in-ai-assistants',
  },
  {
    fact: 'SE Ranking AI tracker',
    url: 'https://seranking.com/ai-visibility-tracker.html',
  },
  { fact: 'SE Visible pricing', url: 'https://visible.seranking.com/pricing/' },
  {
    fact: 'Advanced Web Ranking AI tracking and pricing',
    url: 'https://www.advancedwebranking.com/pricing',
  },
  { fact: 'SISTRIX pricing', url: 'https://www.sistrix.com/pricing/' },
  { fact: 'AccuRanker pricing', url: 'https://www.accuranker.com/pricing/' },
  { fact: 'Peec AI pricing', url: 'https://peec.ai/pricing' },
  {
    fact: 'Peec AI trial',
    url: 'https://peec.ai/comparison/peec-ai-vs-ahrefs-brand-radar',
  },
  { fact: 'Profound pricing', url: 'https://www.tryprofound.com/pricing' },
  { fact: 'Otterly.AI pricing', url: 'https://otterly.ai/pricing' },
  { fact: 'Otterly.AI trial', url: 'https://help.otterly.ai/free-trial' },
  { fact: 'Scrunch pricing and trial', url: 'https://scrunch.com/pricing/' },
  { fact: 'AthenaHQ plans', url: 'https://athenahq.ai/plans' },
  { fact: 'Rankscale pricing', url: 'https://rankscale.ai/pricing.md' },
  { fact: 'Surfer AI Tracker', url: 'https://surfer.ai/ai-tracker/' },
  { fact: 'ZipTie pricing', url: 'https://ziptie.ai/pricing/' },
  { fact: 'LLMrefs', url: 'https://llmrefs.com/' },
]
