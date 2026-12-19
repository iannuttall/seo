// The SEO and AI search glossary at /glossary: one anchored entry per term,
// each a plain definition built on the source that owns the term. Posts link
// a term's entry (/glossary#<id>) on its first use. Ids are anchors other
// pages link to, so never change one. Claim only what each source says, and
// add an entry only when a page needs the term. When to give a term its own
// article is in apps/web/AGENTS.md under "Glossary".

export type GlossarySource = { label: string; url: string }

export type GlossaryEntry = {
  id: string
  term: string
  also: string[]
  // Stands alone when an AI answer quotes it, so it names the term in full.
  definition: string
  more: string[]
  quote: { text: string; source: GlossarySource }
  sources: GlossarySource[]
  related: Array<{ title: string; text: string; href: string; link: string }>
}

const GOOGLE_AI_GUIDE = {
  label: 'Google’s guide to optimizing for generative AI features',
  url: 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide',
}
const GOOGLE_CONTROLS = {
  label: 'Google’s generative AI controls',
  url: 'https://developers.google.com/search/docs/fundamentals/gen-ai-controls',
}
const GOOGLE_ATTRIBUTION = {
  label: 'Google on attribution in AI features',
  url: 'https://developers.google.com/search/docs/fundamentals/gen-ai-attribution-factuality',
}
const GOOGLE_AI_REPORT = {
  label: 'Search Console’s generative AI performance report',
  url: 'https://support.google.com/webmasters/answer/16984139',
}
const BING_GUIDELINES = {
  label: 'Bing Webmaster Guidelines',
  url: 'https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a',
}
const BING_AI_VISIBILITY = {
  label: 'Bing’s AI visibility insights',
  url: 'https://blogs.bing.com/search/2026/6/New-AI-Visibility-Insights-in-Bing-Webmaster-Tools-Intents-Topics-Citation-Share-Compare/',
}
const GEO_PAPER = {
  label: 'GEO: Generative Engine Optimization (Aggarwal and others)',
  url: 'https://arxiv.org/abs/2311.09735',
}
const OPENAI_SEARCH = {
  label: 'OpenAI on searching the web with ChatGPT',
  url: 'https://help.openai.com/en/articles/9237897-chatgpt-search',
}
const AHREFS_BRANDS = {
  label: 'Ahrefs’ study of AI Overview brand visibility',
  url: 'https://ahrefs.com/blog/ai-overview-brand-correlation',
}
const SPARKTORO = {
  label: 'SparkToro on how consistent AI answers are',
  url: 'https://www.sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/',
}

