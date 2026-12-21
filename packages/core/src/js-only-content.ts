import { type Handler, Parser } from 'htmlparser2'

// The text a page shows only after JavaScript runs: blocks of the rendered
// page whose text is nowhere in the HTML the server sent. Crawlers that read
// that HTML without running scripts never see them. Worker-safe: no Node
// built-ins.

// Tags whose text is never shown as page text.
const HIDDEN = new Set(['script', 'style', 'noscript', 'template', 'svg'])
// Tags that start or end a block of text. Inline tags such as a, span and
// strong do not, so a sentence with a link stays one block.
const BLOCK = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'body',
  'br',
  'button',
  'caption',
  'dd',
  'details',
  'dialog',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'option',
  'p',
  'pre',
  'section',
  'select',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
])
const HEADING = /^h[1-6]$/
// Site furniture rather than page content: menus, headers, footers, side
// panels and pop-ups such as cookie banners and chat widgets. Their text
// counts as present in the HTML, but blocks inside them are never reported.
const CHROME = new Set(['header', 'nav', 'footer', 'aside', 'dialog'])
const CHROME_ROLES = new Set([
  'banner',
  'navigation',
  'contentinfo',
  'complementary',
  'dialog',
  'alertdialog',
])

// Bounds on the work per page, set before parsing.
const MAX_BLOCKS = 3_000
const MAX_BLOCK_CHARS = 2_000
const MAX_SECTIONS = 10
const QUOTE_WORDS = 20
// Below both of these the difference is noise, not content: a few words a
// script fills in, such as a date or a signed-in name. A heuristic.
export const JS_ONLY_MIN_WORDS = 50
export const JS_ONLY_MIN_SHARE = 0.1

export type TextBlock = {
  text: string
  // The nearest heading before the block, or the block itself for a heading.
  heading: string | null
  // Inside a header, nav, footer, aside or dialog.
  chrome: boolean
  isHeading: boolean
}

export type PageText = {
  blocks: TextBlock[]
  // Words outside site furniture.
  words: number
  truncated: boolean
}

export type JsOnlySection = {
  heading: string | null
  words: number
  // The section's first words as the rendered page shows them.
  quote: string
}

export type JsOnlyContent = {
  wordsBefore: number
  wordsAfter: number
  missingWords: number
  sections: JsOnlySection[]
  // More sections than the ones listed.
  more: number
}

const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'’_.$%-]*/gu
const countWords = (text: string) => text.match(WORD)?.length ?? 0
const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
const key = (text: string) => clean(text).toLowerCase()

// Collects a page's text blocks from htmlparser2 events, so a caller that
// already streams a page through its own parser can pass the events on.
export class PageTextCollector implements Partial<Handler> {
  private blocks: TextBlock[] = []
  private buffer = ''
  private hidden = 0
  private chrome: string[] = []
  private open: Array<{ name: string; chrome: boolean }> = []
  private heading: string | null = null
  private inHeading = 0
  private truncated = false

  onopentag(name: string, attributes: Record<string, string>): void {
    if (HIDDEN.has(name)) {
      this.hidden += 1
      return
    }
    const role = attributes.role?.toLowerCase()
    const isChrome =
      CHROME.has(name) ||
      (role !== undefined && CHROME_ROLES.has(role)) ||
      attributes['aria-modal'] === 'true'
    if (BLOCK.has(name)) this.flush()
    if (HEADING.test(name)) this.inHeading += 1
    if (isChrome) this.chrome.push(name)
    this.open.push({ name, chrome: isChrome })
  }

  ontext(text: string): void {
    if (this.hidden > 0 || this.buffer.length >= MAX_BLOCK_CHARS) return
    this.buffer += text
  }

