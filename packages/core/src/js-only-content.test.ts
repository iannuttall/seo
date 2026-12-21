import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jsOnlyContent, pageText } from './js-only-content.js'

// A pricing page as a server sends it, and as a browser shows it after a
// script adds the plans and the questions, a bigger menu, a cookie banner
// and a chat widget, and wraps the intro in a new element.
const intro =
  '<h1>Pricing</h1><p>Example checks your pages every week and tells you what broke.</p>'
const filler = 'We use cookies to remember your settings and measure visits. '
const raw = `<html><body><header><nav><a href="/">Home</a></nav></header>
<main>${intro}<div id="app"></div></main><footer>© Example</footer></body></html>`
const rendered = `<html><body><header><nav><a href="/">Home</a><a href="/docs/">Docs</a><a href="/blog/">Blog</a></nav></header>
<main><section class="hero">${intro}</section><div id="app">
<h2>Plans</h2><p>Starter costs nineteen dollars a month and covers three projects with weekly checks and an email report for each new problem we find on your pages.</p>
<h2>Questions</h2><p>Can I cancel at any time? Yes, cancel from your account page and you keep access until the end of the month you paid for.</p>
</div></main>
<div role="dialog" aria-label="Cookies"><p>${filler.repeat(8)}</p><button>Accept all cookies</button></div>
<aside class="chat"><p>${'Hi there, ask us anything about plans and billing. '.repeat(6)}</p></aside>
<footer>© Example</footer></body></html>`

test('lists only the page text a browser adds, not site furniture or moved text', () => {
  const found = jsOnlyContent(pageText(raw), pageText(rendered))
  assert.ok(found)
  // Plans (1) + its paragraph (26) + Questions (1) + its paragraph (25).
  assert.equal(found.missingWords, 53)
  assert.deepEqual(
    found.sections.map(({ heading, words }) => ({ heading, words })),
    [
      { heading: 'Plans', words: 27 },
      { heading: 'Questions', words: 26 },
    ],
  )
  assert.equal(found.more, 0)
})

test('reports nothing when the added page text is under 50 words', () => {
  const withoutQuestions = rendered.replace(
    /<h2>Questions<\/h2><p>.*?<\/p>/s,
    '',
  )
  assert.equal(jsOnlyContent(pageText(raw), pageText(withoutQuestions)), null)
})
