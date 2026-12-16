import { z } from 'zod'
import { readJson } from '../http/read-json.js'
import { CommandError, type CommandResult } from './types.js'

const source = z.object({ title: z.string(), url: z.url() })
const links = z.array(source)
const label = z.object({
  number: z.number().int(),
  element: z.string(),
  try_it: z.string().optional(),
})
const meta = z.object({
  id: z.string(),
  url: z.url(),
  reviewed: z.string(),
  purpose: z.string(),
  site_type: z.string(),
  page_type: z.string(),
})
const asset = z
  .discriminatedUnion('kind', [
    z.object({
      kind: z.literal('directory'),
      pages: z.array(meta.pick({ id: true, url: true })).max(100),
    }),
    meta.extend({
      kind: z.literal('outline'),
      elements: z.array(label).max(60),
    }),
    meta.extend({
      kind: z.literal('element'),
      worked_example: z.string(),
      note: label.extend({
        basis: z.string(),
        channels: z.array(z.string()),
        how: z.string(),
        why: z.string(),
        url: z.url(),
        checks: links,
        sources: links,
        evidence: z
          .array(
            z.object({ basis: z.string(), claim: z.string(), sources: links }),
          )
          .optional(),
        scope: z
          .object({
            title: z.string(),
            explanation: z.string(),
            sources: links,
          })
          .optional(),
        differences: z
          .object({ seo: z.string(), ai_search: z.string(), sources: links })
          .optional(),
      }),
    }),
    meta.extend({
      kind: z.literal('layout'),
      layout: z.object({
        css: z.string(),
        sections: z
          .array(z.object({ labels: z.array(z.number()), html: z.string() }))
          .max(100),
      }),
    }),
  ])
  .and(
    z.object({
      attribution: z.object({
        credit: z.string(),
        publisher: z.string(),
        source: z.url(),
        license: z.url(),
        changes: z.string(),
        notice: z.string(),
      }),
    }),
  )
type Asset = z.infer<typeof asset>
export type ExampleEntry = { saved: number; etag?: string; data: Asset }
export type ExampleStore = {
  read: (key: string) => ExampleEntry | undefined
  write: (key: string, entry: ExampleEntry) => void
  fetch: (request: Request) => Promise<Response>
}

// Only public reference files enter this cache, never copy or MCP responses.
const memory = new Map<string, ExampleEntry>()
export const exampleMemory: ExampleStore = {
  read: (key) => memory.get(key),
  write(key, entry) {
    memory.delete(key)
    if (memory.size >= 32) memory.delete(memory.keys().next().value as string)
    memory.set(key, entry)
  },
  fetch: (request) => fetch(request),
}

export function formatExample(data: Asset, number?: number): CommandResult {
  const a = data.attribution
  const credit = `Adapted from [${a.credit}](${a.source}), ${a.publisher} · [CC BY 4.0](${a.license}). ${a.changes} ${a.notice}`
  if (data.kind === 'directory')
    return {
      data,
      text: [
        ...data.pages.map((p) => p.id),
        'Use a page ID for its outline.',
        credit,
      ].join('\n'),
    }
  const lines = [
    `[${data.id}](${data.kind === 'element' ? data.note.url : data.url})`,
    data.purpose,
  ]
  if (data.kind === 'outline') {
    for (const e of data.elements)
      lines.push(
        `#${e.number} ${e.element}`,
        ...(e.try_it ? [`Try: ${e.try_it}`] : []),
      )
    lines.push(
      'Append #N for sources and a worked example where available. Use detail html for markup. Replace fictional facts with your own.',
    )
  } else if (data.kind === 'element') {
    const n = data.note
    lines.push(
      `#${n.number} ${n.element} (${n.basis}; ${n.channels.join(', ')})`,
      n.how,
      `Why: ${n.why}`,
    )
    if (data.worked_example)
      lines.push('\nFictional example:\n', data.worked_example, '')
    if (n.try_it) lines.push(`Try: ${n.try_it}`)
    const refs = [...n.sources, ...n.checks]
    for (const e of n.evidence ?? []) {
      lines.push(`${e.basis}: ${e.claim}`)
      refs.push(...e.sources)
    }
    if (n.scope) {
      lines.push(`${n.scope.title}: ${n.scope.explanation}`)
      refs.push(...n.scope.sources)
    }
    if (n.differences) {
      lines.push(
        `SEO: ${n.differences.seo}`,
        `AI search: ${n.differences.ai_search}`,
      )
      refs.push(...n.differences.sources)
    }
    lines.push(...new Set(refs.map((r) => `[${r.title}](${r.url})`)))
  } else {
    const sections = data.layout.sections.filter(
      (s) => !number || s.labels.includes(number),
    )
    if (!sections.length) throw invalid()
    // One section needs its markup, not the entire page's CSS.
    const css = number ? '' : data.layout.css
    data = { ...data, layout: { sections, css } }
    lines.push(
      'Replace demo facts and links, use data-h1 as the main heading and remove pin buttons. If you reuse this markup, keep the credit and licence links and note your changes.',
      '```html',
      ...sections.map((s) => s.html),
      '```',
    )
    if (css) lines.push('```css', css, '```')
  }
  return { data, text: [...lines, credit].join('\n') }
}