  onclosetag(name: string): void {
    if (HIDDEN.has(name)) {
      this.hidden = Math.max(0, this.hidden - 1)
      return
    }
    if (BLOCK.has(name)) this.flush()
    if (HEADING.test(name)) this.inHeading = Math.max(0, this.inHeading - 1)
    // Close back to the matching open tag, so a missing end tag can't leave
    // a header or nav open for the rest of the page.
    const at = this.open.map((tag) => tag.name).lastIndexOf(name)
    if (at === -1) return
    for (const tag of this.open.splice(at)) if (tag.chrome) this.chrome.pop()
  }

  onend(): void {
    this.flush()
  }

  result(): PageText {
    this.flush()
    let words = 0
    for (const block of this.blocks)
      if (!block.chrome) words += countWords(block.text)
    return { blocks: this.blocks, words, truncated: this.truncated }
  }

  private flush(): void {
    const text = clean(this.buffer).slice(0, MAX_BLOCK_CHARS)
    this.buffer = ''
    if (!text) return
    if (this.blocks.length >= MAX_BLOCKS) {
      this.truncated = true
      return
    }
    const isHeading = this.inHeading > 0
    if (isHeading) this.heading = text
    this.blocks.push({
      text,
      heading: this.heading,
      chrome: this.chrome.length > 0,
      isHeading,
    })
  }
}

/** Reads one HTML document's text blocks. */
export function pageText(html: string): PageText {
  const collector = new PageTextCollector()
  const parser = new Parser(collector, { decodeEntities: true })
  parser.write(html)
  parser.end()
  return collector.result()
}

/**
 * The text of the rendered page that is not in the raw HTML, grouped by the
 * heading above it. Null when what is missing is too little to matter: under
 * JS_ONLY_MIN_WORDS words or JS_ONLY_MIN_SHARE of the rendered page's words.
 */
export function jsOnlyContent(
  raw: PageText,
  rendered: PageText,
): JsOnlyContent | null {
  // All raw text, furniture included, so text the rendered page only moved
  // into a menu or footer still counts as there.
  const before = ` ${raw.blocks.map((block) => key(block.text)).join(' ')} `
  const seen = new Set<string>()
  // current: the heading of the section's latest block.
  const sections: Array<
    JsOnlySection & { text: string[]; current: string | null }
  > = []
  let missingWords = 0
  let last: (typeof sections)[number] | undefined
  let lastIndex = -2
  rendered.blocks.forEach((block, index) => {
    if (block.chrome) return
    const text = key(block.text)
    if (seen.has(text)) return
    seen.add(text)
    if (before.includes(text)) return
    const words = countWords(block.text)
    if (!words) return
    missingWords += words
    // A new section starts after text the raw HTML had, or at a new heading
    // once the section has text of its own, so a heading straight above a
    // subheading stays with it.
    if (
      !last ||
      lastIndex !== index - 1 ||
      (last.current !== block.heading && last.text.length > 0)
    ) {
      last = {
        heading: block.heading,
        current: block.heading,
        words: 0,
        quote: '',
        text: [],
      }
      sections.push(last)
    }
    last.words += words
    last.current = block.heading
    if (!block.isHeading) last.text.push(block.text)
    lastIndex = index
  })
  if (
    missingWords < JS_ONLY_MIN_WORDS ||
    missingWords < JS_ONLY_MIN_SHARE * rendered.words
  ) {
    return null
  }
  const listed = [...sections]
    .sort((a, b) => b.words - a.words)
    .slice(0, MAX_SECTIONS)
  return {
    wordsBefore: raw.words,
    wordsAfter: rendered.words,
    missingWords,
    // In page order, the largest MAX_SECTIONS.
    sections: sections
      .filter((section) => listed.includes(section))
      .map(({ heading, words, text }) => ({
        heading,
        words,
        quote: quoteOf(text.join(' ') || heading || ''),
      })),
    more: Math.max(0, sections.length - MAX_SECTIONS),
  }
}

function quoteOf(text: string): string {
  const words = clean(text).split(' ')
  return words.length > QUOTE_WORDS
    ? `${words.slice(0, QUOTE_WORDS).join(' ')}…`
    : words.join(' ')
}
