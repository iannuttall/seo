import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-08-17',
    kind: 'New',
    title: 'Use more than one Google account',
    text: "Link a second Google account, such as a client's or a work one, and your agent reads each site with the account that has access to it.",
    link: {
      href: '/docs/mcp#sign-in-with-google',
      label: 'Sign in with Google',
    },
  },
  {
    date: '2026-08-10',
    kind: 'New',
    title: 'Free schema markup generator and validator',
    text: 'Build JSON-LD for fifteen common page types and copy the script, or paste JSON-LD or HTML to find syntax errors and missing properties. Both run in your browser.',
    link: {
      href: '/tools/schema-markup-generator',
      label: 'Schema markup generator',
    },
  },
  {
    date: '2026-08-10',
    kind: 'New',
    title: 'Free canonical, hreflang and SERP preview tools',
    text: 'Check pasted HTML for missing, relative or cross-site canonical tags, and write matching hreflang tags for localized pages.',
    points: [
      'The SERP preview shows how your title and description fit in Google on desktop and mobile.',
    ],
    link: { href: '/tools/canonical-checker', label: 'Canonical tag checker' },
  },
  {
    date: '2026-08-09',
    kind: 'New',
    title: 'Free sitemap and robots.txt tools',
    text: 'Pull every URL out of a sitemap or sitemap index and check the file for errors. The robots.txt tester shows which search and AI crawlers can read each URL.',
    link: { href: '/tools/sitemap-extractor', label: 'Sitemap URL extractor' },
  },
  {
    date: '2026-08-09',
    kind: 'New',
    title: 'Free Domain Rating, spam score and traffic checkers',
    text: "Look up any site's Domain Rating by Ahrefs and its spam score, or estimate its monthly organic traffic and ranking keywords by country.",
    link: {
      href: '/tools/domain-rating-checker',
      label: 'Domain Rating checker',
    },
  },
  {
    date: '2026-08-09',
    kind: 'New',
    title: 'Free log file analyzer',
    text: 'Drop in your server logs to see the requests from Googlebot, Bingbot and AI crawlers, then download the tables. The logs never leave your browser.',
    points: [
      'The llms.txt validator checks a published or pasted file for formatting and link problems.',
    ],
    link: {
      href: '/tools/server-log-analyzer',
      label: 'SEO log file analyzer',
    },
  },
  {
    date: '2026-08-08',
    kind: 'New',
    title: 'Free llms.txt generator',
    text: 'Build an llms.txt file from your sitemap or your own list of pages, then copy or download it.',
    link: { href: '/tools/llms-txt-generator', label: 'llms.txt generator' },
  },
  {
    date: '2026-08-04',
    kind: 'New',
    title: 'Clicky visits for your landing pages',
    text: "Save a Clicky site and your agent reads its landing page visits, traffic sources and search engines, in Clicky's own terms.",
    link: { href: '/docs/analytics', label: 'Read the analytics docs' },
  },
]
