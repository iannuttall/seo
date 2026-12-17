// The seven steps of the agent readiness checker, and the one sentence that
// says where an agent stops, from what the Worker has read so far.
import {
  type AgentJobKind,
  type AgentPage,
  fillsField,
  priceShown,
} from '@seo/core/agent-page'
import {
  type ChromeRun,
  fillMore,
  findMore,
  getInMore,
  isStore,
  payChecks,
  productPageChecks,
  readMore,
  sitemapRobotsChecks,
} from './agent-readiness-more.ts'
import { type SelfServe, selfServeChecks } from './agent-readiness-self.ts'

export const JOB_NAMES: Record<AgentJobKind, string> = {
  pricing: 'pricing',
  signup: 'sign-up',
  contact: 'contact or booking',
  product: 'product',
  cart: 'cart',
}
// Agents acting for a person, then AI search bots.
export const PERSON_AGENTS = ['ChatGPT-User', 'Claude-User', 'Perplexity-User']
export const SEARCH_AGENTS = [
  'OAI-SearchBot',
  'Claude-SearchBot',
  'PerplexityBot',
]

type Level = 'pass' | 'warn' | 'fail' | 'info' | 'unknown'
export type StepState = 'yes' | 'partly' | 'no' | 'unknown' | 'na' | 'waiting'
export type ReadinessCheck = {
  level: Level
  title: string
  detail: string
  page?: string
}
export type ReadinessStep = {
  id: 'in' | 'find' | 'read' | 'fill' | 'pay' | 'self' | 'steer'
  title: string
  state: StepState
  summary: string
  checks: ReadinessCheck[]
}

export type Fetched = {
  url: string
  kind: AgentJobKind | 'home'
  status: number | null
  error?: string
  page: AgentPage | null
  noindex: boolean
  linkHeader?: string | null
}

export type ChromeResult =
  | { state: 'waiting' }
  | { state: 'unavailable'; reason: string }
  | {
      state: 'done'
      url: string
      finalUrl: string
      blocked: string | null
      warnings: string[]
      audits: Record<
        string,
        {
          score: number | null
          mode: string
          title: string
          items: number
          value: number | null
        }
      >
      webmcpTools: string[]
      screenshot: string | null
    }

export type State = {
  site: string
  robots: {
    state: 'read' | 'missing' | 'unknown'
    allows: Record<string, boolean | null>
    sitemap: boolean
  }
  home: Fetched | null
  agents: Array<{
    agent: string
    result: 'ok' | 'blocked' | 'challenge' | 'error'
    status?: number
  }>
  jobs: Fetched[]
  // Whether the job pages and agent fetches have come back yet.
  jobsRead: boolean
  soft404: 'ok' | 'soft' | 'unknown' | null
  chrome: ChromeResult
  // A second Chrome load, on the product page for a store or the pricing
  // page otherwise.
  chrome2: { kind: AgentJobKind; result: ChromeResult } | null
  // More product pages read on a store, from links and the sitemap.
  samples: Fetched[]
  // Sitemap URLs tested against robots.txt for each AI agent, by rules only.
  sitemapRobots: {
    sampled: number
    blocked: Array<{ agent: string; urls: string[] }>
  } | null
  https: 'yes' | 'no' | 'unknown' | null
  files: Array<{
    name: string
    url: string
    found: boolean | null
    // Kept only for llms.txt and the MCP card, which later checks read.
    text?: string
  }>
  // Whether the home page answers Accept: text/markdown with Markdown.
  markdown: boolean | null
  // The Markdown copy an agent gets when it asks for text/markdown.
  markdownText?: string | null
  // Set only for a site that looks built for agents.
  selfServe: SelfServe | null
  contentSignals: boolean
  // Same-site scripts and stylesheets robots.txt blocks for ChatGPT-User.
  blockedAssets: string[]
}

export type AgentReadinessSnapshot = {
  site: string
  done: boolean
  sentence: string
  steps: ReadinessStep[]
  pages: Array<{ kind: string; url: string; status: number | null }>
  chrome: {
    state: ChromeResult['state']
    note: string
    screenshot: string | null
  }
  checkedAt: string
}

const STORES = new Set(['Shopify', 'WooCommerce', 'BigCommerce', 'Magento'])

