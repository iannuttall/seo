// The checks that fill out each step of the agent readiness checker: page
// basics, agent files, Chrome's accessibility audits and the pay step. Each
// check reports a pass as well as a problem, so the result lists everything
// that ran.
import type { AgentPage, AgentPayLink } from '@seo/core/agent-page'
import { priceShown } from '@seo/core/agent-page'
import {
  type ChromeResult,
  type Fetched,
  PERSON_AGENTS,
  type ReadinessCheck,
  type State,
} from './agent-readiness-steps.ts'

type Read = Fetched & { page: AgentPage }

const KIND_NAMES: Record<string, string> = {
  home: 'home',
  pricing: 'pricing',
  signup: 'sign-up',
  contact: 'contact or booking',
  product: 'product',
  cart: 'cart',
}
const STORES = new Set(['Shopify', 'WooCommerce', 'BigCommerce', 'Magento'])
const YEAR_MS = 365 * 86_400_000

function n(k: number, word: string, plural = `${word}s`): string {
  return `${k} ${k === 1 ? word : plural}`
}

function shortUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`
  } catch {
    return url
  }
}

export function getInMore(state: State): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []
  if (state.https === 'yes')
    checks.push({
      level: 'pass',
      title: 'Your site uses HTTPS',
      detail: 'The plain http address sends agents to the secure one.',
    })
  else if (state.https === 'no')
    checks.push({
      level: 'warn',
      title: "The plain http address doesn't move to HTTPS",
      detail:
        'An agent that types your address without https may land on an insecure copy, and some agents refuse to fill forms there.',
    })
  if (state.robots.state === 'read' && state.home?.page) {
    checks.push(
      state.blockedAssets.length
        ? {
            level: 'warn',
            title: `robots.txt blocks ${n(state.blockedAssets.length, 'script or stylesheet', 'scripts or stylesheets')} your page needs`,
            detail: `${state.blockedAssets.slice(0, 2).map(shortUrl).join(', ')}. An agent that respects robots.txt loads the page without them, so it may look broken.`,
          }
        : {
            level: 'pass',
            title: 'robots.txt lets agents load your scripts and styles',
            detail: `We tested the ${n(state.home.page.assets.length, 'file')} your home page loads from your own site.`,
          },
    )
    checks.push({
      level: 'info',
      title: state.contentSignals
        ? 'robots.txt sets Content-Signal rules'
        : 'robots.txt sets no Content-Signal rules',
      detail:
        "Content signals say whether AI may use your pages for search, answers or training. They're a preference, not a block.",
    })
  }
  return checks
}

export function findMore(state: State, pages: Read[]): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []
  const home = pages.find((item) => item.kind === 'home')
  if (home)
    checks.push(
      home.page.canonical
        ? {
            level: 'pass',
            title: 'Your home page names its canonical address',
            detail: `It points to ${home.page.canonical}, so an agent knows which copy is the real one.`,
          }
        : {
            level: 'warn',
            title: 'Your home page has no canonical link',
            detail:
              'A canonical link tells agents and search engines which address is the real one when the page can be reached several ways.',
          },
    )
  const markdown = Boolean(home?.page.markdownAlternate) || state.markdown
  checks.push({
    level: 'info',
    title: markdown
      ? 'Your pages have a Markdown copy'
      : 'No Markdown copy of your home page',
    detail: markdown
      ? 'Agents can read a clean copy without the page layout.'
      : 'A Markdown copy, linked from the page or sent when an agent asks for text/markdown, gives agents clean text. Optional.',
  })
  const found = state.files.filter((file) => file.found === true)
  const missing = state.files.filter((file) => file.found === false)
  if (found.length)
    checks.push({
      level: 'info',
      title: `Found ${found.map((file) => file.name).join(', ')}`,
      detail:
        'Files that tell agents what your site offers. They help software that agents call through an API more than agents that browse.',
    })
  if (missing.length)
    checks.push({
      level: 'info',
      title: `No ${missing.map((file) => file.name).join(', ')}`,
      detail:
        "All optional. None of them stops an agent browsing or buying, so they don't count against you.",
    })
  return checks
}

export function readMore(pages: Read[]): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []
  const home = pages.find((item) => item.kind === 'home')
  if (home) {
    const page = home.page
    const missing = [
      !page.title && 'title',
      !page.description && 'meta description',
    ].filter(Boolean)
    checks.push(
      missing.length
        ? {
            level: 'warn',
            title: `Your home page has no ${missing.join(' or ')}`,
            detail: 'Agents read these first to tell what the page is about.',
            page: home.url,
          }
        : {
            level: 'pass',
            title: 'Your home page has a title and description',
            detail: `"${page.title}".`,
            page: home.url,
          },
    )
    checks.push(
      page.lang
        ? {
            level: 'pass',
            title: 'The page language is set',
            detail: `lang="${page.lang}".`,
          }
        : {
            level: 'warn',
            title: 'The page language is not set',
            detail:
              'Without lang on the html tag, an agent has to guess the language before it reads or translates.',
          },
    )
    checks.push(
      page.h1Count
        ? {
            level: 'pass',
            title: 'Your home page has a main heading',
            detail: n(page.h1Count, 'H1 heading'),
          }
        : {
            level: 'warn',
            title: 'Your home page has no H1 heading',
            detail: 'The main heading tells an agent what the page is about.',
          },
    )
    checks.push(
      page.landmarks.main && page.landmarks.nav
        ? {
            level: 'pass',
            title: 'The page marks its menu and main content',
            detail: 'Agents can skip the menu and go straight to the content.',
          }
        : {
            level: 'warn',
            title: `The page has no ${[!page.landmarks.main && '<main>', !page.landmarks.nav && '<nav>'].filter(Boolean).join(' or ')}`,
            detail:
              'These landmarks let an agent find the menu and the content without reading everything.',
          },
    )
    checks.push(
      page.sameAs
        ? {
            level: 'pass',
            title: 'Structured data links your other profiles',
            detail: `${n(page.sameAs, 'sameAs link')} ${page.sameAs === 1 ? 'ties' : 'tie'} the site to your profiles elsewhere, so an agent can check it's really you.`,
          }
        : {
            level: 'info',
            title: 'Structured data links no other profiles',
            detail:
              'sameAs links to your social or company profiles help an agent confirm who runs the site.',
          },
    )
    checks.push(
      page.openGraph
        ? {
            level: 'pass',
            title: 'Open Graph tags are set',
            detail: 'Agents that share a link show a proper preview.',
          }
        : {
            level: 'info',
            title: 'No Open Graph tags',
            detail: 'Links shared by an agent show without a preview.',
          },
    )
  }
  const dates = pages
    .map((item) => item.page.modified)
    .filter((value): value is string => Boolean(value))
  const newest = dates.sort((a, b) => Date.parse(b) - Date.parse(a))[0]
  checks.push(
    !newest
      ? {
          level: 'info',
          title: 'No updated date in structured data',
          detail:
            'A dateModified tells agents how current your prices and facts are.',
        }
      : Date.now() - Date.parse(newest) > YEAR_MS
        ? {
            level: 'warn',
            title:
              'Structured data says the pages were last updated over a year ago',
            detail: `The newest date is ${newest.slice(0, 10)}. An agent may treat old prices and facts with caution.`,
          }
        : {
            level: 'pass',
            title: 'Structured data says the pages are recent',
            detail: `Last updated ${newest.slice(0, 10)}.`,
          },
  )
  const limited = pages.find((item) => item.page.snippetLimit)
  checks.push(
    limited
      ? {
          level: 'fail',
          title: `${KIND_NAMES[limited.kind] === 'home' ? 'Your home page' : `Your ${KIND_NAMES[limited.kind]} page`} sets ${limited.page.snippetLimit}`,
          detail: 'This limits how much AI answers may quote from the page.',
          page: limited.url,
        }
      : {
          level: 'pass',
          title: 'No snippet limits',
          detail: `None of the ${n(pages.length, 'page')} we read sets nosnippet or max-snippet.`,
        },
  )
  const images = pages.reduce((sum, item) => sum + item.page.images, 0)
  const noAlt = pages.reduce((sum, item) => sum + item.page.imagesWithoutAlt, 0)
  if (images)
    checks.push(
      noAlt
        ? {
            level: 'warn',
            title: `${n(noAlt, 'image')} with no alt text`,
            detail: `Of ${n(images, 'image')}. An agent can't tell what a product photo or chart shows without it.`,
          }
        : {
            level: 'pass',
            title: 'Every image has alt text',
            detail: `All ${n(images, 'image')} on the pages we read.`,
          },
    )
  return checks
}

