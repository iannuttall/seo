import { AI_ANSWER_MAX_QUESTIONS } from './ai-answers.js'
import { bareDomain } from './domain-rating.js'
import { type Caller, CommandError } from './types.js'

// The business context of a site: what the business sells, to whom, which
// pages turn a visit into a customer and who it competes with. The person's
// agent writes it by following contextGuide, the person corrects it in chat,
// and seo next reads it to put conversion pages first and to know when to look
// again. One per Search Console property: context.json on this machine, or
// with the hosted account.

export type SiteContext = { text: string; updated_at: string }

export type ContextStore = {
  read: (site: string) => Promise<SiteContext | null>
  // Replaces the site's context.
  write: (site: string, context: SiteContext) => Promise<void>
}

export type ContextFile = { version: 1; sites: Record<string, SiteContext> }

export const CONTEXT_MAX = 8_000
// How much of the context progress reads (progress.ts).
export const PROGRESS_LIMITS = {
  pages: 25,
  searches: 30,
  questions: AI_ANSWER_MAX_QUESTIONS,
  competitors: 5,
} as const
// Days before seo next asks for the context to be checked again.
export const CONTEXT_DAYS = 90

const DAY_MS = 86_400_000

// The day the context is due to be checked again, YYYY-MM-DD.
export function contextReviewOn(context: SiteContext): string {
  return new Date(Date.parse(context.updated_at) + CONTEXT_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

export function contextIsStale(context: SiteContext, now: Date): boolean {
  const saved = Date.parse(context.updated_at)
  return (
    !Number.isFinite(saved) || now.getTime() - saved > CONTEXT_DAYS * DAY_MS
  )
}

// The text as it is kept: trimmed, and refused when empty or too long.
export function contextText(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) {
    throw new CommandError(
      'INVALID_INPUT',
      'context is empty. Nothing was saved.',
    )
  }
  if (trimmed.length > CONTEXT_MAX) {
    throw new CommandError(
      'INVALID_INPUT',
      `context is ${trimmed.length.toLocaleString('en-US')} characters; the most is ${CONTEXT_MAX.toLocaleString('en-US')}. Shorten it and save again. Nothing was saved.`,
    )
  }
  return trimmed
}

// The lines under a "## <heading>" of the context, without list markers,
// up to the next heading. Empty lines are left out.
export function headingLines(text: string, heading: string): string[] {
  const lines = text.split('\n')
  const start = lines.findIndex(
    (line) =>
      /^##\s/.test(line) && line.slice(2).trim().toLowerCase() === heading,
  )
  if (start < 0) return []
  const found: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) break
    const item = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim()
    if (item) found.push(item)
  }
  return found
}

// The context with the approved AI questions saved under "## AI questions":
// the questions already there first, word for word, then each new one that
// is not already there (compared without case or spacing). The heading is
// added at the end when the context has none. Refused when the set would
// pass PROGRESS_LIMITS.questions, so no question is dropped silently.
export function withAiQuestions(
  text: string,
  questions: string[],
): { text: string; kept: number; added: number; repeated: number } {
  const key = (question: string) =>
    question.toLowerCase().replace(/\s+/g, ' ').trim()
  const kept = headingLines(text, 'ai questions')
  const seen = new Set(kept.map(key))
  const added: string[] = []
  for (const question of questions) {
    const line = question.replace(/\s+/g, ' ').trim()
    if (!line || seen.has(key(line))) continue
    seen.add(key(line))
    added.push(line)
  }
  const total = kept.length + added.length
  if (total > PROGRESS_LIMITS.questions) {
    throw new CommandError(
      'INVALID_INPUT',
      `The business context has ${kept.length} AI questions and these add ${added.length} new ones, ${total} in all; the most is ${PROGRESS_LIMITS.questions}. Ask the person which to leave out, then save again. Nothing was saved.`,
    )
  }
  return {
    text: withSection(text, 'AI questions', [...kept, ...added]),
    kept: kept.length,
    added: added.length,
    repeated:
      questions.filter((question) => question.trim()).length - added.length,
  }
}

