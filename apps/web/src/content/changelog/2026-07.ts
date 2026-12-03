import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-07-24',
    kind: 'New',
    title: 'Ahrefs as a research source',
    text: 'Keyword, competitor and backlink research can use an Ahrefs key as well as DataForSEO. Every row with a domain gets its Domain Rating by Ahrefs at no cost.',
    link: { href: '/docs/research', label: 'Read the research docs' },
  },
  {
    date: '2026-07-22',
    kind: 'New',
    title: 'Research your competitors',
    text: 'Your agent can list the domains that compete with a site for the same keywords, and the keywords any site ranks for, from DataForSEO.',
    link: {
      href: '/features/seo-competitor-analysis',
      label: 'SEO competitor analysis',
    },
  },
  {
    date: '2026-07-22',
    kind: 'New',
    title: 'See who links to a site',
    text: "Backlink research lists the domains that link to any site, from DataForSEO's link index.",
    link: { href: '/features/link-building', label: 'Link building' },
  },
  {
    date: '2026-07-21',
    kind: 'New',
    title: 'Keyword research with search volumes',
    text: 'Your agent can look up search volume, difficulty and cost per click for your keywords, and find more searches that contain a seed word.',
    points: [
      'It can also read the live Google results for a search, with the position of each ranking page.',
    ],
    link: { href: '/features/keyword-research', label: 'Keyword research' },
  },
  {
    date: '2026-07-19',
    kind: 'Improved',
    title: 'Crawls catch soft 404s and login walls',
    text: 'A crawl requests made-up URLs to see whether missing pages really return 404, and flags pages that show a login form where public content should be.',
    points: [
      'It also flags pages whose main content only appears after JavaScript runs.',
    ],
    link: {
      href: '/docs/crawl#missing-pages-and-soft-404s',
      label: 'Missing pages and soft 404s',
    },
  },
  {
    date: '2026-07-19',
    kind: 'Fixed',
    title: 'Crawls follow meta refresh redirects',
    text: 'A page that sends visitors on with a meta refresh tag is now followed like a redirect, so the crawl reaches the page it points to instead of auditing the stub.',
    link: { href: '/docs/crawl', label: 'Read the crawl docs' },
  },
  {
    date: '2026-07-18',
    kind: 'Improved',
    title: 'Large crawls stay within memory',
    text: 'Crawls of big sites no longer grow until they run out of memory. They work through a bounded queue and stop safely before memory runs short.',
    link: { href: '/docs/crawl', label: 'Read the crawl docs' },
  },
  {
    date: '2026-07-17',
    kind: 'New',
    title: 'A quick health check from your sitemap',
    text: 'For a large site, your agent can check the status code and redirects of every page in your sitemap without reading each page, before a full crawl.',
    points: [
      'When a firewall such as Cloudflare blocks the crawler, the result says so and how to let it in.',
    ],
    link: { href: '/docs/crawl#run-a-crawl', label: 'Run a crawl' },
  },
  {
    date: '2026-07-11',
    kind: 'New',
    title: 'Crawls render JavaScript pages',
    text: 'A crawl can render pages in a browser and shows what JavaScript changed next to the raw HTML, such as the title, canonical or headings.',
    link: { href: '/features/seo-crawler', label: 'Technical SEO crawler' },
  },
  {
    date: '2026-07-11',
    kind: 'Improved',
    title: 'Crawl findings without a made up score',
    text: 'Crawls list what they found on each page with the evidence, instead of a site score. A noindex tag or a canonical pointing elsewhere is reported as what the page says.',
    points: [
      'Crawls start from the sitemaps your robots.txt lists, and try the usual sitemap address only when those are empty.',
    ],
    link: { href: '/docs/crawl', label: 'Read the crawl docs' },
  },
  {
    date: '2026-07-11',
    kind: 'Improved',
    title: 'Google Analytics matched to the right site',
    text: 'Your agent finds the Google Analytics property whose web stream matches each Search Console site, so sessions come from the right place.',
    link: { href: '/docs/analytics', label: 'Read the analytics docs' },
  },
  {
    date: '2026-07-10',
    kind: 'Fixed',
    title: 'Robots rules read the way Google reads them',
    text: 'Crawls combine repeated robots meta tags, treat none as noindex and nofollow, and apply an X-Robots-Tag header only to the crawler it names.',
    link: { href: '/docs/crawl', label: 'Read the crawl docs' },
  },
  {
    date: '2026-07-10',
    kind: 'Improved',
    title: 'Rich result checks name what is missing',
    text: "Structured data in a crawl is checked against Google's required properties for rich results, so valid markup that cannot earn one is flagged with what to add.",
    link: {
      href: '/tools/schema-markup-validator',
      label: 'Schema markup validator',
    },
  },
  {
    date: '2026-07-10',
    kind: 'Fixed',
    title: "Search Console dates match Google's",
    text: "Date ranges follow Search Console's own Pacific time calendar and stop at the last day of final data, so your numbers match what Search Console shows.",
    link: { href: '/docs/report#dates', label: 'Dates' },
  },
  {
    date: '2026-07-09',
    kind: 'Improved',
    title: 'Quick wins judged against your own click rates',
    text: "Quick wins and low click-through pages compare each search with your site's own click rate at that position, instead of one curve for every site.",
    link: {
      href: '/docs/report#read-it-carefully',
      label: 'How quick wins are judged',
    },
  },
]