export function count(n: number, word: string, plural = `${word}s`): string {
  return `${n} ${n === 1 ? word : plural}`
}

function path(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.pathname}${parsed.search}` || '/'
  } catch {
    return url
  }
}

function stateOf(checks: ReadinessCheck[], waiting = false): StepState {
  const counted = checks.filter((check) => check.level !== 'info')
  if (counted.some((check) => check.level === 'fail')) {
    return counted.some((check) => check.level === 'pass') ? 'partly' : 'no'
  }
  if (waiting) return 'waiting'
  if (!counted.length) return 'unknown'
  if (counted.every((check) => check.level === 'unknown')) return 'unknown'
  if (
    counted.some((check) => check.level === 'warn' || check.level === 'unknown')
  )
    return 'partly'
  return 'yes'
}

function sells(state: State): boolean {
  const pages = [state.home, ...state.jobs].filter((item) => item?.page)
  return (
    state.jobs.some(
      (job) =>
        job.kind === 'product' ||
        job.kind === 'cart' ||
        (job.kind === 'pricing' && (job.page?.priceInText.length ?? 0) > 0),
    ) ||
    pages.some(
      (item) =>
        (item?.page?.products.length ?? 0) > 0 ||
        (item?.page?.payLinks.length ?? 0) > 0 ||
        (item?.page?.wallets.length ?? 0) > 0 ||
        STORES.has(item?.page?.platform ?? ''),
    )
  )
}

// The seven steps from what has been read so far.
export function buildSteps(state: State): ReadinessStep[] {
  const pages = [state.home, ...state.jobs, ...state.samples].filter(
    (item): item is Fetched & { page: AgentPage } => Boolean(item?.page),
  )
  const where2 = state.chrome2 ? `${JOB_NAMES[state.chrome2.kind]} page` : ''
  const runs: ChromeRun[] = [
    { where: 'home page', chrome: state.chrome },
    ...(state.chrome2 ? [{ where: where2, chrome: state.chrome2.result }] : []),
  ]
  const chrome = state.chrome
  const chromeWaiting =
    chrome.state === 'waiting' || state.chrome2?.result.state === 'waiting'

  // 1. Get in.
  const getIn: ReadinessCheck[] = []
  if (state.robots.state === 'unknown') {
    getIn.push({
      level: 'unknown',
      title: 'robots.txt could not be read',
      detail: "So we can't say which agents it lets in.",
    })
  } else {
    const blocked = [...PERSON_AGENTS, ...SEARCH_AGENTS].filter(
      (agent) => state.robots.allows[agent] === false,
    )
    const person = PERSON_AGENTS.filter(
      (agent) => state.robots.allows[agent] === false,
    )
    getIn.push(
      person.length
        ? {
            level: 'fail',
            title: `robots.txt blocks ${person.join(', ')}`,
            detail:
              'These fetch a page when a person asks their assistant to, so blocking them stops agents acting for your visitors.',
          }
        : {
            level: 'pass',
            title: 'robots.txt lets in agents acting for a person',
            detail: `${PERSON_AGENTS.join(', ')} may read your home page.${state.robots.state === 'missing' ? ' The site has no robots.txt, so every agent may.' : ''}`,
          },
    )
    const search = blocked.filter((agent) => SEARCH_AGENTS.includes(agent))
    getIn.push(
      search.length
        ? {
            level: 'warn',
            title: `robots.txt blocks ${search.join(', ')}`,
            detail:
              'These index pages for AI search, so assistants know less about you before they visit.',
          }
        : {
            level: 'pass',
            title: 'robots.txt lets in AI search bots',
            detail: `${SEARCH_AGENTS.join(', ')} may read your home page.`,
          },
    )
  }
  if (chrome.state === 'done') {
    getIn.push(
      chrome.blocked
        ? {
            level: 'fail',
            title: 'A real browser from a data centre was turned away',
            detail: `Chrome loading your home page from Google's servers got ${chrome.blocked}. Muse, dots and Grok Bot run a browser on a cloud computer too, so check your firewall or bot rules.`,
          }
        : {
            level: 'pass',
            title: 'A real browser from a data centre loaded your home page',
            detail:
              "Chrome loaded it from Google's servers without a block. Personal agents arrive the same way, from a browser on a cloud computer, though from other addresses.",
          },
    )
  } else if (chrome.state === 'unavailable') {
    getIn.push({
      level: 'unknown',
      title: 'The real browser test could not run',
      detail: chrome.reason,
    })
  }
  if (state.home) {
    const turned = state.agents.filter(
      (agent) =>
        agent.result === 'challenge' ||
        (agent.result === 'blocked' && agent.status !== 429),
    )
    if (state.agents.length) {
      getIn.push(
        turned.length
          ? {
              level: 'fail',
              title: `Your home page turned away ${turned.map((agent) => agent.agent).join(', ')}`,
              detail: `It loaded for a browser asking from the same place, but ${turned.map((agent) => `${agent.agent} got ${agent.result === 'challenge' ? 'a bot check' : `HTTP ${agent.status}`}`).join(', ')}, though robots.txt lets ${turned.length === 1 ? 'it' : 'them'} in. That is usually a firewall or CDN rule, such as Cloudflare's AI crawler setting.`,
            }
          : {
              level: 'pass',
              title: 'AI agents get the same home page as a browser',
              detail: `We asked as ${state.agents.map((agent) => agent.agent).join(', ')}, and none got a block or bot check.`,
            },
      )
    }
  }
  getIn.push(...getInMore(state))
  getIn.push(...sitemapRobotsChecks(state))
  const second = state.chrome2?.result
  if (second?.state === 'done' && second.blocked)
    getIn.push({
      level: 'fail',
      title: `A real browser from a data centre was turned away from your ${where2}`,
      detail: `Chrome loading it from Google's servers got ${second.blocked}. Agents that reach your home page may still be stopped there.`,
      page: second.url,
    })

  // 2. Find the job.
  const find: ReadinessCheck[] = []
  const landed = state.home
    ? new URL(state.home.url).hostname.replace(/^www\./, '')
    : state.site
  if (state.home && landed !== state.site)
    find.push({
      level: 'warn',
      title: `Your home page sent us to ${landed}`,
      detail: `A browser asking from a data centre landed on ${landed}, not ${state.site}. If that page is thinner than your home page, agents see less of your site.`,
      page: state.home.url,
    })
  if (state.home?.page) {
    const found = state.jobs.map((job) => JOB_NAMES[job.kind as AgentJobKind])
    find.push(
      state.jobs.length
        ? {
            level: 'pass',
            title: `Found ${count(state.jobs.length, 'job page')} linked from your home page`,
            detail: `Your ${found.join(', ')} ${state.jobs.length === 1 ? 'page is' : 'pages are'} linked in the HTML the server sends, so an agent can follow ${state.jobs.length === 1 ? 'it' : 'them'} without running scripts.`,
          }
        : {
            level: 'fail',
            title:
              'No pricing, sign-up, contact, product or cart page linked from your home page',
            detail: state.home.page.scriptShell
              ? 'Your home page is built by scripts, so its links are missing from the HTML an agent reads first.'
              : "An agent has to guess where to go. Link your main job pages from the home page's HTML.",
          },
    )
    for (const job of state.jobs) {
      if (job.status === 429)
        find.push({
          level: 'unknown',
          title: `Your ${JOB_NAMES[job.kind as AgentJobKind]} page asked us to slow down`,
          detail:
            'It answered HTTP 429, a rate limit, usually set off by our own requests. Run the check again in a minute.',
          page: job.url,
        })
      else if (job.status !== 200 || job.error)
        find.push({
          level: 'fail',
          title: `Your ${JOB_NAMES[job.kind as AgentJobKind]} page didn't load`,
          detail: job.error ?? `It answered HTTP ${job.status}.`,
          page: job.url,
        })
      else if (job.noindex && job.kind !== 'signup' && job.kind !== 'cart')
        find.push({
          level: 'warn',
          title: `Your ${JOB_NAMES[job.kind as AgentJobKind]} page is noindex`,
          detail:
            'Agents can open it, but AI search has less reason to send them there.',
          page: job.url,
        })
    }
    if (state.soft404 === 'soft')
      find.push({
        level: 'warn',
        title: 'A page that does not exist answers as if it does',
        detail:
          'We asked for a made-up address and got HTTP 200, so an agent may take an empty page for real content.',
      })
    else if (state.soft404 === 'ok')
      find.push({
        level: 'pass',
        title: 'Missing pages answer 404',
        detail: 'A made-up address got a proper not found answer.',
      })
    find.push(
      state.robots.sitemap
        ? {
            level: 'info',
            title: 'robots.txt lists a sitemap',
            detail: 'Agents and crawlers can find pages your links miss.',
          }
        : {
            level: 'info',
            title: 'robots.txt lists no sitemap',
            detail:
              'A sitemap in robots.txt helps agents find pages your links miss.',
          },
    )
    if (state.samples.length) {
      const read = state.samples.filter((item) => item.page)
      const limited = state.samples.filter((item) => item.status === 429)
      find.push({
        level: limited.length ? 'unknown' : 'info',
        title: read.length
          ? `Sampled ${count(read.length, 'more product page')}`
          : "We couldn't sample more product pages",
        detail: `Found from your links and sitemap, to judge your products on more than one page.${limited.length ? ` ${count(limited.length, 'page')} asked us to slow down, so we couldn't read ${limited.length === 1 ? 'it' : 'them'}.` : ''}`,
        page: read[0]?.url,
      })
    }
    find.push(...findMore(state, pages))
  }

  // 3. Read what it compares.
  const read: ReadinessCheck[] = []
  for (const item of pages) {
    if (item.page.scriptShell || item.page.words < 60)
      read.push({
        level: 'fail',
        title: `${item.kind === 'home' ? 'Your home page' : `Your ${JOB_NAMES[item.kind as AgentJobKind]} page`} is built by scripts`,
        detail: `The HTML the server sends has ${count(item.page.words, 'word')}. Agents that fetch pages, such as ChatGPT-User, don't run scripts, so they see almost nothing.`,
        page: item.url,
      })
  }
  if (pages.length && !read.length)
    read.push({
      level: 'pass',
      title: 'Text is in the HTML the server sends',
      detail: `All ${count(pages.length, 'page')} we read have their text without running scripts.`,
    })
  const pricing = state.jobs.find((job) => job.kind === 'pricing' && job.page)
  if (pricing?.page)
    read.push(
      pricing.page.priceInText.length
        ? {
            level: 'pass',
            title: 'Prices show as text on your pricing page',
            detail: `Found ${pricing.page.priceInText.slice(0, 4).join(', ')}.`,
            page: pricing.url,
          }
        : {
            level: 'warn',
            title: 'No prices found as text on your pricing page',
            detail:
              'An agent comparing options reads prices from the text. Prices in images, or added by scripts, are invisible to it.',
            page: pricing.url,
          },
    )
  const products = pages.flatMap((item) =>
    item.page.products.map((product) => ({ product, item })),
  )
  const store = isStore(state, pages)
  const productPages = pages.filter(
    (item) => item.kind === 'product' && item.status === 200,
  )
  if (sells(state)) {
    const triedProducts = [...state.jobs, ...state.samples].filter(
      (item) => item.kind === 'product',
    )
    if (store && productPages.length) {
      read.push(...productPageChecks(productPages))
    } else if (store && !products.length && triedProducts.length) {
      read.push({
        level: 'unknown',
        title: "We couldn't read any of your product pages",
        detail: `${count(triedProducts.length, 'product page')} ${triedProducts.length === 1 ? 'was' : 'were'} out of reach, usually a rate limit. So we can't say whether your products have structured data. Run the check again in a few minutes.`,
        page: triedProducts[0]?.url,
      })
    } else if (!products.length) {
      read.push(
        store
          ? {
              level: 'fail',
              title: 'No product structured data found',
              detail:
                'Product structured data with a price, currency and stock lets an agent read what you sell without guessing from the page.',
              page: state.jobs.find((job) => job.kind === 'product')?.url,
            }
          : {
              level: 'warn',
              title: 'Your plans have no structured data',
              detail:
                'Offer structured data with each plan’s price and currency, on a SoftwareApplication or Product, lets an agent compare plans without guessing from the page.',
              page: pricing?.url,
            },
      )
    } else {
      const { product, item } = products[0] as (typeof products)[number]
      const missing = [
        !product.price && 'price',
        !product.currency && 'currency',
        product.type === 'product' && !product.availability && 'stock',
      ].filter(Boolean)
      const what =
        product.type === 'product'
          ? 'Product structured data'
          : 'Plan structured data'
      read.push(
        missing.length
          ? {
              level: 'fail',
              title: `${what} has no ${missing.join(' or ')}`,
              detail: `${product.name ?? 'The product'} is marked up, but an agent can't compare it without these.`,
              page: item.url,
            }
          : {
              level: 'pass',
              title: `${what} has a price and currency${product.type === 'product' ? ' and stock' : ''}`,
              detail: `${product.name ?? 'The product'} costs ${product.price} ${product.currency}${product.availability ? `, ${product.availability}` : ''}.`,
              page: item.url,
            },
      )
      if (product.price && item.page.priceInText.length)
        read.push(
          priceShown(product.price, item.page.priceInText)
            ? {
                level: 'pass',
                title: 'The structured price matches the page',
                detail: `${product.price} ${product.currency ?? ''} shows on the page as text.`,
                page: item.url,
              }
            : {
                level: 'warn',
                title: "The structured price doesn't match the page",
                detail: `Structured data says ${product.price}, the page shows ${item.page.priceInText.slice(0, 3).join(', ')}. An agent may pick the wrong one.`,
                page: item.url,
              },
        )
    }
    const policy =
      !store ||
      products.some(({ product: p }) => p.returns || p.shipping) ||
      pages.some((p) => p.page.returnsPolicyLink)
    if (store)
      read.push(
        policy
          ? {
              level: 'pass',
              title: 'Shipping or returns are easy to find',
              detail: 'In structured data or linked from the page.',
            }
          : {
              level: 'warn',
              title: 'No shipping or returns details found',
              detail:
                'Agents check these before they buy. Add them to your product structured data or link the policy from product pages.',
            },
      )
  }
  if (state.home?.page)
    read.push(
      state.home.page.organization
        ? {
            level: 'pass',
            title: 'Organization structured data names the official site',
            detail:
              'An agent can tell your site from a reseller using your name.',
          }
        : {
            level: 'warn',
            title: 'No Organization structured data on your home page',
            detail:
              'It tells an agent this is the official site, not a reseller or copy.',
          },
    )
  const invalid = pages.filter((item) => item.page.invalidJsonLd > 0)
  if (invalid.length)
    read.push({
      level: 'fail',
      title: "Some structured data doesn't parse",
      detail:
        'Agents lose facts such as price and author and guess from the text instead.',
      page: invalid[0]?.url,
    })
  else if (pages.length)
    read.push({
      level: 'pass',
      title: 'All structured data parses',
      detail: `On the ${count(pages.length, 'page')} we read.`,
    })
  read.push(...readMore(pages))

  // 4. Fill the form.
  const fill: ReadinessCheck[] = []
  const forms = pages.flatMap((item) =>
    item.page.forms
      .filter(
        (form) => form.purpose !== 'search' && form.purpose !== 'newsletter',
      )
      .map((form) => ({ form, item })),
  )
  if (pages.length && !forms.length) {
    fill.push({
      level: 'unknown',
      title: 'No sign-up, contact or checkout form in the HTML',
      detail:
        'Either the forms are added by scripts or live on pages we did not reach. The real browser test checks the forms on your home page after scripts run.',
    })
  }
  for (const { form, item } of forms.slice(0, 4)) {
    const name = `${form.purpose === 'other' ? 'The' : `The ${form.purpose}`} form on ${path(item.url)}`
    const unlabelled = form.fields.filter((field) => !field.labelled)
    const unfilled = form.fields.filter((field) => !fillsField(field))
    if (unlabelled.length)
      fill.push({
        level: 'fail',
        title: `${name} has ${count(unlabelled.length, 'field')} with no label`,
        detail: `${unlabelled
          .slice(0, 3)
          .map((field) => field.label || field.type)
          .join(
            ', ',
          )}. Agents find fields by their label, the same way screen readers do.`,
        page: item.url,
      })
    if (unfilled.length)
      fill.push({
        level: 'warn',
        title: `${name} is missing autocomplete on ${count(unfilled.length, 'field')}`,
        detail: unfilled
          .slice(0, 4)
          .map(
            (field) =>
              `${field.kind} should have autocomplete="${field.expected}"`,
          )
          .join(', ')
          .concat('. Agents and browsers fill saved details from these.'),
        page: item.url,
      })
    if (!form.submitNamed)
      fill.push({
        level: 'fail',
        title: `${name} has a button with no name`,
        detail: 'An agent has to guess which button sends the form.',
        page: item.url,
      })
    if (!unlabelled.length && !unfilled.length && form.submitNamed)
      fill.push({
        level: 'pass',
        title: `${name} is easy to fill`,
        detail: `${count(form.fields.length, 'field')}, each with a label and the right autocomplete, and a named button.`,
        page: item.url,
      })
  }
  const captcha = pages.find(
    (item) => item.page.captchas.length && item.page.forms.length,
  )
  if (captcha)
    fill.push({
      level: 'warn',
      title: `${captcha.page.captchas.join(', ')} on ${path(captcha.url)}`,
      detail:
        'A captcha may stop an agent finishing the form. It is often the right call for spam, so weigh it against the visitors who now send an agent.',
      page: captcha.url,
    })
  else if (forms.length)
    fill.push({
      level: 'pass',
      title: 'No captcha on your forms',
      detail: 'Nothing in the HTML stops an agent sending them.',
    })
  const unnamed = pages.reduce(
    (sum, item) => sum + item.page.unnamedControls,
    0,
  )
  const namedInChrome =
    chrome.state === 'done' &&
    chrome.audits['button-name']?.score === 1 &&
    chrome.audits['link-name']?.score === 1
  if (unnamed > 0)
    fill.push(
      namedInChrome
        ? {
            level: 'info',
            title: `${count(unnamed, 'link or button', 'links or buttons')} get their names from scripts`,
            detail:
              'They have no name in the HTML the server sends, but Chrome found names after scripts ran. Agents that run scripts are fine. Agents that only fetch the HTML see empty controls.',
          }
        : {
            level: 'warn',
            title: `${count(unnamed, 'link or button', 'links or buttons')} with no name`,
            detail:
              'Usually an icon with no text or label. An agent sees an empty control and can only guess what it does.',
          },
    )
  else if (pages.length)
    fill.push({
      level: 'pass',
      title: 'Every link and button has a name',
      detail: 'In the HTML of the pages we read.',
    })
  if (chrome.state === 'done') {
    const tree = chrome.audits['agent-accessibility-tree']
    if (tree && tree.score !== null)
      fill.push(
        tree.score >= 1
          ? {
              level: 'pass',
              title: 'The accessibility tree is well formed in Chrome',
              detail:
                'Lighthouse found nothing wrong with the names, labels and roles agents use to find and press things.',
            }
          : {
              level: 'fail',
              title: 'The accessibility tree has problems in Chrome',
              detail: `Lighthouse's agentic browsing check failed on ${count(tree.items, 'element')}. Agents use this tree to find and press things.`,
            },
      )
  }
  if (pages.length) fill.push(...fillMore(pages, runs))

  // 5. Pay. Skipped only when we found nothing to pay for.
  const pay = pages.length && sells(state) ? payChecks(pages, store) : []

  // 6. Sign up and pay on its own, for sites built for agents.
  const self = selfServeChecks(
    state,
    pages,
    pages.length > 0 && sells(state),
    store,
  )

  // 7. Nothing steers the agent.
  const steer: ReadinessCheck[] = []
  for (const item of pages)
    for (const found of item.page.hidden.slice(0, 2))
      steer.push({
        level: 'fail',
        title: `Hidden instruction to AI in ${found.where === 'HTML comment' ? 'an HTML comment' : `a ${found.where}`}`,
        detail: `"${found.text}". Visitors can't see it. If nobody on your site wrote it, treat it as a hack.`,
        page: item.url,
      })
  if (pages.length && !steer.length)
    steer.push({
      level: 'pass',
      title: 'No hidden instructions to AI',
      detail: `None of the ${count(pages.length, 'page')} we read hides text telling an AI what to do.`,
    })

  const done = Boolean(state.home) && state.jobsRead
  const steps: ReadinessStep[] = [
    {
      id: 'in',
      title: 'Agents can get in',
      state: state.home
        ? stateOf(getIn, chromeWaiting || !state.jobsRead)
        : 'waiting',
      summary: '',
      checks: state.home ? getIn : [],
    },
    {
      id: 'find',
      title: 'Agents can find the job',
      state: done ? stateOf(find) : 'waiting',
      summary: '',
      checks: done ? find : [],
    },
    {
      id: 'read',
      title: 'Agents can read what they compare',
      state: done ? stateOf(read) : 'waiting',
      summary: '',
      checks: done ? read : [],
    },
    {
      id: 'fill',
      title: 'Agents can fill the form',
      state: done ? stateOf(fill, chromeWaiting) : 'waiting',
      summary: '',
      checks: done ? fill : [],
    },
    {
      id: 'pay',
      title: 'Agents can pay',
      state: done ? (sells(state) ? stateOf(pay) : 'na') : 'waiting',
      summary: '',
      checks: done ? pay : [],
    },
    {
      id: 'self',
      title: 'Agents can sign up and pay on their own',
      state: done ? (state.selfServe ? stateOf(self) : 'na') : 'waiting',
      summary: '',
      checks: done ? self : [],
    },
    {
      id: 'steer',
      title: 'Nothing on the page steers the agent',
      state: done ? stateOf(steer) : 'waiting',
      summary: '',
      checks: done ? steer : [],
    },
  ]
  for (const step of steps) step.summary = summaryOf(step)
  return steps
}

