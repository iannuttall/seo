// What an agent that browses, books and buys for a person can find on one
// page from its server HTML: the links to the job pages, the forms it would
// fill, what stops it (a captcha), how it could pay, and the prices and
// product facts it compares. Wallet, captcha and platform detection look for
// known scripts and markup, so they are heuristics: nothing found is "not
// found", never "none".
import { type CheerioAPI, load } from 'cheerio'
import {
  type HiddenInstruction,
  hiddenInstructions,
} from './hidden-instructions.js'

export type AgentJobKind = 'pricing' | 'signup' | 'contact' | 'product' | 'cart'

export type AgentField = {
  // What the field asks for, when its name says so.
  kind: string | null
  label: string
  labelled: boolean
  autocomplete: string | null
  // The autocomplete token agents and browsers use to fill this kind.
  expected: string | null
  type: string
}

export type AgentForm = {
  purpose:
    | 'sign-up'
    | 'sign-in'
    | 'contact'
    | 'checkout'
    | 'newsletter'
    | 'search'
    | 'other'
  fields: AgentField[]
  submitNamed: boolean
}

export type AgentProduct = {
  name: string | null
  price: string | null
  currency: string | null
  availability: string | null
  shipping: boolean
  returns: boolean
}

export type AgentPage = {
  words: number
  // Little text and an app root such as <div id="root">, so scripts build it.
  scriptShell: boolean
  links: Array<{ url: string; text: string }>
  forms: AgentForm[]
  captchas: string[]
  wallets: string[]
  platform: string | null
  priceInText: string[]
  products: AgentProduct[]
  schemaTypes: string[]
  invalidJsonLd: number
  organization: boolean
  returnsPolicyLink: boolean
  shippingPolicyLink: boolean
  unnamedControls: number
  hidden: HiddenInstruction[]
}

// Bounds on what one page can add to the result.
const MAX_LINKS = 600
const MAX_FORMS = 8
const MAX_FIELDS = 30

const JOB_PATHS: Array<[AgentJobKind, RegExp]> = [
  [
    'pricing',
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:pricing|plans|price|prices)\/?$/i,
  ],
  [
    'signup',
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:signup|sign-up|register|join|get-started|getstarted|start|trial|free-trial|create-account|account\/register)\/?$/i,
  ],
  [
    'contact',
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:contact|contact-us|demo|book|book-a-demo|booking|bookings|book-now|reserve|reservations|appointments?|schedule|request-a-demo|get-a-quote|quote)\/?$/i,
  ],
  [
    'product',
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:products?|p|item|shop\/p)\/[^/]+\/?$/i,
  ],
  ['cart', /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:cart|basket|bag|checkout)\/?$/i],
]

const JOB_TEXT: Array<[AgentJobKind, RegExp]> = [
  ['pricing', /^(?:pricing|plans|plans (?:and|&) pricing|see pricing)$/i],
  [
    'signup',
    /^(?:sign up|signup|get started|start (?:for )?free|try (?:it )?(?:for )?free|start (?:your )?free trial|create (?:an )?account|register|join(?: now)?)$/i,
  ],
  [
    'contact',
    /^(?:contact(?: us)?|book a demo|get a demo|request a demo|book now|book (?:a |an )?\w+|make a booking|reserve|get a quote)$/i,
  ],
  ['cart', /^(?:cart|basket|bag|checkout|view cart)$/i],
]

// The job a link leads to, from its path first, then its text.
export function agentJobKind(url: string, text: string): AgentJobKind | null {
  let path: string
  try {
    path = new URL(url).pathname
  } catch {
    return null
  }
  for (const [kind, pattern] of JOB_PATHS) if (pattern.test(path)) return kind
  const label = text.replace(/\s+/g, ' ').trim()
  for (const [kind, pattern] of JOB_TEXT) if (pattern.test(label)) return kind
  return null
}

