// Reads one HTML document the way the Googlebot tester compares it: the
// tags Google reads in the head, the words, headings, links and structured
// data in the body. The tester reads the HTML before JavaScript runs and
// after, and lists what only the second one has.
import type { JsOnlyContent } from '@seo/core/commands'
import { load } from 'cheerio'

const MAX_HEADINGS = 60
const MAX_LINKS = 400
const MAX_TEXT = 200

export type PageView = {
  title: string | null
  description: string | null
  canonical: string | null
  robots: string | null
  h1: string | null
  words: number
  headings: Array<{ level: number; text: string }>
  links: Array<{ url: string; text: string; internal: boolean }>
  linksTotal: number
  schemaTypes: string[]
  images: number
  imagesWithoutAlt: number
  // An app root such as <div id="root"> with almost no text, so scripts
  // build the page.
  scriptShell: boolean
}

function clean(value: string | undefined | null): string | null {
  const text = value?.replace(/\s+/g, ' ').trim()
  return text ? text.slice(0, MAX_TEXT) : null
}

function schemaTypesOf(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) schemaTypesOf(item, into)
    return
  }
  if (!value || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  const type = record['@type']
  for (const name of Array.isArray(type) ? type : [type]) {
    if (typeof name === 'string' && name.length < 60) into.add(name)
  }
  if (record['@graph']) schemaTypesOf(record['@graph'], into)
}

export function readPageView(html: string, pageUrl: string): PageView {
  const $ = load(html)
  const host = new URL(pageUrl).host
  const types = new Set<string>()
  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      schemaTypesOf(JSON.parse($(element).text()), types)
    } catch {
      // Invalid JSON-LD has no type to report.
    }
  })
  const robots = $('meta')
    .toArray()
    .filter((element) =>
      /^(robots|googlebot)$/i.test($(element).attr('name') ?? ''),
    )
    .map((element) => $(element).attr('content') ?? '')
    .join(', ')
  const canonicalHref = $('link[rel~="canonical"]').first().attr('href')
  let canonical: string | null = null
  if (canonicalHref) {
    try {
      canonical = new URL(canonicalHref, pageUrl).toString()
    } catch {
      canonical = canonicalHref
    }
  }

  const headings: PageView['headings'] = []
  $('h1, h2, h3, h4, h5, h6').each((_, element) => {
    const text = clean($(element).text())
    if (text && headings.length < MAX_HEADINGS) {
      headings.push({ level: Number(element.tagName.slice(1)), text })
    }
  })

  const seen = new Set<string>()
  const links: PageView['links'] = []
  let linksTotal = 0
  $('a[href]').each((_, element) => {
    const href = $(element).attr('href') ?? ''
    if (/^(javascript:|mailto:|tel:|#)/i.test(href)) return
    let url: URL
    try {
      url = new URL(href, pageUrl)
    } catch {
      return
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return
    url.hash = ''
    const key = url.toString()
    if (seen.has(key)) return
    seen.add(key)
    linksTotal += 1
    if (links.length >= MAX_LINKS) return
    links.push({
      url: key,
      text:
        clean($(element).text()) ??
        clean($(element).attr('aria-label')) ??
        clean($(element).find('img').attr('alt')) ??
        '',
      internal: url.host === host,
    })
  })

  const images = $('img')
  const body = $('body')
    .clone()
    .find('script, style, noscript, template, svg')
    .remove()
    .end()
    .text()
    .replace(/\s+/g, ' ')
    .trim()
  const words = (body.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’_-]*/gu) ?? [])
    .length
  const root = $('#root, #app, #__next, #__nuxt, [data-reactroot]').first()

  return {
    title: clean($('title').first().text()),
    description: clean($('meta[name="description" i]').attr('content')),
    canonical,
    robots: clean(robots),
    h1: headings.find((heading) => heading.level === 1)?.text ?? null,
    words,
    headings,
    links,
    linksTotal,
    schemaTypes: [...types].sort(),
    images: images.length,
    imagesWithoutAlt: images.filter((_, element) => !$(element).attr('alt'))
      .length,
    scriptShell: words < 50 && root.length > 0,
  }
}

export type ViewDifference = {
  wordsBefore: number
  wordsAfter: number
  headingsAfter: Array<{ level: number; text: string }>
  linksAfter: Array<{ url: string; text: string; internal: boolean }>
  // Internal links only after JavaScript, out of all internal links after.
  internalAfter: number
  internalTotal: number
  schemaAfter: string[]
  // Head tags that JavaScript changed, with the value before and after.
  changed: Array<{
    tag: 'title' | 'description' | 'canonical' | 'robots' | 'h1'
    before: string | null
    after: string | null
  }>
  // Text of the rendered page that is not in the HTML before JavaScript,
  // when it matters (@seo/core's jsOnlyContent). Set by the tester.
  textAfter?: JsOnlyContent | null
}

export function compareViews(
  raw: PageView,
  rendered: PageView,
): ViewDifference {
  const rawHeadings = new Set(raw.headings.map((heading) => heading.text))
  const rawLinks = new Set(raw.links.map((link) => link.url))
  const linksAfter = rendered.links.filter((link) => !rawLinks.has(link.url))
  const changed: ViewDifference['changed'] = []
  for (const tag of [
    'title',
    'description',
    'canonical',
    'robots',
    'h1',
  ] as const) {
    if ((raw[tag] ?? null) !== (rendered[tag] ?? null)) {
      changed.push({ tag, before: raw[tag], after: rendered[tag] })
    }
  }
  return {
    wordsBefore: raw.words,
    wordsAfter: rendered.words,
    headingsAfter: rendered.headings.filter(
      (heading) => !rawHeadings.has(heading.text),
    ),
    linksAfter,
    internalAfter: linksAfter.filter((link) => link.internal).length,
    internalTotal: rendered.links.filter((link) => link.internal).length,
    schemaAfter: rendered.schemaTypes.filter(
      (type) => !raw.schemaTypes.includes(type),
    ),
    changed,
  }
}
