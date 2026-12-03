import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GscRow } from '../types.js'
import { analyzeHighCtrFromRows } from './high-ctr.js'

const row = (
  query: string,
  path: string,
  clicks: number,
  position: number,
  impressions = 1000,
): GscRow => ({
  keys: [query, `https://example.com${path}`],
  clicks,
  impressions,
  ctr: clicks / impressions,
  position,
})

test('high-ctr sums a page’s non-brand page-one rows against the site curve', () => {
  const peers = [1, 2, 3, 4, 5, 6].map((index) =>
    row(`peer search ${index}`, `/peer-${index}`, 120, 3),
  )
  const result = analyzeHighCtrFromRows({
    site: 'https://example.com/',
    brandTerms: ['example'],
    rows: [
      ...peers,
      // 1.5 × the 12% the peers set at position 3: listed.
      row('invoice software pricing', '/pricing', 200, 3),
      row('invoice software cost', '/pricing', 160, 3),
      // A brand search would lift /pricing further; it must not count.
      row('example pricing', '/pricing', 900, 1),
      // 14% against 12% is under 1.25 ×: not listed.
      row('invoice templates', '/templates', 140, 3),
      // Page two is outside the curve: not listed however high.
      row('invoice guide', '/guide', 500, 12),
      // 20 searches of 25 impressions, each under the row minimum of 30, add
      // up to 100 clicks against 75 expected at position 2: listed.
      ...Array.from({ length: 20 }, (_, index) =>
        row(`invoice for freelancer ${index}`, '/freelancers', 5, 2, 25),
      ),
      // 20 clicks against 9 expected is too few clicks to judge: not listed.
      row('invoice number format', '/numbers', 20, 2, 60),
    ],
  })

  assert.deepEqual(
    result.items.map((item) => item.url),
    ['https://example.com/pricing', 'https://example.com/freelancers'],
  )
  const freelancers = result.items[1]
  assert.equal(freelancers?.queries, 20)
  assert.ok(Math.abs((freelancers?.expectedClicks ?? 0) - 75) < 1e-6)
  const [pricing] = result.items
  assert.equal(pricing?.clicks, 360)
  assert.equal(pricing?.impressions, 2000)
  assert.equal(pricing?.queries, 2)
  assert.equal(pricing?.query, 'invoice software pricing')
  assert.ok(Math.abs((pricing?.expectedClicks ?? 0) - 240) < 1e-6)
  assert.ok(Math.abs((pricing?.ratio ?? 0) - 1.5) < 1e-6)
  assert.equal(result.brandRows, 1)
})
