import {
  Analytics02Icon,
  CloudServerIcon,
  CodeFolderIcon,
  DatabaseIcon,
  GithubIcon,
  PlugSocketIcon,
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
  /** The page's question answered in two to four sentences, shown at the top as the short answer. */
  answer: string
  sources: { fact: string; url: string }[]
  /** Title tag and meta description written for this page's own searches, in place of the shared pattern. */
  title?: string
  description?: string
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
    ours: 'Free with no account, 3 checks a day each, for competitor keywords, SERPs, traffic estimates and backlinks for any domain. Your own Search Console in your AI agent at no cost.',
    picks: ['ubersuggest', 'spyfu', 'mangools', 'moz', 'openseo', 'se-ranking'],
  },
  ahrefs: {
    job: 'backlink and competitor research',
    ours: 'Free with no account, 3 checks a day each, for backlinks, Domain Rating by Ahrefs, competitor keywords and traffic estimates for any domain. Your own Search Console in your AI agent at no cost.',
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
    ours: 'Free with no account, 3 checks a day each, for Domain Rating by Ahrefs, spam score, backlinks and competitor keywords for any domain.',
    picks: ['semrush', 'ubersuggest', 'majestic', 'mangools', 'seo-powersuite'],
  },
  similarweb: {
    job: 'traffic estimates for any website',
    ours: 'Free with no account, 3 checks a day each, for traffic estimates, competitor keywords, Domain Rating by Ahrefs and domain age for any domain. Your own Search Console and Google Analytics in your AI agent at no cost.',
    picks: ['semrush', 'ubersuggest', 'spyfu', 'se-ranking'],
  },
  ubersuggest: {
    job: 'keyword ideas, site audits and competitor checks',
    ours: 'Free with no account, 3 checks a day each, for competitor keywords, backlinks, traffic estimates and SERPs. A site crawl of up to 10,000 pages in the CLI, on your own machine.',
    picks: ['semrush', 'mangools', 'answerthepublic', 'spyfu', 'moz'],
  },
  spyfu: {
    job: 'competitor keyword research',
    ours: 'Free with no account, 3 checks a day each, for the organic keywords a competitor ranks for, SERPs, traffic estimates and backlinks. No ad history.',
    picks: ['semrush', 'ubersuggest', 'mangools', 'se-ranking'],
  },
  mangools: {
    job: 'keyword research and SERP checks',
    ours: 'Free with no account, 3 checks a day each, for competitor keywords, SERPs, backlinks and Domain Rating by Ahrefs. Keyword volumes in your AI agent on your plan’s usage.',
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
    ours: 'Free with no account, 3 checks a day each, for competitor keywords, backlinks, SERPs and traffic estimates. Your own Search Console reports in your AI agent at no cost.',
    picks: [
      'semrush',
      'ubersuggest',
      'mangools',
      'seo-powersuite',
      'moz',
      'openseo',
    ],
  },
  majestic: {
    job: 'backlink research',
    ours: 'Free with no account, 3 checks a day each, for backlinks, Domain Rating by Ahrefs, spam score and domain age for any domain.',
    picks: ['semrush', 'seo-powersuite', 'ubersuggest', 'moz'],
  },
  'seo-powersuite': {
    job: 'rank checks, site audits and backlinks',
    ours: 'A free site crawl of up to 10,000 pages in the CLI on your own machine, and backlinks and SERPs on the web with no account. Your real positions from your own Search Console in your AI agent.',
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
    ours: 'A free People Also Ask tool and competitor keyword lookup with no account (3 checks a day each), and a free word combiner. The questions your own site already shows for, from Search Console, in your AI agent.',
    picks: ['ubersuggest', 'semrush', 'mangools'],
  },
  'surfer-seo': {
    job: 'content research and optimization',
    ours: 'A free content brief generator and SERP checker with no account (3 checks a day each), and a free SEO content checker. Your agent can also check new copy with seo lint before you publish.',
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
  answerthepublic: 'question ideas from autocomplete, three searches a day',
  openseo:
    'hosting a whole research app yourself, or paying by usage instead of a subscription',
  neuronwriter:
    'a week of a full content editor with SERP-based terms and a content score, with no card',
  frase:
    'a week of briefs and content scoring for Google and AI search, with no card',
  clearscope:
    'two weeks of content grading for teams already set on a premium tool',
}

/**
 * Picks with no fact file of their own, each from the vendor's own pages:
 * Google's Search Console help, openseo.so's pricing page and repository,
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
  openseo: {
    name: 'OpenSEO',
    freeShort: '$0.50 trial credit, or host it yourself',
    free: 'The hosted app gives $0.50 of trial credit with no card, then needs a plan. The whole app is MIT licensed, so you can host it yourself and pay DataForSEO directly for the data.',
    priceFrom: '$10 a month (Base)',
    href: '/alternatives/openseo',
    link: 'SEO Skill vs OpenSEO',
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
    'Use the free web tools with no account. For your own data, add https://seoskill.dev/mcp to your AI agent and sign in with Google (read only).',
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
        'You want free backlink, Domain Rating, competitor keyword, SERP and traffic lookups, with no account.',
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
