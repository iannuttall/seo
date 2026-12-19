import {
  AiChat02Icon,
  Analytics02Icon,
  CloudServerIcon,
  CodeFolderIcon,
  DatabaseIcon,
  GithubIcon,
  PlugSocketIcon,
  QuillWrite01Icon,
  Robot01Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons'

// The comparison pages under /alternatives. Each competitor's facts live in
// its own JSON file in ./alternatives, read from that vendor's own pages on
// the date in `checked`, with a source URL for each fact. Those two are for
// scripts/refresh-alternatives.mjs and whoever re-reads the facts: the site
// never shows the date or links to the vendor. SEO Skill's own column comes
// from `seoSkill` below and must match apps/mcp/README.md.

export type Competitor = {
  slug: string
  name: string
  url: string
  kind:
    | 'hosted'
    | 'self-hosted'
    | 'connector'
    | 'developer platform'
    | 'data provider'
    | 'skill'
    | 'seo suite'
    | 'agency'
    | 'ai writer'
    | 'ai visibility'
  checked: string
  summary: string
  signIn: string
  tools: string
  dataSources: string[]
  clients: string[]
  webChat: string
  free: string
  price: string
  /** A few words from `free`, for the hub cards. */
  freeShort: string
  /** The cheapest paid plan from `price`, for the hub cards. */
  priceFrom: string
  writeActions: string
  dataStorage: string
  history: string
  licence: string
  github: {
    repo: string
    stars: number
    lastCommit: string
    version: string
    /** When scripts/refresh-alternatives.mjs last read the numbers. */
    read?: string
  } | null
  setup?: string
  /** Each item finishes the sentence "Pick {name} if". */
  pickIf: string[]
  /** The best other tools for the same job and when to stay, shown after SEO Skill's line in the short answer. */
  answer: string
  sources: { fact: string; url: string }[]
  /** Title tag and meta description written for this page's own searches, in place of the shared pattern. */
  title?: string
  description?: string
  /** false for an SEO suite page aimed at "X alternatives" rather than "free X alternatives": its heading and list drop "free". */
  leadWithFree?: false
}

const files = import.meta.glob<Competitor>('./alternatives/*.json', {
  eager: true,
  import: 'default',
})

/** Shorter names for headings, where the vendor's full name is long. */
const shortNames: Record<string, string> = {
  'mcp-gsc': 'mcp-gsc',
  'advanced-gsc': 'Advanced GSC',
  askwatch: 'AskWatch',
  'google-analytics-mcp': 'Google Analytics MCP',
  'search-console-mcp': 'search-console-mcp',
  mcpsearchconsole: 'mcpsearchconsole',
  'screaming-frog': 'Screaming Frog',
  'surendranb-ga4-mcp': 'surendranb GA4 MCP',
  'stape-ga4-mcp': 'Stape GA4 MCP',
  'getmcpads-ga4-mcp': 'getmcpads GA4 MCP',
  'ryze-ga4-mcp': 'Ryze GA4 MCP',
  'seranking-seo-skills': 'SE Ranking SEO skills',
  'semrush-ai-toolkit': 'Semrush AI toolkit',
  moz: 'Moz',
}

/** The groups on the hub, most searched first, each with its icon. */
export const groups = [
  {
    kind: 'seo suite',
    title: 'SEO tools and suites',
    text: 'Keyword research, backlinks, rank tracking, crawling and traffic estimates. Free tools for the everyday jobs, and your own Search Console data in your AI agent.',
    icon: Analytics02Icon,
  },
  {
    kind: 'agency',
    title: 'Done-for-you SEO and AI visibility services',
    text: 'A team that does the work on your site for a monthly fee, compared with running the same work through your own AI agent.',
    icon: UserGroupIcon,
  },
  {
    kind: 'ai visibility',
    title: 'AI visibility trackers',
    text: 'Tools that track how often ChatGPT, Gemini and Google’s AI answers mention or cite your brand.',
    icon: AiChat02Icon,
  },
  {
    kind: 'ai writer',
    title: 'AI article writers',
    text: 'Tools that write blog articles and publish them to your site, most of them on a schedule.',
    icon: QuillWrite01Icon,
  },
  {
    kind: 'hosted',
    title: 'Hosted SEO MCP servers',
    text: 'Add a URL to your agent and sign in. The closest match to the SEO Skill MCP server.',
    icon: CloudServerIcon,
  },
  {
    kind: 'self-hosted',
    title: 'Open source servers you run yourself',
    text: 'Free, but you run them on your own machine, usually with your own Google Cloud project.',
    icon: GithubIcon,
  },
  {
    kind: 'skill',
    title: 'SEO skills for coding agents',
    text: 'Instructions for Claude Code and similar agents. They bring their own data sources.',
    icon: Robot01Icon,
  },
  {
    kind: 'connector',
    title: 'Marketing data connectors',
    text: 'Search Console as one source among many ad, CRM and analytics sources.',
    icon: PlugSocketIcon,
  },
  {
    kind: 'developer platform',
    title: 'Developer tool platforms',
    text: 'Search Console as one toolkit in a platform for building your own agents.',
    icon: CodeFolderIcon,
  },
  {
    kind: 'data provider',
    title: 'SEO data providers',
    text: 'Keyword, ranking and backlink data from their own index, billed by use.',
    icon: DatabaseIcon,
  },
] as const

/**
 * The free web tools (ids in src/content/tools/manifest.mjs) that do the
 * same everyday jobs as each SEO suite, for its comparison page.
 */
export const suiteTools: Record<string, string[]> = {
  ahrefs: [
    'backlink-checker',
    'domain-rating-checker',
    'competitor-keyword-research',
    'website-traffic-checker',
  ],
  semrush: [
    'competitor-keyword-research',
    'serp-checker',
    'website-traffic-checker',
    'backlink-checker',
  ],
  moz: [
    'domain-rating-checker',
    'spam-score-checker',
    'backlink-checker',
    'competitor-keyword-research',
  ],
  similarweb: [
    'website-traffic-checker',
    'competitor-keyword-research',
    'domain-rating-checker',
    'domain-age-checker',
  ],
  spyfu: [
    'competitor-keyword-research',
    'serp-checker',
    'website-traffic-checker',
    'backlink-checker',
  ],
  accuranker: [
    'serp-checker',
    'google-algorithm-update-checker',
    'monthly-seo-report',
    'competitor-keyword-research',
  ],
  ubersuggest: [
    'competitor-keyword-research',
    'backlink-checker',
    'website-traffic-checker',
    'serp-checker',
  ],
  'screaming-frog': [
    'robots-txt-validator',
    'sitemap-validator',
    'canonical-checker',
    'internal-linking-tool',
  ],
  sitebulb: [
    'robots-txt-validator',
    'sitemap-validator',
    'canonical-checker',
    'schema-markup-validator',
  ],
  'surfer-seo': [
    'content-brief-generator',
    'seo-content-checker',
    'serp-checker',
    'competitor-keyword-research',
  ],
  answerthepublic: [
    'people-also-ask-tool',
    'word-combiner',
    'competitor-keyword-research',
    'serp-checker',
  ],
  'se-ranking': [
    'competitor-keyword-research',
    'backlink-checker',
    'serp-checker',
    'website-traffic-checker',
  ],
  serpstat: [
    'competitor-keyword-research',
    'backlink-checker',
    'serp-checker',
    'website-traffic-checker',
  ],
  majestic: [
    'backlink-checker',
    'domain-rating-checker',
    'spam-score-checker',
    'domain-age-checker',
  ],
  mangools: [
    'competitor-keyword-research',
    'serp-checker',
    'backlink-checker',
    'domain-rating-checker',
  ],
  firstindex: [
    'ai-visibility-checker',
    'google-index-checker',
    'robots-txt-validator',
    'content-brief-generator',
  ],
  'seo-powersuite': [
    'serp-checker',
    'backlink-checker',
    'internal-linking-tool',
    'robots-txt-validator',
  ],
}

/**
 * The ranked list of free alternatives at the top of each SEO suite's page.
 * `job` finishes "free alternatives for", `ours` is SEO Skill's free offer
 * for that job, shown apart from the list, and `picks` are competitor slugs
 * (their facts come from their own JSON files), plus 'search-console',
 * ranked by how much of the job each free version covers, with permanent
 * free versions ahead of trials. SEO Skill never ranks itself in these
 * lists, because we make it. List a tool only when its
 * free version does the same job: Ahrefs' free account covers only sites
 * you verify, and Search Console only your own site, so neither belongs in
 * a list about researching other sites.
 */
export const suiteRanked: Record<
  string,
  { job: string; ours: string; picks: string[] }
> = {
  semrush: {
    job: 'keyword, competitor and backlink research',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for competitor keywords, SERPs, traffic estimates and backlinks for any domain. Your own Search Console in your AI agent at no cost.',
    picks: [
      'ubersuggest',
      'spyfu',
      'mangools',
      'moz',
      'serpstat',
      'openseo',
      'se-ranking',
    ],
  },
  ahrefs: {
    job: 'backlink and competitor research',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for backlinks, Domain Rating by Ahrefs, competitor keywords and traffic estimates for any domain. Your own Search Console in your AI agent at no cost.',
    picks: [
      'semrush',
      'ubersuggest',
      'majestic',
      'seo-powersuite',
      'moz',
      'spyfu',
      'openseo',
      'se-ranking',
    ],
  },
  moz: {
    job: 'authority, link and keyword checks',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for Domain Rating by Ahrefs, spam score, backlinks and competitor keywords for any domain.',
    picks: [
      'semrush',
      'mangools',
      'ubersuggest',
      'spyfu',
      'majestic',
      'seo-powersuite',
      'ahrefs',
      'se-ranking',
    ],
  },
  similarweb: {
    job: 'traffic estimates for any website',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for organic search traffic estimates, competitor keywords, Domain Rating by Ahrefs and domain age for any domain. It does not estimate total visits, traffic channels or audiences, so it does not replace Similarweb for those. Your own Search Console and Google Analytics in your AI agent at no cost.',
    picks: [
      'ahrefs-traffic-explorer',
      'semrush-traffic',
      'spyfu',
      'ubersuggest',
      'se-ranking',
    ],
  },
  ubersuggest: {
    job: 'keyword ideas, site audits and competitor checks',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for competitor keywords, backlinks, traffic estimates and SERPs. A site crawl of up to 10,000 pages in the CLI, on your own machine.',
    picks: ['semrush', 'mangools', 'answerthepublic', 'spyfu', 'moz'],
  },
  spyfu: {
    job: 'competitor keyword research',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for the organic keywords a competitor ranks for, SERPs, traffic estimates and backlinks. No ad history.',
    picks: ['semrush', 'ubersuggest', 'mangools', 'se-ranking'],
  },
  mangools: {
    job: 'keyword research and SERP checks',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for competitor keywords, SERPs, backlinks and Domain Rating by Ahrefs. Keyword volumes in your AI agent on your plan’s usage.',
    picks: [
      'semrush',
      'ubersuggest',
      'answerthepublic',
      'spyfu',
      'moz',
      'se-ranking',
    ],
  },
  'se-ranking': {
    job: 'all-round SEO research and tracking',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for competitor keywords, backlinks, SERPs and traffic estimates. Your own Search Console reports in your AI agent at no cost.',
    picks: [
      'semrush',
      'ubersuggest',
      'mangools',
      'seo-powersuite',
      'moz',
      'openseo',
    ],
  },
  serpstat: {
    job: 'keyword, competitor and backlink research',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for competitor keywords, backlinks, SERPs and traffic estimates for any domain. Your own Search Console in your AI agent at no cost.',
    picks: ['semrush', 'ubersuggest', 'mangools', 'spyfu', 'se-ranking'],
  },
  majestic: {
    job: 'backlink research',
    ours: 'Free to try once a month without an account, then 3 checks a day each with a free account, for backlinks, Domain Rating by Ahrefs, spam score and domain age for any domain.',
    picks: ['semrush', 'seo-powersuite', 'ubersuggest', 'moz'],
  },
  'seo-powersuite': {
    job: 'rank checks, site audits and backlinks',
    ours: 'A free site crawl of up to 10,000 pages in the CLI on your own machine, and backlinks and SERPs on the web, free to try without an account. Your real positions from your own Search Console in your AI agent.',
    picks: ['screaming-frog', 'semrush', 'ubersuggest', 'ahrefs', 'mangools'],
  },
  'screaming-frog': {
    job: 'technical site crawls',
    ours: 'A free site crawl of up to 10,000 pages, run by the CLI on your own machine (usually through your AI agent, with no window to click around in). Free robots.txt, sitemap and canonical checks on the web.',
    picks: ['ahrefs', 'seo-powersuite', 'sitebulb', 'ubersuggest', 'semrush'],
  },
  sitebulb: {
    job: 'technical site audits',
    ours: 'A free site crawl of up to 10,000 pages, run by the CLI on your own machine (usually through your AI agent, with no visual reports). Free robots.txt, sitemap, canonical and schema checks on the web.',
    picks: [
      'screaming-frog',
      'ahrefs',
      'seo-powersuite',
      'ubersuggest',
      'semrush',
    ],
  },
  accuranker: {
    job: 'rank tracking',
    ours: 'Your own Search Console positions, free in your AI agent, with before and after comparisons. Checking named searches on Google uses your plan’s usage.',
    picks: [
      'search-console',
      'ubersuggest',
      'semrush',
      'seo-powersuite',
      'se-ranking',
    ],
  },
  answerthepublic: {
    job: 'finding the questions people search',
    ours: 'A free People Also Ask tool and competitor keyword lookup (once a month without an account, then 3 checks a day each with a free account), and a free word combiner. The questions your own site already shows for, from Search Console, in your AI agent.',
    picks: ['ubersuggest', 'semrush', 'mangools'],
  },
  'surfer-seo': {
    job: 'content research and optimization',
    ours: 'A free content brief generator and SERP checker (once a month without an account, then 3 checks a day each with a free account), and a free SEO content checker. Your agent can also check new copy with seo lint before you publish.',
    picks: ['ubersuggest', 'ahrefs', 'neuronwriter', 'frase', 'clearscope'],
  },
}

/** Who each tool in a ranked list suits, finishing "Best for". */
export const pickSuits: Record<string, string> = {
  'search-console':
    'anyone with a site: the real clicks, positions and searches for your own pages, which no third-party index has',
  semrush:
    'competitor keyword, backlink and domain research on a few domains a day',
  ahrefs:
    'auditing your own verified sites, and one AI Content Helper draft a month',
  'ahrefs-traffic-explorer':
    'total visits, 10+ traffic channels, countries and audience overlap for any domain, as an add-on to the free Ahrefs plan',
  'semrush-traffic':
    'a free daily look at any site’s visits and engagement, then full traffic and market data on a paid toolkit',
  ubersuggest: 'beginners who need a few keyword or site checks a day',
  mangools: 'quick keyword difficulty checks a few times a day',
  spyfu: 'a first look at a competitor’s paid and organic keywords',
  moz: 'Domain Authority checks with the MozBar in your browser',
  majestic: 'a quick look at a site’s links with Trust Flow and Citation Flow',
  'seo-powersuite':
    'desktop rank checks, a 500-page audit and backlinks for one project',
  'screaming-frog':
    'a full technical crawl of a site up to 500 URLs, in a desktop app',
  sitebulb:
    'two weeks of a full desktop audit with visual explanations, with no card',
  'se-ranking': 'two weeks of a full SEO suite, with no card',
  serpstat:
    'ten keyword, site and link searches a day on a free account, with no card',
  answerthepublic: 'question ideas from autocomplete, three searches a day',
  openseo:
    'hosting a whole research app yourself, or paying by usage instead of a subscription',
  askwatch:
    'Search Console in your agent for free with no setup beyond a personal link',
  'mcp-gsc':
    'developers happy to run a free Python server with their own Google Cloud project',
  mcpsearchconsole:
    'a few Search Console pulls a day from a hosted server, with no card',
  'search-console-mcp':
    'a free local server and CLI that also reads Bing, GA4 and AdSense',
  'mcp-server-gsc':
    'a small free local server that reads Search Console through a service account',
  'suganthan-gsc-mcp': 'a free local server for Claude Desktop and Claude Code',
  'advanced-gsc':
    'Search Console and GA4 next to SERP, keyword and backlink tools in one hosted server',
  'gsc-wizard':
    'more than 16 months of history, with Bing and Merchant Center in the same connector',
  'seo-gets':
    'a free multi-site Search Console dashboard, with GA4, client portals and an MCP on its paid plan',
  'mangools-mcp':
    'small sites wanting keyword, SERP, backlink and Search Console data on a free plan',
  'se-ranking-mcp':
    'trying a full suite’s keyword, backlink and local data in your agent without a card',
  'dataforseo-mcp':
    'raw SEO data in your agent, paid by the call with no subscription',
  chatseo:
    'a chat app that runs its own SEO agents on your Search Console and market data',
  'moz-mcp':
    'low-cost access to Moz link and keyword metrics, paid by the row with no suite',
  'ahrefs-mcp':
    'teams already paying for Ahrefs who want its index and rank tracking in their agent',
  'semrush-mcp':
    'teams already paying for Semrush who want its traffic, keyword and backlink data in agents',
  'google-analytics-mcp':
    'developers who want Google’s own read-only Analytics server on their machine',
  'surendranb-ga4-mcp':
    'developers who want a free local server with built-in analysis recipes and schema checks',
  'stape-ga4-mcp':
    'adding Google’s read-only Analytics tools to Claude or ChatGPT with only a Google sign-in',
  'getmcpads-ga4-mcp':
    'deep GA4 setup checks across 27 read-only tools, hosted or self-hosted',
  'ryze-ga4-mcp':
    'marketers who want GA4, Search Console and ad accounts in one paid connector',
  'claude-seo':
    'Claude Code users who want free site audits from a large set of SEO skills and agents',
  marketingskills:
    'founders who want free SEO audit, schema and AI search skills with no account',
  'aaron-marketing-skills':
    'teams who want free SEO skills with quality gates, run on pasted first-party data',
  'notfair-plugin':
    'reading live Search Console and GA4 in your agent without a Google Cloud project',
  'seranking-seo-skills':
    'SE Ranking customers who want finished briefs, audits and backlink gap reports',
  indexed:
    'SaaS teams wanting links, technical SEO and pipeline reporting from their CRM',
  'arobis-ai':
    'funded B2B SaaS teams wanting placements, pull-request changes and a nightly portal',
  doodleweb:
    'B2B SaaS on a smaller budget who want to approve every page first',
  firstindex:
    'software companies that want a team shipping changes to their site every day',
  answerfolk:
    'bootstrapped SaaS on code-built sites who want the founder shipping weekly changes',
  byword:
    'teams writing many articles at once from keyword lists, datasets or templates',
  'koala-ai':
    'writers who steer each article themselves and want a cheap plan with a free start',
  blogseo:
    'daily autopilot articles on an unusual CMS, with Bing and Search Console tracking included',
  outrank:
    'an article a day on autopilot, plus rewrites of articles that start slipping',
  distribb:
    'local businesses wanting articles, review replies and Business Profile posts in one plan',
  seobot:
    'small sites wanting a few hands-off articles a month at the lowest entry price',
  arvow:
    'agencies turning keywords, RSS feeds or YouTube channels into scheduled articles across many sites',
  athenahq:
    'trying AI answer tracking free, with Search Console data and content agents alongside',
  'semrush-ai-toolkit':
    'Semrush users wanting any domain’s AI mentions next to their keyword rankings',
  'otterly-ai':
    'small teams wanting the cheapest daily AI answer tracking with a no-card trial',
  'peec-ai':
    'marketing teams wanting a daily multi-engine dashboard with unlimited users and an MCP server',
  scrunch:
    'teams wanting pages optimized and generated for AI search alongside daily tracking',
  'ahrefs-brand-radar':
    'Ahrefs users wanting any brand’s AI visibility without choosing prompts first',
  profound:
    'large brands needing SSO, content agents and bot-log analytics in one product',
  'porter-metrics':
    'marketers who want a free Search Console MCP that keeps working after the trial',
  windsor:
    'querying Search Console next to GA4 and ad platforms, with a small forever free plan',
  coupler:
    'importing Search Console into sheets or a warehouse, then asking your AI about it',
  dataslayer:
    'teams wanting Search Console in Sheets, Looker Studio and Claude on one cheap plan',
  supermetrics:
    'marketing teams that already report on many ad and analytics sources',
  'two-minute-reports':
    'agencies wanting client dashboards and AI answers from the same Search Console data',
  funnel:
    'larger marketing teams already storing data in Funnel with shared metric definitions',
  composio:
    'developers building agents who want 9 ready-made Search Console tools on a large free plan',
  treg: 'developers who want one key for thousands of APIs, with their own Search Console calls unmetered',
  pipedream:
    'developers who already build workflows in Pipedream and want its Search Console actions',
  activepieces:
    'builders who want ready-made Search Console tools free, on cloud or self-hosted',
  make: 'teams already automating with Make who want to define each tool themselves',
  'zapier-mcp':
    'Zapier users wanting GA4 reports next to Gmail, Slack and their CRM',
  neuronwriter:
    'a week of a full content editor with SERP-based terms and a content score, with no card',
  frase:
    'a week of briefs and content scoring for Google and AI search, with no card',
  clearscope:
    'two weeks of content grading for teams already set on a premium tool',
}

/**
 * Picks with no fact file of their own, each from the vendor's own pages:
 * Google's Search Console help,
 * neuronwriter.com/pricing, frase.io/pricing and clearscope.io/pricing.
 * A pick with no review page here links to the vendor.
 */
export const listPicks: Record<
  string,
  {
    name: string
    freeShort: string
    free: string
    priceFrom: string
    href: string
    link: string
  }
> = {
  'search-console': {
    name: 'Google Search Console',
    freeShort: 'Free',
    free: 'Free for sites you verify. It shows your own clicks, impressions, average position and searches for the last 16 months, plus index status and URL Inspection.',
    priceFrom: 'No paid plan',
    href: 'https://search.google.com/search-console',
    link: 'Open Search Console',
  },
  'ahrefs-traffic-explorer': {
    name: 'Ahrefs Traffic Explorer',
    freeShort: 'Free traffic checker',
    free: 'The free website traffic checker gives a traffic estimate for any website or page. Full Traffic Explorer reports are free only for sites you verify. Other domains need the Traffic Explorer add-on, which works on any Ahrefs plan, including the free one.',
    priceFrom: '$99 a month (Traffic Explorer add-on)',
    href: '/alternatives/ahrefs',
    link: 'More about Ahrefs',
  },
  'semrush-traffic': {
    name: 'Semrush Traffic & Market',
    freeShort: '1 free traffic check a day',
    free: 'The free website traffic checker estimates total visits, unique visitors, engagement, and organic and paid traffic for any domain, once a day with no account. A free account gets 10 reports a day, but its Traffic Analytics reports only show sample domains. Full traffic and market data for any domain needs the Traffic & Market toolkit.',
    priceFrom: '$289 a month (Traffic & Market Pro)',
    href: '/alternatives/semrush',
    link: 'More about Semrush',
  },
  neuronwriter: {
    name: 'NeuronWriter',
    freeShort: '7-day trial, no card',
    free: 'A 7-day free trial on Gold plan terms with no credit card, which covers 75 Content Writer analyses, the Content Designer and the content planner. No free plan after the trial.',
    priceFrom: '$23 a month (Bronze)',
    href: 'https://neuronwriter.com/pricing',
    link: 'NeuronWriter pricing',
  },
  frase: {
    name: 'Frase',
    freeShort: '7-day trial, no card',
    free: 'A 7-day free trial of the Professional features with no credit card, including SERP research, briefs and SEO and AI-search scoring, capped at trial quantities. Nothing is billed if you don’t pick a plan.',
    priceFrom: '$55 a month billed yearly, or $69 monthly (Starter)',
    href: 'https://www.frase.io/pricing',
    link: 'Frase pricing',
  },
  clearscope: {
    name: 'Clearscope',
    freeShort: '14-day trial',
    free: 'A 14-day free trial. Its pricing page doesn’t say whether it needs a card or what the trial caps. No free plan.',
    priceFrom: '$129 a month (Essentials)',
    href: 'https://clearscope.io/pricing',
    link: 'Clearscope pricing',
  },
}

/**
 * Every other alternatives page ranks the rest of its group, in this order:
 * permanent free versions first, then trials, then by how much of the job
 * the free version does. A tool sits in one group only, and a group holds
 * only tools that do the same job (Signpost decision \"Ranked alternatives
 * lists compare only tools that do the same job\"). SEO Skill is never in a
 * group. `ours` is what SEO Skill does for that job, shown in the card
 * under the list.
 */
export const rankedGroups: {
  job: string
  ours: string
  /** Finishes \"a good fit if\" in the short answer's SEO Skill sentence. */
  fit: string
  slugs: string[]
}[] = [
  {
    job: 'Search Console in your AI agent',
    fit: 'you want Search Console in your agent for free, with no Google Cloud project',
    ours: 'Every tool your agent calls on demand is free with no usage cap, behind one URL and a read-only Google sign-in, with Search Console, Google Analytics, URL Inspection and index checks.',
    slugs: [
      'askwatch',
      'mcp-gsc',
      'mcpsearchconsole',
      'search-console-mcp',
      'mcp-server-gsc',
      'suganthan-gsc-mcp',
      'advanced-gsc',
      'gsc-wizard',
      'seo-gets',
    ],
  },
  {
    job: 'SEO data in your AI agent',
    fit: 'you want your own Search Console next to keyword and backlink data in your agent',
    ours: 'Search Console and Google Analytics in your agent at no cost. Keyword, SERP and competitor research runs on your plan’s usage, $1 of it free once, or on your own DataForSEO or Ahrefs key with nothing added.',
    slugs: [
      'mangools-mcp',
      'se-ranking-mcp',
      'dataforseo-mcp',
      'openseo',
      'chatseo',
      'moz-mcp',
      'ahrefs-mcp',
      'semrush-mcp',
    ],
  },
  {
    job: 'Google Analytics in your AI agent',
    fit: 'you want Google Analytics and Search Console in your agent, with nothing to install',
    ours: 'Google Analytics and Search Console in your agent at no cost, behind one URL and a Google sign-in, with nothing to install.',
    slugs: [
      'google-analytics-mcp',
      'surendranb-ga4-mcp',
      'stape-ga4-mcp',
      'getmcpads-ga4-mcp',
      'ryze-ga4-mcp',
    ],
  },
  {
    job: 'SEO in coding agents',
    fit: 'you want an SEO skill that works from your live Search Console data',
    ours: 'One skill and one hosted MCP server, free for every tool your agent calls on demand, so the skill works from your live Search Console and Google Analytics.',
    slugs: [
      'claude-seo',
      'marketingskills',
      'aaron-marketing-skills',
      'notfair-plugin',
      'seranking-seo-skills',
    ],
  },
  {
    job: 'done-for-you SEO for software companies',
    fit: 'you want your own AI agent to do the work, with you approving each change',
    ours: 'Search Console reports, page checks and index checks are free on demand. Your own agent makes the changes you approve, and the weekly audit and AI answer check run on paid plans.',
    slugs: ['indexed', 'arobis-ai', 'doodleweb', 'firstindex', 'answerfolk'],
  },
  {
    job: 'AI blog articles published to your site',
    fit: 'you want your agent to pick each page from your Search Console and check the draft',
    ours: 'Your agent picks the page to write from your own Search Console, writes it with the model you already use, and checks the draft with seo lint before you read it. Every on-demand tool is free.',
    slugs: [
      'byword',
      'koala-ai',
      'blogseo',
      'outrank',
      'distribb',
      'seobot',
      'arvow',
    ],
  },
  {
    job: 'tracking your brand in AI answers',
    fit: 'you want your agent to check AI answers and fix the pages that should be cited',
    ours: 'A free AI visibility checker on the web, and AI answer checks in your agent on your plan’s usage. The weekly AI answer check runs on paid plans.',
    slugs: [
      'athenahq',
      'semrush-ai-toolkit',
      'otterly-ai',
      'peec-ai',
      'scrunch',
      'ahrefs-brand-radar',
      'profound',
    ],
  },
  {
    job: 'marketing data in reports and AI',
    fit: 'you only need Search Console and Google Analytics in your agent, with no data flow to set up',
    ours: 'Search Console, Google Analytics and Clicky in your agent at no cost, read live on each request, with no data flow to set up.',
    slugs: [
      'porter-metrics',
      'windsor',
      'coupler',
      'dataslayer',
      'supermetrics',
      'two-minute-reports',
      'funnel',
    ],
  },
  {
    job: 'Search Console tools for agents you build',
    fit: 'you want a server built for SEO questions rather than a general tool platform',
    ours: 'A server built for SEO questions, free for every tool your agent calls on demand, with no workspace or data flow to set up first.',
    slugs: [
      'composio',
      'treg',
      'pipedream',
      'activepieces',
      'make',
      'zapier-mcp',
    ],
  },
]

/** The same, on SEO suite pages. */
const suiteFit =
  'you want free lookups you can try without an account and your own Search Console in your agent'

/** The ranked list on a page: its own suite list, or the rest of its group. */
export const rankingFor = (slug: string) => {
  const own = suiteRanked[slug]
  if (own) return { ...own, fit: suiteFit }
  const group = rankedGroups.find((entry) => entry.slugs.includes(slug))
  if (!group) return undefined
  return {
    job: group.job,
    ours: group.ours,
    fit: group.fit,
    picks: group.slugs.filter((other) => other !== slug),
  }
}

export const kindIcon = (kind: string) =>
  groups.find((group) => group.kind === kind)?.icon ?? CloudServerIcon

const kindOrder = groups.map((group) => group.kind as string)

export const competitors = Object.values(files)
  .map((item) => ({ ...item, short: shortNames[item.slug] ?? item.name }))
  .sort(
    (a, b) =>
      kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
      (b.github?.stars ?? 0) - (a.github?.stars ?? 0) ||
      a.slug.localeCompare(b.slug),
  )

export type CompetitorEntry = (typeof competitors)[number]

/** SEO Skill's column, from the confirmed product facts. */
export const seoSkill = {
  name: 'SEO Skill',
  kind: 'Hosted MCP server, plus an open source CLI and local MCP server',
  signIn:
    'Add https://seoskill.dev/mcp to your agent and sign in with Google. Read-only access, no Google Cloud project, no API key.',
  tools:
    'Seven hosted tools (seo_sites, seo_report, seo_page, seo_compare, seo_index, seo_research and seo_data). The CLI adds the site crawl, internal links and Bing.',
  dataSources:
    'Google Search Console, Google Analytics, URL Inspection, Clicky, and DataForSEO research on your plan’s usage, or your own DataForSEO or Ahrefs key. Bing Webmaster Tools in the CLI. Free Domain Rating by Ahrefs on research rows.',
  clients:
    'Claude Code, Claude, ChatGPT, Codex, Cursor, VS Code, Gemini CLI, Windsurf, Le Chat and any remote MCP client',
  webChat: 'Yes',
  free: 'Every on-demand tool, with no usage cap and no time limit.',
  price:
    'Plans from $10 to $200 a month per account, with unlimited sites. Each includes the weekly site audit (weekly crawl, daily Google index checks, stored history, drop and return alerts, and a Monday email and webhook) and usage for research on our DataForSEO account. Cancel any time.',
  writeActions:
    'Read-only Google sign-in. Your agent can pick or change your plan, buy top-ups and add sites to the weekly audit, after it asks you.',
  dataStorage:
    'Search Console and analytics rows are fetched on each request and never stored, except what the paid weekly audit keeps for its sites. Your linked accounts and saved keys are encrypted and kept, along with the issues list and business context your agent saves.',
  history:
    "Google's 16 months, read live. With the weekly audit, crawl and index history for the sites you audit.",
  licence:
    'Hosted service, with the CLI and local MCP server open source (Apache 2.0)',
} as const

/**
 * SEO Skill's column next to an SEO tool or suite, where the reader is
 * comparing features and price rather than MCP setup.
 */
export const seoSkillAsTool = {
  ...seoSkill,
  signIn:
    'Try the free web tools without an account. For your own data, add https://seoskill.dev/mcp to your AI agent and sign in with Google (read only).',
  tools:
    'Free web tools for backlinks, Domain Rating, competitor keywords, SERPs, traffic estimates, robots.txt, sitemaps, schema and more. In your AI agent, Search Console reports (quick wins, low CTR, striking distance, content decay, cannibalization, traffic drops), page checks, index checks, before and after comparisons, and keyword research. A site crawler and internal links in the CLI.',
  clients:
    'Your browser for the web tools. Claude Code, Claude, ChatGPT, Codex, Cursor, VS Code, Gemini CLI, Windsurf, Le Chat and any remote MCP client for your own data.',
} as const

/** Rows of the side by side table: label, SEO Skill, competitor field. */
export const compareRows = [
  ['Connect', 'signIn', 'signIn'],
  ['Tools', 'tools', 'tools'],
  ['Data sources', 'dataSources', 'dataSources'],
  ['AI clients', 'clients', 'clients'],
  ['Works in web chat', 'webChat', 'webChat'],
  ['Free', 'free', 'free'],
  ['Paid plans', 'price', 'price'],
  ['Can it change anything', 'writeActions', 'writeActions'],
  ['Your data', 'dataStorage', 'dataStorage'],
  ['History', 'history', 'history'],
  ['Licence', 'licence', 'licence'],
] as const

/**
 * SEO Skill's column next to a done-for-you service, where the reader is
 * comparing who does the work and where it can reach.
 */
export const seoSkillAsService = {
  ...seoSkillAsTool,
  tools:
    'In your AI agent, Search Console reports (quick wins, low CTR, striking distance, content decay, cannibalization, traffic drops), page checks, index checks, page submissions to Bing with IndexNow and to Google through Index My Site, AI answer checks on ChatGPT, Gemini, AI Mode and AI Overviews, a site crawl, keyword research and seo lint to check new copy. Your agent writes and fixes the pages, and you approve each change.',
  clients:
    'Any site your agent can reach. In Astro and Next.js projects it edits the code directly, seo lint reads .astro, MDX and HTML files, and seo site builds new Astro sites. On WordPress, Shopify and Webflow, the agent makes changes through each platform’s own MCP server or connector. The agent can be Claude Code, Codex, Cursor, Claude, ChatGPT or any remote MCP client.',
  writeActions:
    'Your agent edits your site in your codebase or CMS, and nothing ships until you approve it. SEO Skill itself signs in to Google with read-only access.',
} as const

/** The side by side rows for an SEO tool or suite. */
export const suiteRows = [
  ['Get started', 'signIn', 'signIn'],
  ['What it does', 'tools', 'tools'],
  ['Data', 'dataSources', 'dataSources'],
  ['Where you use it', 'clients', 'clients'],
  ['In Claude or ChatGPT on the web', 'webChat', 'webChat'],
  ['Free', 'free', 'free'],
  ['Paid plans', 'price', 'price'],
  ['Can it change your site', 'writeActions', 'writeActions'],
  ['Your data', 'dataStorage', 'dataStorage'],
  ['History', 'history', 'history'],
  ['Licence', 'licence', 'licence'],
] as const

export const cell = (value: string | string[]) =>
  Array.isArray(value) ? value.join(', ') || 'Not stated' : value

/** The side by side rows for a done-for-you service. */
export const agencyRows = [
  ['Get started', 'signIn', 'signIn'],
  ['What it does', 'tools', 'tools'],
  ['Data', 'dataSources', 'dataSources'],
  ['Where it works', 'clients', 'clients'],
  ['In Claude or ChatGPT on the web', 'webChat', 'webChat'],
  ['Free', 'free', 'free'],
  ['Paid plans', 'price', 'price'],
  ['Can it change your site', 'writeActions', 'writeActions'],
  ['Your data', 'dataStorage', 'dataStorage'],
  ['History', 'history', 'history'],
  ['Licence', 'licence', 'licence'],
] as const

/** Why a reader might pick SEO Skill. Each item finishes "Pick SEO Skill if". */
export const reasonsFor = (item: Competitor): string[] => {
  const free =
    'You want every tool your agent calls to be free, with no usage cap and no trial that ends.'
  const sources =
    'You want Search Console, Google Analytics, URL Inspection and Clicky behind one Google sign-in, plus keyword and competitor research on your plan’s usage.'
  switch (item.kind) {
    case 'self-hosted':
    case 'skill':
      return [
        'You want nothing to install and no Google Cloud project, just one URL and a Google sign-in.',
        'You want it in claude.ai, ChatGPT and Le Chat on the web, and in cloud agents that cannot reach your laptop.',
        free,
        sources,
      ]
    case 'hosted':
      return [
        free,
        sources,
        'You want your Search Console rows fetched on each request and never stored, except what the paid weekly audit keeps for its sites.',
        'You want a weekly crawl, daily index checks and drop alerts done for you, on plans from $10 a month, with unlimited sites.',
      ]
    case 'seo suite':
      return [
        'You want free backlink, Domain Rating, competitor keyword, SERP and traffic lookups you can try without an account.',
        'You want your AI agent to answer from your own Search Console and Google Analytics data, not only from an index estimate.',
        'You already pay for keyword data. SEO Skill can use your own DataForSEO or Ahrefs key, so you pay that provider and nothing on top.',
        'You want a weekly crawl, daily index checks and drop alerts from $10 a month, with unlimited sites and no seats to buy.',
      ]
    case 'agency':
      return [
        'You want your own AI agent to make the changes in your code, with you reviewing each one before it ships.',
        'You want Search Console reports, page checks, index checks and keyword research free on demand, with no contract.',
        'You want a weekly crawl, daily index checks and a weekly AI answer check from $10 a month, with unlimited sites.',
        'Your site runs on WordPress, Webflow, Framer or anything else, because SEO Skill reads Search Console for any site.',
      ]
    default:
      return [
        'You want a server built for SEO questions, such as quick wins, low CTR, content decay, cannibalization, traffic drops and index checks.',
        free,
        sources,
        'You want no workspace or data flow to set up first, just a URL and a Google sign-in.',
      ]
  }
}

/**
 * One real brief from seoskill.dev's issues list: a page just off page one
 * and the searches it shows for. The same three rows feed the raw Search
 * Console side of the comparison pages, so the two sides match.
 */
export const seoSkillBrief = {
  label: 'The brief SEO Skill gives your agent',
  html: '<p><strong>Page:</strong> /tools/google-algorithm-update-checker</p><ul class="list-disc space-y-1 pl-5"><li>“google algorithm checker”: position 9.5, 380 impressions, 0 clicks</li><li>“algorithm update checker”: position 11.5, 273 impressions, 9 clicks</li><li>“google algorithm update checker”: position 9.1, 246 impressions, 2 clicks</li></ul><p><strong>Change:</strong> name the tool the way people search for it in the title and H1, and answer “did an update hit my site?” in the first lines.</p><p><strong>Check:</strong> run seo lint on the draft, then compare the page’s clicks 28 and 56 days after the fix.</p>',
}

/** The same three searches as rows straight from the Search Console API. */
export const searchConsoleRows = {
  label: 'Rows from the Search Console API',
  code: `{
  "rows": [
    { "keys": ["google algorithm checker"],
      "clicks": 0, "impressions": 380,
      "ctr": 0, "position": 9.5 },
    { "keys": ["algorithm update checker"],
      "clicks": 9, "impressions": 273,
      "ctr": 0.033, "position": 11.5 },
    { "keys": ["google algorithm update checker"],
      "clicks": 2, "impressions": 246,
      "ctr": 0.008, "position": 9.1 },
    ...
  ]
}`,
}