// The context with "## <heading>" holding these lines, in place, or added at
// the end when the context has none. No lines takes the section out.
function withSection(text: string, heading: string, items: string[]): string {
  const lines = text.split('\n')
  const start = lines.findIndex(
    (line) =>
      /^##\s/.test(line) &&
      line.slice(2).trim().toLowerCase() === heading.toLowerCase(),
  )
  const section = items.length ? [`## ${heading}`, ...items] : []
  if (start < 0) {
    return section.length ? [...lines, '', ...section].join('\n') : text
  }
  const end = lines.findIndex(
    (line, index) => index > start && /^#{1,2}\s/.test(line),
  )
  const next = end < 0 ? lines.length : end
  return [
    ...lines.slice(0, start),
    ...(section.length ? [...section, ''] : []),
    ...lines.slice(next),
  ]
    .join('\n')
    .trim()
}

// The context with "## Competitors" replaced by these domains, in order.
// A domain already listed keeps the name written beside it. No domains
// takes the section out.
export function withCompetitors(text: string, domains: string[]): string {
  const names = new Map<string, string>()
  for (const line of headingLines(text, 'competitors')) {
    const [first = '', ...rest] = line.split(/\s+/)
    const name = rest.join(' ').trim()
    if (name) names.set(bareDomain(first), name)
  }
  return withSection(
    text,
    'Competitors',
    domains.map((domain) => {
      const name = names.get(domain)
      return name ? `${domain} ${name}` : domain
    }),
  )
}

// The brand names as one RE2 regex: a search that contains any of them, as
// the reports count brand searches.
export const brandRegex = (names: string[]) =>
  names.length
    ? `(?i)(${names.map((name) => name.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&')).join('|')})`
    : undefined

// The names under "## Brand names", one per line. Whatever follows the name
// in brackets or after a dash is a note, not part of the name. The reports
// count a search that contains one of them as a brand search.
export function brandNames(text: string): string[] {
  const names = headingLines(text, 'brand names')
    .map((line) =>
      line
        .split(/\s+[(\u2013\u2014-]\s*|\s*[\u2013\u2014:]\s+/)[0]
        ?.replace(/[`"“”*]/g, '')
        .trim(),
    )
    .filter((name): name is string => Boolean(name))
  return [...new Set(names)]
}

// The domains under "## Competitors", one per line. A line that does not
// start with a domain, such as a product name, is left out.
export function contextCompetitors(text: string): string[] {
  const domains = headingLines(text, 'competitors')
    .map((line) => bareDomain(line.split(/\s/)[0]?.replace(/[`<>]/g, '') ?? ''))
    .filter((domain) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain))
  return [...new Set(domains)]
}

// The competitors saved in the business context of a research target, for
// competitors, link_gap and ai_answers counts, when the target is one of the
// person's sites.
export async function savedCompetitors(
  input: { action: string; target?: string },
  from: {
    deps: { context?: ContextStore }
    resolveSite: (target: string) => Promise<string>
  },
): Promise<string[]> {
  const { action, target } = input
  const store = from.deps.context
  const actions = ['competitors', 'link_gap', 'ai_answers']
  if (!store || !target || !actions.includes(action)) {
    return []
  }
  const site = await from.resolveSite(target).catch(() => null)
  const context = site ? await store.read(site) : null
  return context ? contextCompetitors(context.text) : []
}

// The brand names in the business context of ranked_keywords' target, when
// it is one of the person's sites.
export async function savedBrandNames(
  input: { action: string; target?: string },
  from: {
    deps: { context?: ContextStore }
    resolveSite: (target: string) => Promise<string>
  },
): Promise<string[]> {
  const store = from.deps.context
  if (!store || !input.target || input.action !== 'ranked_keywords') return []
  const site = await from.resolveSite(input.target).catch(() => null)
  const context = site ? await store.read(site).catch(() => null) : null
  return context ? brandNames(context.text) : []
}

// The paths listed under "## Conversion pages": a path or URL at the start of
// each line, as a pathname. A path ending in / or * covers every page under
// it; any other path is one page.
export type ConversionPath = { path: string; prefix: boolean }