// Field kinds by name, id, type or placeholder, with the autocomplete token
// that fills each. Order matters: card fields before name fields.
const FIELD_KINDS: Array<[string, RegExp, string]> = [
  [
    'card number',
    /\b(?:card|cc)[-_ ]?(?:number|num|no)\b|\bcardnumber\b/i,
    'cc-number',
  ],
  [
    'card expiry',
    /\b(?:exp(?:iry|iration)?(?:[-_ ]?date)?|cc[-_ ]?exp)\b/i,
    'cc-exp',
  ],
  ['card code', /\b(?:cvc|cvv|csc|security[-_ ]?code)\b/i, 'cc-csc'],
  ['email', /e-?mail/i, 'email'],
  ['password', /pass(?:word)?|pwd/i, 'current-password'],
  ['phone', /\b(?:phone|tel|mobile|telephone)\b/i, 'tel'],
  [
    'first name',
    /\b(?:first|given)[-_ ]?name\b|\bfname\b|\bfirstname\b/i,
    'given-name',
  ],
  [
    'last name',
    /\b(?:last|family|sur)[-_ ]?name\b|\blname\b|\blastname\b|\bsurname\b/i,
    'family-name',
  ],
  ['name', /^(?:full[-_ ]?)?name$|\b(?:full|your)[-_ ]?name\b/i, 'name'],
  [
    'postcode',
    /\b(?:post[-_ ]?code|zip(?:[-_ ]?code)?|postal[-_ ]?code)\b/i,
    'postal-code',
  ],
  [
    'address',
    /\b(?:address(?:[-_ ]?(?:line)?[-_ ]?1)?|street)\b/i,
    'address-line1',
  ],
  ['city', /\b(?:city|town|locality)\b/i, 'address-level2'],
  ['country', /\bcountry\b/i, 'country'],
  [
    'company',
    /\b(?:company|organi[sz]ation|business)(?:[-_ ]?name)?\b/i,
    'organization',
  ],
]

// Tokens that fill the same kind of field. A sign-up password is a new one.
const ACCEPTED: Record<string, string[]> = {
  'current-password': ['current-password', 'new-password'],
  name: ['name', 'given-name', 'family-name'],
  'address-line1': ['address-line1', 'street-address', 'address-line2'],
  'cc-exp': ['cc-exp', 'cc-exp-month', 'cc-exp-year'],
  country: ['country', 'country-name'],
}

const SKIPPED_INPUTS = new Set([
  'hidden',
  'submit',
  'button',
  'image',
  'reset',
  'checkbox',
  'radio',
  'file',
  'range',
  'color',
])

// A captcha counts only when the page loads its script or places its
// widget, not when a script merely names it.
const CAPTCHAS: Array<[string, RegExp, string]> = [
  [
    'reCAPTCHA',
    /google\.com\/recaptcha\/|recaptcha\/(?:api|enterprise)\.js/i,
    '.g-recaptcha',
  ],
  ['hCaptcha', /(?:js\.)?hcaptcha\.com\/1\/api\.js/i, '.h-captcha'],
  [
    'Cloudflare Turnstile',
    /challenges\.cloudflare\.com\/turnstile/i,
    '.cf-turnstile',
  ],
  ['Arkose Labs', /arkoselabs\.com|funcaptcha/i, '#arkose, [data-arkose]'],
  ['Friendly Captcha', /friendlycaptcha/i, '.frc-captcha'],
]

const WALLETS: Array<[string, RegExp]> = [
  [
    'Shop Pay',
    /shop-pay|shopify-payment-button|shopify-accelerated-checkout|\bshop_pay\b|shop\.app\/pay/i,
  ],
  [
    'Link by Stripe',
    /js\.stripe\.com\/v3|stripe-link|link\.com\/|data-stripe/i,
  ],
  [
    'Google Pay',
    /pay\.google\.com\/gp\/p\/js\/pay\.js|google-pay|gpay-button/i,
  ],
  ['Apple Pay', /apple-pay|ApplePaySession/i],
  [
    'PayPal',
    /paypal\.com\/sdk\/js|paypalobjects\.com|paypal-button|data-paypal/i,
  ],
  ['Amazon Pay', /static-[a-z]+\.payments-amazon\.com|amazon-pay/i],
  ['Klarna', /js\.klarna\.com|klarna-placement/i],
]

