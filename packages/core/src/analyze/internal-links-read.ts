import { Parser } from 'htmlparser2'
import {
  hasMetaRobotsDirective,
  hasXRobotsDirective,
} from '../robots-directives.js'
import {
  type CrawledPage,
  crawlUrl,
  excerptOf,
} from './internal-links-graph.js'
import {
  type LinkSentence,
  linkableSentences,
  placementPage,
  termCounts,
} from './internal-links-placement.js'

// What a crawl for internal links in a Worker needs from one HTML response,
// read in one pass with htmlparser2: the same facts the CLI's crawl reads
// with cheerio (internal-links-crawl.ts). The hosted crawl and the free
// tool on seoskill.dev share it. The HTML is kept, up to maxBytes, because
// the shared sentence reader works on it.

export const MAX_HTML_BYTES = 2_000_000

const MAX_LINKS = 1000
const MAX_ANCHOR_CHARS = 200
const MAX_HEADINGS = 100

export type LinkLocation = 'navigation' | 'footer' | 'main-content' | 'other'

export type LinkPage = {
  html: string
  title: string
  metaDescription: string
  canonical: string | null
  lang: string | null
  robots: string[]
  headings: Array<{ level: number; text: string }>
  links: Array<{ href: string; text: string; location: LinkLocation }>
}

const clean = (value: string) => value.replace(/\s+/g, ' ').trim()

export async function readLinkPage(
  response: Response,
  maxBytes = MAX_HTML_BYTES,
): Promise<LinkPage> {
  let html = ''
  let title = ''
  let titleDone = false
  let inTitle = false
  let metaDescription: string | null = null
  let canonical: string | null = null
  let lang: string | null = null
  const robots: string[] = []
  const headings: LinkPage['headings'] = []
  let heading: { level: number; text: string } | null = null
  const links: LinkPage['links'] = []
  let anchor: { href: string; text: string; location: LinkLocation } | null =
    null
  let skip = 0
  // Every open element, marked when it is a nav or header, a footer, or a
  // main, article or role="main", with a count of each kind open, so a
  // link knows what it sits in. htmlparser2 closes every element it opens.
  type Kind = 'nav' | 'footer' | 'main'
  const open: Array<Kind | null> = []
  const inside: Record<Kind, number> = { nav: 0, footer: 0, main: 0 }
  const location = (): LinkLocation =>
    inside.nav
      ? 'navigation'
      : inside.footer
        ? 'footer'
        : inside.main
          ? 'main-content'
          : 'other'

  const parser = new Parser(
    {
      onopentag(name, attributes) {
        const kind: Kind | null =
          name === 'nav' || name === 'header'
            ? 'nav'
            : name === 'footer'
              ? 'footer'
              : name === 'main' ||
                  name === 'article' ||
                  attributes.role?.toLowerCase() === 'main'
                ? 'main'
                : null
        open.push(kind)
        if (kind) inside[kind] += 1
        if (name === 'script' || name === 'style' || name === 'noscript') {
          skip += 1
        } else if (name === 'html' && attributes.lang) lang = attributes.lang
        else if (name === 'title' && !titleDone) inTitle = true
        else if (/^h[1-3]$/.test(name) && headings.length < MAX_HEADINGS) {
          heading = { level: Number(name.slice(1)), text: '' }
        } else if (name === 'meta') {
          const meta = attributes.name?.toLowerCase()
          if (meta === 'description' && metaDescription === null) {
            metaDescription = clean(attributes.content ?? '')
          }
          if (
            (meta === 'robots' || meta === 'googlebot') &&
            attributes.content
          ) {
            robots.push(attributes.content)
          }
        } else if (
          name === 'link' &&
          canonical === null &&
          attributes.rel?.toLowerCase().split(/\s+/).includes('canonical') &&
          attributes.href
        ) {
          canonical = attributes.href
        } else if (name === 'a' && attributes.href !== undefined) {
          anchor = { href: attributes.href, text: '', location: location() }
        }
      },
      ontext(text) {
        if (skip > 0) return
        if (inTitle) title += text
        if (heading) heading.text += text
        if (anchor && anchor.text.length < MAX_ANCHOR_CHARS) anchor.text += text
      },
      onclosetag(name) {
        const kind = open.pop()
        if (kind) inside[kind] -= 1
        if (name === 'script' || name === 'style' || name === 'noscript') {
          skip = Math.max(0, skip - 1)
        } else if (name === 'title' && inTitle) {
          inTitle = false
          titleDone = true
        } else if (heading && name === `h${heading.level}`) {
          const text = clean(heading.text)
          if (text) headings.push({ level: heading.level, text })
          heading = null
        } else if (name === 'a' && anchor) {
          if (links.length < MAX_LINKS) {
            links.push({ ...anchor, text: clean(anchor.text) })
          }
          anchor = null
        }
      },
    },
    { decodeEntities: true },
  )

  if (response.body) {
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let bytes = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      const chunk = decoder.decode(value, { stream: true })
      html += chunk
      parser.write(chunk)
      if (bytes >= maxBytes) {
        await reader.cancel()
        break
      }
    }
  }
  parser.end()
  return {
    html,
    title: clean(title),
    metaDescription: metaDescription ?? '',
    canonical,
    lang,
    robots,
    headings,
    links,
  }
}

// Terms kept per page; the shared index keeps no more than this either.
export const PAGE_TERMS = 300

// One crawled page's record, terms and linkable sentences, and its links
// to pages in the crawl (inScope) with whether each sits in the main
// content. The caller turns the links into URL ids.
export function linkPageFacts(input: {
  url: string
  page: LinkPage
  xRobotsTag: string | null
  inScope: (href: string) => boolean
}): {
  record: Omit<CrawledPage, 'text' | 'contextual' | 'other'>
  terms: Record<string, number>
  sentences: LinkSentence[]
  links: Array<{ href: string; text: string; contextual: boolean }>
} {
  const { url, page } = input
  const text = placementPage({
    url,
    html: page.html,
    title: page.title,
    metaDescription: page.metaDescription,
    headings: page.headings,
  })
  const hasMain = /<(main|article)[\s>]|role=["']main["']/i.test(page.html)
  const links: Array<{ href: string; text: string; contextual: boolean }> = []
  for (const link of page.links) {
    const href = crawlUrl(link.href, url)
    if (!href || !input.inScope(href)) continue
    links.push({
      href,
      text: link.text,
      contextual:
        link.location === 'main-content' ||
        (!hasMain && link.location === 'other'),
    })
  }
  const terms = Object.entries(termCounts(text))
    .sort(
      (left, right) =>
        right[1] - left[1] ||
        (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0),
    )
    .slice(0, PAGE_TERMS)
  return {
    record: {
      url,
      title: text.title,
      h1: text.h1,
      description: text.description,
      headings: text.headings,
      excerpt: excerptOf(text.sentences),
      words: text.sentences.reduce(
        (sum, sentence) => sum + sentence.text.split(/\s+/).length,
        0,
      ),
      lang: page.lang?.toLowerCase().split(/[-_]/)[0] || null,
      noindex:
        hasMetaRobotsDirective(page.robots, 'noindex') ||
        hasXRobotsDirective(input.xRobotsTag ?? undefined, 'noindex'),
    },
    terms: Object.fromEntries(terms),
    sentences: linkableSentences(text.sentences),
    links,
  }
}