export const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  {
    id: 'aeo',
    term: 'Answer engine optimization (AEO)',
    also: ['AI search optimization', 'AI SEO', 'LLMO', 'LLM optimization'],
    definition:
      'Answer engine optimization (AEO) is the work of getting a brand mentioned and its pages cited in AI answers from ChatGPT, Google’s AI Overviews and AI Mode, Perplexity, Copilot and the rest. Google’s own guide to its AI features says that from its side this work is still SEO.',
    more: [
      'In practice AEO is SEO plus brand mentions. AI answers cite pages their own search finds and recommend brands their training learned about, so the work is pages that answer the question well, crawlers that can reach them, and other sites mentioning you next to the topic.',
      'AI search optimization, LLMO and GEO are other names for the same work. AI SEO is too, though people also use it for doing SEO with AI tools.',
    ],
    quote: {
      text: 'From Google Search’s perspective, optimizing for generative AI search is optimizing for the search experience, and thus still SEO.',
      source: GOOGLE_AI_GUIDE,
    },
    sources: [GOOGLE_AI_GUIDE, BING_GUIDELINES],
    related: [
      {
        title: 'AEO vs GEO vs SEO',
        text: 'Which AEO tactics SEOs already used, and where the two really differ.',
        href: '/blog/aeo-vs-seo',
        link: 'Read the comparison',
      },
      {
        title: 'AI search in SEO Skill',
        text: 'Find the questions your buyers ask AI and whether the answers cite you.',
        href: '/features/ai-search',
        link: 'See the AI search features',
      },
    ],
  },
  {
    id: 'geo',
    term: 'Generative engine optimization (GEO)',
    also: ['GEO SEO'],
    definition:
      'Generative engine optimization (GEO) is the same work as AEO under the name a research paper gave it. In that paper’s tests, adding quotations, statistics and citations of sources raised a page’s visibility in AI answers by up to 40%, and keyword stuffing didn’t help.',
    more: [
      'The up to 40% is on the 1,000 test questions of the paper’s own benchmark. On Perplexity, the best changes gained 22% and 37% on the paper’s two measures, and keyword stuffing cut how much of the answer came from the page by about 10%.',
      'Bing’s webmaster guidelines describe GEO as work on whether content is eligible to be used and cited in AI answers, and say it doesn’t guarantee citations.',
    ],
    quote: {
      text: 'Generative Engine Optimization (GEO) focuses on content eligibility for grounding and reference in AI responses.',
      source: BING_GUIDELINES,
    },
    sources: [GEO_PAPER, BING_GUIDELINES, GOOGLE_AI_GUIDE],
    related: [
      {
        title: 'GEO vs SEO, and AEO vs GEO',
        text: 'Why GEO is AEO under another name, and what that means for the work.',
        href: '/blog/aeo-vs-seo#geo-vs-seo-and-aeo-vs-geo',
        link: 'Read the GEO section',
      },
      {
        title: 'Bing SEO',
        text: 'What Bing’s guidelines ask for in Copilot and Bing’s AI answers.',
        href: '/blog/bing-seo',
        link: 'Read the Bing guide',
      },
    ],
  },
  {
    id: 'grounding',
    term: 'Grounding',
    also: ['Retrieval-augmented generation (RAG)'],
    definition:
      'Grounding is when an AI system looks up web pages while it answers and builds the answer from them, which is what lets it link to sources. Google also calls it retrieval-augmented generation (RAG).',
    more: [
      'An answer that comes only from the model’s training has no page to link to. Google grounds AI Overviews, AI Mode and the Gemini app in its Search index, and Bing grounds Copilot in its own index.',
      'Google says grounding happens after a model is trained and is separate from training. Its Search Console control for AI Overviews and AI Mode doesn’t affect training.',
    ],
    quote: {
      text: 'Looking up relevant, fresh information from the Google Search index when answering a prompt (also known as retrieval-augmented generation, or RAG) to improve the factuality, accuracy, and relevancy of responses and link to supporting web pages.',
      source: GOOGLE_CONTROLS,
    },
    sources: [
      GOOGLE_CONTROLS,
      GOOGLE_ATTRIBUTION,
      BING_GUIDELINES,
      BING_AI_VISIBILITY,
    ],
    related: [
      {
        title: 'Gemini SEO',
        text: 'How grounding puts links in Gemini’s answers, and what Google-Extended changes.',
        href: '/blog/gemini-seo',
        link: 'Read the Gemini guide',
      },
      {
        title: 'Googlebot',
        text: 'The crawler behind Search, AI Overviews and AI Mode, with a live check of your site.',
        href: '/bots/googlebot',
        link: 'Read the Googlebot guide',
      },
    ],
  },
  {
    id: 'query-fan-out',
    term: 'Query fan-out',
    also: ['Fan-out queries'],
    definition:
      'Query fan-out is when an AI search runs one or more searches of its own for one question, to fetch more results and cover different parts of it.',
    more: [
      'OpenAI says that when ChatGPT search uses its search partners, it typically rewrites a question into one or more targeted searches. Google warns that making a page for each fan-out query, mainly to manipulate its AI answers, breaks its scaled content abuse policy.',
    ],
    quote: {
      text: 'A set of concurrent, related queries generated by the model to request more information and fetch additional relevant search results to address the user’s query.',
      source: GOOGLE_AI_GUIDE,
    },
    sources: [GOOGLE_AI_GUIDE, OPENAI_SEARCH],
    related: [
      {
        title: 'Query fan-out',
        text: 'The searches ChatGPT and AI Mode ran for real questions, and how to cover them on one page.',
        href: '/blog/query-fan-out',
        link: 'Read the query fan-out guide',
      },
      {
        title: 'Query fan-out tool',
        text: 'Type a question and see the searches an AI would run for it.',
        href: '/tools/query-fan-out-tool',
        link: 'Try the free tool',
      },
    ],
  },
  {
    id: 'ai-citation',
    term: 'AI citation',
    also: ['LLM citation'],
    definition:
      'An AI citation is a link in an AI answer to a page that supports what the answer says. A mention uses a brand’s name, and a citation links to its page.',
    more: [
      'Google picks the citations in AI Overviews and AI Mode from the pages it used to ground the answer, and shows them as link icons, source cards and carousels. ChatGPT shows them in the answer and under View sources, and OpenAI warns they can be incomplete, outdated or incorrect.',
      'Bing’s citation share is a site’s citations as a percentage of all the citations shown for one grounding query. Bing calls it an observational metric, not a ranking.',
    ],
    quote: {
      text: 'It is calculated as the percentage of citations attributed to your site out of all citations shown across all sites for that same grounding query.',
      source: BING_AI_VISIBILITY,
    },
    sources: [GOOGLE_ATTRIBUTION, OPENAI_SEARCH, BING_AI_VISIBILITY],
    related: [
      {
        title: 'How to get cited by ChatGPT',
        text: 'Where ChatGPT’s citations come from, and what moves them.',
        href: '/blog/how-to-get-cited-by-chatgpt',
        link: 'Read the ChatGPT guide',
      },
      {
        title: 'Bing’s AI citations',
        text: 'Citations, grounding queries and citation share in Bing Webmaster Tools.',
        href: '/docs/ai-visibility',
        link: 'Read the AI visibility docs',
      },
    ],
  },
  {
    id: 'brand-mention',
    term: 'Brand mention',
    also: ['Unlinked mention', 'AI brand mention'],
    definition:
      'A brand mention is any use of a brand’s name on a web page or in an AI answer, with or without a link.',
    more: [
      'In Ahrefs’ study of 75,000 brands, how often a brand was mentioned across the web correlated with how often AI Overviews mentioned it at 0.664, against 0.218 for its number of backlinks. That’s a correlation. It shows which brands AI Overviews mention, and can’t show that the mentions caused it.',
    ],
    quote: {
      text: 'Web mentions (0.664) correlate much more strongly than backlinks (0.218).',
      source: AHREFS_BRANDS,
    },
    sources: [AHREFS_BRANDS],
    related: [
      {
        title: 'Unlinked brand mentions',
        text: 'Find the sites that mention you without a link, and ask for one.',
        href: '/blog/unlinked-brand-mentions',
        link: 'Read the mentions guide',
      },
      {
        title: 'Link outreach with an agent',
        text: 'How an agent can find and draft the outreach for you.',
        href: '/blog/agent-link-outreach',
        link: 'Read the outreach guide',
      },
    ],
  },
  {
    id: 'ai-visibility',
    term: 'AI visibility',
    also: ['LLM visibility', 'AI share of voice'],
    definition:
      'AI visibility is how often AI answers mention or cite a brand for the questions its buyers ask.',
    more: [
      'Prompt trackers measure AI visibility by asking the same questions many times and counting, because AI answers change from run to run. In SparkToro’s tests of 2,961 answers, ChatGPT and Google’s AI gave the same list of brands less than once in 100 runs.',
      'Google and Bing each count the links to your site in their own AI answers. Prompt trackers ask the other engines for you.',
    ],
    quote: {
      text: 'I’ve been swayed from my initial position and now believe visibility % across dozens to hundreds of prompts run multiple times is a reasonable metric.',
      source: SPARKTORO,
    },
    sources: [GOOGLE_AI_REPORT, BING_AI_VISIBILITY, SPARKTORO],
    related: [
      {
        title: 'Track your AI visibility',
        text: 'Ask the AI answers your buyers’ questions every month and compare.',
        href: '/docs/ai-visibility',
        link: 'Read the AI visibility docs',
      },
      {
        title: 'AI visibility tools compared',
        text: 'What each tracker measures, which engines and how often.',
        href: '/guides/ai-visibility-tools',
        link: 'Compare the trackers',
      },
    ],
  },
]

