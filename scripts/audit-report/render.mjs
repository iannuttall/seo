// Renders an audit playbook (an HTML file of A4 <section class="page">
// pages made from template.html, such as sample.html) to a PDF and one
// WebP per page, with the orb's agent-browser. It numbers the pages and
// refuses a file with a {{PLACEHOLDER}} left in. Usage:
//   node scripts/audit-report/render.mjs <file.html> <out-dir> [name]
// Writes <out-dir>/<name>.pdf and <out-dir>/<name>-<n>.webp.
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [file, outDir, name = 'sample-report'] = process.argv.slice(2)
if (!file || !outDir) {
  console.error('Usage: node render.mjs <file.html> <out-dir> [name]')
  process.exit(1)
}
const run = (...args) =>
  execFileSync('agent-browser', args, { encoding: 'utf8' }).trim()
const out = resolve(outDir)
mkdirSync(out, { recursive: true })
run('set', 'viewport', '794', '1123', '2')
run('open', `file://${resolve(file)}`)
run('wait', '800')
// Page numbers: each footer's <span data-page> gets "n of total".
run(
  'eval',
  'const p=[...document.querySelectorAll("section.page")];p.forEach((s,i)=>{const n=s.querySelector("[data-page]");if(n)n.textContent=`${i+1} of ${p.length}`})',
)
// A placeholder left in by mistake stops the render.
const left = run(
  'eval',
  'document.body.innerText.match(/\\{\\{[A-Z_]+\\}\\}/)?.[0] ?? ""',
).replace(/^"|"$/g, '')
if (left) {
  console.error(
    `${file} still has the placeholder ${left}. Fill it in or delete it.`,
  )
  process.exit(1)
}
run('pdf', join(out, `${name}.pdf`))
const pages = Number(
  run('eval', 'document.querySelectorAll("section.page").length'),
)
const tmp = join(out, '.tmp.png')
for (let n = 1; n <= pages; n++) {
  run(
    'eval',
    `document.querySelectorAll("section.page")[${n - 1}].scrollIntoView()`,
  )
  run('screenshot', tmp)
  execFileSync('magick', [
    tmp,
    '-resize',
    '50%',
    '-quality',
    '82',
    join(out, `${name}-${n}.webp`),
  ])
}
rmSync(tmp, { force: true })
console.log(`${pages} pages written to ${out}`)
