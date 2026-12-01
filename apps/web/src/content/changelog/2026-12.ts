import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-12-01',
    kind: 'New',
    title: "Reverse-engineer any site's SEO and AI answer playbook",
    text: 'Give your agent any website, such as a competitor, and it finds when its Google traffic grew, which kinds of pages bring it, where its links and AI citations come from, and the plays you can copy.',
    points: [
      'Your agent saves the report with the data behind every number, plus four slides and a short post you can share.',
    ],
    link: {
      href: '/tools/reverse-engineer-seo',
      label: 'See three example reports',
    },
  },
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
    title: 'A weekly internal linking pass',
    text: 'Once a week your agent suggests up to five internal links to pages just off the top of Google, at positions 4 to 15, and shows you each link with its anchor before it adds any.',
    points: [
      'Links go only in body text, never headings, heroes or captions, and a page gets at most three new links at a time.',
      'You can track up to 30 AI questions instead of 10. Your agent tells you what each check costs first.',
    ],
    link: { href: '/docs/next', label: 'How your agent picks the next job' },
  },
]