// An inert reference: the demo contains links and pretend checkout forms.
export function htmlReference(input: unknown) {
  const data = asset.parse(input)
  if (data.kind !== 'layout') throw invalid()
  const a = data.attribution
  const escaped = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  const markup = data.layout.sections.map((s) => s.html).join('\n')
  const doc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';form-action 'none';base-uri 'none'"><style>${data.layout.css}</style><div inert class="store">${markup}</div>`
  return `<!doctype html><meta charset="utf-8"><title>${escaped(data.id)}</title><p>Adapted from <a href="${escaped(data.url)}">${escaped(a.credit)}</a>, ${escaped(a.publisher)} · <a href="${escaped(a.license)}">CC BY 4.0</a>. ${escaped(a.changes)} ${escaped(a.notice)}</p><iframe sandbox title="Static page example" style="width:100%;height:90vh;border:none" srcdoc="${escaped(doc)}"></iframe>`
}

function invalid() {
  return new CommandError(
    'INVALID_INPUT',
    'Choose a site type or page ID from example list. Append # and a label number from the outline for one section.',
  )
}

export async function pageExample(
  example: string,
  detail: 'html' | undefined,
  store: ExampleStore = exampleMemory,
): Promise<CommandResult> {
  const match = /^([a-z0-9-]+)(?:\/([a-z0-9-]+)(?:#([1-9]\d?))?)?$/.exec(
    example,
  )
  if (!match || example.length > 120 || (!match[2] && detail)) throw invalid()
  const [, site, page, number] = match
  const id = `${site}/${page}`
  const kind = !page
    ? 'directory'
    : detail
      ? 'layout'
      : number
        ? 'element'
        : 'outline'
  const key = page
    ? `${id}/${number && !detail ? `label-${number}` : kind}`
    : site === 'list'
      ? 'index'
      : `${site}/index`
  const cached = store.read(key)
  const ttl = kind === 'directory' ? 3600000 : 86400000
  const render = (entry: ExampleEntry) =>
    formatExample(entry.data, number ? Number(number) : undefined)
  if (cached && Date.now() - cached.saved < ttl) return render(cached)
  const request = new Request(`https://seoskill.dev/examples/v1/${key}.json`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(6000),
    headers: cached?.etag ? { 'If-None-Match': cached.etag } : {},
  })
  let entry: ExampleEntry
  try {
    const response = await store.fetch(request)
    if (response.status === 404) throw invalid()
    if (response.status === 304 && cached)
      entry = { ...cached, saved: Date.now() }
    else {
      if (!response.ok) throw Error()
      const data = asset.parse(
        await readJson(response, 'Page example', { maxBytes: 100000 }),
      )
      if (
        data.kind !== kind ||
        (data.kind !== 'directory' && data.id !== id) ||
        (data.kind === 'element' && data.note.number !== Number(number))
      )
        throw Error()
      entry = {
        data,
        etag: response.headers.get('etag') ?? undefined,
        saved: Date.now(),
      }
    }
  } catch (error) {
    if (error instanceof CommandError) throw error
    if (!cached)
      throw new CommandError(
        'NO_DATA',
        'Could not load the page example. Try again or use https://examples.seofomo.co/.',
      )
    const result = render(cached)
    return {
      text: `Cached example from ${new Date(cached.saved).toISOString()}. Refresh failed.\n${result.text}`,
      data: { ...(result.data as object), stale_since: cached.saved },
    }
  }
  store.write(key, entry)
  return render(entry)
}
