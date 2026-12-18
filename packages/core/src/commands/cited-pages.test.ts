import assert from 'node:assert/strict'
import { test } from 'node:test'
import { siteFor } from './ai-answers.js'
import { competitorWins, mentionState } from './cited-pages.js'

const site = siteFor('example.com', [], ['Example App'])
const filler =
  '<p>Dictation apps compared on accuracy, price and privacy.</p>'.repeat(20)

// A page that may already list the site must never be called not_mentioned,
// or someone pitches an editor who already covers them.
test('a page that cannot be judged is unknown, never not_mentioned', () => {
  assert.equal(mentionState(null, site).mentioned, 'unknown')
  // Drawn by JavaScript: almost no text in the HTML.
  assert.equal(
    mentionState(
      '<div id="root"></div><script>render("Example App")</script>',
      site,
    ).mentioned,
    'unknown',
  )
  // Cut off at the byte cap before the site could appear.
  assert.equal(
    mentionState(`<main>${filler}</main>`, site, true).mentioned,
    'unknown',
  )
})

test('a readable page is mentioned or not_mentioned from its visible text', () => {
  assert.equal(
    mentionState(`<main>${filler}<h3>Example App</h3></main>`, site).mentioned,
    'mentioned',
  )
  assert.equal(
    mentionState(`<main>${filler}</main>`, site).mentioned,
    'not_mentioned',
  )
  // A mention only in a script is not on the page for a reader.
  assert.equal(
    mentionState(
      `<main>${filler}</main><script>var x = "Example App"</script>`,
      site,
    ).mentioned,
    'not_mentioned',
  )
})

// Pages that mention a competitor but not the site go first as pitches, so a
// page that could not be judged must never say it names none.
test('a page names competitors only from what could be read', () => {
  const rivals = [
    { domain: 'example.org', site: siteFor('example.org', [], ['Org Notes']) },
    { domain: 'example.net', site: siteFor('example.net', [], ['Net Voice']) },
  ]
  const page = `<main>${filler}<h3>Org Notes</h3></main>`
  assert.deepEqual(mentionState(page, site, false, rivals), {
    mentioned: 'not_mentioned',
    competitors: ['example.org'],
  })
  // Cut off: a rival found counts, but finding none is not none.
  assert.deepEqual(mentionState(page, site, true, rivals).competitors, [
    'example.org',
  ])
  assert.equal(
    mentionState(`<main>${filler}</main>`, site, true, rivals).competitors,
    null,
  )
  assert.deepEqual(
    mentionState(`<main>${filler}</main>`, site, false, rivals).competitors,
    [],
  )
})

// A question is won by a competitor only when no answer that came back
// cites or names the site, or the comparison job sends someone to rewrite a
// page the answers already use.
test('competitor wins count only questions the site is absent from', () => {
  const answer = (
    question: string,
    engine: string,
    result: string,
    competitors: Record<string, string>,
    sources: string[] = [],
  ) => ({
    question,
    engine,
    result,
    cited_url: null,
    competitors,
    sources,
    task: null,
  })
  const wins = competitorWins(
    [
      // Gemini names the site, so nobody else wins this question.
      answer('best crm for a small team', 'chatgpt', 'neither', {
        'example.org': 'cited',
      }),
      answer('best crm for a small team', 'gemini', 'mentioned', {}),
      // Won: two answers name competitors, a third names none, and an
      // answer that never came back is not counted.
      answer(
        'crm that automates follow ups',
        'chatgpt',
        'neither',
        { 'www.Example.org': 'cited', 'example.net': 'mentioned' },
        [
          'https://docs.example.org/automation',
          'https://example.com/features',
          'https://news.example/crm',
        ],
      ),
      answer('crm that automates follow ups', 'ai_mode', 'neither', {
        'example.net': 'mentioned',
        'example.org': 'neither',
      }),
      answer('crm that automates follow ups', 'gemini', 'neither', {}),
      answer('crm that automates follow ups', 'ai_overview', 'unavailable', {
        'example.org': 'cited',
      }),
      // Nobody is named: not a win.
      answer('how do I import contacts', 'chatgpt', 'neither', {
        'example.org': 'neither',
      }),
    ],
    ['example.org', 'example.net'],
  )
  assert.deepEqual(wins, [
    {
      question: 'crm that automates follow ups',
      answers: 3,
      named: 2,
      competitors: [
        { domain: 'example.net', answers: 2 },
        { domain: 'example.org', answers: 1 },
      ],
      pages: ['https://docs.example.org/automation'],
    },
  ])
})
