// The six steps of the agent readiness checker, and the one sentence that
// says where an agent stops, from what the Worker has read so far.
import {
  type AgentJobKind,
  type AgentPage,
  fillsField,
  priceShown,
} from '@seo/core/agent-page'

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
  id: 'in' | 'find' | 'read' | 'fill' | 'pay' | 'steer'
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
        { score: number | null; mode: string; title: string; items: number }
      >
      webmcpTools: string[]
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
}

export type AgentReadinessSnapshot = {
  site: string
  done: boolean
  sentence: string
  steps: ReadinessStep[]
  pages: Array<{ kind: string; url: string; status: number | null }>
  chrome: { state: ChromeResult['state']; note: string }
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
    state.jobs.some((job) => job.kind === 'product' || job.kind === 'cart') ||
    pages.some(
      (item) =>
        (item?.page?.products.length ?? 0) > 0 ||
        (item?.page?.wallets.length ?? 0) > 0 ||
        STORES.has(item?.page?.platform ?? ''),
    )
  )
}

// The six steps from what has been read so far.
export function buildSteps(state: State): ReadinessStep[] {
  const pages = [state.home, ...state.jobs].filter(
    (item): item is Fetched & { page: AgentPage } => Boolean(item?.page),
  )
  const chrome = state.chrome
  const chromeWaiting = chrome.state === 'waiting'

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
      else if (job.noindex)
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
  if (sells(state)) {
    if (!products.length) {
      read.push({
        level: 'fail',
        title: 'No product structured data found',
        detail:
          'Product structured data with a price, currency and stock lets an agent read what you sell without guessing from the page.',
        page: state.jobs.find((job) => job.kind === 'product')?.url,
      })
    } else {
      const { product, item } = products[0] as (typeof products)[number]
      const missing = [
        !product.price && 'price',
        !product.currency && 'currency',
        !product.availability && 'stock',
      ].filter(Boolean)
      read.push(
        missing.length
          ? {
              level: 'fail',
              title: `Product structured data has no ${missing.join(' or ')}`,
              detail: `${product.name ?? 'The product'} is marked up, but an agent can't compare it without these.`,
              page: item.url,
            }
          : {
              level: 'pass',
              title: 'Product structured data has price, currency and stock',
              detail: `${product.name ?? 'The product'}: ${product.price} ${product.currency}, ${product.availability}.`,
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
      const policy =
        products.some(({ product: p }) => p.returns || p.shipping) ||
        pages.some((p) => p.page.returnsPolicyLink)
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
  const unnamed = pages.reduce(
    (sum, item) => sum + item.page.unnamedControls,
    0,
  )
  if (unnamed > 0)
    fill.push({
      level: 'warn',
      title: `${count(unnamed, 'link or button', 'links or buttons')} with no name`,
      detail:
        'Usually an icon with no text or label. An agent sees an empty control and can only guess what it does.',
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
    for (const [id, label] of [
      ['label', 'Form fields without labels after scripts run'],
      ['button-name', 'Buttons without names after scripts run'],
      ['autocomplete-valid', 'Invalid autocomplete values'],
    ] as const) {
      const audit = chrome.audits[id]
      if (audit && audit.score !== null && audit.score < 1)
        fill.push({
          level: 'fail',
          title: label,
          detail: `Chrome found ${count(audit.items, 'element')} on your home page.`,
        })
    }
    const cls = chrome.audits['cumulative-layout-shift']
    if (cls && cls.score !== null && cls.score < 0.9)
      fill.push({
        level: 'warn',
        title: 'The page jumps while it loads',
        detail:
          'An agent can click the wrong thing when buttons move under it.',
      })
  }

  // 5. Pay.
  const pay: ReadinessCheck[] = []
  if (pages.length && !sells(state)) {
    // Nothing to pay for.
  } else if (pages.length) {
    const wallets = [...new Set(pages.flatMap((item) => item.page.wallets))]
    pay.push(
      wallets.length
        ? {
            level: 'pass',
            title: `Found ${wallets.join(', ')}`,
            detail:
              'Muse and Claude Duet pay with Link by Stripe or Shop Pay, and other agents with a saved card or Google Pay, so a wallet they carry lets them check out without typing card details.',
          }
        : {
            level: 'warn',
            title: 'No wallet agents carry was found',
            detail:
              'We looked for Shop Pay, Link by Stripe, Google Pay, Apple Pay and PayPal on the pages we read. Checkout itself often needs a cart, so it may be there and out of reach.',
          },
    )
    const platform = pages.find((item) => item.page.platform)?.page.platform
    if (platform)
      pay.push({
        level: 'info',
        title: `Built on ${platform}`,
        detail:
          platform === 'Shopify'
            ? 'Shopify stores get Shop Pay and agent checkout through Shopify Catalog by default.'
            : `Check what ${platform} offers for agent checkout.`,
      })
  }

  // 6. Nothing steers the agent.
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
    return 'We found no products, cart or wallet, so we skipped this step.'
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
    return `An agent can use ${site}, with ${count(partly.length, 'step')} to tidy up: ${list(partly.map((step) => SHORT[step.id]))}.`
  return `Nothing we checked stops an agent using ${site}.`
}
