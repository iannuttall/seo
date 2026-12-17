// What one page's server HTML shows about the practices Google's spam
// policies name: hidden links and text, links that look sold, keyword
// stuffing, affiliate-heavy pages and text about spam topics. Every
// measure is a heuristic with a bound, so nothing found means "not found
// in this HTML", never "none".
import { load } from 'cheerio'
import {
  HIDDEN_STYLE,
  type HiddenInstruction,
  hiddenInstructions,
} from './hidden-instructions.js'

// Topics that hacked pages, comment spam and cloaked pages push. A site
// about one of them is not spam for that, so callers compare against the
// site's own home page before they treat a match as a sign of a hack.
export const SPAM_TOPICS =
  /\b(?:viagra|cialis|levitra|kamagra|sildenafil|tadalafil|xanax|tramadol|oxycodone|online casino|casino bonus|slot gacor|slot online|situs slot|togel|judi online|sbobet|payday loans?|porn|xxx|escort service|replica (?:watches|handbags|bags)|cheap jerseys|buy (?:instagram|tiktok) followers)\b/gi

const AFFILIATE =
  /(?:amzn\.to\/|amazon\.[a-z.]+\/[^?]*\?(?:[^#]*&)?tag=|[?&](?:ref|aff|affid|aff_id|affiliate)=|\/(?:go|recommends|out|visit)\/|awin1\.com|shareasale\.com|clickbank\.net|impact\.com|prf\.hn|anrdoezrs\.net|dpbolvw\.net|jdoqocy\.com|tkqlhce\.com|partnerize|clk\.)/i

const LINK_SELLING =
  /\b(?:do-?follow (?:links?|backlinks?) (?:for sale|available|starting)|buy (?:a )?(?:guest posts?|backlinks?)|we sell (?:guest posts|backlinks|links)|link insertions? (?:for|from|starting|at) \$?\d+|sponsored posts? (?:for|from|starting|at) \$\d+|guest posts? (?:for|from|starting|at) \$\d+)/i

const PHONE = /\+?\d[\d\s().-]{8,}\d/g

// Common English words long enough to count, which every page repeats.
const STOP = new Set(
  'that this with from have your will about they their there what which when where were been more than into also just only some them then these those other over such very most must would could should each here does doing done like make made many much need well yours ours'.split(
    ' ',
  ),
)

export type SpamLink = {
  url: string
  host: string
  text: string
  external: boolean
  followed: boolean
  hidden: boolean
}

export type SpamPage = {
  url: string
  title: string | null
  words: number
  // Bounded main text, for comparing pages and versions of one page.
  text: string
  spamTopics: string[]
  hiddenSpamText: string[]
  hiddenLinks: SpamLink[]
  // External links whose whole text is one character, such as "-".
  tinyLinks: SpamLink[]
  // Followed external links about spam topics.
  spamOutlinks: SpamLink[]
  affiliateLinks: number
  externalLinks: number
  linkSelling: string | null
  // The most repeated content word and its share of all words.
  topWord: { word: string; count: number; share: number } | null
  phones: number
  contact: boolean
  about: boolean
  organization: boolean
  hiddenInstructions: HiddenInstruction[]
}

const MAX_LINKS = 600
const MAX_TEXT = 60_000
const MAX_ITEMS = 5

function siteOf(host: string): string {
  return host.toLowerCase().replace(/^www\./, '')
}

// Two hosts belong to one site when one is the other or a subdomain of it.
export function sameSite(a: string, b: string): boolean {
  const x = siteOf(a)
  const y = siteOf(b)
  return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`)
}

export function spamTopicsIn(text: string): string[] {
  const found = new Set<string>()
  for (const match of text.matchAll(SPAM_TOPICS)) {
    found.add(match[0].toLowerCase())
    if (found.size >= 10) break
  }
  return [...found].sort()
}

export function readSpamPage(html: string, pageUrl: string): SpamPage {
  const $ = load(html.slice(0, 2_000_000))
  const base = new URL(pageUrl)
  const instructions = hiddenInstructions($) ?? []

  const hiddenSet = new Set(
    $('body *')
      .toArray()
      .filter((element) => {
        if (
          ['script', 'style', 'template', 'noscript'].includes(element.tagName)
        )
          return false
        const node = $(element)
        return (
          node.attr('hidden') !== undefined ||
          HIDDEN_STYLE.test(node.attr('style') ?? '')
        )
      }),
  )
  const isHidden = (element: Parameters<typeof $>[0]) =>
    hiddenSet.has(element as never) ||
    $(element)
      .parents()
      .toArray()
      .some((parent) => hiddenSet.has(parent))

  const hiddenSpamText: string[] = []
  for (const element of hiddenSet) {
    if (hiddenSpamText.length >= MAX_ITEMS) break
    const text = $(element).text().replace(/\s+/g, ' ').trim()
    if (spamTopicsIn(text).length) hiddenSpamText.push(text.slice(0, 200))
  }

  const links: SpamLink[] = []
  for (const element of $('a[href]').toArray().slice(0, MAX_LINKS)) {
    const node = $(element)
    let url: URL
    try {
      url = new URL(node.attr('href') ?? '', base)
    } catch {
      continue
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
    const rel = (node.attr('rel') ?? '').toLowerCase()
    links.push({
      url: url.toString(),
      host: url.hostname,
      text: node.text().replace(/\s+/g, ' ').trim().slice(0, 200),
      external: !sameSite(url.hostname, base.hostname),
      followed: !/\b(?:nofollow|sponsored|ugc)\b/.test(rel),
      hidden: isHidden(element),
    })
  }
  const external = links.filter((link) => link.external)

  const main = $('main, article').first()
  const body = (main.length ? main : $('body')).clone()
  body
    .find('script, style, noscript, template, nav, header, footer, aside')
    .remove()
  const text = body.text().replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT)
  const all = $('body').clone()
  all.find('script, style, noscript, template').remove()
  const fullText = all.text().replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT)
  const words = text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

  const counts = new Map<string, number>()
  for (const word of words) {
    if (word.length < 4 || STOP.has(word) || /^\d+$/.test(word)) continue
    counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  let topWord: SpamPage['topWord'] = null
  for (const [word, count] of [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )) {
    topWord = { word, count, share: words.length ? count / words.length : 0 }
    break
  }

  const ldJson = $('script[type="application/ld+json" i]')
    .toArray()
    .map((element) => $(element).text())
    .join(' ')
  const title = $('title').first().text().replace(/\s+/g, ' ').trim() || null

  return {
    url: pageUrl,
    title,
    words: words.length,
    text,
    spamTopics: spamTopicsIn(`${title ?? ''} ${fullText}`),
    hiddenSpamText,
    hiddenLinks: external.filter((link) => link.hidden).slice(0, MAX_ITEMS),
    tinyLinks: external
      .filter((link) => !link.hidden && /^[^\p{L}\p{N}\s]$/u.test(link.text))
      .slice(0, MAX_ITEMS),
    spamOutlinks: external
      .filter(
        (link) =>
          link.followed && spamTopicsIn(`${link.text} ${link.url}`).length > 0,
      )
      .slice(0, MAX_ITEMS),
    affiliateLinks: external.filter((link) => AFFILIATE.test(link.url)).length,
    externalLinks: external.length,
    linkSelling: fullText.match(LINK_SELLING)?.[0] ?? null,
    topWord,
    phones: new Set(fullText.match(PHONE) ?? []).size,
    contact:
      links.some(
        (link) =>
          /contact|support|help/i.test(`${link.text} ${link.url}`) &&
          !link.external,
      ) || $('a[href^="mailto:" i], a[href^="tel:" i]').length > 0,
    about: links.some(
      (link) =>
        !link.external &&
        /\babout\b|\bteam\b|who we are/i.test(`${link.text} ${link.url}`),
    ),
    organization:
      /"@type"\s*:\s*"(?:Organization|LocalBusiness|Corporation|Person|NewsMediaOrganization|OnlineStore)"/.test(
        ldJson,
      ),
    hiddenInstructions: instructions,
  }
}

// Five-word shingles of a page's main text, for spotting pages that are the
// same text with one word swapped.
export function shingles(text: string): Set<string> {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).slice(
    0,
    3_000,
  )
  const set = new Set<string>()
  for (let index = 0; index + 5 <= words.length; index += 1)
    set.add(words.slice(index, index + 5).join(' '))
  return set
}

export function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const item of a) if (b.has(item)) shared += 1
  return shared / (a.size + b.size - shared)
}
