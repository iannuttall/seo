// The free half of the spam score checker: reads a site the way Google's
// spam policies describe abuse, with no paid data. The Worker fetches the
// home page as a browser, as Googlebot, as a phone and as a visitor from
// Google search, reads robots.txt and up to five pages from the sitemap,
// asks Google's Web Risk list about the home page and looks the domain up
// in RDAP. Each check carries the points it adds to the score, so the page
// can show exactly why a site scored what it did. The paid link checks
// live in spam-links.ts.

import { readJson } from '@seo/core/hosted'
import {
  readSpamPage,
  type SpamPage,
  sameSite,
  shingles,
  similarity,
  spamTopicsIn,
} from '@seo/core/spam-page'
import robotsParser from 'robots-parser'
import { spread } from './agent-readiness.ts'
import { lookUpDomainAge } from './domain-age.ts'
import { jsonResponse } from './http.ts'
import { type PageTrace, parsePublicUrl, tracePage } from './page-signals.ts'
import { readRequest, ToolInputError } from './serp-preview.ts'
import {
  importSitemap,
  isBrowserRequestFromSameSite,
  parseSitemapUrl,
  type SitemapFetcher,
} from './sitemap.ts'

export type SpamLevel = 'fail' | 'warn' | 'pass' | 'info' | 'unknown'

export type SpamCheck = {
  // The glossary entry that explains the check.
  id: string
  level: SpamLevel
  title: string
  detail: string
  // What the check adds to the 0 to 100 score.
  points: number
  page?: string
}

export type SpamSiteResult = {
  schema: 1
  site: string
  // Whether the home page loaded. Without it the result can't say low risk.
  loaded: boolean
  pages: number
  checks: SpamCheck[]
  checkedAt: string
}

export const SPAM_SITE_LIMITS = Object.freeze({
  samplePages: 5,
  pageBytes: 2_000_000,
  fetchMilliseconds: 10_000,
  cacheSeconds: 86_400,
  // A domain this new with this many sitemap URLs is mass-made more often
  // than not.
  newDomainDays: 180,
  bigSitemap: 1_000,
})

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const GOOGLEBOT_UA =
  'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'

// Top-level domains Moz found more often on spam sites, plus the free and
// cheap ones abuse trackers list most. A trait, never evidence.
const SPAMMY_TLDS = new Set([
  'biz',
  'bid',
  'click',
  'cf',
  'cfd',
  'cyou',
  'date',
  'download',
  'ga',
  'gq',
  'loan',
  'ml',
  'racing',
  'sbs',
  'stream',
  'tk',
  'top',
  'win',
  'xyz',
])

type Read = { trace: PageTrace; page: SpamPage | null }

async function read(
  fetcher: SitemapFetcher,
  url: string,
  userAgent: string,
  referer?: string,
): Promise<Read> {
  const send: SitemapFetcher = referer
    ? (input, init) => {
        const headers = new Headers(init?.headers)
        headers.set('referer', referer)
        return fetcher(input, { ...init, headers })
      }
    : fetcher
  const trace = await tracePage(new URL(url), send, {
    userAgent,
    readBody: true,
    maxBytes: SPAM_SITE_LIMITS.pageBytes,
    timeoutMilliseconds: SPAM_SITE_LIMITS.fetchMilliseconds,
  })
  return {
    trace,
    page: trace.html ? readSpamPage(trace.html, trace.finalUrl) : null,
  }
}