const PLATFORMS: Array<[string, RegExp]> = [
  ['Shopify', /cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i],
  ['WooCommerce', /woocommerce|wc-block|\/wc-ajax/i],
  ['BigCommerce', /cdn\d*\.bigcommerce\.com|bigcommerce/i],
  ['Magento', /mage\/cookies|Magento_|requirejs-config\.js/i],
  ['Squarespace', /static1\.squarespace\.com|squarespace-cdn/i],
  ['Wix', /static\.wixstatic\.com|wix-bolt/i],
  ['Webflow', /webflow\.(?:js|com)|data-wf-site/i],
  ['Framer', /framerusercontent\.com|framer\.com\/m\//i],
]

const PRICE =
  /(?:[$£€¥₹]\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{2})?\s?(?:USD|EUR|GBP|CAD|AUD)\b)/g

const ORGANIZATION_TYPES = new Set([
  'Organization',
  'Corporation',
  'LocalBusiness',
  'OnlineStore',
  'OnlineBusiness',
  'Store',
  'NGO',
])

function sameSite(a: URL, b: URL): boolean {
  return a.hostname.replace(/^www\./, '') === b.hostname.replace(/^www\./, '')
}

function text(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim()
}

function fieldLabel($: CheerioAPI, element: Parameters<CheerioAPI>[0]): string {
  const node = $(element)
  const id = node.attr('id')
  const byFor = id
    ? text(
        $(`label[for="${id.replace(/"/g, '\\"')}"]`)
          .first()
          .text(),
      )
    : ''
  const wrapped = text(node.closest('label').text())
  const labelledBy = (node.attr('aria-labelledby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((ref) =>
      text(
        $(`[id="${ref.replace(/"/g, '\\"')}"]`)
          .first()
          .text(),
      ),
    )
    .join(' ')
  return (
    byFor ||
    wrapped ||
    text(node.attr('aria-label')) ||
    text(labelledBy) ||
    text(node.attr('title'))
  )
}

function readField(
  $: CheerioAPI,
  element: Parameters<CheerioAPI>[0],
): AgentField | null {
  const node = $(element)
  const tag = (element as { tagName?: string }).tagName ?? ''
  const type =
    tag === 'input' ? (node.attr('type') ?? 'text').toLowerCase() : tag
  if (SKIPPED_INPUTS.has(type)) return null
  const label = fieldLabel($, element)
  const hints = [
    node.attr('name'),
    node.attr('id'),
    node.attr('placeholder'),
    label,
    type === 'email' || type === 'tel' || type === 'password' ? type : '',
  ]
    .filter(Boolean)
    .join(' ')
  const match = FIELD_KINDS.find(([, pattern]) => pattern.test(hints))
  const autocomplete = text(node.attr('autocomplete')).toLowerCase() || null
  return {
    kind: match?.[0] ?? null,
    label: label || text(node.attr('placeholder')) || text(node.attr('name')),
    labelled: Boolean(label),
    autocomplete,
    expected: match?.[2] ?? null,
    type,
  }
}

// Whether a field's autocomplete fills what it asks for. Section and
// shipping or billing prefixes are allowed before the token.
export function fillsField(field: AgentField): boolean {
  if (!field.expected) return true
  const tokens = (field.autocomplete ?? '').split(/\s+/)
  const accepted = ACCEPTED[field.expected] ?? [field.expected]
  return tokens.some((token) => accepted.includes(token))
}

function formPurpose(
  fields: AgentField[],
  words: string,
): AgentForm['purpose'] {
  const kinds = new Set(fields.map((field) => field.kind))
  if (kinds.has('card number')) return 'checkout'
  if (fields.length === 1 && fields[0]?.type === 'search') return 'search'
  if (/\bsearch\b/i.test(words) && fields.length <= 2 && !kinds.has('email'))
    return 'search'
  if (kinds.has('password')) {
    return /\b(?:log ?in|sign ?in)\b/i.test(words) &&
      !/\b(?:sign ?up|register|create)\b/i.test(words)
      ? 'sign-in'
      : 'sign-up'
  }
  // An email box on its own is a newsletter sign-up, whatever it's called.
  if (
    (fields.length === 1 && kinds.has('email')) ||
    (/\b(?:subscribe|newsletter)\b/i.test(words) && fields.length <= 2)
  )
    return 'newsletter'
  if (
    fields.some((field) => field.type === 'textarea') ||
    /\b(?:contact|message|demo|book|enquir|inquir|quote)/i.test(words)
  )
    return 'contact'
  if (/\b(?:sign ?up|register|get started|create account|start)\b/i.test(words))
    return 'sign-up'
  return 'other'
}

function jsonLdNodes(value: unknown, out: Record<string, unknown>[]): void {
  if (out.length > 200) return
  if (Array.isArray(value)) {
    for (const item of value) jsonLdNodes(item, out)
    return
  }
  if (!value || typeof value !== 'object') return
  const node = value as Record<string, unknown>
  if (node['@type']) out.push(node)
  for (const key of ['@graph', 'mainEntity', 'itemListElement', 'item'])
    if (node[key]) jsonLdNodes(node[key], out)
}

function typesOf(node: Record<string, unknown>): string[] {
  const type = node['@type']
  return (Array.isArray(type) ? type : [type])
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.replace(/^https?:\/\/schema\.org\//, ''))
}

function first(value: unknown): Record<string, unknown> | null {
  const item = Array.isArray(value) ? value[0] : value
  return item && typeof item === 'object'
    ? (item as Record<string, unknown>)
    : null
}

function scalar(value: unknown): string | null {
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string' && value.trim()) return value.trim()
  return null
}

function readProduct(node: Record<string, unknown>): AgentProduct {
  const offers = first(node.offers)
  const offer =
    offers && typesOf(offers).includes('AggregateOffer')
      ? { ...offers, price: offers.lowPrice ?? offers.price }
      : offers
  return {
    name: scalar(node.name),
    price: scalar(offer?.price),
    currency: scalar(offer?.priceCurrency),
    availability:
      scalar(offer?.availability)?.replace(/^https?:\/\/schema\.org\//, '') ??
      null,
    shipping: Boolean(offer?.shippingDetails),
    returns: Boolean(
      offer?.hasMerchantReturnPolicy ?? node.hasMerchantReturnPolicy,
    ),
  }
}

// Reads one page's server HTML, before any script runs.
export function readAgentPage(html: string, pageUrl: string): AgentPage {
  const $ = load(html)
  const base = new URL(pageUrl)
  const hidden = hiddenInstructions($) ?? []
  const raw = html.slice(0, 2_000_000)

  const scripts = $('script[src]')
    .toArray()
    .map((element) => $(element).attr('src') ?? '')
    .join(' ')
  const captchas = CAPTCHAS.filter(
    ([, src, widget]) => src.test(scripts) || $(widget).length > 0,
  ).map(([name]) => name)
  const wallets = WALLETS.filter(([, pattern]) => pattern.test(raw)).map(
    ([name]) => name,
  )
  const platform =
    PLATFORMS.find(([, pattern]) => pattern.test(raw))?.[0] ?? null

  const schemaTypes = new Set<string>()
  const products: AgentProduct[] = []
  let invalidJsonLd = 0
  let organization = false
  $('script[type="application/ld+json"]').each((_, element) => {
    let parsed: unknown
    try {
      parsed = JSON.parse($(element).text())
    } catch {
      invalidJsonLd += 1
      return
    }
    const nodes: Record<string, unknown>[] = []
    jsonLdNodes(parsed, nodes)
    for (const node of nodes) {
      const types = typesOf(node)
      for (const type of types) schemaTypes.add(type)
      if (types.some((type) => ORGANIZATION_TYPES.has(type)))
        organization = true
      if (types.includes('Product') || types.includes('ProductGroup')) {
        if (products.length < 10) products.push(readProduct(node))
      }
    }
  })

  const links: AgentPage['links'] = []
  const seen = new Set<string>()
  let returnsPolicyLink = false
  let shippingPolicyLink = false
  $('a[href]').each((_, element) => {
    if (links.length >= MAX_LINKS) return false
    const node = $(element)
    let url: URL
    try {
      url = new URL(node.attr('href') ?? '', base)
    } catch {
      return
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return
    const label = text(node.text()) || text(node.attr('aria-label'))
    if (/\breturns?\b|\brefund/i.test(`${url.pathname} ${label}`))
      returnsPolicyLink = true
    if (/\bshipping\b|\bdelivery\b/i.test(`${url.pathname} ${label}`))
      shippingPolicyLink = true
    if (!sameSite(url, base)) return
    url.hash = ''
    const key = url.toString()
    if (seen.has(key)) return
    seen.add(key)
    links.push({ url: key, text: label.slice(0, 80) })
  })

  let unnamedControls = 0
  $('button, a[href], [role="button"]').each((_, element) => {
    const node = $(element)
    const name =
      text(node.text()) ||
      text(node.attr('aria-label')) ||
      text(node.attr('title')) ||
      text(node.find('img[alt]').attr('alt')) ||
      (node.attr('aria-labelledby') ? 'x' : '')
    if (!name) unnamedControls += 1
  })

  const forms: AgentForm[] = []
  $('form').each((_, form) => {
    if (forms.length >= MAX_FORMS) return false
    const node = $(form)
    const fields = node
      .find('input, select, textarea')
      .toArray()
      .slice(0, MAX_FIELDS)
      .map((element) => readField($, element))
      .filter((field): field is AgentField => field !== null)
    if (!fields.length) return
    const buttons = node.find(
      'button, input[type="submit"], input[type="image"]',
    )
    const buttonWords = buttons
      .toArray()
      .map(
        (button) =>
          text($(button).text()) ||
          text($(button).attr('value')) ||
          text($(button).attr('aria-label')),
      )
    const words = [
      node.attr('action'),
      node.attr('id'),
      node.attr('class'),
      node.attr('aria-label'),
      ...buttonWords,
      ...fields.map((field) => field.label),
    ].join(' ')
    forms.push({
      purpose: formPurpose(fields, words),
      fields,
      submitNamed: buttons.length === 0 || buttonWords.some(Boolean),
    })
  })

  $('script, style, noscript, template, svg').remove()
  const bodyText = text($('body').text())
  const words = bodyText ? bodyText.split(' ').length : 0
  const root = $('#root, #__next, #app, #__nuxt, [data-reactroot]').first()
  const scriptShell =
    words < 80 && root.length > 0 && text(root.text()).length < 40
  const priceInText = [...new Set(bodyText.match(PRICE) ?? [])].slice(0, 8)

  return {
    words,
    scriptShell,
    links,
    forms,
    captchas,
    wallets,
    platform,
    priceInText,
    products,
    schemaTypes: [...schemaTypes].sort(),
    invalidJsonLd,
    organization,
    returnsPolicyLink,
    shippingPolicyLink,
    unnamedControls,
    hidden,
  }
}

// Whether a structured price shows on the page as text. Both sides are
// compared as numbers, so 1,299.00 matches 1299.
export function priceShown(price: string, shown: string[]): boolean {
  const target = Number(price.replace(/,/g, ''))
  if (!Number.isFinite(target)) return false
  return shown.some((item) => {
    const value = Number(item.replace(/[^\d.]/g, ''))
    return Number.isFinite(value) && Math.abs(value - target) < 0.005
  })
}
