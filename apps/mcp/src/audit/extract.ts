import {
  type BingAiControl,
  bingAiControl,
  realIsoDate,
} from '@seo/core/commands'
import { hasMetaRobotsDirective } from '@seo/core/hosted'
import { Parser } from 'htmlparser2'

// Reads one HTML response as a stream and keeps only the facts the audit
// needs. The body is never held whole: each chunk goes through the parser
// and is dropped, so memory per page stays small whatever the page size.

export const MAX_HTML_BYTES = 2_000_000
const MAX_ANCHOR_CHARS = 100
const MAX_LINKS = 500
// A JSON-LD block longer than this is not parsed, so it is never counted
// as invalid.
const MAX_JSONLD_CHARS = 200_000

// m: the page's Markdown copy (<link rel="alternate" type="text/markdown">),
// fetched like a link so a broken one is found, but not a link in the page.
export type Link = { u: string; a: string; n?: 1; m?: 1 }

export type PageFacts = {
  title: string | null
  description: string | null
  h1: string | null
  canonical: string | null
  // The robots and googlebot meta tags, a googlebot one with its name.
  robots: string | null
  // A noindex in the robots or googlebot meta tags (not the header).
  google_noindex: boolean
  // A nofollow in the robots meta tag, which this crawler honours.
  nofollow: boolean
  // Bing's AI Grounding opt-out, noarchive or nocache in the robots or
  // bingbot meta tags (not the header).
  bing_ai: BingAiControl | null
  lang: string | null
  // application/ld+json blocks whose JSON does not parse.
  jsonld_invalid: number
  // The day the page says it was published, YYYY-MM-DD: its
  // article:published_time meta tag, else the first datePublished of a
  // top-level JSON-LD item. Null when it states none.
  published: string | null
  words: number
  bytes: number
  truncated: boolean
  internal: Link[]
  external: number
}

const clean = (value: string) => value.trim().replace(/\s+/g, ' ')

// An http(s) URL without its fragment, or null.
export function resolveUrl(href: string, base: string): URL | null {
  const url = URL.parse(href.trim(), base)
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    return null
  }
  url.hash = ''
  return url
}

// The calendar day an ISO date or time starts with, or null.
function dayOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const day = value.trim().slice(0, 10)
  return realIsoDate(day) ? day : null
}

// The first datePublished of a top-level JSON-LD item, or of an item in its
// @graph, so a review or comment inside a page never counts.
function datePublished(value: unknown): string | null {
  const items = Array.isArray(value) ? value : [value]
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const own = dayOf(record.datePublished)
    if (own) return own
    if (Array.isArray(record['@graph'])) {
      for (const node of record['@graph']) {
        const day = dayOf(
          (node as Record<string, unknown> | null)?.datePublished,
        )
        if (day) return day
      }
    }
  }
  return null
}

