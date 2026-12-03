import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GscRow } from '../types.js'
import { findLikelyNotHuman } from './likely-not-human.js'

// [device, country] rows, as Search Console returns them.
function row(
  device: string,
  country: string,
  clicks: number,
  impressions: number,
  position: number,
): GscRow {
  return {
    keys: [device, country],
    clicks,
    impressions,
    ctr: clicks / impressions,
    position,
  }
}

// A site where desktop impressions jumped about seventeenfold with almost no
// clicks while mobile clicks grew ninefold: a rank tracker on desktop and
// real growth on mobile.
test('flags automated desktop impressions and keeps real mobile growth', () => {
  const current = [
    row('DESKTOP', 'usa', 50, 1_400_000, 7.5),
    row('DESKTOP', 'bra', 1, 1_300_000, 7.7),
    row('MOBILE', 'usa', 560, 120_000, 19),
    row('MOBILE', 'bra', 0, 900, 30),
    row('TABLET', 'usa', 3, 1_300, 15),
  ]
  const previous = [
    row('DESKTOP', 'usa', 46, 120_000, 44),
    row('DESKTOP', 'bra', 0, 37_000, 45),
    row('MOBILE', 'usa', 67, 20_000, 40),
    row('TABLET', 'usa', 2, 270, 46),
  ]
  const found = findLikelyNotHuman(current, previous)
  assert.ok(found)
  assert.deepEqual(
    found.segments.map((s) => [s.dimension, s.value]),
    [['device', 'DESKTOP']],
  )
  assert.deepEqual(found.segments[0]?.previous, {
    clicks: 46,
    impressions: 157_000,
    ctr: 0.0003,
    position: 44.2,
  })
  // Mobile and tablet stay whole: clicks 563 of 563, not reduced.
  assert.deepEqual(found.without.current, {
    clicks: 563,
    impressions: 122_200,
    ctr: 0.0046,
    position: 19,
  })
  assert.equal(found.without.previous.clicks, 69)
})

test('flags a country only within the devices left, and its totals add up', () => {
  const current = [
    row('DESKTOP', 'usa', 1_200, 80_000, 7),
    row('DESKTOP', 'bra', 70, 95_000, 6.3),
    row('MOBILE', 'usa', 500, 30_000, 12),
    row('MOBILE', 'bra', 6, 5_000, 8),
    row('MOBILE', 'ind', 150, 7_000, 9),
  ]
  const previous = [
    row('DESKTOP', 'bra', 60, 50_000, 6),
    row('MOBILE', 'bra', 4, 3_000, 9),
    row('MOBILE', 'usa', 450, 28_000, 12),
  ]
  const found = findLikelyNotHuman(current, previous)
  assert.ok(found)
  assert.deepEqual(
    found.segments.map((s) => [s.dimension, s.value]),
    [['country', 'bra']],
  )
  assert.deepEqual(
    [found.segments[0]?.current.impressions, found.segments[0]?.previous],
    [100_000, { clicks: 64, impressions: 53_000, ctr: 0.0012, position: 6.2 }],
  )
  assert.deepEqual(
    [found.without.current.clicks, found.without.current.impressions],
    [1_850, 117_000],
  )
  assert.equal(found.label, 'country BRA')
})

test('flags nothing for real growth, deep positions or too few clicks to compare', () => {
  // Impressions grew twentyfold and clicks grew with them.
  assert.equal(
    findLikelyNotHuman(
      [
        row('DESKTOP', 'usa', 6_700, 500_000, 7),
        row('MOBILE', 'usa', 17_000, 1_250_000, 7.3),
        row('MOBILE', 'idn', 1_200, 130_000, 7),
      ],
      [row('MOBILE', 'usa', 850, 45_000, 7.6)],
    ),
    null,
  )
  // Desktop at position 45 gets few clicks because few people scroll there.
  assert.equal(
    findLikelyNotHuman(
      [
        row('DESKTOP', 'usa', 10, 100_000, 45),
        row('MOBILE', 'usa', 600, 30_000, 8),
      ],
      [],
    ),
    null,
  )
  // Eight clicks elsewhere are too few to set a CTR to compare with.
  assert.equal(
    findLikelyNotHuman(
      [row('DESKTOP', 'usa', 0, 5_000, 6), row('MOBILE', 'usa', 8, 400, 9)],
      [],
    ),
    null,
  )
})
