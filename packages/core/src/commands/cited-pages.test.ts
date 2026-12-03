import assert from 'node:assert/strict'
import { test } from 'node:test'
import { siteFor } from './ai-answers.js'
import { mentionState } from './cited-pages.js'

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
