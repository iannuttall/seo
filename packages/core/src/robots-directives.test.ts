import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  bingAiControl,
  effectiveRobotsDirectives,
  effectiveSnippetControl,
  xRobotsDirectives,
} from './robots-directives.js'

test('x-robots-tag applies generic and googlebot rules only', () => {
  assert.deepEqual(
    [
      ...xRobotsDirectives([
        'otherbot: noindex, nofollow',
        'googlebot: NoIndex',
        'nofollow',
      ]),
    ].sort(),
    ['nofollow', 'noindex'],
  )
  assert.deepEqual([...xRobotsDirectives('otherbot: none')], [])
  assert.deepEqual(
    [...xRobotsDirectives('unavailable_after: 25 Jun 2030, noindex')],
    ['noindex'],
  )
})

test('effective directives use the most restrictive signal across sources', () => {
  assert.deepEqual(
    [
      ...effectiveRobotsDirectives({
        metaRobots: 'index, follow',
        xRobotsTag: 'googlebot: none',
      }),
    ].sort(),
    ['nofollow', 'noindex'],
  )
})

test('snippet controls distinguish limits, zero, unlimited, and other bots', () => {
  assert.deepEqual(
    effectiveSnippetControl({
      metaRobots: ['max-snippet:-1', 'max-snippet:80'],
      xRobotsTag: ['otherbot: nosnippet', 'googlebot: max-snippet:40'],
    }),
    {
      status: 'limited',
      reason: 'max-snippet-limit',
      maxCharacters: 40,
      evidence: [
        {
          source: 'meta-robots',
          directive: 'max-snippet',
          raw: 'max-snippet:-1',
          value: -1,
        },
        {
          source: 'meta-robots',
          directive: 'max-snippet',
          raw: 'max-snippet:80',
          value: 80,
        },
        {
          source: 'x-robots-tag',
          directive: 'max-snippet',
          raw: 'max-snippet:40',
          value: 40,
        },
      ],
    },
  )
  assert.equal(
    effectiveSnippetControl({ metaRobots: 'max-snippet:0' }).status,
    'blocked',
  )
  assert.deepEqual(
    effectiveSnippetControl({
      metaRobots: 'max-snippet:-1, max-snippet:invalid',
      xRobotsTag: 'otherbot: nosnippet',
    }),
    {
      status: 'not-restricted',
      reason: 'no-restrictive-directive',
      evidence: [
        {
          source: 'meta-robots',
          directive: 'max-snippet',
          raw: 'max-snippet:-1',
          value: -1,
        },
      ],
    },
  )
})

test("Bing's AI Grounding preference wins over noarchive and nocache", () => {
  // Bing's own examples: the bingbot meta tag and a scoped header.
  assert.equal(
    bingAiControl(['noarchive, ai-grounding:disallowextended']),
    'grounding_disallowextended',
  )
  assert.equal(
    bingAiControl([], 'Bingbot: ai-grounding:disallow'),
    'grounding_disallow',
  )
  // Unscoped, the preference is a directive, not a crawler name, so the
  // noarchive after it still counts for every crawler.
  assert.equal(
    bingAiControl([], 'ai-grounding: DisallowExtended, nocache'),
    'grounding_disallowextended',
  )
  assert.equal(bingAiControl([], 'googlebot: ai-grounding:disallow'), null)
  // Bing ignores noarchive and nocache once a page sets a preference.
  assert.equal(bingAiControl(['nocache', 'ai-grounding:allow']), null)
  assert.equal(bingAiControl(['noarchive', 'nocache']), 'nocache')
  // A returned value passed back as a tag combines the meta tags with the
  // header.
  assert.equal(
    bingAiControl(['noarchive'], 'bingbot: ai-grounding:disallow'),
    'grounding_disallow',
  )
  assert.equal(
    bingAiControl(['grounding_disallowextended'], 'bingbot: nocache'),
    'grounding_disallowextended',
  )
})
