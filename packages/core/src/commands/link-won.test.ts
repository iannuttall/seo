import assert from 'node:assert/strict'
import { test } from 'node:test'
import { issueId, type StoredIssue } from './issues.js'
import { checkPitches } from './link-won.js'

const pitch = (subject: string, extra: Partial<StoredIssue> = {}) =>
  ({
    id: issueId('suggestion', subject),
    kind: 'suggestion',
    subject,
    evidence: '',
    mark: 'started',
    marked_at: '2026-12-01T10:00:00.000Z',
    note: 'emailed 2026-12-01',
    first_found: '2026-12-01T10:00:00.000Z',
    last_found: null,
    seen: 'not-checked',
    checked_at: null,
    ...extra,
  }) as StoredIssue

const text = '<p>We tested every tool on real sites for a month.</p>'.repeat(10)
const pages: Record<string, { status: number; html: string }> = {
  'https://blog.example.org/tools': {
    status: 200,
    html: `<html><body>${text}<a href="https://exampleapp.com/">Example App</a><a rel="nofollow" href="https://www.example.com/pricing">Example</a><a href="https://docs.example.com/start">Docs</a></body></html>`,
  },
  'https://list.example.org/best': {
    status: 200,
    html: `<html><body>${text}<a href="https://notexample.com/">Other</a><a rel="sponsored noopener" href="/out?to=example.com">Ad</a></body></html>`,
  },
  'https://gone.example.org/post': { status: 404, html: '' },
  'https://app.example.org/list': {
    status: 200,
    html: '<html><body><div id="root"></div><script src="/app.js"></script></body></html>',
  },
}
const fetcher = (async (url: string) => {
  const page = pages[url] ?? { status: 500, html: '' }
  return new Response(page.html, {
    status: page.status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })
}) as typeof fetch

test('pitched pages: a followed link wins, lookalikes never count, unreadable pages are never "no link"', async () => {
  const now = new Date('2026-12-10T09:00:00.000Z')
  const issues = [
    pitch('https://blog.example.org/tools'),
    pitch('https://list.example.org/best'),
    pitch('https://gone.example.org/post', {
      linked_at: '2026-12-03T09:00:00.000Z',
    }),
    pitch('https://app.example.org/list'),
    // Read 2 days ago: not due again yet.
    pitch('https://recent.example.org/a', {
      checked_at: '2026-12-08T09:00:00.000Z',
      seen: 'not-found',
    }),
  ]
  const result = await checkPitches(
    issues,
    'sc-domain:example.com',
    now,
    20,
    fetcher,
  )
  const by = (url: string) =>
    result.issues.find((i) => i.subject === url) as StoredIssue
  assert.equal(result.calls, 4)

  // The subdomain link is followed, so it wins over the nofollow one on the
  // site itself; exampleapp.com is another site.
  const won = by('https://blog.example.org/tools')
  assert.equal(won.seen, 'found')
  assert.equal(won.evidence, 'Links to https://docs.example.com/start')
  assert.equal(won.linked_at, now.toISOString())

  // notexample.com and a redirect through the list's own host are not links
  // to the site.
  const none = by('https://list.example.org/best')
  assert.equal(none.seen, 'not-found')
  assert.equal(none.linked_at, undefined)

  // A 404 and a page drawn by JavaScript are not read, never "no link", and
  // an earlier win is kept.
  const gone = by('https://gone.example.org/post')
  assert.equal(gone.seen, 'not-checked')
  assert.equal(gone.linked_at, '2026-12-03T09:00:00.000Z')
  assert.equal(gone.checked_at, null)
  assert.equal(by('https://app.example.org/list').seen, 'not-checked')

  assert.equal(by('https://recent.example.org/a').seen, 'not-found')
})
