// Run from the repo root. Review the snapshot diff before distributing it.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { rename, writeFile } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'
import { parseHTML } from 'linkedom'
import { z } from 'zod'

const output = 'apps/web/scripts/page-examples.json'
const origin = 'https://examples.seofomo.co'
const license = 'https://creativecommons.org/licenses/by/4.0/'
const text = z.string().trim().min(1).max(3000)
const links = z
  .array(z.tuple([text, z.url({ protocol: /^https$/ }).max(600)]))
  .max(30)
  .transform((items) => items.map(([title, url]) => ({ title, url })))
const label = z.strictObject({
  n: z.number().int().positive(),
  t: text,
  why: text,
  how: text,
  basis: text,
  tags: z
    .array(z.enum(['SEO', 'AI search', 'AI agents']))
    .min(1)
    .max(3),
  links,
  src: links,
  tr: z.string().max(3000),
  ev: z.array(z.strictObject({ b: text, t: text, src: links })).max(15),
  diff: z.strictObject({ seo: text, ai: text, src: links }).nullable(),
  sc: z.strictObject({ title: text, text, src: links }).nullable(),
})

async function read(path) {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  assert(response.ok, `${path}: HTTP ${response.status}`)
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    assert(size <= 1_000_000, `Oversized page: ${path}`)
    chunks.push(chunk)
  }
  const { document } = parseHTML(Buffer.concat(chunks).toString())
  const notice = document.querySelector('.lic')
  assert.equal(
    notice?.querySelector('a')?.getAttribute('href'),
    license,
    `Check licence: ${path}`,
  )
  const reviewed = notice.textContent.match(
    /Last reviewed: (\d+ \w+ \d{4})\./,
  )?.[1]
  assert(reviewed, `Missing review date: ${path}`)
  const metadata = JSON.parse(
    document.querySelector('#static-data').textContent,
  )
  return { document, metadata, reviewed }
}

// Keep the demo's layout rules, including the breakpoints that change the
// order or number of columns. The surrounding tutorial shares its stylesheet.
function layoutRules(rules, browser) {
  const lines = []
  for (const rule of rules) {
    if (rule.media && rule.cssRules) {
      const inner = layoutRules(rule.cssRules, browser)
      if (inner) lines.push(`@media ${rule.media.mediaText}{${inner}}`)
      continue
    }
    if (
      !rule.selectorText ||
      /::|:focus-visible|:target/.test(rule.selectorText)
    )
      continue
    const properties = Array.from(rule.style).filter((name) =>
      /^(display|grid.*|flex.*|gap|order|align-items|justify-content|columns|position|overflow.*)$/.test(
        name,
      ),
    )
    if (!properties.length || !browser.querySelector(rule.selectorText))
      continue
    lines.push(
      `${rule.selectorText}{${properties.map((name) => `${name}:${rule.style.getPropertyValue(name)}`).join(';')}}`,
    )
  }
  return lines.join('\n')
}

function demo(document, labels, id) {
  const browser = document.querySelector('#views .browser')
  const store = browser.querySelector('.store')
  assert.equal(store.querySelectorAll('[data-h1]').length, 1, id)
  assert(!browser.querySelector('script,style,iframe,object,embed'), id)
  const blocks = [browser.querySelector('.bbar'), ...store.children]
  const sections = blocks.map((block) => ({
    labels: [...block.querySelectorAll('.pin')].map((pin) =>
      Number(pin.dataset.n),
    ),
    html: block.outerHTML,
  }))
  assert.deepEqual(
    sections.flatMap((section) => section.labels).sort((a, b) => a - b),
    labels.map((label) => label.n),
    id,
  )
  const css = layoutRules(
    document.querySelector('style').sheet.cssRules,
    browser,
  )
  assert(css && css.length < 16000 && browser.outerHTML.length < 50000, id)
  return { sections, css }
}

const hub = await read('/')
const entries = hub.document.querySelectorAll('.sector .plist a[data-key]')
assert(entries.length > 0 && entries.length <= 100)
assert.equal(entries.length, Object.keys(hub.metadata.routes).length - 1)
const pages = []
for (const entry of entries) {
  const path = entry.getAttribute('href')
  assert.match(path, /^\/[a-z0-9-]+\/[a-z0-9-]+\/$/)
  const key = entry.dataset.key
  assert.equal(hub.metadata.routes[key], path)
  const id = path.slice(1, -1)
  assert(!pages.some((p) => p.id === id), `Duplicate page: ${id}`)
  await pause(500)
  const { document, metadata, reviewed } = await read(path)
  assert.equal(metadata.key, key)
  const notes = JSON.parse(document.querySelector('#notes-data').textContent)[
    key
  ]
  const labels = z.array(label).min(1).max(60).parse(notes)
  assert.equal(
    labels.length,
    Number.parseInt(entry.querySelector('i').textContent, 10),
    id,
  )
  const elements = labels.map((item, index) => {
    assert.equal(item.n, index + 1, id)
    assert(item.src.length, `Missing sources: ${id} #${item.n}`)
    return {
      number: item.n,
      element: item.t,
      channels: item.tags,
      basis: item.basis,
      why: item.why,
      how: item.how,
      try_it: item.tr || undefined,
      evidence: item.ev.length
        ? item.ev.map((e) => ({ basis: e.b, claim: e.t, sources: e.src }))
        : undefined,
      differences: item.diff
        ? {
            seo: item.diff.seo,
            ai_search: item.diff.ai,
            sources: item.diff.src,
          }
        : undefined,
      scope: item.sc
        ? {
            title: item.sc.title,
            explanation: item.sc.text,
            sources: item.sc.src,
          }
        : undefined,
      checks: item.links,
      sources: item.src,
      url: `${origin}${path}#${key}-${item.n}`,
    }
  })
  pages.push({
    id,
    site_type: text.parse(
      entry.closest('.sector').querySelector('h3').textContent,
    ),
    page_type: text.parse(entry.querySelector('b').textContent),
    purpose: text.parse(entry.querySelector('small').textContent),
    url: origin + path,
    reviewed,
    layout: demo(document, labels, id),
    elements,
  })
}
const total = pages.reduce((sum, page) => sum + page.elements.length, 0)
assert.equal(total, hub.metadata.total)
const attribution = {
  credit: 'SEOFOMO Optimized Pages Examples by Aleyda Solis',
  publisher: 'ORAINTI, S.L.',
  source: `${origin}/`,
  license,
  changes:
    'SEO Skill grouped the demo HTML by section, extracted layout CSS and reorganised the annotations.',
  notice:
    'Fictional examples for illustration only. No guarantee of rankings, citations or traffic. No legal, security, accessibility compliance or financial advice.',
}
const input = JSON.stringify({ attribution, pages })
const formatted = execFileSync(
  'pnpm',
  // --silent keeps pnpm's own log out of the snapshot.
  ['--silent', 'exec', 'biome', 'format', '--stdin-file-path=snapshot.json'],
  { input, maxBuffer: 4_000_000 },
)
await writeFile(`${output}.tmp`, formatted)
await rename(`${output}.tmp`, output)
console.log(
  `${pages.length} pages, ${total} labels. Review ${output} before publishing.`,
)
