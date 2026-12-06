import assert from 'node:assert/strict'
import { test } from 'node:test'
import { conversionPaths } from './context.js'

// A business context that listed sign-up pages on two subdomains with the
// same path made the weekly crawl's llms.txt check name /register twice,
// and the run failed on the duplicate finding.
test('conversion pages with the same path on different hosts come once', () => {
  const text = `# Example

## Conversion pages

/pricing
/blog/
https://app.example.com/register
https://ark.example.com/register
/pricing/
/blog
`
  assert.deepEqual(conversionPaths(text), [
    { path: '/pricing', prefix: false },
    { path: '/blog', prefix: true },
    { path: '/register', prefix: false },
  ])
})
