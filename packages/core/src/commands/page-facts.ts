import { Parser } from 'htmlparser2'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import {
  bingAiControl,
  effectiveSnippetControl,
  hasMetaRobotsDirective,
  hasXRobotsDirective,
} from '../robots-directives.js'
import { traceRedirects } from './redirect-chain.js'
import type { FavoritesFacts, ImageFacts, PageFacts } from './types.js'

// Live facts for report URLs: status, redirect target, title, meta
// description, first H1, canonical and robots. One request per URL, no
// redirects followed, at most MAX_BYTES of HTML read, nothing stored. Pure
// JavaScript, so the CLI and the hosted MCP check pages the same way.

const MAX_PAGES = 20
const TIMEOUT_MS = 6000
const MAX_BYTES = 1_000_000

// Null stays null (no tag); an empty tag stays ''.
const clean = (value: string | null) =>
  value === null ? null : value.trim().replace(/\s+/g, ' ')

// A robots meta tag for one crawler, such as googlebot, googlebot-news or
// bingbot. Only robots and googlebot apply to Google Search.
const BOT_META = /^([a-z][a-z0-9_-]*bot(-[a-z]+)?|slurp|yandex|baiduspider)$/

// Reads at most maxBytes of the body as text.
export async function boundedText(
  response: Response,
  maxBytes = MAX_BYTES,
): Promise<string> {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let total = 0
  while (total < maxBytes) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    total += value.byteLength
    text += decoder.decode(value, { stream: true })
  }
  await reader.cancel()
  return text
}

const INERT_TAGS = new Set(['script', 'style', 'template'])

// Google's Favorites button and links. The old Preferred Sources link went
// to /preferences/source.
const FAVORITES_SCRIPT = /news\.google\.com\/swg\/js\/v1\/publisher\.m?js/i
const FAVORITES_LINK = /google\.[a-z.]+\/preferences\/favorites/i
const OLD_SOURCE_LINK = /google\.[a-z.]+\/preferences\/source\b/i
const OLD_WORDING = /\bpreferred sources?\b/i

export function headFacts(
  html: string,
  url: string,
): Pick<
  PageFacts,
  | 'title'
  | 'description'
  | 'h1'
  | 'canonical'
  | 'robots'
  | 'google_noindex'
  | 'google_nosnippet'
  | 'google_snippet_limit'
  | 'bing_ai'
> & { images: ImageFacts; favorites?: FavoritesFacts } {
  const favorites: FavoritesFacts = {
    button: false,
    link: false,
    old_wording: false,
  }
  const images: ImageFacts = {
    img: 0,
    no_alt: 0,
    empty_alt: 0,
    generic_names: 0,
    generic_examples: [],
    css_backgrounds: 0,
    og_image: null,
    capped: false,
  }
  let title: string | null = null
  let h1: string | null = null
  let inTitle = false
  let inH1 = false
  let titleDone = false
  let h1Done = false
  // Script, style and template text is code, not heading text.
  let inert = 0
  let description: string | null = null
  let canonical: string | null = null
  const robots: string[] = []
  const google: string[] = []
  const bing: string[] = []
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        countImage(images, name, attributes, url)
        if (
          'google-add-preferred-source-btn' in attributes ||
          (name === 'script' && FAVORITES_SCRIPT.test(attributes.src ?? ''))
        ) {
          favorites.button = true
        }
        if (name === 'a' && attributes.href) {
          if (FAVORITES_LINK.test(attributes.href)) favorites.link = true
          if (OLD_SOURCE_LINK.test(attributes.href))
            favorites.old_wording = true
        }
        if (INERT_TAGS.has(name)) inert++
        if (name === 'title' && !titleDone) {
          inTitle = true
          title ??= ''
        }
        if (name === 'h1' && !h1Done) {
          inH1 = true
          h1 ??= ''
        }
        if (name === 'meta') {
          const metaName = attributes.name?.trim().toLowerCase() ?? ''
          const content = attributes.content?.trim()
          if (metaName === 'description' && description === null) {
            description = attributes.content ?? ''
          }
          if (content && (metaName === 'robots' || BOT_META.test(metaName))) {
            // A crawler's own tag is shown with its name.
            robots.push(
              metaName === 'robots' ? content : `${metaName}: ${content}`,
            )
            if (metaName === 'robots' || metaName === 'googlebot') {
              google.push(content)
            }
            if (metaName === 'robots' || metaName === 'bingbot') {
              bing.push(content)
            }
          }
        }
        if (
          name === 'link' &&
          canonical === null &&
          attributes.rel?.toLowerCase().split(/\s+/).includes('canonical') &&
          attributes.href
        ) {
          try {
            canonical = new URL(attributes.href, url).toString()
          } catch {
            canonical = attributes.href
          }
        }
      },
      ontext(text) {
        if (!inert && OLD_WORDING.test(text)) favorites.old_wording = true
        if (inTitle) title = (title ?? '') + text
        if (inH1 && !inert) h1 = (h1 ?? '') + text
      },
      onclosetag(name) {
        if (INERT_TAGS.has(name) && inert) inert--
        if (name === 'title' && inTitle) {
          inTitle = false
          titleDone = true
        }
        if (name === 'h1' && inH1) {
          inH1 = false
          h1Done = true
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true },
  )
  parser.write(html)
  parser.end()
  const snippet = effectiveSnippetControl({ metaRobots: google })
  const bingAi = bingAiControl(bing)
  return {
    title: clean(title),
    description: clean(description),
    h1: clean(h1),
    canonical,
    robots: robots.length ? robots.join(', ') : null,
    google_noindex: hasMetaRobotsDirective(google, 'noindex'),
    ...(snippet.status === 'blocked'
      ? { google_nosnippet: true as const }
      : {}),
    ...(snippet.status === 'limited' && snippet.maxCharacters
      ? { google_snippet_limit: snippet.maxCharacters }
      : {}),
    ...(bingAi ? { bing_ai: bingAi } : {}),
    images,
    ...(favorites.button || favorites.link || favorites.old_wording
      ? { favorites }
      : {}),
  }
}