function words(text: string | null): Set<string> {
  return new Set(text?.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 1
  let shared = 0
  for (const word of a) if (b.has(word)) shared += 1
  return shared / Math.min(a.size, b.size)
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

export function cloakingCheck(pairs: Array<[Read, Read]>): SpamCheck {
  const id = 'cloaking'
  const title = 'Google sees the same page as visitors'
  let compared = 0
  let refused: number | null = null
  for (const [browser, bot] of pairs) {
    if (!browser.page) continue
    if (!bot.page) {
      refused = bot.trace.finalStatus
      continue
    }
    compared += 1
    const added = bot.page.spamTopics.filter(
      (topic) => !browser.page?.spamTopics.includes(topic),
    )
    if (added.length)
      return {
        id,
        level: 'fail',
        title: 'Googlebot gets spam a visitor doesn’t',
        detail: `Asked for as Googlebot, ${browser.page.url} mentions ${added.join(', ')}, which the page a browser gets doesn’t. Hacked sites do this to hide spam from their owners.`,
        points: 35,
        page: browser.page.url,
      }
    if (
      browser.page.title &&
      bot.page.title &&
      overlap(words(browser.page.title), words(bot.page.title)) < 0.2
    )
      return {
        id,
        level: 'warn',
        title: 'Googlebot gets a different title',
        detail: `A browser gets “${browser.page.title}” and Googlebot gets “${bot.page.title}”. Open both versions and check they are the same page.`,
        points: 10,
        page: browser.page.url,
      }
  }
  if (!compared)
    return {
      id,
      level: 'unknown',
      title: 'Couldn’t compare the page Googlebot gets',
      detail:
        refused !== null
          ? `Your server turned away our Googlebot test with status ${refused}. Many firewalls block anyone who claims to be Googlebot from outside Google, which is fine, but it means we couldn’t compare.`
          : 'The page didn’t load as Googlebot, so we couldn’t compare.',
      points: 0,
    }
  return {
    id,
    level: 'pass',
    title,
    detail: `We asked for ${compared === 1 ? 'your home page' : `${compared} pages`} as a browser and as Googlebot and got the same title, with no spam topics only Googlebot sees.`,
    points: 0,
  }
}

export function redirectCheck(
  browser: Read,
  others: Array<[string, Read]>,
): SpamCheck {
  const id = 'sneaky-redirects'
  const home = browser.trace.finalUrl
  const ran = others.filter(([, other]) => other.trace.finalStatus !== null)
  for (const [who, other] of ran) {
    if (!sameSite(hostOf(other.trace.finalUrl), hostOf(home)))
      return {
        id,
        level: 'fail',
        title: `${who[0]?.toUpperCase()}${who.slice(1)} is sent to another site`,
        detail: `A browser lands on ${home}, but ${who} is redirected to ${other.trace.finalUrl}. Hacks often redirect only phones or only visitors from Google, so the owner never sees it.`,
        points: 40,
        page: other.trace.finalUrl,
      }
  }
  if (!ran.length)
    return {
      id,
      level: 'unknown',
      title: 'Couldn’t follow redirects for other visitors',
      detail:
        'None of our requests as a phone, as Googlebot or from Google search got an answer.',
      points: 0,
    }
  return {
    id,
    level: 'pass',
    title: 'Every visitor lands on your site',
    detail: `As ${ran.map(([who]) => who).join(', ')}, we all land on ${hostOf(home)}. We follow server redirects, not ones made by scripts.`,
    points: 0,
  }
}

function hiddenChecks(pages: SpamPage[]): SpamCheck[] {
  const hiddenLinks = pages.flatMap((page) =>
    page.hiddenLinks.map((link) => ({ page: page.url, link })),
  )
  const spamHidden = hiddenLinks.filter(
    ({ link }) => spamTopicsIn(`${link.text} ${link.url}`).length > 0,
  )
  const tiny = pages.flatMap((page) =>
    page.tinyLinks.map((link) => ({ page: page.url, link })),
  )
  const domains = new Set(hiddenLinks.map(({ link }) => link.host))
  const first = spamHidden[0] ?? hiddenLinks[0]
  const links: SpamCheck =
    spamHidden.length || (hiddenLinks.length >= 3 && domains.size >= 2)
      ? {
          id: 'hidden-links',
          level: 'fail',
          title: `${hiddenLinks.length} hidden ${hiddenLinks.length === 1 ? 'link' : 'links'} to other sites`,
          detail: `Links visitors can’t see, to ${[...domains].slice(0, 3).join(', ')}${first ? `, such as “${first.link.text || first.link.url}”` : ''}. Hidden links are a named spam practice and a common sign of a hacked theme or plugin.`,
          points: 25,
          page: first?.page,
        }
      : tiny.length
        ? {
            id: 'hidden-links',
            level: 'warn',
            title: `A one-character link to ${tiny[0]?.link.host}`,
            detail: `A link whose whole text is “${tiny[0]?.link.text}” points to ${tiny[0]?.link.url}. Google names links on one small character as hidden link abuse.`,
            points: 8,
            page: tiny[0]?.page,
          }
        : hiddenLinks.length
          ? {
              // Closed menus hide a link or two to sister sites, so a few
              // hidden links to one site add nothing.
              id: 'hidden-links',
              level: 'info',
              title: `A hidden link to ${hiddenLinks[0]?.link.host}`,
              detail: `“${hiddenLinks[0]?.link.text || hiddenLinks[0]?.link.url}” is inside an element hidden with inline style. It’s most likely a closed menu, so it adds no points.`,
              points: 0,
              page: hiddenLinks[0]?.page,
            }
          : {
              id: 'hidden-links',
              level: 'pass',
              title: 'No hidden links to other sites',
              detail: `None of the ${pages.length} pages we read hide links to other sites with inline styles or put them on one character.`,
              points: 0,
            }

  const spamText = pages.flatMap((page) =>
    page.hiddenSpamText.map((text) => ({ page: page.url, text })),
  )
  const text: SpamCheck = spamText.length
    ? {
        id: 'hidden-text',
        level: 'fail',
        title: 'Hidden text about spam topics',
        detail: `Text visitors can’t see: “${spamText[0]?.text}”.`,
        points: 25,
        page: spamText[0]?.page,
      }
    : {
        id: 'hidden-text',
        level: 'pass',
        title: 'No hidden spam text',
        detail:
          'No text hidden with inline styles mentions spam topics such as pills, casinos or loans.',
        points: 0,
      }

  const instructions = pages.flatMap((page) =>
    page.hiddenInstructions.map((item) => ({ page: page.url, item })),
  )
  const ai: SpamCheck = instructions.length
    ? {
        id: 'hidden-instructions',
        level: 'fail',
        title: 'Hidden instructions to AI',
        detail: `In ${instructions[0]?.item.where === 'tag characters' ? 'invisible characters' : `a ${instructions[0]?.item.where}`}: “${instructions[0]?.item.text}”.`,
        points: 15,
        page: instructions[0]?.page,
      }
    : {
        id: 'hidden-instructions',
        level: 'pass',
        title: 'No hidden instructions to AI',
        detail: 'No hidden text tells AI assistants what to say.',
        points: 0,
      }
  return [links, text, ai]
}

function linkChecks(pages: SpamPage[], home: SpamPage): SpamCheck[] {
  const selling = pages.find((page) => page.linkSelling)
  const sells: SpamCheck = selling
    ? {
        id: 'sells-links',
        level: 'warn',
        title: 'Offers links for sale',
        detail: `“${selling.linkSelling}”. Selling links that pass ranking credit breaks Google’s link spam policy unless they are marked sponsored or nofollow.`,
        points: 10,
        page: selling.url,
      }
    : {
        id: 'sells-links',
        level: 'pass',
        title: 'No offer to sell links',
        detail:
          'None of the pages we read offer dofollow links, guest posts or link insertions for money.',
        points: 0,
      }
  // A site about casinos links to casinos; on any other site, followed links
  // about pills or casinos are bought or injected.
  const outlinks = pages.flatMap((page) =>
    page.spamOutlinks
      .filter(
        (link) =>
          !home.spamTopics.some((topic) =>
            `${link.text} ${link.url}`.toLowerCase().includes(topic),
          ),
      )
      .map((link) => ({ page: page.url, link })),
  )
  const spam: SpamCheck = outlinks.length
    ? {
        id: 'spam-outlinks',
        level: 'fail',
        title: `${outlinks.length} followed ${outlinks.length === 1 ? 'link' : 'links'} to spam topics`,
        detail: `Such as “${outlinks[0]?.link.text || outlinks[0]?.link.url}” to ${outlinks[0]?.link.host}, with no sponsored or nofollow. Your home page isn’t about that topic, so these look bought or injected.`,
        points: 20,
        page: outlinks[0]?.page,
      }
    : {
        id: 'spam-outlinks',
        level: 'pass',
        title: 'No followed links to spam topics',
        detail:
          'No followed link on the pages we read is about pills, casinos, loans or adult sites.',
        points: 0,
      }
  return [sells, spam]
}

function contentChecks(
  pages: SpamPage[],
  sitemapUrls: number | null,
  ageDays: number | null,
): SpamCheck[] {
  const stuffed = pages
    .filter(
      (page) => page.words >= 400 && page.topWord && page.topWord.count >= 30,
    )
    .sort((a, b) => (b.topWord?.share ?? 0) - (a.topWord?.share ?? 0))[0]
  const share = stuffed?.topWord?.share ?? 0
  const phones = pages.find((page) => page.phones >= 25)
  const stuffing: SpamCheck =
    stuffed && share >= 0.08
      ? {
          id: 'keyword-stuffing',
          level: share >= 0.12 ? 'fail' : 'warn',
          title: `“${stuffed.topWord?.word}” is ${Math.round(share * 100)}% of a page’s words`,
          detail: `It appears ${stuffed.topWord?.count} times in ${stuffed.words} words. On most pages the most repeated word is under 4%.`,
          points: share >= 0.12 ? 15 : 8,
          page: stuffed.url,
        }
      : phones
        ? {
            id: 'keyword-stuffing',
            level: 'warn',
            title: `${phones.phones} phone numbers on one page`,
            detail:
              'Google names lists of phone numbers without added value as keyword stuffing.',
            points: 8,
            page: phones.url,
          }
        : {
            id: 'keyword-stuffing',
            level: 'pass',
            title: 'No keyword stuffing',
            detail: `On the ${pages.length} pages we read, no word is more than ${Math.max(1, Math.round(share * 100))}% of the text and no page lists phone numbers.`,
            points: 0,
          }

  const long = pages.filter((page) => page.words >= 150)
  const sets = long.map((page) => shingles(page.text))
  let twins = 0
  let example: [string, string] | null = null
  for (let a = 0; a < sets.length; a += 1)
    for (let b = a + 1; b < sets.length; b += 1)
      if (similarity(sets[a] as Set<string>, sets[b] as Set<string>) >= 0.8) {
        twins += 1
        example ??= [long[a]?.url ?? '', long[b]?.url ?? '']
      }
  const massNew =
    sitemapUrls !== null &&
    sitemapUrls >= SPAM_SITE_LIMITS.bigSitemap &&
    ageDays !== null &&
    ageDays < SPAM_SITE_LIMITS.newDomainDays
  const mass: SpamCheck = massNew
    ? {
        id: 'mass-made',
        level: 'fail',
        title: `At least ${SPAM_SITE_LIMITS.bigSitemap.toLocaleString('en')} pages on a ${ageDays}-day-old domain`,
        detail:
          'That many pages this soon usually means they were generated in bulk. Check they each help a reader.',
        points: 20,
      }
    : twins >= 2
      ? {
          id: 'mass-made',
          level: 'warn',
          title: `${twins} pairs of near-identical pages`,
          detail: `Such as ${example?.[0]} and ${example?.[1]}, which share over 80% of their text. Pages that swap only a place or product name can count as doorway or scaled content.`,
          points: 8,
          page: example?.[0],
        }
      : long.length < 2
        ? {
            id: 'mass-made',
            level: 'info',
            title: 'Too few pages to compare',
            detail:
              'We need at least two pages with 150 words from your sitemap to compare their text.',
            points: 0,
          }
        : {
            id: 'mass-made',
            level: 'pass',
            title: 'Pages aren’t copies of each other',
            detail: `We compared ${long.length} pages from your sitemap and none share most of their text.`,
            points: 0,
          }

  const thin = pages.find(
    (page) =>
      page.affiliateLinks >= 10 && page.words / page.affiliateLinks < 40,
  )
  const affiliate: SpamCheck = thin
    ? {
        id: 'thin-affiliate',
        level: 'warn',
        title: `${thin.affiliateLinks} affiliate links in ${thin.words} words`,
        detail:
          'A page that is mostly affiliate links with little text of its own can count as thin affiliation.',
        points: 8,
        page: thin.url,
      }
    : {
        id: 'thin-affiliate',
        level: 'pass',
        title: 'No thin affiliate pages',
        detail: 'No page we read is mostly affiliate links.',
        points: 0,
      }
  return [stuffing, mass, affiliate]
}

export function trustCheck(
  domain: string,
  home: SpamPage,
  https: boolean,
): SpamCheck {
  const label = domain.split('.')[0] ?? domain
  const tld = domain.split('.').at(-1) ?? ''
  const missing: Array<[string, number]> = []
  if (!https) missing.push(['doesn’t use HTTPS', 4])
  if (!home.contact) missing.push(['has no contact link, email or phone', 3])
  if (!home.about && !home.organization)
    missing.push(['doesn’t say who runs the site', 2])
  if (/\d/.test(label)) missing.push(['has numbers in the domain', 2])
  if ((label.match(/-/g) ?? []).length >= 2)
    missing.push(['has two or more hyphens in the domain', 2])
  if (label.length > 25) missing.push(['has a very long domain name', 2])
  if (SPAMMY_TLDS.has(tld))
    missing.push([`uses .${tld}, often seen on spam`, 3])
  const points = Math.min(
    10,
    missing.reduce((sum, [, value]) => sum + value, 0),
  )
  return missing.length
    ? {
        id: 'trust-signs',
        level: 'warn',
        title: `${missing.length} weak trust ${missing.length === 1 ? 'sign' : 'signs'}`,
        detail: `Your site ${missing.map(([text]) => text).join(', ')}. These are common on spam sites but prove nothing alone, so together they add at most 10 points.`,
        points,
      }
    : {
        id: 'trust-signs',
        level: 'pass',
        title: 'Basic trust signs are there',
        detail:
          'HTTPS, a way to get in touch, who runs the site, and a plain domain name.',
        points: 0,
      }
}

async function webRisk(
  fetcher: SitemapFetcher,
  url: string,
  key: string | undefined,
): Promise<SpamCheck> {
  const id = 'malware'
  if (!key)
    return {
      id,
      level: 'unknown',
      title: 'Couldn’t check Google’s list of unsafe sites',
      detail: 'This check isn’t available right now.',
      points: 0,
    }
  try {
    const query = new URLSearchParams({ uri: url, key })
    for (const type of ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'])
      query.append('threatTypes', type)
    const response = await fetcher(
      `https://webrisk.googleapis.com/v1/uris:search?${query}`,
      { signal: AbortSignal.timeout(SPAM_SITE_LIMITS.fetchMilliseconds) },
    )
    if (!response.ok) throw new Error(String(response.status))
    const data = await readJson<{ threat?: { threatTypes?: string[] } }>(
      response,
      'Web Risk',
      { maxBytes: 64_000 },
    )
    const types = data.threat?.threatTypes ?? []
    if (types.length)
      return {
        id,
        level: 'fail',
        title: 'Google lists your home page as possibly unsafe',
        detail: `Google’s Web Risk list has it under ${types.map((type) => type.toLowerCase().replace(/_/g, ' ')).join(' and ')}, so browsers may warn visitors. Advisory provided by Google.`,
        points: 40,
        page: url,
      }
    return {
      id,
      level: 'pass',
      title: 'Not on Google’s list of unsafe sites',
      detail:
        'Google’s Web Risk list has no malware, phishing or unwanted software for your home page.',
      points: 0,
    }
  } catch {
    return {
      id,
      level: 'unknown',
      title: 'Couldn’t check Google’s list of unsafe sites',
      detail: 'Google’s Web Risk lookup didn’t answer.',
      points: 0,
    }
  }
}

async function sitemapUrls(
  fetcher: SitemapFetcher,
  home: URL,
): Promise<string[] | null> {
  let sitemap = new URL('/sitemap.xml', home).toString()
  try {
    const robotsUrl = new URL('/robots.txt', home).toString()
    const response = await fetcher(robotsUrl, {
      headers: { 'user-agent': BROWSER_UA },
      signal: AbortSignal.timeout(SPAM_SITE_LIMITS.fetchMilliseconds),
    })
    if (response.ok) {
      const text = (await response.text()).slice(0, 500_000)
      sitemap = robotsParser(robotsUrl, text).getSitemaps()[0] ?? sitemap
    } else response.body?.cancel().catch(() => undefined)
  } catch {
    // No robots.txt: try the usual sitemap address.
  }
  try {
    const result = await importSitemap(parseSitemapUrl(sitemap), fetcher)
    return result.urls.map((item) => item.url)
  } catch {
    return null
  }
}

export async function checkSpamSite(
  start: URL,
  env: { WEB_RISK_API_KEY?: string },
  fetcher: SitemapFetcher,
  now = new Date(),
): Promise<SpamSiteResult> {
  const home = new URL('/', start)
  const site = home.hostname.replace(/^www\./, '')
  const browser = await read(fetcher, home.toString(), BROWSER_UA)
  const base = {
    schema: 1 as const,
    site,
    checkedAt: now.toISOString(),
  }
  if (!browser.page)
    return {
      ...base,
      loaded: false,
      pages: 0,
      checks: [
        {
          id: 'home',
          level: 'unknown',
          title: 'Your home page didn’t load',
          detail:
            browser.trace.error ??
            `It answered with status ${browser.trace.finalStatus ?? 'none'} and no HTML.`,
          points: 0,
          page: home.toString(),
        },
      ],
    }
  const landed = browser.trace.finalUrl
  const [bot, phone, fromGoogle, urls, age, risk] = await Promise.all([
    read(fetcher, landed, GOOGLEBOT_UA),
    read(fetcher, home.toString(), PHONE_UA),
    read(fetcher, home.toString(), BROWSER_UA, 'https://www.google.com/'),
    sitemapUrls(fetcher, home),
    lookUpDomainAge(site, fetcher, now).catch(() => null),
    webRisk(fetcher, landed, env.WEB_RISK_API_KEY),
  ])
  const sample = spread(
    (urls ?? []).filter(
      (url) =>
        sameSite(hostOf(url), site) &&
        new URL(url).pathname !== new URL(landed).pathname,
    ),
    SPAM_SITE_LIMITS.samplePages,
  )
  const sampled = await Promise.all(
    sample.map((url) => read(fetcher, url, BROWSER_UA)),
  )
  // One more Googlebot comparison, on the first sampled page that loaded.
  const second = sampled.find((item) => item.page)
  const pairs: Array<[Read, Read]> = [[browser, bot]]
  if (second)
    pairs.push([
      second,
      await read(fetcher, second.trace.finalUrl, GOOGLEBOT_UA),
    ])

  const pages = [browser, ...sampled]
    .map((item) => item.page)
    .filter((page): page is SpamPage => page !== null)
  const registered = age?.registeredAt ? Date.parse(age.registeredAt) : NaN
  const ageDays = Number.isFinite(registered)
    ? Math.floor((now.getTime() - registered) / 86_400_000)
    : null
  return {
    ...base,
    loaded: true,
    pages: pages.length,
    checks: [
      cloakingCheck(pairs),
      redirectCheck(browser, [
        ['a phone', phone],
        ['a visitor from Google search', fromGoogle],
        ['Googlebot', bot],
      ]),
      ...hiddenChecks(pages),
      risk,
      ...linkChecks(pages, browser.page),
      ...contentChecks(pages, urls?.length ?? null, ageDays),
      trustCheck(
        age?.state === 'found' ? age.domain : site,
        browser.page,
        landed.startsWith('https:'),
      ),
    ],
  }
}

export async function handleSpamSite(
  request: Request,
  env: { WEB_RISK_API_KEY?: string },
  fetcher: SitemapFetcher = fetch,
): Promise<Response> {
  if (request.method !== 'POST')
    return jsonResponse({ error: 'Method not allowed' }, 405)
  if (!isBrowserRequestFromSameSite(request))
    return jsonResponse({ error: 'Not found' }, 404)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return jsonResponse({ error: 'Send a JSON request.' }, 400)
  let start: URL
  try {
    const body = await readRequest(request)
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).join() !== 'url'
    )
      throw new ToolInputError('Send only the website address.')
    start = parsePublicUrl((body as { url?: unknown }).url)
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof ToolInputError
            ? error.message
            : 'Enter a public website URL.',
      },
      400,
    )
  }

  // One result per site for a day, so a shared link or a re-run is free.
  const cacheKey = new Request(
    `https://seoskill.dev/api/tools/spam-site/cache/v1/${encodeURIComponent(start.hostname)}`,
  )
  const cache = typeof caches === 'undefined' ? undefined : caches.default
  const cached = await cache?.match(cacheKey)
  if (cached) return jsonResponse(await readJson(cached, 'Cached result'))
  try {
    const result = await checkSpamSite(start, env, fetcher)
    if (result.loaded && cache)
      await cache.put(
        cacheKey,
        Response.json(result, {
          headers: {
            'cache-control': `max-age=${SPAM_SITE_LIMITS.cacheSeconds}`,
          },
        }),
      )
    return jsonResponse(result)
  } catch {
    return jsonResponse({ error: 'The site could not be checked.' }, 502)
  }
}