const CHROME_CHECKS: Array<[string, string, string, 'fail' | 'warn']> = [
  [
    'label',
    'Form fields have labels after scripts run',
    'form fields without labels',
    'fail',
  ],
  [
    'button-name',
    'Buttons have names after scripts run',
    'buttons without names',
    'fail',
  ],
  [
    'link-name',
    'Links have names after scripts run',
    'links without names',
    'warn',
  ],
  [
    'autocomplete-valid',
    'Autocomplete values are valid',
    'fields with invalid autocomplete',
    'warn',
  ],
  [
    'target-size',
    'Buttons and links are big enough to press',
    'controls too small or too close',
    'warn',
  ],
  [
    'aria-hidden-focus',
    'Nothing hidden can take focus',
    'hidden elements that take focus',
    'warn',
  ],
  ['heading-order', 'Headings are in order', 'headings out of order', 'warn'],
]

export type ChromeRun = { where: string; chrome: ChromeResult }

function joinWords(items: string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

export function fillMore(pages: Read[], all: ChromeRun[]): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []
  const vague = [...new Set(pages.flatMap((item) => item.page.vagueLinks))]
  checks.push(
    vague.length
      ? {
          level: 'warn',
          title: 'Some links say nothing about where they go',
          detail: `${vague.map((text) => `"${text}"`).join(', ')}. An agent picks links by their words, so say where each goes.`,
        }
      : {
          level: 'pass',
          title: 'Links say where they go',
          detail: 'No "click here" or "read more" links on the pages we read.',
        },
  )
  // Chrome's audits from each page it loaded, merged into one row each.
  const runs = all.flatMap(({ where, chrome }) =>
    chrome.state === 'done' && !chrome.blocked ? [{ where, chrome }] : [],
  )
  const missed = all.find(
    (run, index) => index > 0 && run.chrome.state === 'unavailable',
  )
  if (missed?.chrome.state === 'unavailable')
    checks.push({
      level: 'unknown',
      title: `Chrome didn't load your ${missed.where}`,
      detail: missed.chrome.reason,
    })
  if (!runs.length) return checks
  const pagesOf = (items: typeof runs) =>
    `your ${joinWords(items.map((run) => run.where))}`
  for (const [id, pass, problem, level] of CHROME_CHECKS) {
    const scored = runs.filter(
      (run) => typeof run.chrome.audits[id]?.score === 'number',
    )
    if (!scored.length) continue
    const bad = scored.filter((run) => (run.chrome.audits[id]?.score ?? 1) < 1)
    checks.push(
      bad.length
        ? {
            level,
            title: `Chrome found ${problem}`,
            detail: `${joinWords(bad.map((run) => `${n(run.chrome.audits[id]?.items ?? 0, 'element')} on your ${run.where}`))}, after scripts ran. Agents use the same names and roles to find and press things.`,
          }
        : {
            level: 'pass',
            title: pass,
            detail: `Chrome found no problems on ${pagesOf(scored)}.`,
          },
    )
  }
  const shifted = runs.filter(
    (run) =>
      typeof run.chrome.audits['cumulative-layout-shift']?.score === 'number',
  )
  const jumps = shifted.filter(
    (run) => (run.chrome.audits['cumulative-layout-shift']?.score ?? 1) < 0.9,
  )
  if (shifted.length)
    checks.push(
      jumps.length
        ? {
            level: 'warn',
            title:
              `${jumps.length === shifted.length && shifted.length > 1 ? 'Pages jump' : `${pagesOf(jumps).replace(/^your/, 'Your')} jumps`} while it loads`.replace(
                'Pages jump while it loads',
                'Your pages jump while they load',
              ),
            detail:
              'An agent can click the wrong thing when buttons move under it.',
          }
        : {
            level: 'pass',
            title: 'Nothing jumps while the page loads',
            detail: `Buttons stay where an agent expects them on ${pagesOf(shifted)}.`,
          },
    )
  const timed = runs.flatMap((run) => {
    const value = run.chrome.audits['largest-contentful-paint']?.value
    return typeof value === 'number' ? [{ where: run.where, value }] : []
  })
  const seconds = timed.map(
    (item) => `${(item.value / 1000).toFixed(1)} seconds on your ${item.where}`,
  )
  if (timed.length)
    checks.push(
      timed.every((item) => item.value <= 2_500)
        ? {
            level: 'pass',
            title: 'Pages load quickly',
            detail: `The main content showed after ${joinWords(seconds)} in Chrome.`,
          }
        : {
            level: 'warn',
            title: 'A page is slow to load',
            detail: `The main content took ${joinWords(seconds)} in Chrome. Agents work against a clock and may give up or act before it's ready.`,
          },
    )
  const tools = [...new Set(runs.flatMap((run) => run.chrome.webmcpTools))]
  checks.push(
    tools.length
      ? {
          level: 'info',
          title: `Your pages offer ${n(tools.length, 'WebMCP tool')}`,
          detail: `${tools.join(', ')}. Agents that support WebMCP can call these instead of clicking.`,
        }
      : {
          level: 'info',
          title: 'No WebMCP tools',
          detail:
            'WebMCP lets a page offer actions as tools an agent can call. Few agents use it yet, so it is optional.',
        },
  )
  return checks
}

