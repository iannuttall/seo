import { registrableDomain } from '../brand.js'
import {
  AI_ANSWER_MAX_QUESTIONS,
  AI_ANSWER_QUESTION_USAGE_USD,
  AI_ANSWER_QUESTION_USD,
} from './ai-answers.js'
import { brandNames } from './context.js'
import { type StoredIssue, SUGGESTION_KIND } from './issues.js'
import { nextCheck } from './issues-mark.js'
import type { Caller } from './types.js'

// The monthly seo_next step on what AI answers say about the business, and
// the before-and-after check of a page change made for AI answers.

// What AI answers say about the business itself, checked every FACTS_DAYS:
// a few questions about it by name, against its own pages. Each wrong fact
// is kept as a started suggestion, "AI facts: <what is wrong>", while the
// page that should set it straight is fixed; a check that finds nothing
// wrong marks FACTS_NONE again, so one row records it.
const FACTS_PREFIX = 'AI facts: '
const FACTS_NONE = `${FACTS_PREFIX}none wrong`
const FACTS_DAYS = 30
const FACTS_QUESTIONS = 10
// When a site needs an FAQ page for facts about the business: questions
// the person can answer, and how many of those no page answers plainly.
const FAQ_MIN_QUESTIONS = 8
const FAQ_MIN_GAPS = 3
// Branded searches that ask something or name a fact about the business.
const FACT_WORDS =
  'how|what|why|when|which|who|does|do|is|are|can|cost|costs|price|prices|pricing|free|plan|plans|trial|refund|cancel|billing|invoice|api|integration|integrations|security|gdpr|sso|limit|limits|support'