function summaryOf(step: ReadinessStep): string {
  if (step.state === 'waiting' && !step.checks.length) return 'Checking…'
  if (step.state === 'na')
    return step.id === 'self'
      ? "Your site publishes no llms.txt, Markdown copy or agent files, so it doesn't look built for agents to use. We skipped this step."
      : 'We found no prices, plans, products or checkout, so we skipped this step.'
  const fails = step.checks.filter((check) => check.level === 'fail').length
  const warns = step.checks.filter((check) => check.level === 'warn').length
  const unknown = step.checks.filter(
    (check) => check.level === 'unknown',
  ).length
  const parts = [
    fails ? `${count(fails, 'problem')} to fix` : '',
    warns ? `${count(warns, 'thing')} to check` : '',
    unknown ? `${count(unknown, 'thing')} we couldn't check` : '',
  ].filter(Boolean)
  if (parts.length && step.state !== 'unknown')
    return `${parts.join(', ')}.`.replace(/^./, (c) => c.toUpperCase())
  if (step.state === 'unknown') return "Couldn't check."
  if (step.state === 'waiting') return 'Waiting for the real browser…'
  return 'Nothing in the way.'
}

const SHORT: Record<ReadinessStep['id'], string> = {
  in: 'getting in',
  find: 'finding the job',
  read: 'reading prices and facts',
  fill: 'filling forms',
  pay: 'paying',
  self: 'signing up without help',
  steer: 'hidden instructions',
}

