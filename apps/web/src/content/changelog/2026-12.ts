import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'See the visits AI assistants send you',
    text: 'Ask your agent how many visits ChatGPT, Perplexity, Claude, Gemini or Copilot sent, and it shows them from Google Analytics as their own channel, with the pages they landed on and the key events they led to.',
    link: {
      href: '/docs/data#analytics-landing-pages',
      label: 'Read analytics rows',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'Internal links from the hosted MCP',
    text: 'Ask your agent for the internal links your site is missing, and it crawls the site on our servers. Every four weeks it suggests up to five links to pages at positions 4 to 15 and shows you each one before it adds any.',
    points: [
      'Links go only in body text, never headings, heroes or captions, and a page gets at most three new links at a time.',
      'You can track up to 30 AI questions instead of 10. Your agent tells you what each check costs first.',
    ],
    link: { href: '/docs/internal-links', label: 'Find internal links' },
  },
]
