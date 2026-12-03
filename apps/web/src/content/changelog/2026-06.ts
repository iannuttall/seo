import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-06-20',
    kind: 'New',
    title: 'See what AI agents can read on your site',
    text: 'A crawl now checks which AI bots, such as GPTBot and ClaudeBot, your robots.txt lets in, and whether your site has an llms.txt. These decide how easily AI assistants can read and quote your pages.',
    link: {
      href: '/docs/crawl#what-ai-agents-can-read',
      label: 'What AI agents can read',
    },
  },
  {
    date: '2026-06-19',
    kind: 'New',
    title: 'Crawl your site for technical issues',
    text: 'Your agent can crawl your site from your own machine and list what needs fixing, such as error pages, redirects, missing titles, canonical and robots tags, and broken internal links.',
    points: [
      'With Search Console connected, each fix is ranked by the clicks and Google Analytics sessions on the pages it affects.',
      'Each fix says in plain words what to change and how to check that it worked.',
    ],
    link: { href: '/docs/crawl', label: 'Read the crawl docs' },
  },
  {
    date: '2026-06-02',
    kind: 'New',
    title: 'Visits from AI assistants',
    text: 'Your agent can count Google Analytics sessions from ChatGPT, Perplexity, Claude, Gemini and Copilot, and show the pages those visits land on.',
    link: {
      href: '/docs/report#what-comes-back',
      label: 'What the report shows',
    },
  },
  {
    date: '2026-06-02',
    kind: 'New',
    title: 'Check which sitemap pages Google has indexed',
    text: 'Your agent asks Google about the pages in your sitemap one at a time, within the daily limit Google sets, and lists the ones Google has not indexed.',
    link: { href: '/docs/indexing', label: 'Read the index check docs' },
  },
  {
    date: '2026-06-02',
    kind: 'Improved',
    title: 'Brand searches kept apart',
    text: 'Your agent finds your brand names in your search data and leaves those searches out of quick wins, low click-through rates and page two, so the lists show searches you still have to win.',
    link: {
      href: '/docs/report#what-comes-back',
      label: 'What the report shows',
    },
  },
  {
    date: '2026-06-02',
    kind: 'Improved',
    title: 'Report pages are checked live',
    text: 'Pages in quick wins, striking distance and page two are fetched live, so your agent sees a page that now redirects or errors, and whether its title and text already use the search.',
    link: {
      href: '/docs/report#ask-for-one-section',
      label: 'Report sections',
    },
  },
  {
    date: '2026-06-02',
    kind: 'Improved',
    title: 'Repeated problems grouped by page type',
    text: 'When many pages of one type, such as blog posts or product pages, share a quick win or a fall in clicks, the report groups them so you can look at the shared template once.',
    link: {
      href: '/features/striking-distance-keywords',
      label: 'Striking distance keywords',
    },
  },
  {
    date: '2026-06-01',
    kind: 'New',
    title: 'Compare before and after a change',
    text: 'Tell your agent the day you changed something and it compares equal periods before and after, with clicks, impressions, click-through rate and position, and the pages and queries that moved.',
    link: { href: '/docs/compare', label: 'Read the compare docs' },
  },
  {
    date: '2026-06-01',
    kind: 'New',
    title: 'Find pages that should link to a page',
    text: 'Name a page and your agent finds other pages on your site about the same searches, which should link to it.',
    link: {
      href: '/docs/internal-links',
      label: 'Read the internal links docs',
    },
  },
  {
    date: '2026-06-01',
    kind: 'New',
    title: 'Ask your agent how your site does in Google',
    text: 'Sign in with Google and your agent reads your Search Console and Google Analytics. It finds quick wins, titles with a low click-through rate, pages on page two, content decay and pages competing for one search.',
    points: [
      "A drop in traffic is checked against Google's own list of ranking updates, with the dates that overlap.",
      'Your agent can check one page: its live status, title and tags, and whether Google has indexed it.',
    ],
    link: { href: '/docs/report', label: 'Read the report docs' },
  },
]
