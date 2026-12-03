import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headFacts, liveCheckLoop, redirectLoops } from './page-facts.js'
import { parseRedirectMap, traceRedirectMap } from './redirect-chain.js'

test('reads the first title, description, H1, canonical and robots', () => {
  const facts = headFacts(
    `<html><head><title>Tools &amp; tips | Site</title>
    <meta name="Description" content="Fast &quot;tips&quot;">
    <meta name="robots" content="noindex">
    <link rel="canonical" href="/a">
    <title>Second</title></head>
    <body><h1>  Big
      <span>heading</span><script>var e=2800;</script> </h1><h1>Other</h1></body></html>`,
    'https://example.com/page',
  )
  const { images: _, ...head } = facts
  assert.deepEqual(head, {
    title: 'Tools & tips | Site',
    description: 'Fast "tips"',
    h1: 'Big heading',
    canonical: 'https://example.com/a',
    robots: 'noindex',
    google_noindex: true,
  })
})

test('counts images by what Google Images needs from them', () => {
  const { images } = headFacts(
    `<head><meta property="og:image" content="https://example.com/og.png"></head>
    <body>
    <img src="/photos/red-kite-in-flight.jpg" alt="A red kite in flight">
    <img src="/uploads/IMG_0023.JPG">
    <img src="/icons/divider.svg" alt="">
    <img src="data:image/gif;base64,R0lGOD" data-src="/lazy/DSC-1042.webp" alt="Harbour at dusk">
    <img srcset="/cdn/3f9a1c2b7d8e4f60aa11.jpg 480w, /cdn/big.jpg 800w" alt="Map">
    <div style="background-image: url(/hero/banner.jpg)"></div>
    </body>`,
    'https://example.com/page',
  )
  assert.deepEqual(images, {
    img: 5,
    no_alt: 1,
    empty_alt: 1,
    generic_names: 3,
    generic_examples: ['IMG_0023', 'DSC-1042', '3f9a1c2b7d8e4f60aa11'],
    css_backgrounds: 1,
    og_image: 'https://example.com/og.png',
    capped: false,
  })
})

test('a googlebot noindex is a noindex for Google; other crawlers are named', () => {
  const facts = headFacts(
    `<head><meta name="bingbot" content="noindex">
    <meta name="robots" content="max-snippet:50">
    <meta name="Googlebot" content="noindex, nofollow"></head>`,
    'https://example.com/page',
  )
  assert.equal(
    facts.robots,
    'bingbot: noindex, max-snippet:50, googlebot: noindex, nofollow',
  )
  assert.equal(facts.google_noindex, true)
  const news = headFacts(
    '<meta name="googlebot-news" content="noindex">',
    'https://example.com/page',
  )
  assert.equal(news.robots, 'googlebot-news: noindex')
  assert.equal(news.google_noindex, false)
})

test('an empty title, description or H1 is empty, not missing', () => {
  const empty = headFacts(
    '<title> </title><meta name="description" content=""><h1></h1>',
    'https://example.com/page',
  )
  assert.equal(empty.title, '')
  assert.equal(empty.description, '')
  assert.equal(empty.h1, '')
  const missing = headFacts('<p>Text</p>', 'https://example.com/page')
  assert.equal(missing.title, null)
  assert.equal(missing.description, null)
  assert.equal(missing.h1, null)
})

test('gives each redirect map row its verdict from the live chain', async () => {
  const redirects: Record<string, string> = {
    'https://example.com/old': '/new/',
    'https://example.com/moved': 'https://www.example.com/x',
    'https://www.example.com/x': 'https://example.com/new',
    'https://example.com/a': '/b',
    'https://example.com/b': 'https://example.com/a',
  }
  const fetch = async (url: string) => {
    if (url.startsWith('https://down.example')) {
      throw new TypeError('fetch failed')
    }
    const location = redirects[url]
    return new Response(null, {
      status: location ? 301 : 200,
      headers: location ? { location } : {},
    })
  }
  const rows = parseRedirectMap(
    [
      'old_url,expected_new_url',
      'https://example.com/old,https://EXAMPLE.com/new',
      'https://example.com/moved,https://example.com/new',
      'https://example.com/old,https://example.com/other',
      'https://example.com/a',
      'https://example.com/new,https://example.com/new2',
      'https://down.example/old,https://example.com/new',
    ].join('\n'),
  )
  const verdicts: [number, string, number, number | null][] = []
  const summary = await traceRedirectMap(
    rows,
    (row) => {
      verdicts.push([row.line, row.verdict, row.hops, row.final_status])
    },
    { fetch },
  )
  assert.deepEqual(verdicts, [
    [2, 'matches', 1, 200],
    [3, 'chain', 2, 200],
    [4, 'wrong_target', 1, 200],
    [5, 'loop', 2, 301],
    [6, 'not_redirected', 0, 200],
    [7, 'error', 0, null],
  ])
  assert.equal(summary.rows, 6)
})

test('finds same-site redirects whose target points back', async () => {
  const facts = (
    url: string,
    status: number,
    redirects_to: string | null,
    canonical: string | null,
  ) => ({
    url,
    status,
    redirects_to,
    canonical,
    title: null,
    description: null,
    h1: null,
    robots: null,
    google_noindex: null,
  })
  const targets = new Map([
    [
      'https://example.com/a/',
      facts('https://example.com/a/', 200, null, 'https://example.com/a'),
    ],
    [
      'https://example.com/b/',
      facts('https://example.com/b/', 307, 'https://example.com/b', null),
    ],
    [
      'https://example.com/c/',
      facts('https://example.com/c/', 200, null, 'https://example.com/c/'),
    ],
  ])
  const loops = await redirectLoops(
    [
      facts('https://example.com/a', 307, 'https://example.com/a/', null),
      facts('https://example.com/b', 307, 'https://example.com/b/', null),
      facts('https://example.com/c', 301, 'https://example.com/c/', null),
      facts('https://example.com/d', 200, null, 'https://example.com/d'),
    ],
    async (urls) => urls.flatMap((url) => targets.get(url) ?? []),
  )
  assert.deepEqual(
    loops.map((loop) => [loop.url, loop.back]),
    [
      ['https://example.com/a', 'canonical'],
      ['https://example.com/b', 'redirect'],
    ],
  )
})

test('finds the same loop in one URL followed live', () => {
  const page = (url: string, canonical: string | null) => ({
    url,
    status: 200,
    redirects_to: null,
    canonical,
    title: null,
    description: null,
    h1: null,
    robots: null,
    google_noindex: null,
  })
  const hop = (from: string, to: string) => ({
    from,
    status: 307,
    to,
    kind: 'temporary' as const,
  })
  const a = 'https://example.com/a'
  const slash = 'https://example.com/a/'
  const back = (canonical: string) =>
    liveCheckLoop({
      first: page(a, null),
      hops: [hop(a, slash)],
      last: page(slash, canonical),
    })?.back ?? null
  assert.equal(back(a), 'canonical')
  assert.equal(back(slash), null)
  assert.equal(
    liveCheckLoop({
      first: page(a, null),
      hops: [hop(a, slash), hop(slash, a)],
      last: null,
    })?.back,
    'redirect',
  )
  assert.equal(
    liveCheckLoop({ first: page(a, a), hops: [], last: page(a, a) }),
    null,
  )
})