// Product facts across every product page we sampled, so one odd page
// does not decide the result.
export function productPageChecks(pages: Read[]): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []
  const total = pages.length
  const of = (k: number) =>
    total === 1 ? '' : ` on ${k} of ${total} product pages`
  const first = (list: Read[]) => list[0]?.url
  const marked = pages.filter((item) =>
    item.page.products.some((p) => p.type === 'product'),
  )
  const unmarked = pages.filter((item) => !marked.includes(item))
  checks.push(
    unmarked.length
      ? {
          level: 'fail',
          title: `No product structured data${of(unmarked.length)}`,
          detail:
            'Product structured data with a price, currency and stock lets an agent read what you sell without guessing from the page.',
          page: first(unmarked),
        }
      : {
          level: 'pass',
          title: `Product structured data on ${total === 1 ? 'your product page' : `all ${total} product pages`}`,
          detail:
            'An agent can read what you sell without guessing from the page.',
        },
  )
  if (!marked.length) return checks
  const productOf = (item: Read) =>
    item.page.products.find((p) => p.type === 'product') as NonNullable<
      ReturnType<Read['page']['products']['find']>
    >
  const rows: Array<
    [string, (item: Read) => boolean, 'fail' | 'warn', string]
  > = [
    [
      'a price and currency',
      (item) => Boolean(productOf(item).price && productOf(item).currency),
      'fail',
      "An agent can't compare or quote a product without them.",
    ],
    [
      'stock',
      (item) => Boolean(productOf(item).availability),
      'fail',
      "An agent can't tell if it can buy the product now.",
    ],
    [
      'a GTIN',
      (item) => productOf(item).gtin,
      'warn',
      'Agents and shopping feeds match the same product across shops with a barcode number.',
    ],
    [
      'a SKU or MPN',
      (item) => productOf(item).sku,
      'warn',
      'A part number helps an agent pick the exact product and size.',
    ],
    [
      'a brand',
      (item) => productOf(item).brand,
      'warn',
      'Agents filter and compare by brand.',
    ],
    [
      'an image',
      (item) => productOf(item).image,
      'warn',
      'Agents show the person what they are about to buy.',
    ],
  ]
  for (const [what, has, level, why] of rows) {
    const missing = marked.filter((item) => !has(item))
    checks.push(
      missing.length
        ? {
            level,
            title: `Product structured data has no ${what.replace(/^an? /, '')}${marked.length === 1 ? '' : ` on ${missing.length} of ${marked.length} products`}`,
            detail: why,
            page: first(missing),
          }
        : {
            level: 'pass',
            title: `Product structured data has ${what}`,
            detail:
              marked.length === 1
                ? 'On the product we read.'
                : `On all ${marked.length} products we read.`,
          },
    )
  }
  const priced = marked.filter(
    (item) => productOf(item).price && item.page.priceInText.length,
  )
  const off = priced.filter(
    (item) =>
      !priceShown(productOf(item).price as string, item.page.priceInText),
  )
  if (priced.length)
    checks.push(
      off.length
        ? {
            level: 'warn',
            title: `The structured price doesn't match the page${priced.length === 1 ? '' : ` on ${off.length} of ${priced.length} products`}`,
            detail: `Structured data says ${productOf(off[0] as Read).price}, the page shows ${(off[0] as Read).page.priceInText.slice(0, 3).join(', ')}. An agent may pick the wrong one.`,
            page: first(off),
          }
        : {
            level: 'pass',
            title: 'The structured price matches the page',
            detail:
              priced.length === 1
                ? 'On the product we read.'
                : `On all ${priced.length} products we read.`,
          },
    )
  return checks
}