// Camera, screenshot and placeholder names, bare numbers and long hashes:
// names that say nothing about the image. A heuristic.
const GENERIC_NAME =
  /^((img|image|dsc|dscn|dcim|pxl|pic|photo|screenshot|screen[-_ ]shot|untitled|unnamed|file|scan)[-_ ]?\d*([-_ ]\d+)*|\d+|[0-9a-f]{16,}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i

// The file name an image URL ends in, without its extension.
function fileName(src: string, base: string): string | null {
  try {
    const path = new URL(src, base).pathname
    const last = decodeURIComponent(path.split('/').pop() ?? '')
    return last.replace(/\.[a-z0-9]{2,5}$/i, '') || null
  } catch {
    return null
  }
}

function countImage(
  images: ImageFacts,
  name: string,
  attributes: Record<string, string>,
  url: string,
): void {
  if (/background(-image)?\s*:[^;]*url\(/i.test(attributes.style ?? '')) {
    images.css_backgrounds++
  }
  if (name === 'meta' && attributes.property === 'og:image') {
    images.og_image ??= attributes.content?.trim() || null
  }
  if (name !== 'img') return
  images.img++
  if (attributes.alt === undefined) images.no_alt++
  else if (!attributes.alt.trim()) images.empty_alt++
  // Lazy loaders keep the real file in data-src or srcset.
  const src = [attributes['data-src'], attributes.src, attributes.srcset]
    .map((value) => value?.trim().split(/[\s,]+/)[0])
    .find((value) => value && !value.startsWith('data:'))
  const file = src ? fileName(src, url) : null
  if (file && GENERIC_NAME.test(file)) {
    images.generic_names++
    if (images.generic_examples.length < 3) {
      images.generic_examples.push(
        file.length > 24 ? `${file.slice(0, 20)}…` : file,
      )
    }
  }
}

// Facts for one URL. With a response, reads that one instead of fetching.
async function facts(
  url: string,
  given?: Response,
  withImages = false,
): Promise<PageFacts> {
  const out: PageFacts = {
    url,
    status: null,
    redirects_to: null,
    title: null,
    description: null,
    h1: null,
    canonical: null,
    robots: null,
    google_noindex: null,
  }
  try {
    const response =
      given ??
      (await fetch(url, {
        redirect: 'manual',
        headers: { 'user-agent': SEO_CRAWLER_USER_AGENT, accept: 'text/html' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }))
    out.status = response.status
    const location = response.headers.get('location')
    if (location) out.redirects_to = new URL(location, url).toString()
    const headerRobots = response.headers.get('x-robots-tag')
    // Scoped by crawler: "bingbot: noindex" is not a noindex for Google.
    const headerNoindex = hasXRobotsDirective(
      headerRobots ?? undefined,
      'noindex',
    )
    const headerSnippet = effectiveSnippetControl({
      xRobotsTag: headerRobots ?? undefined,
    })
    if (headerSnippet.status === 'blocked') out.google_nosnippet = true
    if (headerSnippet.status === 'limited' && headerSnippet.maxCharacters) {
      out.google_snippet_limit = headerSnippet.maxCharacters
    }
    const headerBing = bingAiControl([], headerRobots ?? undefined)
    if (headerBing) out.bing_ai = headerBing
    const auth = response.headers.get('www-authenticate')
    if (auth) out.www_authenticate = auth.slice(0, 200)
    if (
      response.status !== 200 ||
      !response.headers.get('content-type')?.includes('html')
    ) {
      out.robots = headerRobots
      out.google_noindex = headerNoindex
      await response.body?.cancel()
      return out
    }
    const html = await boundedText(response)
    const { images, ...head } = headFacts(html, url)
    Object.assign(out, head)
    if (withImages) {
      images.capped = new TextEncoder().encode(html).byteLength >= MAX_BYTES
      out.images = images
    }
    out.robots = [headerRobots, head.robots].filter(Boolean).join(', ') || null
    out.google_noindex = headerNoindex || head.google_noindex
    // Header and tag together: the tighter snippet limit, and Bing's
    // controls read as one set of tags, as Bing reads both.
    if (out.google_nosnippet) delete out.google_snippet_limit
    else if (headerSnippet.maxCharacters && head.google_snippet_limit) {
      out.google_snippet_limit = Math.min(
        headerSnippet.maxCharacters,
        head.google_snippet_limit,
      )
    }
    const bingAi = bingAiControl(
      [headerBing, head.bing_ai].flatMap((tag) => (tag ? [tag] : [])),
    )
    if (bingAi) out.bing_ai = bingAi
  } catch (error) {
    out.error = error instanceof Error ? error.message : 'fetch failed'
  }
  return out
}

export function checkPages(
  urls: string[],
  options: { images?: boolean } = {},
): Promise<PageFacts[]> {
  return Promise.all(
    urls
      .slice(0, MAX_PAGES)
      .map((url) => facts(url, undefined, options.images)),
  )
}

export type RedirectKind = 'permanent' | 'temporary'

export type LiveCheck = {
  // The URL's own response.
  first: PageFacts
  // Each redirect followed, in order, with its status.
  hops: { from: string; status: number; to: string; kind: RedirectKind }[]
  // The last response: the URL itself when it does not redirect. Null when
  // the redirects loop or go past MAX_REDIRECT_HOPS.
  last: PageFacts | null
}

export const redirectKind = (status: number | null): RedirectKind | null =>
  status === 301 || status === 308
    ? 'permanent'
    : status === 302 || status === 303 || status === 307
      ? 'temporary'
      : null

// One URL fetched live from this machine or server, following up to
// MAX_REDIRECT_HOPS redirects one request at a time. These are the redirects
// the server sends; a browser's HSTS upgrade (shown as "307 Internal
// Redirect") never reaches a server-side fetch.
export async function liveCheck(url: string): Promise<LiveCheck> {
  const pages: PageFacts[] = []
  const trace = await traceRedirects(url, {
    timeoutMs: TIMEOUT_MS,
    onResponse: async (response, at) => {
      pages.push(await facts(at, response))
    },
  })
  const hops = trace.steps.flatMap((step) => {
    const kind = redirectKind(step.status)
    return step.location && kind
      ? [{ from: step.url, status: step.status, to: step.location, kind }]
      : []
  })
  if (trace.outcome === 'loop' || trace.outcome === 'too_many') {
    return { first: pages[0] as PageFacts, hops, last: null }
  }
  let last = pages.at(-1)
  if (trace.error) {
    last =
      trace.final_status !== null && last
        ? { ...last, error: trace.error }
        : {
            url: trace.final_url,
            status: null,
            redirects_to: null,
            title: null,
            description: null,
            h1: null,
            canonical: null,
            robots: null,
            google_noindex: null,
            error: trace.error,
          }
  }
  const lastPage = last as PageFacts
  // A failure on the URL's own request is the first response's failure.
  const first = pages.length > 1 || !trace.error ? pages[0] : lastPage
  return { first: first as PageFacts, hops, last: lastPage }
}

export type RedirectLoop = {
  url: string
  status: number | null
  redirects_to: string
  // How the target points back: its canonical, or a redirect of its own.
  back: 'canonical' | 'redirect'
  target_status: number | null
  canonical: string | null
}

const withoutHash = (value: string) => {
  try {
    const url = new URL(value)
    url.hash = ''
    return url.href
  } catch {
    return value
  }
}

const same = (value: string | null, url: string) =>
  value !== null && withoutHash(value) === withoutHash(url)

// The same fault in one URL's followed redirects: a hop that leads back to
// the URL, or a final page whose canonical names it. No extra request.
export function liveCheckLoop(live: LiveCheck): RedirectLoop | null {
  const first = live.hops[0]
  if (!first) return null
  const loop = { url: first.from, status: first.status, redirects_to: first.to }
  if (!live.last && live.hops.some((hop) => same(hop.to, first.from))) {
    return {
      ...loop,
      back: 'redirect',
      target_status: live.hops[1]?.status ?? null,
      canonical: null,
    }
  }
  if (live.last?.status === 200 && same(live.last.canonical, first.from)) {
    return {
      ...loop,
      redirects_to: live.last.url,
      back: 'canonical',
      target_status: 200,
      canonical: live.last.canonical,
    }
  }
  return null
}

// Checked URLs that redirect on the same host to a page that points back,
// such as /page to /page/ with a canonical, or a redirect, back to /page.
// One more request per redirect target, at most MAX_PAGES.
export async function redirectLoops(
  checked: PageFacts[],
  check: (urls: string[]) => Promise<PageFacts[]>,
): Promise<RedirectLoop[]> {
  const redirecting = checked.filter(
    (page) =>
      page.redirects_to !== null &&
      new URL(page.redirects_to).host === new URL(page.url).host,
  )
  if (!redirecting.length) return []
  const targets = [
    ...new Set(redirecting.map((page) => withoutHash(page.redirects_to ?? ''))),
  ]
  const landed = new Map(
    (await check(targets)).map((page) => [page.url, page] as const),
  )
  return redirecting.flatMap((page) => {
    const target = landed.get(withoutHash(page.redirects_to ?? ''))
    if (!target) return []
    const back =
      target.status === 200 && same(target.canonical, page.url)
        ? 'canonical'
        : same(target.redirects_to, page.url)
          ? 'redirect'
          : null
    if (!back) return []
    const loop: RedirectLoop = {
      url: page.url,
      status: page.status,
      redirects_to: target.url,
      back,
      target_status: target.status,
      canonical: target.canonical,
    }
    return [loop]
  })
}

export function redirectLoopText(
  loops: RedirectLoop[],
  origin: string | null,
): string {
  if (!loops.length) return ''
  const short = (value: string) =>
    origin && value.startsWith(origin)
      ? value.slice(origin.length) || '/'
      : value
  const shown = loops
    .slice(0, 5)
    .map(
      (loop) =>
        `${short(loop.url)} (${loop.status} to ${short(loop.redirects_to)}, ${loop.back === 'canonical' ? `whose canonical is ${short(loop.canonical ?? '')}` : `which redirects back with a ${loop.target_status}`})`,
    )
    .join('; ')
  return `Fix first: ${loops.length === 1 ? 'a URL checked live redirects' : `${loops.length} URLs checked live redirect`} to a page that points back, with a canonical or a redirect of its own, so search engines are sent both ways and may keep neither: ${shown}${loops.length > 5 ? '; more in redirectLoops' : ''}. When many pages do this it is a site-wide rule, such as a trailing slash redirect. Pick one URL per page and make the redirect, canonical, internal links and sitemap all name it.`
}

// Titles and meta descriptions shorter than these are flagged as too short.
// Heuristics: Bing's guidelines warn about overly short ones but publish no
// number.
export const SHORT_TITLE_CHARACTERS = 25
export const SHORT_DESCRIPTION_CHARACTERS = 50

// A 302 or 307 to another URL on the same host. A move within one site, such
// as adding a trailing slash, is almost always permanent, so it should use
// 301 or 308.
export function isSameHostTemporaryRedirect(
  status: number | null,
  from: string,
  to: string | null | undefined,
): boolean {
  if ((status !== 302 && status !== 307) || !to) return false
  try {
    return new URL(to, from).host === new URL(from).host
  } catch {
    return false
  }
}

// A note, not a defect: same-site 302 and 307 redirects are temporary, and a
// permanent move (such as adding a trailing slash) usually uses 301 or 308.
export function temporaryRedirectNote(
  pages: Pick<PageFacts, 'url' | 'status' | 'redirects_to'>[],
): string | null {
  const temporary = pages.filter((page) =>
    isSameHostTemporaryRedirect(page.status, page.url, page.redirects_to),
  )
  if (!temporary.length) return null
  return `Note: 302 and 307 are temporary redirects; a permanent move usually uses 301 or 308. Temporary redirects here: ${temporary
    .map((page) => `${page.url} (${page.status} to ${page.redirects_to})`)
    .join('; ')}.`
}