export async function extractPage(
  response: Response,
  pageUrl: string,
  origin: string,
): Promise<PageFacts> {
  let title = ''
  let h1 = ''
  let inTitle = false
  let inH1 = false
  let titleSeen = false
  let h1Seen = false
  let skip = 0
  let description: string | null = null
  let canonical: string | null = null
  let lang: string | null = null
  let base = pageUrl
  const robots: string[] = []
  const googlebot: string[] = []
  const bingbot: string[] = []
  let words = 0
  let jsonLd: string | null = null
  let jsonLdInvalid = 0
  let metaPublished: string | null = null
  let ldPublished: string | null = null
  let anchor: { href: string; text: string; nofollow: boolean } | null = null
  const internal = new Map<string, Link>()
  let external = 0

  const parser = new Parser(
    {
      onopentag(name, attributes) {
        if (name === 'script' || name === 'style' || name === 'noscript') {
          skip += 1
          if (
            name === 'script' &&
            /^\s*application\/ld\+json\b/i.test(attributes.type ?? '')
          ) {
            jsonLd = ''
          }
        } else if (name === 'html' && attributes.lang) {
          lang = attributes.lang
        } else if (name === 'base' && attributes.href) {
          base = URL.parse(attributes.href, pageUrl)?.href ?? base
        } else if (name === 'title' && !titleSeen) {
          inTitle = true
        } else if (name === 'h1' && !h1Seen) {
          inH1 = true
        } else if (name === 'meta') {
          const metaName = attributes.name?.toLowerCase()
          if (
            metaPublished === null &&
            (attributes.property ?? metaName) === 'article:published_time'
          ) {
            metaPublished = dayOf(attributes.content)
          }
          if (metaName === 'description' && description === null) {
            description = clean(attributes.content ?? '')
          }
          if (metaName === 'robots' && attributes.content) {
            robots.push(attributes.content)
          }
          if (metaName === 'googlebot' && attributes.content) {
            googlebot.push(attributes.content)
          }
          if (metaName === 'bingbot' && attributes.content) {
            bingbot.push(attributes.content)
          }
        } else if (
          name === 'link' &&
          attributes.rel?.toLowerCase().split(/\s+/).includes('alternate') &&
          /^text\/(x-)?markdown\b/i.test(attributes.type ?? '') &&
          attributes.href
        ) {
          const to = resolveUrl(attributes.href, base)
          if (to?.origin === origin && internal.size < MAX_LINKS) {
            internal.set(to.href, { u: to.href, a: '', m: 1 })
          }
        } else if (
          name === 'link' &&
          canonical === null &&
          attributes.rel?.toLowerCase().split(/\s+/).includes('canonical') &&
          attributes.href
        ) {
          canonical = resolveUrl(attributes.href, base)?.href ?? null
        } else if (name === 'a' && attributes.href) {
          anchor = {
            href: attributes.href,
            text: '',
            nofollow: /\bnofollow\b/i.test(attributes.rel ?? ''),
          }
        }
      },
      ontext(text) {
        if (jsonLd !== null && jsonLd.length <= MAX_JSONLD_CHARS) {
          jsonLd += text
        }
        if (skip > 0) return
        if (inTitle) title += text
        if (inH1) h1 += text
        if (anchor && anchor.text.length < MAX_ANCHOR_CHARS) anchor.text += text
        for (const word of text.split(/\s+/)) if (word) words += 1
      },
      onclosetag(name) {
        if (name === 'script' || name === 'style' || name === 'noscript') {
          skip = Math.max(0, skip - 1)
          if (name === 'script' && jsonLd !== null) {
            if (jsonLd.length <= MAX_JSONLD_CHARS && jsonLd.trim()) {
              try {
                ldPublished ??= datePublished(JSON.parse(jsonLd))
              } catch {
                jsonLdInvalid += 1
              }
            }
            jsonLd = null
          }
        } else if (name === 'title' && inTitle) {
          inTitle = false
          titleSeen = true
        } else if (name === 'h1' && inH1) {
          inH1 = false
          h1Seen = true
        } else if (name === 'a' && anchor) {
          const to = resolveUrl(anchor.href, base)
          if (to?.origin === origin) {
            const key = to.href
            if (!internal.has(key) && internal.size < MAX_LINKS) {
              const link: Link = {
                u: key,
                a: clean(anchor.text).slice(0, MAX_ANCHOR_CHARS),
              }
              if (anchor.nofollow) link.n = 1
              internal.set(key, link)
            }
          } else if (to) {
            external += 1
          }
          anchor = null
        }
      },
    },
    { decodeEntities: true },
  )

  let bytes = 0
  let truncated = false
  if (response.body) {
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      parser.write(decoder.decode(value, { stream: true }))
      if (bytes >= MAX_HTML_BYTES) {
        truncated = true
        await reader.cancel()
        break
      }
    }
    parser.write(decoder.decode())
  }
  parser.end()

  return {
    title: titleSeen || title ? clean(title) : null,
    description,
    h1: h1Seen || h1 ? clean(h1) : null,
    canonical,
    robots:
      robots.length || googlebot.length
        ? [...robots, ...googlebot.map((value) => `googlebot: ${value}`)]
            .join(', ')
            .toLowerCase()
        : null,
    google_noindex: hasMetaRobotsDirective(
      [...robots, ...googlebot],
      'noindex',
    ),
    nofollow: hasMetaRobotsDirective(robots, 'nofollow'),
    bing_ai: bingAiControl([...robots, ...bingbot]),
    lang,
    jsonld_invalid: truncated ? 0 : jsonLdInvalid,
    published: metaPublished ?? ldPublished,
    words,
    bytes,
    truncated,
    internal: [...internal.values()],
    external,
  }
}
