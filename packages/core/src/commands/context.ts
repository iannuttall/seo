import { AI_ANSWER_MAX_QUESTIONS } from './ai-answers.js'
import { bareDomain } from './domain-rating.js'
import {
  type Caller,
  type CommandDeps,
  CommandError,
  type CommandResult,
} from './types.js'

// The business context of a site: what the business sells, to whom, which
// pages turn a visit into a customer and who it competes with. The person's
// agent writes it by following contextGuide, the person corrects it in chat,
// and seo next reads it to put conversion pages first and to know when to look
// again. One per Search Console property: context.json on this machine, or
// with the hosted account.

export type SiteContext = { text: string; updated_at: string }

// A context that a later save replaced, kept so it can be put back. id
// counts up per store, so the newest has the highest.
export type ContextVersion = SiteContext & { id: number; replaced_at: string }

export type ContextStore = {
  read: (site: string) => Promise<SiteContext | null>
  // Replaces the site's context. When the text changes, the one it replaces
  // is kept as a version, and only the newest CONTEXT_VERSIONS stay.
  write: (site: string, context: SiteContext) => Promise<void>
  // The kept versions, newest first.
  versions: (site: string) => Promise<ContextVersion[]>
}

export type ContextFile = {
  version: 1
  sites: Record<string, SiteContext>
  history?: Record<string, ContextVersion[]>
}

export const CONTEXT_MAX = 8_000
// The heading that names the site's Google Analytics property
// (analytics-site.ts).
export const PROPERTY_HEADING = 'Google Analytics property'
// Earlier versions of each site's context kept.
export const CONTEXT_VERSIONS = 20

// The "## " headings of a context, as written.
export function contextHeadings(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => /^##\s+\S/.test(line))
    .map((line) => line.slice(2).trim())
}

// Refuses a value that is not a business context at all, such as "read" or
// "show", which an agent can pass meaning to read it: a context is Markdown
// under "## " headings, as contextGuide writes it.
export function contextShape(text: string, read: string): void {
  if (contextHeadings(text).length) return
  const word = text.trim()
  throw new CommandError(
    'INVALID_INPUT',
    `${/^\S{1,20}$/.test(word) ? `"${word}" is` : 'This is'} not a business context: it has no "## " headings, so it was not saved and the saved context is unchanged. context only saves. To read the saved context, ${read}. Nothing was saved.`,
  )
}

// Why saving after over before looks like a mistake: much shorter, or
// without a section the saved one fills, such as approved AI questions.
// Empty when it looks like an edit.
export function contextLosses(before: string, after: string): string[] {
  const losses: string[] = []
  if (after.length * 2 < before.length) {
    losses.push(
      `it is ${after.length.toLocaleString('en-US')} characters where the saved one is ${before.length.toLocaleString('en-US')}`,
    )
  }
  const dropped = contextHeadings(before).filter(
    (heading) =>
      headingLines(before, heading.toLowerCase()).length &&
      !headingLines(after, heading.toLowerCase()).length,
  )
  if (dropped.length) {
    losses.push(
      `it leaves out what the saved one has under ${dropped.map((heading) => `"## ${heading}"`).join(', ')}`,
    )
  }
  return losses
}

