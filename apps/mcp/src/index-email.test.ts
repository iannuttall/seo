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

test('a noindex drop with no noindex on the page now says to resubmit, not remove a tag', () => {
  const noindex = 'Excluded by ‘noindex’ tag'
  const sent = email({
    property: 'sc-domain:example.com',
    dropped: 3,
    returned: 0,
    pages: [
      // Live fetch finds none, though the last crawl did.
      {
        ...page('https://example.com/gone', 'dropped', noindex),
        noindex: { status: 200, live: false, crawl: true },
      },
      // Live fetch failed, and the last crawl found none.
      {
        ...page('https://example.com/stale', 'dropped', noindex),
        noindex: { status: null, live: null, crawl: false },
      },
      {
        ...page('https://example.com/real', 'dropped', noindex),
        noindex: { status: 200, live: true, crawl: false },
      },
    ],
  })
  assert.ok(sent)
  // Each group is a heading that says what to do, then its pages.
  const group = (heading: string) =>
    sent.markdown.split('\n## ').find((part) => part.startsWith(heading)) ?? ''
  const real = group('Remove the noindex tag')
  const stale = group('Resubmit these pages')
  assert.ok(real.includes('[/real]'), 'the real noindex group is kept')
  assert.ok(!real.includes('[/gone]') && !real.includes('[/stale]'))
  assert.ok(stale.includes('[/gone]') && stale.includes('[/stale]'))
  assert.ok(stale.includes('looks out of date'))
  assert.ok(!stale.includes('[/real]'))
})
