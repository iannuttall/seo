import { Parser } from 'htmlparser2'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import { boundedText } from './page-facts.js'
import type { PageMarkdown } from './types.js'

// A live page's main content as plain Markdown (headings, paragraphs, list
// items and quotes), for the hosted server, where the CLI's Defuddle
// extraction cannot run. Pure JavaScript, so it runs in Workers. It reads
// the page's <main>, else its first <article>, else <body>, and skips
// navigation, headers, footers, asides, forms and hidden elements.

const TIMEOUT_MS = 8000
const MAX_BYTES = 2_000_000

const SKIP_TAGS = new Set([
  'script',
  'style',
  'template',
  'noscript',
  'svg',
  'iframe',
  'nav',
  'header',
  'footer',
  'aside',
  'form',
  'button',
  'select',
  'dialog',
])
const SKIP_ROLES = new Set([
  'navigation',
  'banner',
  'contentinfo',
  'complementary',
  'dialog',
  'search',
])
const BLOCKS = new Set([
  'p',
  'div',
  'section',
  'article',
  'main',
  'li',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'td',
  'th',
  'dt',
  'dd',
  'figcaption',
  'pre',
  'table',
  'tr',
  'ul',
  'ol',
  'dl',
  'br',
  'hr',
])
// Elements with no closing tag, which never hold the skip depth open.
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source'])

export function mainMarkdownFrom(html: string): string {
  const scope = /<main[\s>]/i.test(html)
    ? 'main'
    : /<article[\s>]/i.test(html)
      ? 'article'
      : 'body'
  const blocks: string[] = []
  let line = ''
  let prefix = ''
  // Depth inside the scope element (0 = outside), and inside a skipped one.
  let inScope = 0
  let done = false
  let skip = 0
  const flush = () => {
    const text = line.replace(/\s+/g, ' ').trim()
    if (text) blocks.push(`${prefix}${text}`)
    line = ''
    prefix = ''
  }
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (done) return
        if (!inScope) {
          if (name === scope) inScope = 1
          return
        }
        if (!VOID.has(name)) inScope += 1
        if (skip) {
          if (!VOID.has(name)) skip += 1
          return
        }
        if (
          SKIP_TAGS.has(name) ||
          SKIP_ROLES.has(attrs.role ?? '') ||
          attrs['aria-hidden'] === 'true' ||
          'hidden' in attrs
        ) {
          if (!VOID.has(name)) skip = 1
          return
        }
        if (BLOCKS.has(name)) {
          flush()
          const level = /^h([1-6])$/.exec(name)?.[1]
          if (level) prefix = `${'#'.repeat(Number(level))} `
          else if (name === 'li') prefix = '- '
          else if (name === 'blockquote') prefix = '> '
        }
      },
      ontext(text) {
        if (inScope && !skip && !done) line += text
      },
      onclosetag(name) {
        if (!inScope || done || VOID.has(name)) return
        inScope -= 1
        if (skip) {
          skip -= 1
          return
        }
        if (BLOCKS.has(name)) flush()
        if (inScope === 0) {
          flush()
          done = true
        }
      },
    },
    { decodeEntities: true },
  )
  parser.write(html)
  parser.end()
  flush()
  return blocks.join('\n\n')
}

// Fetches one page, following redirects, and returns its main content as
// Markdown, cut at limit characters on a line break.
export async function readPageMarkdown(
  url: string,
  limit: number,
): Promise<PageMarkdown> {
  const response = await fetch(url, {
    headers: {
      'user-agent': SEO_CRAWLER_USER_AGENT,
      accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) {
    await response.body?.cancel()
    return { error: `The page answered ${response.status}.` }
  }
  const type = response.headers.get('content-type') ?? ''
  if (type && !/html/i.test(type)) {
    await response.body?.cancel()
    return { error: `The page is ${type.split(';')[0]}, not HTML.` }
  }
  const markdown = mainMarkdownFrom(await boundedText(response, MAX_BYTES))
  if (markdown.length <= limit) {
    return { markdown, characters: markdown.length, truncated: false }
  }
  const cut = markdown.slice(0, limit)
  const end = cut.lastIndexOf('\n')
  return {
    markdown: (end > limit / 2 ? cut.slice(0, end) : cut).trimEnd(),
    characters: markdown.length,
    truncated: true,
  }
}
