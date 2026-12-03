import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-10-23',
    kind: 'New',
    title: 'Last week across every audited site',
    text: 'Ask your agent for the SEO report without naming a site and get last week across all your audited sites: which need a look, with one next step each, and which were quiet.',
    points: [
      'A summary also comes by email every Monday, with a prompt to paste into your agent.',
    ],
    link: {
      href: '/docs/weekly-site-audit#read-the-results',
      label: 'Read the results',
    },
  },
  {
    date: '2026-10-23',
    kind: 'New',
    title: 'A Sites tab on the account page',
    text: 'Add a site to the weekly audit by picking it from the Search Console properties your Google accounts can read. Each site gets a card with its health and a page with its crawl, index checks, coverage and alerts.',
    link: {
      href: '/docs/weekly-site-audit#start-the-audit',
      label: 'Start the audit',
    },
  },
  {
    date: '2026-10-22',
    kind: 'New',
    title: 'More Google index checks with subfolder properties',
    text: 'When a big site has more pages than 2,000 checks a day can cover, the audit lists the folders to add as their own Search Console properties, and can create them in Search Console for you.',
    link: {
      href: '/docs/weekly-site-audit#daily-google-index-checks',
      label: 'Daily Google index checks',
    },
  },
  {
    date: '2026-10-22',
    kind: 'New',
    title: 'Alerts when a page drops out of Google',
    text: "Audited sites get an email when a page drops out of Google's index or comes back, and can send the same alert to a webhook. A top page's drop is sent only after a second check agrees.",
    link: {
      href: '/docs/alerts#google-index-alerts',
      label: 'Google index alerts',
    },
  },
  {
    date: '2026-10-22',
    kind: 'New',
    title: 'The weekly site audit is in beta',
    text: "We crawl your site every week, up to 5,000 pages, and mark each problem new, back or resolved. Google's index is checked every day with all 2,000 checks Search Console allows, top pages first.",
    points: [
      'Your agent reads the latest audit as part of the SEO report for that site.',
    ],
    link: {
      href: '/docs/weekly-site-audit',
      label: 'Read the weekly audit docs',
    },
  },
  {
    date: '2026-10-22',
    kind: 'New',
    title: "Find out why Google doesn't index a page",
    text: "Ask why pages aren't indexed and get Google's own reason for each one, checked live and labelled fix, check, expected or indexed, with the evidence. Many Search Console warnings need nothing from you.",
    points: [
      "Checking one page follows its redirects to the final URL and shows Google's reason with the same label.",
    ],
    link: { href: '/docs/indexing', label: 'Read the indexing docs' },
  },
  {
    date: '2026-10-21',
    kind: 'New',
    title: 'Free backlink, domain age and Open Graph checkers',
    text: "See a domain's backlinks with its strongest links, anchors and a year of referring domains. Look up when a domain was registered, or preview how a link shows on Facebook, LinkedIn and X.",
    link: { href: '/tools/backlink-checker', label: 'Backlink checker' },
  },
  {
    date: '2026-10-21',
    kind: 'New',
    title: 'Free Google update, SERP and competitor keyword tools',
    text: 'Drop a Search Console export on a timeline of every Google update since 2021, check the results for a search, or list the keywords a competitor ranks for.',
    points: [
      "The website traffic checker shows a site's top pages, its top 20 keywords and a 12-month trend.",
    ],
    link: {
      href: '/tools/google-algorithm-update-checker',
      label: 'Google update checker',
    },
  },
  {
    date: '2026-10-21',
    kind: 'New',
    title: 'Do AI answers cite your site?',
    text: 'Your agent asks ChatGPT search, Google AI Mode and AI Overviews the questions people already bring to your site, and tells you whether each answer cites you, mentions you or neither.',
    link: {
      href: '/features/ai-visibility-checker',
      label: 'AI visibility checker',
    },
  },
  {
    date: '2026-10-21',
    kind: 'Improved',
    title: 'Internal link audit for a whole site',
    text: 'Your agent can crawl your whole site and find the internal links it is missing, or the links one page needs.',
    link: {
      href: '/docs/internal-links',
      label: 'Read the internal links docs',
    },
  },
  {
    date: '2026-10-20',
    kind: 'Improved',
    title: 'Bing first for sites where Bing sends more clicks',
    text: "When Bing sends more clicks than Google, the report adds Bing's own overview with the pages and searches that moved. A site with no Search Console property gets a Bing report.",
    link: { href: '/docs/bing', label: 'Read the Bing docs' },
  },
  {
    date: '2026-10-20',
    kind: 'New',
    title: 'AI conversations in your Search Console data',
    text: 'The report finds searches that look like AI Mode and agent searches, such as a bare "yes", "what about…" or a whole prompt, groups the rewordings and shows which page Google showed for each.',
    link: {
      href: '/docs/report#questions-people-ask-ai',
      label: 'Questions people ask AI',
    },
  },
  {
    date: '2026-10-20',
    kind: 'New',
    title: 'Google Analytics beside Search Console',
    text: 'The report and before and after comparisons show Google Analytics sessions for the same dates, from the property that matches your site, next to your Search Console clicks.',
    points: [
      'Visits from ChatGPT, Perplexity, Claude and other AI assistants, with the pages they land on.',
      'Search visits by engine, so Bing and DuckDuckGo show up even on the hosted server.',
    ],
    link: {
      href: '/docs/report#what-comes-back',
      label: 'What the report shows',
    },
  },
  {
    date: '2026-10-20',
    kind: 'New',
    title: 'Crawls read llms.txt and Markdown copies',
    text: 'A crawl checks which AI search and training bots your robots.txt lets in, your llms.txt and its links, and the Markdown copies of your pages. A file it could not fetch is unknown, not missing.',
    link: {
      href: '/docs/crawl#what-ai-agents-can-read',
      label: 'What AI agents can read',
    },
  },
  {
    date: '2026-10-18',
    kind: 'Fixed',
    title: 'Keyword research outside English-speaking countries',
    text: 'Research now asks for each country in its own language, Spanish for Mexico and German for Germany, and names it. Before, countries with no English data failed.',
    link: {
      href: '/docs/research#what-you-can-ask-for',
      label: 'Countries research covers',
    },
  },
  {
    date: '2026-10-17',
    kind: 'New',
    title: 'Internal links placed in sentences you wrote',
    text: 'Each suggested internal link names the sentences already on the page that talk about the target, with link text taken from those sentences, so nothing needs writing.',
    link: {
      href: '/docs/internal-links',
      label: 'Read the internal links docs',
    },
  },
  {
    date: '2026-10-16',
    kind: 'Improved',
    title: 'Competitor research leaves out the giants',
    text: 'Competitor lists leave out your own site and big platforms such as YouTube and Reddit that rank for everything, and say how many they left out.',
    points: [
      'When Bing has no data for a site, the report says why: not verified, not in your Bing account, or nothing yet.',
    ],
    link: {
      href: '/docs/research#find-competitors-from-your-keywords',
      label: 'Find competitors from your keywords',
    },
  },
  {
    date: '2026-10-16',
    kind: 'New',
    title: 'Clicky on the hosted server',
    text: 'Save a Clicky site, or your whole Clicky account, on the account page, and your agent reads visits by landing page, traffic sources and search engines.',
    points: [
      'With the whole account saved, a site you add to Clicky later shows up the first time your agent asks for it.',
    ],
    link: { href: '/docs/analytics#clicky', label: 'Connect Clicky' },
  },
  {
    date: '2026-10-15',
    kind: 'Fixed',
    title: 'Traffic drops found on the day they started',
    text: 'The traffic drop check now finds a sudden, lasting change on the day it began. Before, a drop that started over a week earlier could look normal, and one spike day could hide it.',
    link: { href: '/docs/report', label: 'Read the report docs' },
  },
  {
    date: '2026-10-15',
    kind: 'New',
    title: 'The skill comes with the server',
    text: 'Both the hosted and the local MCP server hand your agent the SEO Skill instructions, so it knows what it can ask for without installing anything else.',
    link: { href: '/docs/mcp', label: 'Read the hosted MCP docs' },
  },
  {
    date: '2026-10-15',
    kind: 'New',
    title: 'Bing beside Google',
    text: "Connect Bing Webmaster Tools and the report shows Google and Bing clicks for the same dates, never added together, with Bing's top searches and pages next to Google's numbers for them.",
    link: {
      href: '/docs/bing#what-bing-adds-to-the-report',
      label: 'What Bing adds to the report',
    },
  },
  {
    date: '2026-10-15',
    kind: 'New',
    title: 'An account page for your Google accounts and keys',
    text: "Link more than one Google account, such as a client's, and each request uses the one that can read the site. Save research keys, or delete everything, from the same page.",
    points: [
      'When a key or a Google account is missing, your agent tells you which part of the page to open.',
    ],
    link: {
      href: '/docs/mcp#manage-your-account',
      label: 'Manage your account',
    },
  },
  {
    date: '2026-10-14',
    kind: 'New',
    title: 'Keyword and backlink research with Domain Rating',
    text: "Ask for a site's ranked keywords, the results for a search, its competitors or its backlinks. Every row with a domain gets Ahrefs' Domain Rating for free.",
    link: {
      href: '/docs/research#authority-columns',
      label: 'Authority columns',
    },
  },
  {
    date: '2026-10-14',
    kind: 'New',
    title: 'Check one page, live and in Google',
    text: "Ask about a page and your agent gets its searches from Search Console, what the page shows right now and Google's index status for it.",
    link: { href: '/docs/page', label: 'Read the page check docs' },
  },
  {
    date: '2026-10-14',
    kind: 'New',
    title: 'SEO Skill as a hosted MCP server',
    text: 'Add seoskill.dev/mcp to Claude, Codex, Cursor or another agent and sign in with Google. Your agent reads your Search Console and Google Analytics data, fetched fresh each time it asks.',
    points: [
      'One report covers quick wins, low click-through rate, striking distance, content decay, cannibalization and traffic drops.',
      'Compare two periods around a change, with the Google updates that fall between them.',
    ],
    link: { href: '/docs/mcp', label: 'Connect the hosted MCP' },
  },
]