// What Google's, Bing's and the trackers' AI visibility numbers each count,
// for the table under the AI visibility entry.
export const AI_VISIBILITY_SOURCES = [
  {
    name: 'Search Console’s generative AI report',
    engines: 'AI Overviews and AI Mode',
    counts:
      'Clicks, impressions and click-through rate, by page, country, device and date',
    misses: 'Individual queries, positions and the Gemini app',
  },
  {
    name: 'Bing Webmaster Tools',
    engines: 'Copilot, Bing’s AI answers and some partner AI products',
    counts: 'Citations, the grounding queries behind them and citation share',
    misses: 'Which other sites were cited',
  },
  {
    name: 'Prompt trackers',
    engines: 'Whichever engines the tool asks',
    counts: 'How often answers to the questions you pick mention or cite you',
    misses: 'The questions real people type, so the numbers are a sample',
  },
]

// The paper's position-adjusted word count on its own test set (Table 1,
// overall), for the bars under the GEO entry.
export const GEO_RESULTS = [
  { label: 'No change', value: 19.3 },
  { label: 'Keyword stuffing', value: 17.7 },
  { label: 'Authoritative tone', value: 21.3 },
  { label: 'Fluency', value: 24.7 },
  { label: 'Cite sources', value: 24.6 },
  { label: 'Add statistics', value: 25.2 },
  { label: 'Add quotations', value: 27.2 },
]

