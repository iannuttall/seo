// The checks that fill out each step of the agent readiness checker: page
// basics, agent files, Chrome's accessibility audits and the pay step. Each
// check reports a pass as well as a problem, so the result lists everything
// that ran.
import type { AgentPage, AgentPayLink } from '@seo/core/agent-page'
import type {
  ChromeResult,
  Fetched,
  ReadinessCheck,
  State,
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
            detail: `${n(page.sameAs, 'sameAs link')} tie the site to your profiles elsewhere, so an agent can check it's really you.`,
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
  const product = pages.flatMap((item) =>
    item.page.products
      .filter((p) => p.type === 'product')
      .map((p) => ({ p, item })),
  )[0]
  if (product) {
    const ids = [
      !product.p.gtin && 'GTIN',
      !product.p.sku && 'SKU or MPN',
      !product.p.brand && 'brand',
      !product.p.image && 'image',
    ].filter(Boolean)
    checks.push(
      ids.length
        ? {
            level: 'warn',
            title: `Product structured data has no ${ids.join(', ')}`,
            detail:
              'Agents and shopping feeds match the same product across shops with these.',
            page: product.item.url,
          }
        : {
            level: 'pass',
            title: 'Product structured data has GTIN, SKU, brand and image',
            detail: 'An agent can match the product to other shops.',
            page: product.item.url,
          },
    )
  }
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

export function fillMore(
  pages: Read[],
  chrome: ChromeResult,
): ReadinessCheck[] {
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
  if (chrome.state !== 'done') return checks
  for (const [id, pass, problem, level] of CHROME_CHECKS) {
    const audit = chrome.audits[id]
    if (!audit || audit.score === null) continue
    checks.push(
      audit.score >= 1
        ? {
            level: 'pass',
            title: pass,
            detail: 'Chrome found no problems on your home page.',
          }
        : {
            level,
            title: `Chrome found ${problem}`,
            detail: `${n(audit.items, 'element')} on your home page after scripts ran. Agents use the same names and roles to find and press things.`,
          },
    )
  }
  const cls = chrome.audits['cumulative-layout-shift']
  if (cls && cls.score !== null)
    checks.push(
      cls.score >= 0.9
        ? {
            level: 'pass',
            title: "The page doesn't jump while it loads",
            detail: 'Buttons stay where an agent expects them.',
          }
        : {
            level: 'warn',
            title: 'The page jumps while it loads',
            detail:
              'An agent can click the wrong thing when buttons move under it.',
          },
    )
  const lcp = chrome.audits['largest-contentful-paint']?.value
  if (typeof lcp === 'number')
    checks.push(
      lcp <= 2_500
        ? {
            level: 'pass',
            title: 'The page loads quickly',
            detail: `The main content showed after ${(lcp / 1000).toFixed(1)} seconds in Chrome.`,
          }
        : {
            level: 'warn',
            title: 'The page is slow to load',
            detail: `The main content took ${(lcp / 1000).toFixed(1)} seconds in Chrome. Agents work against a clock and may give up or act before it's ready.`,
          },
    )
  checks.push(
    chrome.webmcpTools.length
      ? {
          level: 'info',
          title: `Your page offers ${n(chrome.webmcpTools.length, 'WebMCP tool')}`,
          detail: `${chrome.webmcpTools.join(', ')}. Agents that support WebMCP can call these instead of clicking.`,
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
