import { domainOverviews } from '@/lib/usage-price'

// The "X vs Y" pages under /alternatives. Every fact about a tool comes from
// its own fact file in ./alternatives (read from the vendor's own pages on
// the date in its `checked`) or from the pricing guides in
// src/pages/alternatives, which name their sources. Check those before
// changing a number here. `ahead` marks the tool a row favours, only when
// the facts in that row show it; leave it out when the row is a trade-off.

type Side = { name: string; href: string }

export type Matchup = {
  id: string
  title: string
  text: string
  tools: [Side, Side]
  rows: { label: string; values: [string, string]; ahead?: 0 | 1 }[]
}

export type Comparison = {
  slug: string
  /** Title tag, written for the page's own searches. */
  title: string
  description: string
  h1: string
  lead: string
  /** At most four sentences; the build fails on more. */
  answer: string
  /** When the facts behind the page were last checked. */
  checked: string
  picks: { lead: string; reasons: string[] }[]
  matchups: Matchup[]
  yearCost: { label: string; value: number; note: string }[]
  yearCaption: string
  /** The page's own sentence on where SEO Skill fits, after the shared disclosure. */
  ours: string
  faq: { question: string; answer: string }[]
  related: { title: string; text: string; href: string; link: string }[]
}

const ahrefs: Side = { name: 'Ahrefs', href: '/alternatives/ahrefs' }
const semrush: Side = { name: 'Semrush', href: '/alternatives/semrush' }
const spyfu: Side = { name: 'SpyFu', href: '/alternatives/spyfu' }
const ubersuggest: Side = {
  name: 'Ubersuggest',
  href: '/alternatives/ubersuggest',
}

const skillYear = {
  label: 'One person on SEO Skill',
  value: 120,
  note: `$10 plan, about ${domainOverviews(10)} domain overviews a month, own Search Console free`,
}

const ahrefsKey =
  'Yes, for Ahrefs. Save your Ahrefs API key on your SEO Skill account page and your agent runs keyword, competitor and backlink research on your own Ahrefs API units, with nothing added by SEO Skill. The Ahrefs API needs Lite or higher.'

const related = {
  ahrefsPricing: {
    title: 'Ahrefs pricing',
    text: 'Every Ahrefs plan, how credits run out on Starter and Lite, and what the API costs.',
    href: '/alternatives/ahrefs-pricing',
    link: 'Read Ahrefs pricing',
  },
  semrushPricing: {
    title: 'Semrush pricing',
    text: 'Every Semrush plan, the free plan and 7-day trial, and what extra users, toolkits and the API add.',
    href: '/alternatives/semrush-pricing',
    link: 'Read Semrush pricing',
  },
  ahrefsVsSemrush: {
    title: 'Ahrefs vs Semrush',
    text: 'Both tools’ traffic, keyword and ranking estimates tested against real Search Console data, plus price.',
    href: '/alternatives/ahrefs-vs-semrush',
    link: 'Compare Ahrefs and Semrush',
  },
  spyfuVsAhrefs: {
    title: 'SpyFu vs Ahrefs',
    text: 'Ad and competitor research against a backlink index, on price, history and free use.',
    href: '/alternatives/spyfu-vs-ahrefs',
    link: 'Compare SpyFu and Ahrefs',
  },
  ubersuggestVsAhrefs: {
    title: 'Ubersuggest vs Ahrefs and Semrush',
    text: 'The budget suite against the two big ones, on price, data and free use.',
    href: '/alternatives/ubersuggest-vs-ahrefs',
    link: 'Compare Ubersuggest',
  },
  all: {
    title: 'SEO tool alternatives',
    text: 'Ahrefs, Semrush, Moz, Similarweb and the rest of the SEO stack, each next to SEO Skill.',
    href: '/alternatives',
    link: 'Compare SEO tools',
  },
}

// Semrush's main databases go back to January 2012.
const semrushHistoryYears = new Date().getFullYear() - 2012