export function conversionPaths(text: string): ConversionPath[] {
  const paths: ConversionPath[] = []
  for (const line of headingLines(text, 'conversion pages')) {
    const token = line.split(/\s/)[0]?.replace(/[`<>]/g, '')
    if (!token) continue
    let path: string | null = null
    if (token.startsWith('/')) path = token
    else if (/^https?:\/\//i.test(token)) {
      try {
        path = new URL(token.replace(/\*$/, '')).pathname
        if (token.endsWith('*')) path += '*'
      } catch {
        path = null
      }
    }
    if (!path) continue
    const prefix = path.endsWith('*') || (path.endsWith('/') && path !== '/')
    paths.push({ path: trimPath(path.replace(/\*$/, '')), prefix })
  }
  return paths
}

const trimPath = (path: string) =>
  path.length > 1 ? path.replace(/\/+$/, '') : path

// The page in an issue's subject (a URL, or "query" on a URL).
export const subjectUrl = (subject: string) =>
  subject.match(/https?:\/\/\S+/)?.[0]

// Whether an issue's subject is on a conversion page.
export function onConversionPage(
  subject: string,
  paths: ConversionPath[],
): boolean {
  if (!paths.length) return false
  const url = subjectUrl(subject)
  if (!url) return false
  let pathname: string
  try {
    pathname = trimPath(new URL(url).pathname)
  } catch {
    return false
  }
  return paths.some((page) =>
    page.prefix
      ? pathname === page.path || pathname.startsWith(`${page.path}/`)
      : pathname === page.path,
  )
}

// What makes a search or an AI question worth tracking: someone choosing
// what to buy, not someone learning a topic.
export const BUYING_SEARCHES =
  'A buying search is one a person types while choosing what to buy, such as "best <category> for <use>", "<competitor> alternative", "<product> vs <competitor>", "<category> pricing", or the category with an integration or industry. Pick the ones that fit what the business sells over the ones with the most volume, and leave out how-to and definition searches.'
export const BUYING_QUESTIONS =
  'A buying question is one a person asks while choosing, such as "What is the best <category> for <use>?", "What is a cheaper alternative to <competitor>?", "Is <product> worth it?" or "Which <category> works with <tool>?". Write them the way a buyer would ask, without the business name. Leave out how-to questions, which show who teaches the topic, not who gets recommended.'

// What the agent follows to write the context. seo next returns it when a
// site has none, or when its context is older than CONTEXT_DAYS.
export function contextGuide(site: string, call: Caller): string {
  return [
    `Write the business context for ${site}, which says what the business sells, who buys it, and which pages turn a visit into a customer. Every later step uses it to put the pages that bring customers first and to judge whether a search fits the product.`,
    `Research it in this order, and stop once each heading below has an answer:`,
    [
      `1. Read the home page, the pricing page and the main product or feature pages (${call('page', { url: '<url>' })} reads one live).`,
      `2. Read the pages and queries that already bring clicks with ${call('report', { site })}.`,
      `3. Find the competitors with ${call('research', { action: 'competitors', keywords: '<up to 20 buying searches>' })}, using the buying searches from step 2 and the product's category, such as "invoice app for freelancers", without the brand: it lists the sites that rank across those searches, the ones buyers see beside this business. Add the companies the site's own comparison or alternatives pages name. Leave out publishers and review sites that rank with lists of products; they belong in link and citation targets, not here. Without a research key, use any SEO tool or signed-in browser the person has.`,
      `4. Read what customers say, where the business has reviews (G2, Capterra, Trustpilot, app stores, Reddit), and note the words buyers use for their problem.`,
    ].join('\n'),
    `Write it in Markdown under these headings, short and factual, at most ${CONTEXT_MAX.toLocaleString('en-US')} characters:`,
    [
      '## What it sells',
      'The products or plans and what each includes. No prices: write the pricing page URL instead, because prices change and a stale one here ends up in pages and checks.',
      '## One sentence',
      'One plain sentence that says what the product is, who it is for and what it does for them, such as "Example is invoice software for freelancers that gets them paid faster." No slogan. Check that the home page, the about page and the meta description say the same thing in their own words, and list for the person the ones that say something else or say nothing concrete. The same sentence goes on profiles such as GitHub, G2 and Product Hunt, so AI answers describe the business one way.',
      '## Who buys it',
      '## What counts as a conversion',
      'Name the Google Analytics key events that count, such as sign_up, where the site has them.',
      '## Goals',
      'What the business wants from search, in its own numbers: the outcome, such as demo requests, trials or sales, and how many a month; roughly what one customer is worth, such as the average order or a year of the main plan; and the products, services or customers to grow first, such as one with spare capacity or the best margin. New pages are ordered by these before search volume or CPC. Write "not given" for any the person does not answer, and never guess a number.',
      '## Conversion pages',
      'The pages whose main job is to get a visitor to sign up, start a trial, book a demo or buy, and the pricing page. A docs page counts when it is the sign-up or install step itself. Jobs on these pages come first, so name single pages rather than whole sections. One path or URL per line, such as /pricing or /demo. A path ending in / covers every page under it, such as /features/, but / on its own is the home page. Use a section path only when every page there does that job.',
      '## Brand names',
      `The names people type when they look for this business by name, one per line: the product or company name, and the domain as people type it, such as example.com. The reports leave out every search that contains one of these names, with or without a space inside it, so "openbook" also catches "open book". Start with the searches Google itself counts as brand: ${call('data', { site, dimensions: 'query', brand: 'branded' })}. Those searches are brand, even when one looks generic, and the reports go by Google's count. A name here works differently: it hides every search that contains it, so list the searches each name would catch with ${call('data', { site, query: '<name>' })}. When Google classifies the site, propose a name only when Google counts at least 80% of the clicks it would catch as brand: "easyrecipes" for easyrecipes.example, but not "easy recipes", which would also catch "easy recipes for dinner". Google classifies only top-level properties with enough searches; when it returns no rows, propose a name only when the searches it catches are about this business: the name with words such as login, pricing, app, download or a competitor's name, clicks that land on the home page, or a top position with a high click rate. Without Google's classification, leave a name out when it is also the words people use for the product category or the service itself, such as a recipe site called Easy Recipes, because it would hide the searches that bring new customers; the domain alone is enough then. Show the person each name with its evidence and the clicks it would hide, and they confirm or remove them when they reply to the draft.`,
      '## Competitors',
      `One domain per line, then the name buyers use when it differs from the domain, such as example.com Example App. A line that does not start with a domain is left out. AI answers and tracked searches judge the first ${PROGRESS_LIMITS.competitors}, so put first the ones buyers compare this business with.`,
      '## Category searches',
      'One RE2 regex for the searches the SEO work should grow, such as (?i)(invoice|billing software). Brand searches are left out of it.',
      '## Tracked searches',
      `Up to ${PROGRESS_LIMITS.searches} buying searches to follow in Google and Search Console, one per line. ${BUYING_SEARCHES}`,
      '## AI questions',
      `Up to ${PROGRESS_LIMITS.questions} buying questions, one per line, asked of AI assistants to check whether the answers cite or mention this business and its competitors. Leave it empty in this draft: the next step drafts about ${PROGRESS_LIMITS.questions} with the person from what buyers ask in Search Console, and they approve the set before it is saved. Each check asks every question here.`,
      '## Markets',
      'Optional groups of the countries the business cares about, one group per line as a name and three-letter country codes, such as Europe: FRA, BEL, CHE. Reports and Google update results split clicks by these groups. Leave it out for a business that sells in one country.',
      '## Local business',
      'Only for a business that serves customers in a place, such as a shop, clinic, restaurant or a trade that visits homes. Leave it out for a business that sells online. Four lines: "Profile: cid:<id>", its Google Business Profile (a serp for its name with location set to its town lists it in the local pack); "Centre: <latitude>,<longitude>", where it serves from; "Areas: <the towns or districts it serves>"; and "Search: <its main local search, such as emergency plumber>". The business_profile research action shows the coordinate of a profile.',
      '## Voice',
      '## Notes',
    ].join('\n'),
    `Send the person the draft in one message, with up to three questions on what your research left unsure. One of them is always the goals: what they want more of from search, roughly what a customer is worth, and what to grow first. The others can be what counts as a conversion, which customers they want more of, or who they lose deals to. Wait for their reply before you save, even when the site or its code seems to answer everything, because only the person can confirm which customers they want. Change what they correct, then save it with ${call('next', { site, context: '<the Markdown>' })}, which replaces any earlier version and returns the next step.`,
  ].join('\n\n')
}