function list(items: string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

// The one sentence: how far an agent gets, and where it stops.
export function sentenceOf(site: string, steps: ReadinessStep[]): string {
  const counted = steps.filter(
    (step) => step.state !== 'na' && step.state !== 'waiting',
  )
  const stop = counted.find((step) => step.state === 'no')
  const partly = counted.filter((step) => step.state === 'partly')
  const stopWords: Record<ReadinessStep['id'], string> = {
    in: 'gets turned away at the door',
    find: "can't find your job pages",
    read: "can't read what it needs to compare",
    fill: 'gets stuck on your forms',
    pay: "can't find a way to pay",
    self: 'has to hand back to the person to sign up or pay',
    steer: 'meets hidden instructions trying to steer it',
  }
  if (stop) {
    const before = counted
      .slice(0, counted.indexOf(stop))
      .filter((step) => step.state === 'yes' || step.state === 'partly')
    const around = before.some((step) => step.id === 'find')
      ? ' and find its way around'
      : ''
    return before.length
      ? `An agent can get into ${site}${around}, but ${stopWords[stop.id]}.`
      : `An agent visiting ${site} ${stopWords[stop.id]}.`
  }
  if (partly.length)
    return `An agent can use ${site}. Tidy up ${list(partly.map((step) => SHORT[step.id]))} to make it easier.`
  return `Nothing we checked stops an agent using ${site}.`
}
