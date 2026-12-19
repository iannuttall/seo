// The kinds of page worth building for a search, with the signals that
// call for each and what a good one has. seo_next shows them when it plans
// new pages and when it writes a content brief, so the agent names the
// type that fits the searches instead of defaulting to an article. A
// growing list: add a type here when a real page shows it works.

type ContentType = {
  name: string
  // Searches, results pages and questions that call for this type.
  signals: string
  // What a good one has, beyond the page rules every type shares.
  has: string
}

export const CONTENT_TYPES: ContentType[] = [
  {
    name: 'Tool',
    signals:
      'checker, generator, calculator, converter, downloader, viewer, finder, or "free <task>", with tools in the top results',
    has: 'the working tool first, its result explained, what it cannot do, the next step with the product, and related tools. Its first run is free without an account, more runs need sign-in, and the usual rate limits apply after that, so each person who comes back is a lead and bots cannot farm it',
  },
  {
    name: 'Task page',
    signals:
      '"how to <job the product does>", "submit", "export", "send to", where the top results show the steps',
    has: 'the short answer, the free way to do it, then how the product does it faster, with its own screenshots',
  },
  {
    name: 'Alternatives page',
    signals:
      '"<competitor> alternatives", "free <competitor> alternative", "apps like <competitor>"',
    has: 'who should switch and who should not, a table of the facts buyers weigh, other honest options, and how to switch',
  },
  {
    name: 'Comparison',
    signals: '"<a> vs <b>", "compare", "difference between", "<a> or <b>"',
    has: "the verdict in the first two sentences, a facts table from each product's own pages, limits and tradeoffs on both sides, and who each one suits",
  },
  {
    name: 'Buying guide',
    signals:
      '"how to choose", "what to look for", "best <category> for <use>" when the searcher has no shortlist yet',
    has: 'the factors that decide the choice, what each costs, mistakes buyers make, and a short pick for each kind of buyer',
  },
  {
    name: 'Best-of list',
    signals:
      '"best <category>" or "top <category>" where lists hold the top results',
    has: 'only products the business tested, how it tested them, competitors ranked honestly with its own place disclosed, and real screenshots or numbers; never a self-promoting list',
  },
  {
    name: 'Pricing page',
    signals:
      '"<brand> pricing", "cost", "how much", "is <brand> free", "plans"',
    has: 'every plan and price in HTML text, what each includes, limits and overage, a calculator when usage varies, and how it compares',
  },
  {
    name: 'Feature or use case page',
    signals:
      '"<category> for <audience or use>", "<product> <feature>", "<category> with <feature>"',
    has: 'the job it does for that person, a demo, screenshot or interactive example, proof from customers, and the setup steps',
  },
  {
    name: 'Integration page',
    signals:
      '"<product> <other tool>", "<tool> integration", "connect <a> to <b>", "<tool> mcp" or "plugin"',
    has: 'what the two do together, setup steps that work, what data moves, limits, and links to the docs',
  },
  {
    name: 'Guide with a short answer',
    signals:
      '"what is", "why", "how does", an error or status message, People Also Ask boxes, learn intent near the product',
    has: 'the answer in the first two sentences, the causes and fixes from first-hand work, an expert named on it, and where the product helps',
  },
  {
    name: 'Original research or data study',
    signals:
      '"statistics", "data", "study", "how many", "average", "benchmark", "report", or sources AI answers cite for numbers',
    has: 'data only this business has, the method and sample size, charts with a table of their data, and numbers a reader can quote with their source',
  },
  {
    name: 'Case study',
    signals:
      '"<product> results", "<product> review", "<category> example", "case study", or sales questions about proof',
    has: 'a named customer, the problem, what they did, the measured result with dates, and their own words',
  },
  {
    name: 'Product test or demonstration',
    signals:
      '"<product> review", "does <product> work", "<product> test", "<a> tested"',
    has: 'how it was tested, original photos, screenshots or video, measured results, and what failed',
  },
  {
    name: 'Documentation',
    signals:
      '"<product> api", "<product> docs", "how to <feature> in <product>", "<product> limits"',
    has: 'exact steps, inputs and outputs, examples that run, limits and errors, one page per task',
  },
  {
    name: 'Hub',
    signals:
      'a category or place with many items people search by name, with listing pages in the top results',
    has: 'its own data on the group, filters or a table, and a link to every item page',
  },
  {
    name: 'About page',
    signals:
      '"who owns <brand>", "is <brand> legit", "<brand> founder", brand searches and AI answers that get facts about the business wrong',
    has: 'the history, the people and their credentials, a track record with numbers, what sets it apart, and key facts in plain text',
  },
  {
    name: 'FAQ page',
    signals:
      'questions buyers ask about the business by name, such as its price, plans, limits, billing, policies, security and who it is for, that no page answers plainly, questions customers ask support, and facts AI answers get wrong or leave out',
    has: "one page for the whole business, grouped by what buyers ask about; each question in the buyer's words; an answer that opens with a full sentence naming the business and stating the fact, then its conditions and limits and a link to the page that owns it; only facts the person confirmed; a last-checked date; no promotion inside the answers; and every answer in the HTML, not loaded by JavaScript. FAQPage JSON-LD is optional: Google no longer shows FAQ rich results",
  },
  {
    name: 'FAQ answers',
    signals:
      "People Also Ask, site search terms, ChatGPT's searches and questions from sales calls about the topic rather than the business",
    has: 'one direct answer each, as a section of the page that sells the thing, never a page per question',
  },
]

export const CONTENT_TYPES_SECTION = `## Content types
Name one of these for each new page, from its searches, the top results and their People Also Ask questions, the AI Overview's sources and ChatGPT's searches, and the business context. Every type is a landing page for the business, not a blog post: the answer first, then components that help the reader choose, such as tables, cards, a calculator, a demo, screenshots or a form, the business's own proof, and a way to sign up, buy or get in touch. A type that fits the searches but has nothing only this business can show is commodity content: say so before you build it.
${CONTENT_TYPES.map((type) => `- ${type.name}: for ${type.signals}. A good one has ${type.has}.`).join('\n')}`
