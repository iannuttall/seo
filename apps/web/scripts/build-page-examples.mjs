import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseHTML } from 'linkedom'
import TurndownService from 'turndown'
import { formatExample } from '../../../packages/core/dist/commands/page-example.js'
import catalogue from './page-examples.json' with { type: 'json' }

const root = fileURLToPath(new URL('../public/examples/v1/', import.meta.url))
const assets = fileURLToPath(
  new URL('../public/assets/examples/', import.meta.url),
)
for (const dir of [root, assets]) {
  rmSync(dir, { force: true, recursive: true })
  mkdirSync(dir, { recursive: true })
}
const { pages, attribution } = catalogue
const manifest = {}
function publish(key, record) {
  assert.match(key, /^[a-z0-9-]+(?:\/[a-z0-9-]+){0,2}$/)
  const data = { ...record, attribution }
  const body = JSON.stringify(data)
  assert(Buffer.byteLength(body) <= 100000, key)
  const hash = createHash('sha256').update(body).digest('hex')
  manifest[key] = `/assets/examples/${hash}.json`
  writeFileSync(`${assets}${hash}.json`, body)
  mkdirSync(dirname(root + key), { recursive: true })
  writeFileSync(`${root}${key}.json`, body)
  writeFileSync(`${root}${key}.md`, `${formatExample(data).text}\n`)
}

const markdown = new TurndownService({ headingStyle: 'atx' })
// Keep the words in the demo's cards and menus apart. Placeholder links
// and relative image paths belong in the HTML, not in an agent's brief.
markdown.addRule('demo', {
  filter: ['a', 'span', 'img', 'button'],
  replacement: (content, node) => ` ${node.getAttribute('alt') ?? content} `,
})
markdown.addRule('table', {
  filter: 'table',
  replacement: (_, table) => {
    const rows = Array.from(table.querySelectorAll('tr'), (row) =>
      Array.from(row.children, (cell) =>
        cell.textContent.trim().replaceAll('|', '\\|').replace(/\s+/g, ' '),
      ),
    )
    if (!rows.length) return ''
    rows.splice(
      1,
      0,
      rows[0].map(() => '---'),
    )
    return `\n\n${rows.map((row) => `| ${row.join(' | ')} |`).join('\n')}\n\n`
  },
})
function workedExample(html, number) {
  const { document } = parseHTML(html)
  const pin = document.querySelector(`.pin[data-n="${number}"]`)
  // A long article can contain many labels in one block. Stop at the next
  // annotation instead of repeating the whole article for every question.
  const siblings = []
  for (let node = pin.nextSibling; node; node = node.nextSibling) {
    if (node.matches?.('.pin') || node.querySelector?.('.pin')) break
    siblings.push(node.outerHTML ?? node.textContent)
  }
  const container = pin.parentElement
  for (const el of document.querySelectorAll('.pin')) el.remove()
  // The product-card label sits just below the grid it describes.
  const card = container.previousElementSibling?.querySelector('.pc')
  const fragment =
    markdown.turndown(siblings.join('')) ||
    markdown.turndown(container.innerHTML) ||
    markdown.turndown(card?.outerHTML ?? '')
  return fragment.length > 1600
    ? `${fragment.slice(0, 1550)}… (excerpt; request HTML for the section)`
    : fragment
}

const directory = pages.map(({ id, url }) => ({ id, url }))
publish('index', { kind: 'directory', pages: directory })
for (const site of new Set(directory.map((p) => p.id.split('/')[0]))) {
  publish(`${site}/index`, {
    kind: 'directory',
    pages: directory.filter((p) => p.id.startsWith(`${site}/`)),
  })
}
for (const { elements, layout, ...page } of pages) {
  const ordered = layout.sections.flatMap((s) =>
    s.labels.map((n) => elements[n - 1]),
  )
  assert.equal(new Set(ordered).size, elements.length)
  publish(`${page.id}/outline`, {
    kind: 'outline',
    ...page,
    elements: ordered.map(({ number, element, try_it }) => ({
      number,
      element,
      try_it,
    })),
  })
  publish(`${page.id}/layout`, { kind: 'layout', ...page, layout })
  for (const section of layout.sections) {
    for (const number of section.labels) {
      publish(`${page.id}/label-${number}`, {
        kind: 'element',
        ...page,
        note: elements[number - 1],
        worked_example: workedExample(section.html, number),
      })
    }
  }
}
writeFileSync(
  `${root}manifest.json`,
  JSON.stringify({ attribution, files: manifest }),
)
