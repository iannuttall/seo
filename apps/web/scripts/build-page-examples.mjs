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

const wireframe = `body{margin:0;background:#fff;color:#1f2328;font:15px/1.55 system-ui,sans-serif}
.store{max-width:1080px;margin:0 auto;padding:0 28px 48px}
.store>*{margin-top:14px}
h1,h2,h3,h4{line-height:1.25;font-weight:600;margin:.4em 0}
h1{font-size:30px}h2{font-size:22px}h3{font-size:17px}
p,ul,ol,dl,figure,table{margin:.4em 0}
a{color:#1f5fd6;text-decoration:none}
img{max-width:100%;max-height:360px;width:auto;height:auto;border-radius:8px;background:#eef0f3}
header img,[class*=logo] img,.p-by img,.p-author img,.about img{max-height:40px;background:none}
button,input,select,textarea{font:inherit;border:1px solid #d0d5dc;border-radius:8px;padding:6px 10px;background:#fff;color:inherit}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{border-bottom:1px solid #e5e8ec;padding:8px;text-align:left;vertical-align:top}
details{border:1px solid #e5e8ec;border-radius:8px;padding:10px 14px}
.bbar{background:#f1f3f5;border-radius:10px;padding:8px 12px;font-size:13px;color:#57606a}
.zp{position:relative;padding-top:22px}
.zpb{top:0;font-size:12px;font-weight:600;color:#1f5fd6}
.dots i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#d0d5dc}
.pin{background:#1f5fd6;color:#fff;border:0;border-radius:999px;padding:2px 10px 2px 4px;font-size:12px;font-weight:500;margin:4px 6px 4px 0;vertical-align:middle}
.pin b,.pin strong{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:999px;background:#fff;color:#1f5fd6;font-size:11px}
`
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
  // A static preview for the /examples page: the demo's layout in a neutral
  // wireframe style, with numbered pins that match the notes. Photos stay
  // on SEOFOMO; links and forms are inert.
  const markup = layout.sections
    .map((s) => s.html)
    .join('\n')
    .replaceAll('src="/', `src="${attribution.source}`)
  writeFileSync(
    `${root}${page.id}/preview.html`,
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="https://seoskill.dev/examples/v1/${page.id}/preview"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src ${attribution.source};form-action 'none';base-uri 'none'"><title>${page.page_type} example</title><style>${wireframe}${layout.css}</style><div inert class="store">${markup}</div>\n`,
  )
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