// Ahrefs' Spearman correlations with brand mentions in AI Overviews, for
// the bars under the brand mention entry.
export const BRAND_CORRELATIONS = [
  { label: 'Branded web mentions', value: 0.664 },
  { label: 'Branded anchors', value: 0.527 },
  { label: 'Branded search volume', value: 0.392 },
  { label: 'Domain Rating', value: 0.326 },
  { label: 'Referring domains', value: 0.295 },
  { label: 'Backlinks', value: 0.218 },
]

// Google's table of goals and controls, for the picker under grounding.
export const GROUNDING_GOALS = [
  {
    id: 'all',
    label: 'Allow it all',
    goal: 'Stay in Search, AI Overviews and AI Mode, and allow training and grounding in Google’s other AI products',
    how: 'Let Googlebot crawl your pages, don’t disallow Google-Extended in robots.txt, and leave your site included in the Search generative AI setting in Search Console.',
  },
  {
    id: 'no-search-ai',
    label: 'No AI in Search',
    goal: 'Stay in Search, but keep your links and content out of AI Overviews and AI Mode',
    how: 'Set the Search generative AI control in Search Console to exclude your site. Don’t disallow Google-Extended.',
  },
  {
    id: 'no-gemini',
    label: 'Limit Gemini',
    goal: 'Stay in Search, AI Overviews and AI Mode, but limit training and grounding in Google’s other AI products',
    how: 'Disallow Google-Extended in robots.txt. Google says it isn’t a ranking signal and doesn’t affect inclusion in Search.',
  },
  {
    id: 'search-only',
    label: 'Search only',
    goal: 'Stay in Search, out of AI Overviews and AI Mode, and limit training and grounding in Google’s other AI products',
    how: 'Use the Search generative AI control in Search Console and disallow Google-Extended in robots.txt.',
  },
  {
    id: 'passage',
    label: 'Hide a passage',
    goal: 'Keep one passage of a page out of grounding, or limit how much can be shown',
    how: 'Add data-nosnippet to the passage, or use the nosnippet or max-snippet robots meta rules.',
  },
]