// Keeps before as the newest version of a list kept in a file, for the
// stores without a database.
export function withVersion(
  versions: ContextVersion[],
  before: SiteContext,
  replacedAt: string,
): ContextVersion[] {
  const id = Math.max(0, ...versions.map((version) => version.id)) + 1
  return [{ ...before, id, replaced_at: replacedAt }, ...versions].slice(
    0,
    CONTEXT_VERSIONS,
  )
}
// How much of the context progress reads (progress.ts).
export const PROGRESS_LIMITS = {
  pages: 25,
  searches: 30,
  questions: AI_ANSWER_MAX_QUESTIONS,
  // AI answers and tracked searches judge every one on the results they
  // already read, at no extra cost; the bound keeps each row's output small.
  competitors: 10,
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
// it; any other path is one page. Each path comes once, the first listing
// winning, so two URLs on different hosts with the same path (such as
// app.example.com/register and www.example.com/register) are one page.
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
    const trimmed = trimPath(path.replace(/\*$/, ''))
    if (paths.some((item) => item.path === trimmed)) continue
    paths.push({ path: trimmed, prefix })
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

// Words in a search that show someone close to buying, on any site. A
// site's own words under "## Buying words" are added to them.
export const BUYING_WORDS = [
  'buy',
  'buying',
  'price',
  'prices',
  'pricing',
  'cost',
  'costs',
  'hire',
  'quote',
  'quotes',
  'demo',
  'demos',
  'trial',
  'trials',
]
const BUYING_WORDS_MAX = 50

// The buying words and the site's own, up to BUYING_WORDS_MAX of them, as
// one RE2 regex for whole words, so "cost" does not match "costume". A
// letter or digit next to the word stops the match, in any script, so
// "prix" and "preis" work too; languages written without spaces do not.
export function buyingRegex(text: string): string {
  const own = headingLines(text, 'buying words')
    .map((line) =>
      line
        .replace(/[`"“”*]/g, '')
        .trim()
        .toLowerCase(),
    )
    .filter((word) => word && word.length <= 50)
    .slice(0, BUYING_WORDS_MAX)
  const words = [...new Set([...BUYING_WORDS, ...own])].map((word) =>
    word.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&'),
  )
  return `(?i)(^|[^\\pL\\pN])(${words.join('|')})([^\\pL\\pN]|$)`
}

// Why buyers pick this business over its competitors, with proof. Briefs,
// comparison pages and free tools draw on it.
export const WHY_CHOOSE = 'Why buyers choose it'
const WHY_CHOOSE_GUIDE =
  'What the business has that its competitors lack and its buyers care about, one per line, each with where the proof is: its own data, testing or expertise, customer results with numbers, how fast it delivers, its support, its integrations, or a plan others do not offer. Name the case study, dataset, review or page that shows it, and the words buyers use for it in reviews. Write only what the business can show, and "not given" when the person has nothing yet, never a claim without proof. New pages, comparison tables and free tools are built on these.'

// What the site runs on. seo next reads it to say how a fix goes live: a
// Shopify store has no repository, so its fixes go through Shopify.
export const PLATFORM_HEADING = 'Platform'
const PLATFORM_GUIDE =
  'What the site runs on, in one word: Shopify, WordPress, Webflow, Wix or Squarespace, or Code when a repository the person owns builds it. A Shopify store loads its files from cdn.shopify.com and checks out on Shopify; ask the person when the site does not show it. The next steps use it to say how each fix goes live.'

// For an online store, what the guide headings mean in a shop's terms.
const STORE_GUIDE =
  'For an online store, read the headings as a shop: "What it sells" is its product ranges and main collections, with the collection URLs; "What counts as a conversion" is a purchase, such as "google_analytics: purchase"; "Goals" is orders a month, the average order value and the ranges to grow first; and "Conversion pages" are the collection and product pages that sell most, then the cart. The person can read sales by landing page in Shopify Analytics to name them.'

// Headings added to the guide after many contexts were saved, each with
// what to do when a saved context lacks it. seo next asks for each missing
// one before the due step, so an older context gains it without waiting
// for its CONTEXT_DAYS review. Add a heading here when the guide gains one
// that every business should have.
const ADDED_HEADINGS: { heading: string; guide: string }[] = [
  { heading: WHY_CHOOSE, guide: WHY_CHOOSE_GUIDE },
  { heading: PLATFORM_HEADING, guide: PLATFORM_GUIDE },
]

// What to ask for each added heading the saved context does not have. A
// heading written with "not given" counts as there, so a person who has no
// answer is not asked again.
export function missingHeadings(text: string): string[] {
  const have = new Set(contextHeadings(text).map((h) => h.toLowerCase()))
  return ADDED_HEADINGS.filter(
    ({ heading }) => !have.has(heading.toLowerCase()),
  ).map(
    ({ heading, guide }) =>
      `The business context now has a "## ${heading}" heading that the saved one lacks. ${guide} Draft it from the site and its reviews, ask the person to confirm or correct it, and save the context with it once they agree, keeping every other section word for word.`,
  )
}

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
      `4. Read what customers say, where the business has reviews (G2, Capterra, Trustpilot, app stores, Reddit), and note the words buyers use for their problem and why they chose this business over the others.`,
    ].join('\n'),
    `Write it in Markdown under these headings, short and factual, at most ${CONTEXT_MAX.toLocaleString('en-US')} characters. ${STORE_GUIDE}`,
    [
      `## ${PLATFORM_HEADING}`,
      PLATFORM_GUIDE,
      '## What it sells',
      'The products or plans and what each includes. No prices: write the pricing page URL instead, because prices change and a stale one here ends up in pages and checks.',
      '## One sentence',
      'One plain sentence that says what the product is, who it is for and what it does for them, such as "Example is invoice software for freelancers that gets them paid faster." No slogan. Check that the home page, the about page and the meta description say the same thing in their own words, and list for the person the ones that say something else or say nothing concrete. The same sentence goes on profiles such as GitHub, G2 and Product Hunt, so AI answers describe the business one way.',
      '## Who buys it',
      `## ${WHY_CHOOSE}`,
      WHY_CHOOSE_GUIDE,
      '## What counts as a conversion',
      'One line per analytics tool the site uses, naming the events or goals that count, such as "google_analytics: sign_up, trial_started", "clicky: Signed up" or "simple_analytics: signup_completed". Progress and the weekly summary count them, each in its own tool\'s terms. Without a google_analytics line, every Google Analytics key event counts; without a clicky line, every Clicky goal. Simple Analytics counts only the events named here. Check each name against the tool, because one that matches nothing shows as missing, not as a conversion.',
      `## ${PROPERTY_HEADING}`,
      "Optional. The numeric id of the site's Google Analytics property, such as 123456789, only when the report says no property has a web stream on the site or picks the wrong one. Without it, the property whose web stream is on the site is found on its own. Every report, the conversion counts and the next steps use the property named here.",
      '## Goals',
      'What the business wants from search, in its own numbers: the outcome, such as demo requests, trials or sales, and how many a month; roughly what one customer is worth, such as the average order or a year of the main plan; and the products, services or customers to grow first, such as one with spare capacity or the best margin. New pages are ordered by these before search volume or CPC. Write "not given" for any the person does not answer, and never guess a number.',
      '## Conversion pages',
      'The pages whose main job is to get a visitor to sign up, start a trial, book a demo or buy, and the pricing page. A docs page counts when it is the sign-up or install step itself. Jobs on these pages come first, so name single pages rather than whole sections. One path or URL per line, such as /pricing or /demo. A path ending in / covers every page under it, such as /features/, but / on its own is the home page. Use a section path only when every page there does that job.',
      '## Brand names',
      `The names people type when they look for this business by name, one per line: the product or company name, and the domain as people type it, such as example.com. The reports leave out every search that contains one of these names, with or without a space inside it, so "openbook" also catches "open book". Start with the searches Google itself counts as brand: ${call('data', { site, dimensions: 'query', brand: 'branded' })}. Google's labels can be wrong, so leave out any that is a search for the service or category rather than this business, such as "invoice software" for an invoicing app. A name here works differently: it hides every search that contains it, so list the searches each name would catch with ${call('data', { site, query: '<name>' })}. When Google classifies the site, propose a name only when Google counts at least 80% of the clicks it would catch as brand: "easyrecipes" for easyrecipes.example, but not "easy recipes", which would also catch "easy recipes for dinner". Google classifies only top-level properties with enough searches; when it returns no rows, propose a name only when the searches it catches are about this business: the name with words such as login, pricing, app, download or a competitor's name, clicks that land on the home page, or a top position with a high click rate. Without Google's classification, leave a name out when it is also the words people use for the product category or the service itself, such as a recipe site called Easy Recipes, because it would hide the searches that bring new customers; the domain alone is enough then. Show the person each name with its evidence and the clicks it would hide, and they confirm or remove them when they reply to the draft.`,
      '## Competitors',
      `One domain per line, then the name buyers use when it differs from the domain, such as example.com Example App. A line that does not start with a domain is left out. AI answers and tracked searches judge the first ${PROGRESS_LIMITS.competitors}, so put first the ones buyers compare this business with.`,
      '## Category searches',
      'One RE2 regex for the searches the SEO work should grow, such as (?i)(invoice|billing software). Brand searches are left out of it.',
      '## Tracked searches',
      `Up to ${PROGRESS_LIMITS.searches} buying searches to follow in Google and Search Console, one per line. ${BUYING_SEARCHES}`,
      '## AI questions',
      `Up to ${PROGRESS_LIMITS.questions} buying questions, one per line, asked of AI assistants to check whether the answers cite or mention this business and its competitors. Leave it empty in a first draft, and keep the saved ones word for word when you check an older context again: the next step drafts about ${PROGRESS_LIMITS.questions} with the person from what buyers ask in Search Console, and they approve the set before it is saved. Each check asks every question here.`,
      '## Customer questions',
      'Optional. The questions customers ask about the business by name, one per line, from support tickets, sales calls, onboarding and the chat widget, in their own words, each with its answer after a dash when the person gives it, such as "Can I pay by invoice? - Yes, on annual plans." Only the person has these, so ask for them rather than guess. The monthly check of what AI says about the business asks them, and an FAQ page is built from them.',
      '## Buying words',
      `Optional words or phrases, one per line, that show a searcher is close to buying from this business, added to the ones every site gets: ${BUYING_WORDS.join(', ')}. Add the site's own, such as plans, subscription, for sale, book or a plan name, and the buying words of each language in "## Markets", such as prix or preis. Leave it out when those cover it.`,
      '## Markets',
      'Optional groups of the countries the business cares about, one group per line as a name and three-letter country codes, such as Europe: FRA, BEL, CHE. Reports and Google update results split clicks by these groups, and the brief for a new page asks Bing for questions in the first country of the first group, so put the main market first. Leave it out for a business that sells in one country.',
      '## Page types',
      'Optional groups of the site’s pages by kind, one group per line as a name and URL path patterns, where * matches anything, such as "Comparison: /vs/*, /blog/*-vs-*", "Alternatives: /alternatives/*", "Integrations: /integrations/*", "Docs: /docs/*" and "Blog: /blog/*". Read the site’s URLs to write them. A page counts once, in the first group whose pattern matches, so put narrow groups first. The report shows clicks and Google Analytics key events by group, so the person sees which kinds of page bring customers. Up to 10 groups. Leave it out for a small site with one kind of page.',
      '## Local business',
      'Only for a business that serves customers in a place, such as a shop, clinic, restaurant or a trade that visits homes. Leave it out for a business that sells online. Four lines: "Profile: cid:<id>", its Google Business Profile (a serp for its name with location set to its town lists it in the local pack); "Centre: <latitude>,<longitude>", where it serves from; "Areas: <the towns or districts it serves>"; and "Search: <its main local search, such as emergency plumber>". The business_profile research action shows the coordinate of a profile.',
      '## Voice',
      '## Notes',
    ].join('\n'),
    `Send the person the draft in one message, with up to three questions on what your research left unsure. One of them is always the goals: what they want more of from search, roughly what a customer is worth, and what to grow first. The others can be what counts as a conversion, which customers they want more of, or who they lose deals to. Wait for their reply before you save, even when the site or its code seems to answer everything, because only the person can confirm which customers they want. Change what they correct, then save it with ${call('next', { site, context: '<the Markdown>' })}, which replaces the saved one and returns the next step. When a context is already saved, start from it and keep every section the person approved, such as "## AI questions", "## Customer questions" and "## Pages to build", word for word. The replaced one is kept: ${call('next', { site, history: true })} lists the earlier versions and restore puts one back.`,
  ].join('\n\n')
}

// Saves input.context, or puts back version input.restore, keeping the one
// it replaces as a version. Refuses a value that is not a context, and a
// save that loses part of the saved one unless input.confirm. Returns the
// note for the result.
export async function saveContext(
  site: string,
  input: { context?: string; restore?: number; confirm?: boolean },
  deps: CommandDeps,
  now: Date,
): Promise<string> {
  const call = deps.call
  const store = deps.context
  if (!store) {
    throw new CommandError(
      'INVALID_INPUT',
      'This surface does not keep a business context. Nothing was saved.',
    )
  }
  if (input.restore !== undefined && input.context !== undefined) {
    throw new CommandError(
      'INVALID_INPUT',
      'Pass context or restore, not both. Nothing was saved.',
    )
  }
  const before = await store.read(site)
  let context: SiteContext
  if (input.restore !== undefined) {
    const version = (await store.versions(site)).find(
      (item) => item.id === input.restore,
    )
    if (!version) {
      throw new CommandError(
        'INVALID_INPUT',
        `No version ${input.restore} of the business context for ${site}. ${call('next', { site, history: true })} lists them. Nothing was restored.`,
      )
    }
    context = { text: version.text, updated_at: version.updated_at }
  } else {
    context = {
      text: contextText(input.context ?? ''),
      updated_at: now.toISOString(),
    }
    contextShape(
      context.text,
      `call ${call('next', { site, history: true })}, which only reads`,
    )
    const losses = before ? contextLosses(before.text, context.text) : []
    if (before && losses.length && !input.confirm) {
      throw new CommandError(
        'INVALID_INPUT',
        `This would replace the business context saved ${before.updated_at.slice(0, 10)} for ${site}, and ${losses.join('; ')}. Read the saved one with ${call('next', { site, history: true })} and keep what the person approved. When the person agrees to lose it, call again with confirm true. Nothing was saved.`,
      )
    }
  }
  await store.write(site, context)
  const kept =
    before && before.text !== context.text
      ? (await store.versions(site))[0]
      : undefined
  return [
    input.restore === undefined
      ? `Saved the business context for ${site}. It is checked again after ${contextReviewOn(context)}.`
      : `Restored version ${input.restore} of the business context for ${site}, saved ${context.updated_at.slice(0, 10)}.`,
    kept
      ? `The one it replaced, saved ${kept.updated_at.slice(0, 10)}, is kept as version ${kept.id}: ${call('next', { site, restore: kept.id })} puts it back.`
      : null,
  ]
    .filter(Boolean)
    .join(' ')
}

// Reads the saved business context and its kept versions, or one version in
// full. Writes nothing and runs no checks.
export async function contextHistory(
  site: string,
  history: true | number,
  deps: CommandDeps,
): Promise<CommandResult> {
  const call = deps.call
  const store = deps.context
  if (!store) {
    throw new CommandError(
      'INVALID_INPUT',
      'This surface does not keep a business context.',
    )
  }
  const [current, versions] = await Promise.all([
    store.read(site),
    store.versions(site),
  ])
  const sizes = (text: string) =>
    `${text.length.toLocaleString('en-US')} characters, sections: ${contextHeadings(text).join(', ') || 'none'}`
  if (history !== true) {
    const version = versions.find((item) => item.id === history)
    if (!version) {
      throw new CommandError(
        'INVALID_INPUT',
        `No version ${history} of the business context for ${site}. ${call('next', { site, history: true })} lists them.`,
      )
    }
    return {
      text: [
        `Version ${version.id} of the business context for ${site}, saved ${version.updated_at.slice(0, 10)} and replaced ${version.replaced_at.slice(0, 10)} (${sizes(version.text)}). ${call('next', { site, restore: version.id })} puts it back; the saved one is kept as a version.`,
        version.text,
      ].join('\n\n'),
      data: { site, version },
    }
  }
  return {
    text: [
      current
        ? `## Business context (saved ${current.updated_at.slice(0, 10)}, ${sizes(current.text)})\n${current.text}`
        : `${site} has no business context saved.`,
      versions.length
        ? `## Earlier versions, newest first\n${versions
            .map(
              (version) =>
                `- Version ${version.id}: saved ${version.updated_at.slice(0, 10)}, replaced ${version.replaced_at.slice(0, 10)}, ${sizes(version.text)}`,
            )
            .join(
              '\n',
            )}\n\n${call('next', { site, history: '<id>' })} shows one in full and ${call('next', { site, restore: '<id>' })} puts it back, keeping the saved one as a version. Show the person what changes before you restore.`
        : `No earlier versions are kept for ${site}: the business context has not been replaced since versions were first kept.`,
    ].join('\n\n'),
    data: {
      site,
      context: current,
      versions: versions.map(({ text, ...version }) => ({
        ...version,
        characters: text.length,
        sections: contextHeadings(text),
      })),
    },
  }
}