// Sitemap URLs tested against robots.txt, by its rules only.
export function sitemapRobotsChecks(state: State): ReadinessCheck[] {
  const result = state.sitemapRobots
  if (!result) return []
  if (!result.blocked.length)
    return [
      {
        level: 'pass',
        title: 'robots.txt lets AI agents into the rest of your site',
        detail: `We tested ${n(result.sampled, 'page')} from your sitemap, across its sections, against the rules for each AI agent and AI search bot.`,
      },
    ]
  return result.blocked.map(({ agent, urls }) => ({
    level: PERSON_AGENTS.includes(agent)
      ? ('fail' as const)
      : ('warn' as const),
    title: `robots.txt blocks ${agent} from ${n(urls.length, 'page')} in your sitemap`,
    detail: `Of ${result.sampled} we tested, such as ${urls.slice(0, 2).map(shortUrl).join(' and ')}. Your home page is open, but ${agent} can't follow it there.`,
    page: urls[0],
  }))
}

// Step 5. Whether an agent can get from a price to paying.
export function payChecks(pages: Read[], hasStore: boolean): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []
  const prices = [...new Set(pages.flatMap((item) => item.page.priceInText))]
  const offers = pages.flatMap((item) =>
    item.page.products.filter((p) => p.price),
  )
  const sold = hasStore ? 'products' : 'plans'
  checks.push(
    prices.length || offers.length
      ? {
          level: 'pass',
          title: `Found ${sold} with prices an agent can quote`,
          detail: `${[
            ...new Set(
              prices.length
                ? prices
                : offers.map((p) => `${p.price} ${p.currency ?? ''}`.trim()),
            ),
          ]
            .slice(0, 4)
            .join(
              ', ',
            )}. An agent can tell the person what it costs before it pays.`,
        }
      : {
          level: 'warn',
          title: `Found ${sold} but no prices as text`,
          detail:
            "An agent can't tell the person what it will cost before it pays.",
        },
  )
  const links: AgentPayLink[] = []
  for (const link of pages.flatMap((item) => item.page.payLinks))
    if (!links.some((seen) => seen.url === link.url)) links.push(link)
  const hosted = links.find((link) => link.hosted)
  const direct = links.find((link) => !link.hosted && !link.account)
  if (hosted)
    checks.push({
      level: 'pass',
      title: `Paying opens ${hosted.hosted}`,
      detail: `"${hosted.text || 'Buy'}" goes to a hosted checkout an agent can open without an account on your site.`,
      page: hosted.url,
    })
  else if (direct)
    checks.push({
      level: 'pass',
      title: hasStore
        ? 'Found a way to add to cart or buy'
        : 'Found a link that starts paying',
      detail: `"${direct.text || 'Buy'}" goes to ${shortUrl(direct.url)}.`,
      page: direct.url,
    })
  else if (links.length) {
    const first = links[0] as AgentPayLink
    checks.push({
      level: 'warn',
      title: 'Paying starts with signing in',
      detail: `"${first.text || 'Buy'}" goes to ${shortUrl(first.url)}, which needs an account. Most agents stop at a sign-in and hand back to the person. A hosted checkout link, such as Stripe Checkout or Paddle, lets an agent take them straight to paying.`,
      page: first.url,
    })
  } else
    checks.push({
      level: 'warn',
      title: hasStore
        ? 'No add to cart or buy link found'
        : 'No link that starts paying',
      detail:
        'We found prices but no button that leads to paying on the pages we read.',
    })
  const wallets = [...new Set(pages.flatMap((item) => item.page.wallets))]
  checks.push(
    wallets.length
      ? {
          level: 'pass',
          title: `Found ${wallets.join(', ')}`,
          detail:
            'Muse and Claude Duet pay with Link by Stripe or Shop Pay, so a wallet they carry lets them check out without typing card details.',
        }
      : {
          level: hasStore ? 'warn' : 'info',
          title: 'No wallet agents carry was found',
          detail: hasStore
            ? 'We looked for Shop Pay, Link by Stripe, Google Pay, Apple Pay and PayPal. Checkout itself often needs a cart, so it may be there and out of reach.'
            : "We looked for Shop Pay, Link by Stripe, Google Pay, Apple Pay and PayPal on your pages. Hosted checkouts often offer them on their own page, which we don't open.",
        },
  )
  const platform = pages.find((item) => item.page.platform)?.page.platform
  if (platform)
    checks.push({
      level: 'info',
      title: `Built on ${platform}`,
      detail:
        platform === 'Shopify'
          ? 'Shopify stores get Shop Pay and agent checkout through Shopify Catalog by default.'
          : `Check what ${platform} offers for agent checkout.`,
    })
  return checks
}

export function isStore(state: State, pages: Read[]): boolean {
  return (
    state.jobs.some((job) => job.kind === 'product' || job.kind === 'cart') ||
    pages.some(
      (item) =>
        item.page.products.some((p) => p.type === 'product') ||
        item.page.wallets.length > 0 ||
        STORES.has(item.page.platform ?? ''),
    )
  )
}
