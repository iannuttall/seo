import assert from 'node:assert/strict'
import test from 'node:test'
import { ALERTS, type IndexSiteChanges } from './alerts/registry.ts'

const redirect = (to: string, indexed: boolean) => ({
  to,
  hops: 1,
  outcome: 'done' as const,
  status: 200,
  indexed,
  coverage: indexed
    ? 'Submitted and indexed'
    : 'Crawled - currently not indexed',
})

const page = (
  url: string,
  change: 'dropped' | 'returned',
  coverage: string,
  target?: ReturnType<typeof redirect>,
) => ({
  url,
  change,
  at: '2026-12-14T00:00:00.000Z',
  verdict: change === 'returned' ? 'PASS' : 'NEUTRAL',
  coverage,
  ...(target ? { redirect: target } : {}),
})

const email = (site: IndexSiteChanges) =>
  ALERTS['index-changes'].email({ sites: [site] }, site.property)

test('an index email with nothing to act on is not sent', () => {
  assert.equal(
    email({
      property: 'sc-domain:example.com',
      dropped: 2,
      returned: 1,
      pages: [
        page(
          'https://example.com/old',
          'dropped',
          'Page with redirect',
          redirect('https://example.com/new', true),
        ),
        page(
          'https://example.com/alt',
          'dropped',
          'Alternate page with proper canonical tag',
        ),
        page('https://example.com/in', 'returned', 'Submitted and indexed'),
      ],
    }),
    null,
  )
})

test('an index email lists only the drops that need work', () => {
  const sent = email({
    property: 'sc-domain:example.com',
    dropped: 3,
    returned: 1,
    pages: [
      page(
        'https://example.com/old',
        'dropped',
        'Page with redirect',
        redirect('https://example.com/new', true),
      ),
      page(
        'https://example.com/moved',
        'dropped',
        'Page with redirect',
        redirect('https://example.com/moved-to', false),
      ),
      page(
        'https://example.com/thin',
        'dropped',
        'Crawled - currently not indexed',
      ),
      page('https://example.com/in', 'returned', 'Submitted and indexed'),
    ],
  })
  assert.ok(sent)
  assert.equal(sent.subject, '2 dropped pages on example.com need work')
  for (const shown of ['/moved', '/thin']) {
    assert.ok(sent.markdown.includes(`[${shown}]`), shown)
  }
  for (const hidden of ['[/old]', '[/in]', 'Now indexed']) {
    assert.ok(!sent.markdown.includes(hidden), hidden)
  }
})
