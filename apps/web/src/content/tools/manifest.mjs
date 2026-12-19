export const tools = [
  {
    id: 'reverse-engineer-seo',
    path: '/tools/reverse-engineer-seo',
    title: 'Reverse-engineer SEO and AI answer playbooks',
    action: 'Reverse-engineer a site',
    description:
      'See how any site gets its Google traffic and AI citations, and the moves to copy, from one prompt to your agent.',
    kind: 'agent',
  },
  {
    id: 'ai-visibility-checker',
    path: '/tools/ai-visibility-checker',
    title: 'AI visibility checker',
    action: 'Open the AI visibility checker',
    description:
      'Ask ChatGPT, Gemini, Google AI Mode and AI Overviews your own questions and see whether each answer cites or mentions your brand, and which competitors it picks instead.',
    kind: 'protected',
  },
  {
    id: 'ai-overview-checker',
    path: '/tools/ai-overview-checker',
    title: 'AI Overview checker',
    action: 'Open the AI Overview checker',
    description:
      'See whether Google shows an AI Overview for up to five keywords, what it says, which pages it cites and where those pages rank.',
    kind: 'protected',
  },
  {
    id: 'query-fan-out-tool',
    path: '/tools/query-fan-out-tool',
    title: 'Query fan-out tool',
    action: 'Open the query fan-out tool',
    description:
      'See the real searches ChatGPT runs behind a prompt, asked three times, with the pages it cites.',
    kind: 'protected',
  },
  {
    id: 'keyword-clustering-tool',
    path: '/tools/keyword-clustering-tool',
    title: 'Keyword clustering tool',
    action: 'Open the keyword clustering tool',
    description:
      'Group up to 50 keywords by the pages Google ranks for each, so you know which ones one page can target.',
    kind: 'protected',
  },
  {
    id: 'google-index-checker',
    path: '/tools/google-index-checker',
    title: 'Google index checker',
    action: 'Open the Google index checker',
    description:
      'Check whether Google shows up to five pages in its results, with the searches as evidence and what could stop each page being indexed.',
    kind: 'protected',
  },
  {
    id: 'agent-readiness-checker',
    path: '/tools/agent-readiness-checker',
    title: 'Agent readiness checker',
    action: 'Open the agent readiness checker',
    description:
      'Follow an AI agent through your site, from getting in to paying, in a real browser, and see where it gets stuck and what to fix first.',
    kind: 'worker',
  },
  {
    id: 'googlebot-tester',
    path: '/tools/googlebot-tester',
    title: 'Googlebot tester',
    action: 'Open the Googlebot tester',
    description:
      'See a page the way Googlebot does, before and after JavaScript runs, and what Google and AI crawlers miss, with the fix for each problem.',
    kind: 'worker',
  },
  {
    id: 'crawler-ip-checker',
    path: '/tools/crawler-ip-checker',
    title: 'Crawler IP checker',
    action: 'Open the crawler IP checker',
    description:
      'Paste an IP from your logs and see whether it’s really Googlebot, GPTBot, ClaudeBot, AhrefsBot or another crawler, from the owners’ own IP lists and DNS.',
    kind: 'worker',
  },
  {
    id: 'aeo-readiness-checker',
    path: '/tools/aeo-readiness-checker',
    title: 'AEO readiness checker',
    action: 'Open the AEO readiness checker',
    description:
      'Audit whether AI engines can read your key pages, how you do in AI answers today, and the changes to make first.',
    kind: 'browser',
  },
  {
    id: 'ai-overview-traffic-checker',
    path: '/tools/ai-overview-traffic-checker',
    title: 'AI Overview traffic checker',
    action: 'Open the AI Overview traffic checker',
    description:
      'See which pages to fix first in Google’s AI Overviews and AI Mode and how your AI clicks compare with search.',
    kind: 'browser',
  },
  {
    id: 'google-algorithm-update-checker',
    path: '/tools/google-algorithm-update-checker',
    title: 'Google algorithm update checker',
    action: 'Open the Google algorithm update checker',
    description:
      'See every Google ranking update on a timeline, then add your Search Console clicks to check whether a drop lines up with one.',
    kind: 'browser',
  },
  {
    id: 'competitor-keyword-research',
    path: '/tools/competitor-keyword-research',
    title: 'Competitor keyword research',
    action: 'Open competitor keyword research',
    description:
      'See the searches your competitors win and you don’t, as pages to write and pages to improve.',
    kind: 'protected',
  },
  {
    id: 'monthly-seo-report',
    path: '/tools/monthly-seo-report',
    title: 'Monthly SEO report',
    action: 'Build a monthly SEO report',
    description:
      'Turn a Search Console export into a month-on-month report, then download it as HTML or Markdown.',
    kind: 'browser',
  },
  {
    id: 'keyword-cannibalization-checker',
    path: '/tools/keyword-cannibalization-checker',
    title: 'Keyword cannibalization checker',
    action: 'Open the keyword cannibalization checker',
    description:
      'Find the searches where two or more of your pages share impressions, from a Search Console export.',
    kind: 'browser',
  },
  {
    id: 'serp-checker',
    path: '/tools/serp-checker',
    title: 'SERP checker',
    action: 'Open the SERP checker',
    description:
      'See who ranks in Google for a keyword right now, and where your own domain sits.',
    kind: 'protected',
  },
  {
    id: 'people-also-ask-tool',
    path: '/tools/people-also-ask-tool',
    title: 'People Also Ask tool',
    action: 'Open the People Also Ask tool',
    description:
      'List the People Also Ask questions and related searches Google shows for a keyword, with the page that answers each question and its estimated traffic.',
    kind: 'protected',
  },
  {
    id: 'content-brief-generator',
    path: '/tools/content-brief-generator',
    title: 'Content brief generator',
    action: 'Open the content brief generator',
    description:
      'Build an SEO content brief for one search from the live Google results: the headings the top pages share, their length, the questions Google shows and the sources its AI Overview cites.',
    kind: 'protected',
  },
  {
    id: 'title-tag-word-frequency',
    path: '/tools/title-tag-word-frequency',
    title: 'Title tag word frequency',
    action: 'Open the title tag word frequency tool',
    description:
      'Count the words and phrases in the titles that rank for a keyword, so you write a title from the words Google already rewards.',
    kind: 'protected',
  },
  {
    id: 'domain-age-checker',
    path: '/tools/domain-age-checker',
    title: 'Domain age checker',
    action: 'Open the domain age checker',
    description:
      'See when a domain was registered, when it expires and who its registrar is, read from the registry.',
    kind: 'worker',
  },
  {
    id: 'open-graph-checker',
    path: '/tools/open-graph-checker',
    title: 'Open Graph checker',
    action: 'Open the Open Graph checker',
    description:
      'Preview how a link looks on Facebook, X and chat apps, and check its Open Graph tags and share image.',
    kind: 'worker',
  },
  {
    id: 'llms-txt-generator',
    path: '/tools/llms-txt-generator',
    title: 'llms.txt generator',
    action: 'Open the llms.txt generator',
    description:
      'Create an llms.txt file from a sitemap or your own page list, then copy or download it.',
    kind: 'browser',
  },
  {
    id: 'llms-txt-validator',
    path: '/tools/llms-txt-validator',
    title: 'llms.txt validator',
    action: 'Open the llms.txt validator',
    description:
      'Check a published, pasted, or uploaded llms.txt file for formatting and link problems.',
    kind: 'hybrid',
  },
  {
    id: 'server-log-analyzer',
    path: '/tools/server-log-analyzer',
    title: 'SEO log file analyzer',
    action: 'Open the SEO log file analyzer',
    description:
      'Find Googlebot, Bingbot, and AI crawler requests in your server logs, then download the results.',
    kind: 'browser',
  },
  {
    id: 'sitemap-extractor',
    path: '/tools/sitemap-extractor',
    title: 'Sitemap URL extractor',
    action: 'Open the sitemap URL extractor',
    description:
      'Extract every URL from an XML sitemap or sitemap index, then filter and download the list.',
    kind: 'worker',
  },
  {
    id: 'internal-linking-tool',
    path: '/tools/internal-linking-tool',
    title: 'Internal linking tool',
    action: 'Open the internal linking tool',
    description:
      'Find the internal links your site is missing, placed in sentences you already wrote, plus orphan and weakly linked pages.',
    kind: 'browser',
  },
  {
    id: 'backlink-checker',
    path: '/tools/backlink-checker',
    title: 'Backlink checker',
    action: 'Open the backlink checker',
    description:
      'See the sites that link to a domain or page, with anchor text, followed links and a year of history.',
    kind: 'protected',
  },
  {
    id: 'spam-score-checker',
    path: '/tools/spam-score-checker',
    title: 'Spam score checker',
    action: 'Open the spam score checker',
    description:
      'Check any website against Google’s spam policies, with every check and its points.',
    kind: 'protected',
  },
  {
    id: 'domain-rating-checker',
    path: '/tools/domain-rating-checker',
    title: 'Domain Rating checker',
    action: 'Open the Domain Rating checker',
    description: 'Check Domain Rating by Ahrefs for any website.',
    kind: 'protected',
  },
  {
    id: 'website-traffic-checker',
    path: '/tools/website-traffic-checker',
    title: 'Website traffic checker',
    action: 'Open the website traffic checker',
    description:
      "Compare a website's estimated Google traffic with two competitors, and see the pages they win that you have no page for.",
    kind: 'protected',
  },
  {
    id: 'favicon-checker',
    path: '/tools/favicon-checker',
    title: 'Favicon checker',
    action: 'Open the favicon checker',
    description:
      "Find a website's favicon files, preview them, and check where they are used.",
    kind: 'worker',
  },
  {
    id: 'word-combiner',
    path: '/tools/word-combiner',
    title: 'Word combiner',
    action: 'Open the word combiner',
    description:
      'Combine up to five word or keyword lists, filter the results, and download the combinations.',
    kind: 'browser',
  },
  {
    id: 'sitemap-validator',
    path: '/tools/sitemap-validator',
    title: 'XML sitemap validator',
    action: 'Open the XML sitemap validator',
    description:
      'Check a pasted, uploaded, or published XML sitemap for errors.',
    kind: 'hybrid',
  },
  {
    id: 'robots-txt-validator',
    path: '/tools/robots-txt-validator',
    title: 'robots.txt checker and tester',
    action: 'Open the robots.txt checker',
    description:
      "Test and validate a robots.txt file, see which search, AI and training crawlers can read each URL, and check whether it blocks a page's CSS and JavaScript.",
    kind: 'hybrid',
  },
  {
    id: 'schema-markup-generator',
    path: '/tools/schema-markup-generator',
    title: 'Schema markup generator',
    action: 'Open the schema markup generator',
    description:
      'Create JSON-LD structured data for fifteen common page and entity types and copy the finished script.',
    kind: 'browser',
  },
  {
    id: 'schema-markup-validator',
    path: '/tools/schema-markup-validator',
    title: 'Schema markup validator',
    action: 'Open the schema markup validator',
    description:
      'Check pasted JSON-LD or HTML for syntax errors and missing properties in supported profiles.',
    kind: 'browser',
  },
  {
    id: 'hreflang-generator',
    path: '/tools/hreflang-generator',
    title: 'Hreflang generator',
    action: 'Open the hreflang generator',
    description:
      'Generate reciprocal HTML tags, an HTTP Link header, or XML sitemap entries for localized pages.',
    kind: 'browser',
  },
  {
    id: 'ai-humanizer',
    path: '/tools/ai-humanizer',
    title: 'AI humanizer',
    action: 'Open the AI humanizer',
    description:
      "Find the AI writing patterns that get in the reader's way, marked in place with a clearer fix that keeps to your facts.",
    kind: 'browser',
  },
  {
    id: 'seo-content-checker',
    path: '/tools/seo-content-checker',
    title: 'SEO content checker',
    action: 'Open the SEO content checker',
    description:
      "Check a draft or a page's HTML for heading, title, description, link text and copy problems, with a fix for each line.",
    kind: 'browser',
  },
  {
    id: 'serp-preview',
    path: '/tools/serp-preview',
    title: 'SERP preview',
    action: 'Open the SERP preview',
    description:
      'Preview title and meta description width on desktop or mobile, then copy the finished HTML tags.',
    kind: 'browser',
  },
  {
    id: 'title-and-meta-description-checker',
    path: '/tools/title-and-meta-description-checker',
    title: 'SEO title and meta description checker',
    action: 'Open the title and meta description checker',
    description:
      'Check a page title and meta description in pixels on desktop and mobile, with a Google preview and the problems that make Google rewrite them.',
    kind: 'hybrid',
  },
  {
    id: 'seo-checker',
    path: '/tools/seo-checker',
    title: 'SEO checker',
    action: 'Open the SEO checker',
    description:
      'Score up to 25 pages of your site out of 100: indexing, titles, broken links, structured data, Core Web Vitals and AI crawlers, with the fix for each problem.',
    kind: 'worker',
  },
  {
    id: 'noindex-checker',
    path: '/tools/noindex-checker',
    title: 'Noindex checker',
    action: 'Open the noindex checker',
    description:
      'Check a URL for noindex in meta tags, the X-Robots-Tag header and robots.txt, and see which rule Google follows.',
    kind: 'worker',
  },
  {
    id: 'redirect-checker',
    path: '/tools/redirect-checker',
    title: 'Redirect checker',
    action: 'Open the redirect checker',
    description:
      'Trace every 301, 302 and 307 a URL takes to its final page, or check up to 200 URLs against the pages they should reach.',
    kind: 'worker',
  },
  {
    id: 'seo-migration-checklist',
    path: '/tools/seo-migration-checklist',
    title: 'SEO migration checklist',
    action: 'Open the SEO migration checklist',
    description:
      'Plan a site move step by step and check your redirect map for chains, loops, 404s and homepage redirects.',
    kind: 'hybrid',
  },
  {
    id: 'canonical-checker',
    path: '/tools/canonical-checker',
    title: 'Canonical tag checker',
    action: 'Open the canonical tag checker',
    description:
      'Inspect pasted HTML for missing, invalid, multiple, relative, or cross-site canonical links.',
    kind: 'browser',
  },
  {
    id: 'seo-roi-calculator',
    path: '/tools/seo-roi-calculator',
    title: 'SEO ROI calculator',
    action: 'Open the SEO ROI calculator',
    description:
      'Forecast the visits, sign-ups, revenue and payback month from ranking for real searches, with AI Overviews counted, against what the SEO costs.',
    kind: 'hybrid',
  },
  {
    id: 'seo-cost-calculator',
    path: '/tools/seo-cost-calculator',
    title: 'SEO and AEO cost calculator',
    action: 'Open the SEO and AEO cost calculator',
    description:
      'Compare a quote with published SEO and AEO prices, explore pricing charts and check the provider sources by service and currency.',
    kind: 'browser',
  },
]

export const toolPaths = tools.map((tool) => tool.path)