export const comparisons: Record<string, Comparison> = {
  'ahrefs-vs-semrush': {
    slug: 'ahrefs-vs-semrush',
    title: 'Ahrefs vs Semrush tested against Search Console',
    description:
      'Ahrefs and Semrush traffic, keyword and ranking estimates checked against Search Console, with database size, price and which to pick.',
    h1: 'Ahrefs vs Semrush',
    lead: 'We checked both tools’ traffic, keyword and ranking estimates against Search Console for sites we run, then compared how much data each holds and what it costs.',
    answer:
      'Neither tool tells you how much search traffic a small site gets, and they miss in opposite directions, Ahrefs low and Semrush high. Both get top rankings right and usually move the same way as real clicks. Pick Semrush for many more keywords per site and longer history, and Ahrefs for an AI agent on its $129 plan.',
    checked: '2026-12-19',
    picks: [
      {
        lead: 'Pick Ahrefs if',
        reasons: [
          'You want a backlink index from a crawler the company runs itself',
          'You want an AI agent to read its data on a $129 plan, where Semrush asks $199',
          'You want a free account for your own verified sites, with no trial clock and no card',
          'You want Search Console history kept past Google’s 16 months next to its own data',
        ],
      },
      {
        lead: 'Pick Semrush if',
        reasons: [
          'You want a free plan for researching other domains, at 10 reports a day',
          'You want to try a paid plan first, with a 7-day trial',
          `You want ${semrushHistoryYears} years of monthly SEO history, on Pro+ and up`,
          'You also work on local listings, ads, social or traffic data, which it sells as toolkits',
        ],
      },
    ],
    matchups: [
      {
        id: 'side-by-side',
        title: 'Ahrefs and Semrush side by side',
        text: 'Row by row, from each company’s own pricing and help pages. A badge marks the tool a row favours, and rows without one are a trade-off.',
        tools: [ahrefs, semrush],
        rows: [
          {
            label: 'Cheapest plan',
            values: [
              'Starter, $29 a month, monthly only. 200 credits, 50 tracked keywords, one user, no API',
              'SEO, $139 a month or $117.33 paid yearly. 5 sites, 500 keywords tracked daily, one user',
            ],
          },
          {
            label: 'Main plan for one person',
            values: [
              'Lite, $129 a month or $1,290 a year. 1,000 credits a month, 750 tracked keywords',
              'The SEO plan costs $139 a month, and Starter at $199 adds AI prompt tracking and the MCP server',
            ],
          },
          {
            label: 'Free version',
            values: [
              'Ahrefs Free, only for sites you verify as your own. No competitor research',
              'Free plan with 10 reports a day on any domain and 1 demo project',
            ],
            ahead: 1,
          },
          {
            label: 'Free trial',
            values: [
              'None. Ahrefs says it doesn’t run trials',
              '7 days on SEO, Starter and Pro+, with a card. It turns into the paid plan unless you cancel',
            ],
            ahead: 1,
          },
          {
            label: 'History',
            values: [
              '6 months on Lite, 2 years on Standard, 5 years on Advanced',
              `About ${semrushHistoryYears} years for the main databases, on Pro+ and up`,
            ],
            ahead: 1,
          },
          {
            label: 'Extra users',
            values: [
              '$40 to $80 a month each by plan. Lite allows 2 more',
              '$45 to $100 a month each by plan',
            ],
          },
          {
            label: 'AI agent access',
            values: [
              'MCP server from Lite at $129, with 200,000 API units a month',
              'MCP server from Starter at $199, with 50,000 API units a month',
            ],
            ahead: 0,
          },
          {
            label: 'Backlink data',
            values: [
              'Its own crawler and web index',
              'Its own backlink database',
            ],
          },
          {
            label: 'Your Search Console',
            values: [
              'Imports 16 months and keeps storing it while connected',
              'Says it never stores Search Console or Google Analytics data',
            ],
          },
          {
            label: 'Beyond SEO',
            values: [
              'Web Analytics, a social media manager and add-ons such as Brand Radar and Report Builder',
              'Separate toolkits for local, content, social, ads, traffic and AI visibility',
            ],
            ahead: 1,
          },
        ],
      },
    ],
    yearCost: [
      {
        label: 'One person on Ahrefs Lite',
        value: 1548,
        note: '$129 a month, MCP server included',
      },
      {
        label: 'One person on Semrush SEO',
        value: 1668,
        note: '$139 a month, no MCP server',
      },
      {
        label: 'One person with an agent on Semrush Starter',
        value: 2388,
        note: '$199 a month for the MCP server',
      },
      skillYear,
    ],
    yearCaption:
      'Paid monthly, before extra users and add-ons, from each company’s pricing page. Paying yearly takes Ahrefs Lite to $1,290 and Semrush SEO to $1,408.',
    ours: 'It can also run its research on your own Ahrefs API key. It doesn’t read a Semrush key.',
    faq: [
      {
        question: 'Is Ahrefs cheaper than Semrush?',
        answer:
          'At the bottom it is. Ahrefs Starter is $29 a month, but it gives only 200 credits a month and no API. The main plans are close, Ahrefs Lite at $129 and Semrush SEO at $139 a month. For an AI agent the gap grows, because Ahrefs includes its MCP server on Lite and Semrush needs Starter at $199.',
      },
      {
        question: 'Which one has a free version?',
        answer:
          'Both, but they do different jobs. Semrush’s free plan gives 10 reports a day on any domain, so you can look at a competitor. Ahrefs Free works only on sites you verify as your own, with Site Explorer and Site Audit for those sites.',
      },
      {
        question: 'Do Ahrefs and Semrush have free trials?',
        answer:
          'Semrush does. It gives 7 days on SEO, Starter and Pro+ with a card, and it turns into the paid plan unless you cancel. Ahrefs says it doesn’t run free trials. The closest is a month of Starter at $29.',
      },
      {
        question: 'Can my AI agent use Ahrefs or Semrush?',
        answer:
          'Yes, both have MCP servers that work in Claude and ChatGPT. Ahrefs includes it from Lite at $129 a month with 200,000 API units. Semrush includes it from Starter at $199 a month with 50,000 API units, and not on the $139 SEO plan.',
      },
      {
        question: 'Can SEO Skill use my Ahrefs or Semrush account?',
        answer: `${ahrefsKey} SEO Skill doesn’t read a Semrush key.`,
      },
      {
        question: 'Is there a cheaper alternative to both?',
        answer:
          'For your own site, Google Search Console is free, and SEO Skill gives your AI agent that data at no cost. For competitor research it charges by the request from a $10 a month plan, with unlimited sites and no fee per person. It has no index of its own, so for daily research across many sites Ahrefs and Semrush still cover more.',
      },
    ],
    related: [
      related.ahrefsPricing,
      related.semrushPricing,
      related.spyfuVsAhrefs,
      related.ubersuggestVsAhrefs,
    ],
  },

  'spyfu-vs-ahrefs': {
    slug: 'spyfu-vs-ahrefs',
    title: 'SpyFu vs Ahrefs compared on price and history',
    description:
      'SpyFu vs Ahrefs on price, free use, ad and ranking history, backlinks, extra users and AI agent access, with where each one comes out ahead.',
    h1: 'SpyFu vs Ahrefs',
    lead: 'Competitor ad and keyword research against a backlink index, compared on what each one gives you for the money.',
    answer:
      'Pick SpyFu if you research competitors who run Google Ads, or want unlimited searches for a flat price, with Pro + AI at $119 a month and years of ad and ranking history. Pick Ahrefs if backlinks are the main job, or you want an AI agent to read its data in Claude or ChatGPT, which its MCP server does from Lite at $129 a month. SpyFu’s free version works on any domain, while Ahrefs Free only covers sites you verify. For your own site’s data and a few competitor lookups, SEO Skill does it in your AI agent from $10 a month.',
    checked: '2026-11-03',
    picks: [
      {
        lead: 'Pick SpyFu if',
        reasons: [
          'You run Google Ads as well as SEO and want the keywords and ad tests your competitors have run for years',
          'You want unlimited searches and exports for a flat monthly price',
          'You want a team of 5 on one plan, at $249 a month',
          'You want an audit that publishes title and meta fixes you approve, with rollback',
        ],
      },
      {
        lead: 'Pick Ahrefs if',
        reasons: [
          'Backlinks are the main job, and you want an index from a crawler the company runs itself',
          'You want an AI agent to read its data in Claude or ChatGPT on the web',
          'You want a free account for your own verified sites, with no trial clock and no card',
          'You want Search Console history kept past Google’s 16 months next to its own data',
        ],
      },
    ],
    matchups: [
      {
        id: 'side-by-side',
        title: 'SpyFu and Ahrefs side by side',
        text: 'Row by row, from each company’s own pricing and help pages. A badge marks the tool a row favours, and rows without one are a trade-off.',
        tools: [spyfu, ahrefs],
        rows: [
          {
            label: 'Built for',
            values: [
              'Google Ads and SEO competitor research: the keywords rivals buy and rank for',
              'SEO research on its own crawler, backlinks first',
            ],
          },
          {
            label: 'Cheapest plan',
            values: [
              'Basic, $39 a month or $29 paid yearly. 10,000 result rows, 5,000 tracked keywords, no API',
              'Starter, $29 a month, monthly only. 200 credits, 50 tracked keywords, no API',
            ],
          },
          {
            label: 'Main plan for one person',
            values: [
              'Pro + AI, $59 the first month then $119, or $89 paid yearly. Unlimited results and exports',
              'Lite, $129 a month or $1,290 a year. 1,000 credits a month',
            ],
            ahead: 0,
          },
          {
            label: 'Free version',
            values: [
              'Works on any domain with no time limit, with results cut short',
              'Ahrefs Free, only for sites you verify as your own',
            ],
            ahead: 0,
          },
          {
            label: 'Trial and refunds',
            values: [
              'No trial. 30-day money back guarantee on paid plans',
              'No trial. No refunds in general; a monthly plan you haven’t used can be refunded on request',
            ],
            ahead: 0,
          },
          {
            label: 'History',
            values: [
              '10+ years of ad and organic ranking history on Pro + AI',
              '6 months on Lite, 2 years on Standard, 5 years on Advanced',
            ],
            ahead: 0,
          },
          {
            label: 'Backlink data',
            values: [
              'Backlinks by keyword',
              'Its own crawler and web index, with full backlink profiles in Site Explorer',
            ],
            ahead: 1,
          },
          {
            label: 'Extra users',
            values: [
              '$15 a month on Basic, $30 on other plans. Team/Agency includes 5',
              '$40 to $100 a month each by plan. Starter can’t add users',
            ],
            ahead: 0,
          },
          {
            label: 'AI agent access',
            values: [
              'A custom GPT in ChatGPT, and a REST API on Pro + AI with $40 of credit a month. No MCP server stated',
              'MCP server from Lite, in Claude, ChatGPT and other clients, with 200,000 API units a month',
            ],
            ahead: 1,
          },
          {
            label: 'Changes to your site',
            values: [
              'Its audit can publish title, meta and H1 fixes you approve through a snippet, with rollback',
              'Patches through the Project Boost Max add-on',
            ],
          },
        ],
      },
    ],
    yearCost: [
      {
        label: 'One person on SpyFu Basic',
        value: 468,
        note: '$39 a month, no API',
      },
      {
        label: 'One person on SpyFu Pro + AI',
        value: 1368,
        note: '$59 the first month, then $119 a month',
      },
      {
        label: 'One person on Ahrefs Lite',
        value: 1548,
        note: '$129 a month, MCP server included',
      },
      skillYear,
    ],
    yearCaption:
      'Paid monthly, before extra users and add-ons, from each company’s pricing page. Paying yearly takes SpyFu Pro + AI to $1,068 and Ahrefs Lite to $1,290.',
    ours: 'It shows the organic keywords a competitor ranks for, and it has no ad history. It can also run its research on your own Ahrefs API key.',
    faq: [
      {
        question: 'Is SpyFu cheaper than Ahrefs?',
        answer:
          'Yes, at every level that compares. SpyFu Basic is $39 a month, or $29 paid yearly, and Pro + AI is $119 a month with unlimited searches. Ahrefs Lite is $129 a month with 1,000 credits. Ahrefs Starter is $29, but it gives only 200 credits a month.',
      },
      {
        question: 'Is SpyFu as good as Ahrefs for backlinks?',
        answer:
          'No. SpyFu shows backlinks by keyword as one feature among its ad and competitor tools. Ahrefs builds its product around its own crawler and backlink index, with full link profiles for any site.',
      },
      {
        question: 'Is SpyFu free?',
        answer:
          'SpyFu’s free version works without an account and has no time limit, but results are cut short. Sharing an email lets you search as often as you want. Full results and tracking need a paid plan.',
      },
      {
        question: 'Can my AI agent use SpyFu or Ahrefs?',
        answer:
          'Ahrefs has an MCP server for Claude, ChatGPT and other clients from Lite at $129 a month. SpyFu has a custom GPT in ChatGPT and a REST API on Pro + AI, and no MCP server is stated on its pages.',
      },
      {
        question: 'Can SEO Skill use my SpyFu or Ahrefs account?',
        answer: `${ahrefsKey} SEO Skill doesn’t read a SpyFu key.`,
      },
      {
        question: 'Is there a cheaper alternative to both?',
        answer:
          'For your own site, Google Search Console is free, and SEO Skill gives your AI agent that data at no cost. For competitor keywords it charges by the request from a $10 a month plan, with no fee per person. It has no ad history, so for Google Ads research SpyFu still covers more.',
      },
    ],
    related: [
      related.ahrefsVsSemrush,
      related.ahrefsPricing,
      related.ubersuggestVsAhrefs,
      related.all,
    ],
  },

  'ubersuggest-vs-ahrefs': {
    slug: 'ubersuggest-vs-ahrefs',
    title: 'Ubersuggest vs Ahrefs vs Semrush on price and data',
    description:
      'Ubersuggest vs Ahrefs and Ubersuggest vs Semrush on price, lifetime plans, free use, backlink data and AI agent access, with where each one comes out ahead.',
    h1: 'Ubersuggest vs Ahrefs and Semrush',
    lead: 'The budget SEO suite against the two big ones, compared on price, where the data comes from and what you get free.',
    answer:
      'Ubersuggest is the cheap choice, at $29 a month, $16 a month paid yearly or $290 once, against $129 for Ahrefs Lite and $139 for Semrush’s SEO plan. Ahrefs runs its own crawler for backlinks, while Ubersuggest’s links come from the Moz API, and Semrush has the biggest free plan of the three at 10 reports a day. Ubersuggest says a free account is enough to try its Claude plugin, while Ahrefs and Semrush put their MCP servers on $129 and $199 plans. For your own site’s data and a few competitor lookups, SEO Skill does it in your AI agent from $10 a month.',
    checked: '2026-11-03',
    picks: [
      {
        lead: 'Pick Ubersuggest if',
        reasons: [
          'You want the lowest price for keyword, backlink and audit checks, or would rather pay once for a lifetime plan',
          'You want to try its tools in Claude, ChatGPT or Cursor before paying',
          'You run WordPress and want to apply title, meta and H1 fixes from wp-admin',
          'You need a few searches a day, and 3 free ones may be enough',
        ],
      },
      {
        lead: 'Pick Ahrefs or Semrush if',
        reasons: [
          'You research backlinks seriously: Ahrefs runs its own crawler',
          'You want SEO history back to 2012, on Semrush Pro+',
          'You want 10 free reports a day on any domain, on Semrush’s free plan',
          'You also need local, ads, social or traffic toolkits, which Semrush sells',
        ],
      },
    ],
    matchups: [
      {
        id: 'vs-ahrefs',
        title: 'Ubersuggest vs Ahrefs',
        text: 'Row by row, from each company’s own pricing and help pages. A badge marks the tool a row favours, and rows without one are a trade-off.',
        tools: [ubersuggest, ahrefs],
        rows: [
          {
            label: 'Cheapest plan',
            values: [
              'Individual, $29 a month, $16 a month paid yearly, or $290 once for a lifetime plan',
              'Starter, $29 a month, monthly only. 200 credits, 50 tracked keywords',
            ],
            ahead: 0,
          },
          {
            label: 'Bigger plans',
            values: [
              'Business $49 and Enterprise $99 a month',
              'Lite $129, Standard $249 and Advanced $449 a month',
            ],
            ahead: 0,
          },
          {
            label: 'Free version',
            values: [
              '3 searches a day on any domain, 1 project and a 150-page audit a week',
              'Ahrefs Free, only for sites you verify as your own',
            ],
            ahead: 0,
          },
          {
            label: 'Free trial',
            values: [
              'A one-time 7-day trial of a monthly plan, with payment details',
              'None. Ahrefs says it doesn’t run trials',
            ],
            ahead: 0,
          },
          {
            label: 'Backlink data',
            values: [
              'From the Moz API, with 3 years of link history on paid plans',
              'Its own crawler and web index',
            ],
            ahead: 1,
          },
          {
            label: 'Keyword data',
            values: [
              'Its own estimates built from Google’s API, updated monthly',
              'Its own keyword database',
            ],
          },
          {
            label: 'AI agent access',
            values: [
              'MCP server with 42 tools in ChatGPT, Claude, Claude Code and Cursor. Its Claude page says a free account is enough for the plugin',
              'MCP server from Lite at $129, with 200,000 API units a month',
            ],
            ahead: 0,
          },
          {
            label: 'Changes to your site',
            values: [
              'A WordPress plugin applies title, meta and H1 fixes after a preview',
              'Patches through the Project Boost Max add-on',
            ],
          },
        ],
      },
      {
        id: 'vs-semrush',
        title: 'Ubersuggest vs Semrush',
        text: 'Semrush costs more, and gives more free. The same rows, from each company’s own pages.',
        tools: [ubersuggest, semrush],
        rows: [
          {
            label: 'Cheapest plan',
            values: [
              'Individual, $29 a month, $16 a month paid yearly, or $290 once',
              'SEO, $139 a month or $117.33 paid yearly',
            ],
            ahead: 0,
          },
          {
            label: 'Free version',
            values: [
              '3 searches a day, 1 project, 25 tracked keywords',
              '10 reports a day, 1 demo project, 10 tracked keywords',
            ],
            ahead: 1,
          },
          {
            label: 'Free trial',
            values: [
              'One-time 7 days, with payment details',
              '7 days, with a card',
            ],
          },
          {
            label: 'Extra users',
            values: [
              '$5 a month each, as an add-on',
              '$45 to $100 a month each by plan',
            ],
            ahead: 0,
          },
          {
            label: 'History',
            values: [
              'Not stated for keywords and traffic. 3 years of link history on paid plans',
              'Back to January 2012 for the main databases, on Pro+ and up',
            ],
            ahead: 1,
          },
          {
            label: 'AI agent access',
            values: [
              'MCP server with 42 tools, a free account is enough to try it in Claude',
              'MCP server from Starter at $199, with 50,000 API units a month',
            ],
            ahead: 0,
          },
          {
            label: 'Beyond SEO',
            values: [
              'Local SEO, AI search visibility and an AI writer in the same plans',
              'Separate toolkits for local, content, social, ads, traffic and AI visibility',
            ],
          },
        ],
      },
    ],
    yearCost: [
      {
        label: 'One person on Ubersuggest Individual',
        value: 348,
        note: '$29 a month, or $192 a year paid yearly',
      },
      {
        label: 'One person on Ahrefs Lite',
        value: 1548,
        note: '$129 a month, MCP server included',
      },
      {
        label: 'One person on Semrush SEO',
        value: 1668,
        note: '$139 a month, no MCP server',
      },
      skillYear,
    ],
    yearCaption:
      'Paid monthly, before extra users and add-ons, from each company’s pricing page. Ubersuggest also sells Individual for $290 once, as a lifetime plan.',
    ours: 'It can also run its research on your own Ahrefs API key.',
    faq: [
      {
        question: 'Is Ubersuggest as good as Ahrefs?',
        answer:
          'For a few keyword ideas and quick checks, it covers the basics for $29 a month against $129 for Ahrefs Lite. For backlinks, no: Ubersuggest’s link data comes from the Moz API, while Ahrefs runs its own crawler and index.',
      },
      {
        question: 'Is Ubersuggest better than Semrush?',
        answer:
          'Ubersuggest is much cheaper, $29 a month against $139, and its MCP server can be tried with a free account. Semrush gives more free, with 10 reports a day, and keeps history back to 2012 on Pro+. Pick by budget and how much history you need.',
      },
      {
        question: 'Is Ubersuggest free?',
        answer:
          'Ubersuggest has a free account with no time limit that gives 3 searches a day, 1 project, 25 tracked keywords and a 150-page audit a week. Paid monthly plans also have a one-time 7-day trial that needs payment details.',
      },
      {
        question: 'Does Ubersuggest have a lifetime deal?',
        answer:
          'Yes. Its pricing page shows lifetime plans as a limited offer: $290 for Individual, $490 for Business and $990 for Enterprise, paid once and not refundable. An AI add-on is billed yearly on top.',
      },
      {
        question:
          'Can SEO Skill use my Ubersuggest, Ahrefs or Semrush account?',
        answer: `${ahrefsKey} SEO Skill doesn’t read an Ubersuggest or Semrush key.`,
      },
      {
        question: 'Is there a cheaper alternative to all three?',
        answer:
          'For your own site, Google Search Console is free, and SEO Skill gives your AI agent that data at no cost. For competitor research it charges by the request from a $10 a month plan, with unlimited sites and no fee per person.',
      },
    ],
    related: [
      related.ahrefsVsSemrush,
      related.spyfuVsAhrefs,
      related.ahrefsPricing,
      related.semrushPricing,
    ],
  },
}
