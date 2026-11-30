import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-09-27',
    kind: 'Fixed',
    title: 'Crawls count the words on Next.js pages',
    text: 'Pages built with React server streaming no longer show 0 words in a crawl. The crawl moves the streamed content into place first, then counts the main content only.',
    points: [
      'A canonical that Next.js streams into the page body is its own finding instead of a misplaced tag, and its target is still checked.',
    ],
    link: { href: '/docs/crawl', label: 'Read the crawl docs' },
  },
]
