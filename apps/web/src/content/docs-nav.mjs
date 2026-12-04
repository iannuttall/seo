// The docs pages in reading order. The docs index, breadcrumbs, previous and
// next links, the sitemap and llms.txt all read this list.

/** @typedef {{ path: string, label: string, description: string }} DocsNavEntry */
/** @typedef {{ title: string, items: DocsNavEntry[] }} DocsNavSection */

/** @type {DocsNavSection[]} */
export const docsSections = [
  {
    title: 'Start',
    items: [
      {
        path: '/docs/getting-started',
        label: 'Getting started',
        description:
          'Connect the hosted MCP or install the CLI, sign in with Google and run your first report.',
      },
      {
        path: '/docs/mcp',
        label: 'Hosted MCP',
        description:
          'Add seoskill.dev/mcp to Claude Code, Codex or any remote MCP client.',
      },
      {
        path: '/docs/usage',
        label: 'Plans and usage',
        description:
          'What each plan includes, what uses usage, the $1 free credit, top-ups and auto-reload.',
      },
      {
        path: '/docs/keys',
        label: 'API keys',
        description:
          'Add your own DataForSEO or Ahrefs key on your account page or as a header.',
      },
      {
        path: '/docs/analytics',
        label: 'Analytics',
        description:
          'Your analytics on the hosted MCP and the CLI (Google Analytics, Clicky and Simple Analytics), and other tools on your machine.',
      },
      {
        path: '/docs/bing',
        label: 'Bing',
        description:
          'Add Bing clicks, queries and pages beside Search Console in the report.',
      },
      {
        path: '/docs/cli',
        label: 'CLI',
        description:
          'Install the open source seo command and run the same reports on your machine.',
      },
      {
        path: '/docs/cloud-agents',
        label: 'Cloud agents',
        description:
          'Run on machines that are rebuilt each time, such as Amp, Codex cloud and CI.',
      },
    ],
  },
  {
    title: 'Commands',
    items: [
      {
        path: '/docs/next',
        label: 'seo next',
        description:
          'Where a site is in the SEO loop and the one step to do now.',
      },
      {
        path: '/docs/report',
        label: 'seo report',
        description:
          'The main Search Console report: an overview first, then one section.',
      },
      {
        path: '/docs/page',
        label: 'seo page',
        description:
          'One URL: live page facts, Google index status and its queries.',
      },
      {
        path: '/docs/compare',
        label: 'seo compare',
        description:
          'Before and after a date, with the Google updates in the window.',
      },
      {
        path: '/docs/indexing',
        label: 'seo index',
        description:
          'Why Google does or does not index your pages, checked live, and pages that lost their clicks.',
      },
      {
        path: '/docs/submit',
        label: 'seo submit',
        description:
          'Ask Bing and others to crawl pages for free with IndexNow, or send them to Google with Index My Site.',
      },
      {
        path: '/docs/research',
        label: 'seo research',
        description:
          'Keyword metrics, rankings, SERPs, competitors, backlinks and AI answer citations from your own key.',
      },
      {
        path: '/docs/data',
        label: 'seo data',
        description:
          'Raw Search Console or Bing rows, or landing pages from your analytics.',
      },
      {
        path: '/docs/crawl',
        label: 'seo crawl',
        description: 'Crawl your site and list technical issues. CLI only.',
      },
      {
        path: '/docs/internal-links',
        label: 'seo internal-links',
        description:
          'Find pages that could link to a page you choose. CLI only.',
      },
      {
        path: '/docs/lint',
        label: 'seo lint',
        description:
          'Find lines in a draft, title or description that read as AI-written, with a fix for each.',
      },
    ],
  },
  {
    title: 'AI search',
    items: [
      {
        path: '/docs/ai-visibility',
        label: 'AI visibility',
        description:
          'Whether ChatGPT, Gemini and Google’s AI answers cite you and your competitors, the pages they cite and what they get wrong.',
      },
    ],
  },
  {
    title: 'Weekly site audit',
    items: [
      {
        path: '/docs/weekly-site-audit',
        label: 'Weekly site audit',
        description:
          'A weekly crawl, daily Google index checks and competitor keywords, on every plan from $10 a month.',
      },
      {
        path: '/docs/alerts',
        label: 'Alerts',
        description:
          'Email and webhook alerts for Google algorithm updates, index drops and a Monday summary.',
      },
    ],
  },
  {
    title: 'Reference',
    items: [
      {
        path: '/docs/privacy',
        label: 'What is stored',
        description:
          'What the hosted MCP and the CLI keep, and how to delete it.',
      },
    ],
  },
]

/** @type {DocsNavEntry[]} */
export const docsPages = docsSections.flatMap((section) => section.items)

export const docsPaths = ['/docs', ...docsPages.map((page) => page.path)]

/** @param {string} path */
export function docsNavFor(path) {
  const index = docsPages.findIndex((entry) => entry.path === path)
  if (index === -1) return null

  const current = docsPages[index]
  /** @type {{ label: string, href?: string }[]} */
  const breadcrumbs = [
    { label: 'Home', href: '/' },
    { label: 'Docs', href: '/docs' },
  ]
  breadcrumbs.push({ label: current.label })

  return {
    current,
    breadcrumbs,
    prev: index > 0 ? docsPages[index - 1] : null,
    next: index < docsPages.length - 1 ? docsPages[index + 1] : null,
  }
}