// The brand names, else the domain's name, beside a question or fact word
// in either order, as one RE2 regex.
function factsRegex(site: string, text: string): string {
  const names = brandNames(text)
  const brand = (names.length ? names : [registrableDomain(site)?.stem ?? site])
    .map((name) => name.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&'))
    .join('|')
  return `(?i)(${brand}).*\\b(${FACT_WORDS})\\b|\\b(${FACT_WORDS})\\b.*(${brand})`
}

export function brandFacts(
  issues: StoredIssue[],
  now: Date,
): { due: boolean; nextOn: string; wrong: number } {
  const marked = issues.filter(
    (issue) =>
      issue.kind === SUGGESTION_KIND && issue.subject.startsWith(FACTS_PREFIX),
  )
  return {
    ...nextCheck(marked, FACTS_PREFIX, FACTS_DAYS, now),
    wrong: marked.filter((issue) => issue.mark === 'started').length,
  }
}

// A page change made for AI answers, measured on the questions it should
// answer days after it goes live instead of at the next monthly check.
const RECHECK_QUESTIONS = 5
const RECHECK_SAMPLES = 3

export function aiRecheck(
  site: string,
  call: Caller,
  included: boolean,
): string {
  const cost = (
    RECHECK_QUESTIONS *
    RECHECK_SAMPLES *
    (included ? AI_ANSWER_QUESTION_USAGE_USD : AI_ANSWER_QUESTION_USD)
  ).toFixed(2)
  return `To see whether the change moves AI answers, pick up to ${RECHECK_QUESTIONS} AI questions the page should answer and ask them with ${call('research', { action: 'ai_answers', target: site, keywords: '<the questions>', samples: RECHECK_SAMPLES })} before it goes live, then the same questions the same way 3 days after, about $${cost}${included ? ' of usage' : ' on DataForSEO'} a check. The second check compares itself with the first by engine. Show the person, for each question, how many samples cite or mention the site and its place among the competitors, before and after. On so few questions only a large move is a result, so a small one waits for the weekly check.`
}

export function factsSection(
  site: string,
  text: string,
  call: Caller,
  included: boolean,
): string {
  const cost = (
    FACTS_QUESTIONS *
    (included ? AI_ANSWER_QUESTION_USAGE_USD : AI_ANSWER_QUESTION_USD)
  ).toFixed(2)
  const consensus = (
    AI_ANSWER_MAX_QUESTIONS *
    (included ? AI_ANSWER_QUESTION_USAGE_USD : AI_ANSWER_QUESTION_USD)
  ).toFixed(2)
  return `## What AI says about the business
A check is due, once a month. Write up to ${FACTS_QUESTIONS} questions a buyer asks about this business by name, such as "How much does <brand> cost?", "Does <brand> have <feature>?" and "Who is <brand> for?". Take them from what buyers really ask, in this order: the branded searches in Search Console that ask something or name a fact, with ${call('data', { site, dimensions: 'query', query_regex: factsRegex(site, text), sort: 'impressions' })}; the lines under "## Customer questions" in the business context, the questions the person's customers ask support, sales or onboarding (when it has none, ask the person for the ten their customers ask most, with the answer to each, and save them under that heading); when the site has Google Analytics, what visitors search for on the site with ${call('data', { source: 'google_analytics_site_search', site: '<Google Analytics property id>' })}; and when the site has an FAQ page, its questions. Fill any left with the business context and the pricing and product pages. Put first the questions that decide a purchase: price, plans, limits, billing, policies, security, integrations and who it is for. Tell the person it costs about $${cost}${included ? ' of usage' : ' on DataForSEO'}, then ask them with ${call('research', { action: 'ai_answers', target: site, keywords: '<the questions>', detail: 'full' })}. Each row's excerpt is the start of the answer. Compare every price, plan, feature, limit and description in the excerpts with the site's own pages, read live with ${call('page', { url: '<url>' })}, and mark each answer right, wrong or missing. Wrong is a claim that contradicts the site. Missing is an answer that doesn't give the fact the question asks for, says it can't find it, or gives it without citing any page of the site; an answer that leaves out something the question didn't ask is not missing. Show the person a table of question, engine, mark, what the answer says, what the site says and the page that says it, or "no page says it". For each wrong fact, open the pages the answer cites (source_urls) and find where it came from. A ChatGPT row's searches show what it looked up: a site: search on the site's own domain names the page it read for the fact, so check that page first, and that it says the fact in its HTML text, not in an image or loaded by JavaScript. When another site's page says it, draft a short note for the person to send its editor: the page, the wrong fact, the right one and the site's page that shows it. When the site's own page is wrong, or another page on the site still says the old fact, the fix is on the site, never a page written for AI: make the page that should answer it say it plainly near the top, in the sentence a buyer would look for, and add a line to the business context's "## Notes". For each missing fact, find the page of the site that should say it. When one says it only in an image, behind JavaScript or deep in other text, make it say the fact plainly near the top. When no page says it, it is a fact without a page: ask the person for the answer before any page states it. ${aiRecheck(site, call, included)} When the site's pages are already right and nothing cited says the wrong fact, the engine is repeating an old copy: do not rewrite the page. Ask the person before sending the page to Bing, which some AI answers draw on, with ${call('submit', { action: 'indexnow', urls: '<page URL>' })}, and check that robots.txt lets OAI-SearchBot, Googlebot and Bingbot crawl it. Then leave it to next month's check. In the same monthly check, when the business context lists competitors, also count how often AI answers cite the site and them with ${call('research', { action: 'ai_answers', target: site, counts: true })}, about $${included ? '0.26 of usage' : '0.20 on DataForSEO'}: it keeps this month's counts beside the site's progress and shows the change since the last month, so tell the person what moved and the sites cited beside a competitor and not beside the site. Record each wrong or missing fact with ${call('report', { site, mark: 'started', suggestion: `${FACTS_PREFIX}<what the answers get wrong or leave out>`, note: '<page URL>; <pull request URL>' })}, and mark it fixed once the change is live. When nothing is wrong or missing, run ${call('report', { site, mark: 'dismissed', suggestion: FACTS_NONE, note: '<n> answers checked, nothing wrong' })}, so the next check is in a month. Answers change from run to run, so a fact wrong or missing in one answer only is worth a note, not a rewrite.

Then decide whether the site needs an FAQ page: one page of short, direct answers to the questions buyers ask about the business by name. Propose it under "## Pages to build", such as "<brand> FAQ /faq", only when both are true: the person can confirm answers to at least ${FAQ_MIN_QUESTIONS} of those questions, and at least ${FAQ_MIN_GAPS} of them have no page that says the answer plainly, or AI answers get the same fact wrong or missing in 2 or more answers. These numbers are a rule of thumb, not a measure. With fewer, put each fact on the page that owns it instead. Don't propose one when the site has a help centre that already answers these questions and AI answers cite it (improve those articles instead), when AI answers don't know the business at all (its About page comes first), or for a publisher or affiliate site that has no facts of its own to state. Build it as the "FAQ page" type under "Content types", from the person's answers and the questions in the table, and ask them to read it before it goes live. Questions about the topic rather than the business, such as how-to questions, stay as FAQ sections on the landing page that sells the thing, never on this page.

When the site has an FAQ page, read it in the same check with ${call('page', { url: '<FAQ page URL>' })} and compare each answer with the pricing, product and policy pages: an answer that disagrees with another page of the site is the first fix, on whichever page is out of date, so a price change never leaves two pages saying different things. Its answers are the list of facts this check compares AI answers with. Ask its questions before it goes live, then each month, and show the person the wrong and missing count on the same questions and how many answers cite the FAQ page. cited_url is the first page of the site an answer cites, so that count is a floor.

In the same monthly check, find what AI answers agree on when buyers choose. Ask the buying AI questions in the business context with ${call('research', { action: 'ai_answers', target: site, keywords: '<the AI questions>', detail: 'full' })}, about $${consensus}${included ? ' of usage' : ' on DataForSEO'} for up to ${AI_ANSWER_MAX_QUESTIONS} questions (the same questions asked again the same day read back at no cost), and read the pages cited most often across them, up to 5, with ${call('page', { url: '<url>' })}. From those answers and pages, show the person a consensus table: each brand they recommend, how many answers and pages mention it, where it usually comes in the list, and the reasons given for it. Each excerpt is only the start of an answer, so a brand named further down can be missing: count what you can read and say so. Under the table, list the buying criteria and claims that 3 or more sources repeat, and where the business is left out of them or described differently from its "## One sentence". Use it in the work: a criterion buyers weigh that no page of the site answers is a section to add or a page to propose, a comparison page answers the criteria the sources repeat, the "One sentence" covers what they say buyers look for when it is true of the business, and each outreach note starts from what the cited page already says. A claim about a competitor goes on a page only when the competitor's own pages confirm it. Add the criteria to the business context's "## Notes" in one line, so later pages use them. Under the table, also list the open questions: the buying questions where no answer you read recommends a brand, or where no brand is recommended by more than one engine. Nobody owns those answers yet, so a page that answers one directly, with a clear pick for each kind of buyer and what only this business can show, competes with no brand the answers already pick. Each one is a candidate when new pages are due, grouped with close searches like the searches AI answers run, so one page covers a group and never one page per question. The excerpts are only the start of each answer, so call it no brand in what you read, not an answer that recommends none. When there are none, say so in one line. Then list the openings the check's notes name: questions whose answers don't cite the site and lean on forum threads and social posts, with each row's weak_sources. Read one or two of those threads: a page of the site that answers the question better, with what only this business can show, is the source those answers are missing. When a page of the site should already answer it, that is an improve job for the page; otherwise it is a candidate when new pages are due, grouped like the open questions. The openings are a guess from the cited URLs, so never promise the page will be cited.

In the same monthly check, read Google's own AI numbers: the last full month's clicks, impressions and CTR from AI Overviews and AI Mode for each page with ${call('data', { site, generative_ai: true, dimensions: 'page', start_date: '<first day>', end_date: '<last day>' })}, the numbers in Search Console's Generative AI performance report. Set each page's AI impressions beside its web impressions for the same dates from ${call('data', { site, dimensions: 'page', start_date: '<first day>', end_date: '<last day>' })}, which gives its AI share, and show the pages with the highest AI click-through rate: they are the examples to learn from. Beside them, show the pages with a high click-through rate in web search from ${call('report', { site, section: 'high-ctr' })}, and the pages that earn clicks every month rather than in one spike from ${call('compare', { site, date: '<first day of the month before>' })}: read a few of each and note what they share, such as how they answer related questions, to use on the pages that get fewer clicks. Google gives no queries for AI features, so if the person's Insights report in Search Console shows a Generative AI features card of query groups, ask them to share it: a query group for a topic the business sells with an impression share of 0 to 20% is an improve job for the page that should answer it, and a group trending up with no page is a candidate when new pages are due, one page per group. When Google returns no AI rows at all, that is not a measured zero: ask the person to check Settings, Generative AI in Search, in Search Console, since the site must be included in Search generative AI features to appear in them. AI impressions already sit inside web impressions, so never add the two, and when the card is not there, say so and move on.

In the same monthly check, when the site is verified in Bing Webmaster Tools, read Microsoft's own count of AI citations, which its API does not give: ask the person to open AI Performance in Bing Webmaster Tools, pick the last 30 days, and download the grounding queries and the pages tables (with Topic Portfolio's opportunity queries too, when that tab is there) as CSV or Excel. Read the files they give you. They count how often Copilot, Bing's AI summaries and Microsoft's partners showed each page as a source, not clicks. Set each cited page's citations beside its Bing clicks for the same dates from ${call('data', { site, source: 'bing', dimensions: 'page', start_date: '<first day>', end_date: '<last day>' })}, and show the pages cited most: read a few and note what they share, to use on pages that are not cited. Grounding queries are the phrases the AI searched for when it used the site, not what people asked. A grounding query for a topic the business sells with a low citation share is an improve job for the page that should answer it, and an opportunity query that fits what the business sells and has no page is a candidate when new pages are due, grouped with close searches so one page covers a group. Microsoft samples this data and leaves out rare citations, so a page or query missing from the export is not a measured zero, and its totals can differ between tables. When the person has no export, or the site is not in Bing Webmaster Tools, say so in one line and move on.`
}
