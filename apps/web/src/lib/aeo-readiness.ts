// Turns the AEO readiness checker's data into the page's sections: what to
// change first, whether AI crawlers and Google can read the site's pages,
// how it does in AI search today, then what live AI answers say. Pure, so
// the page script only draws. Missing data is worded as missing, never as
// zero.
import {
  type AiBreakdown,
  type AiPageReadiness,
  type AiSearchFix,
  type AiSearchFree,
  type AiSearchPaid,
  aiPageFix,
} from '@seo/core/commands'
import {
  actionNumbers,
  count,
  moved,
  pagePath,
  type Section,
  upDown,
  whole,
} from './ai-traffic'

// The free sections: the questions people bring from AI, the visits AI
// assistants send and whether AI crawlers can read the site, from the
// person's own accounts and robots.txt.
export function freeSections(free: AiSearchFree): Section[] {
  const sections: Section[] = []
  if (free.questions.length) {
    sections.push({
      key: 'questions',
      title: `People bring ${count(free.questions.length, 'question')} from AI chats to your site`,
      text: "These Search Console searches read like questions typed into AI Mode or an assistant. They're the questions to check in AI answers, and the live check below asks them.",
      rows: free.questions.map((question) => ({
        title: question.query,
        value: count(question.impressions, 'impression'),
        text: question.page
          ? `Google showed ${pagePath(question.page)}`
          : undefined,
      })),
    })
  } else {
    sections.push({
      key: 'questions',
      title: 'No AI-style questions reach your site in Search Console yet',
      text: 'Search Console shows no long or chat-style questions for this property in the last 28 days. The live check below then asks the questions saved for the site, if there are any.',
      rows: [],
    })
  }
  const referrals = free.referrals
  if (referrals) {
    const change = moved(referrals.sessions, referrals.previous)
    sections.push({
      key: 'referrals',
      title: `AI assistants sent ${count(referrals.sessions, 'visit')} in the last 28 days`,
      text: `From Google Analytics: visits from ChatGPT, Perplexity, Claude, Gemini, Copilot and other assistants${change === null ? '' : `, ${upDown(change)} on the 28 days before`}.${referrals.keyEvents === null ? '' : ` ${count(referrals.keyEvents, 'key event')} came from these visits, such as sign-ups.`} Visits from Google's AI Overviews and AI Mode arrive as Google search, so they aren't in this number.`,
      rows: referrals.bySource.slice(0, 6).map((row) => ({
        title: row.source,
        value: count(row.sessions, 'visit'),
      })),
    })
  } else {
    sections.push({
      key: 'referrals',
      title: 'Google Analytics has no visits from AI assistants to show',
      text: "No Google Analytics property on your Google accounts matches this site, or it couldn't be read. Visits from ChatGPT and other assistants show here once one does.",
      rows: [],
    })
  }
  const crawlers = free.crawlers
  const fetches = free.fetches
  if (crawlers.state === 'unknown') {
    sections.push({
      key: 'crawlers',
      title: "We couldn't read your robots.txt",
      text: `${crawlers.reason} So we can't say whether AI crawlers may read your pages.`,
      rows: [],
    })
  } else {
    const searchBots = crawlers.bots.filter((bot) => bot.purpose !== 'training')
    const blocked = searchBots.filter((bot) => !bot.allowed)
    const training = crawlers.bots.filter(
      (bot) => bot.purpose === 'training' && !bot.allowed,
    )
    sections.push({
      key: 'crawlers',
      title: blocked.length
        ? `Your robots.txt blocks ${count(blocked.length, 'crawler')} that AI search uses`
        : 'AI search crawlers may read your pages',
      text: [
        crawlers.state === 'missing'
          ? 'Your site has no robots.txt, so every crawler may read it.'
          : 'We read your robots.txt as each crawler would, for your home page.',
        fetches.state === 'read'
          ? "Then we asked for your home page as four AI crawlers, as the fetcher Google's AI Mode uses and as a browser, to catch a firewall that turns crawlers away."
          : `We couldn't test your firewall: ${lower(fetches.reason)}`,
        training.length
          ? `It ${blocked.length ? 'also ' : ''}blocks ${count(training.length, 'training crawler')}, such as ${training[0]?.bot}. That keeps your pages out of model training, not out of AI search answers.`
          : '',
        training.some((bot) => bot.bot === 'Google-Extended')
          ? "Blocking Google-Extended doesn't touch Google Search or AI Overviews, but it does keep your pages out of Gemini's answers."
          : '',
      ]
        .filter(Boolean)
        .join(' '),
      rows: searchBots.map((bot) => {
        const fetched =
          fetches.state === 'read'
            ? fetches.bots.find((item) => item.bot === bot.bot)
            : undefined
        const turned =
          fetched &&
          (fetched.result === 'blocked' || fetched.result === 'challenge')
        return {
          title: bot.bot,
          value: !bot.allowed ? 'Blocked' : turned ? 'Check' : 'Allowed',
          text: [
            BOT_USE[bot.purpose],
            !fetched
              ? ''
              : turned
                ? `robots.txt allows it, but your home page ${fetched.result === 'challenge' ? 'showed it a bot check' : `answered HTTP ${fetched.status}`}`
                : fetched.result === 'ok'
                  ? 'Your home page loaded for it'
                  : '',
          ]
            .filter(Boolean)
            .join('. ')
            .concat('.'),
        }
      }),
    })
  }
  return sections
}

const BOT_USE: Record<string, string> = {
  google: 'Crawls for Google Search, AI Overviews and AI Mode',
  search: 'Indexes pages for an AI search engine',
  user: 'Fetches a page when a person asks the assistant',
  other: 'Fetches pages for other AI uses',
}

// What to change first, from every check that ran. A page fix from the AI
// numbers keeps its numbers.
export function fixSection(
  fixes: AiSearchFix[],
  data: AiBreakdown | null,
): Section {
  return {
    key: 'fixes',
    title: fixes.length
      ? `${count(fixes.length, 'change')} to make first`
      : 'Nothing to fix from these checks',
    text: fixes.length
      ? 'In order. Access comes first, because an AI engine has to read a page before it can cite it.'
      : 'No page here is blocked or losing AI impressions. The live check shows what AI answers say on your questions.',
    rows: fixes.map((fix) => {
      const action = data?.actions.find(
        (item) => item.page === fix.page && item.kind === fix.kind,
      )
      return {
        title: fix.title,
        text: [
          fix.page ? `${pagePath(fix.page)}.` : '',
          action ? actionNumbers(action) : '',
          fix.text,
        ]
          .filter(Boolean)
          .join(' '),
      }
    }),
  }
}

const ENGINES: [string, string][] = [
  ['chatgpt', 'ChatGPT'],
  ['gemini', 'Gemini'],
  ['google_ai_mode', 'Google AI Mode'],
  ['google_ai_overview', 'Google AI Overviews'],
]

const named = (result: string) => result === 'cited' || result === 'mentioned'

// What the live checks found. Each answer is one sample, and the page
// says so.
export function paidSections(paid: AiSearchPaid, site: string): Section[] {
  const sections: Section[] = []
  const found = paid.answers
  if (found?.answers.length) {
    const read = found.answers
    const hits = read.filter((answer) => named(answer.result)).length
    sections.push({
      key: 'answers',
      title: `AI answers mentioned ${site} in ${hits} of ${count(read.length, 'answer')}`,
      text: 'We asked ChatGPT, Gemini, Google AI Mode and AI Overviews your questions once each. Cited means the answer links your site. Mentioned means it mentions you without a link. One run is a snapshot, since the same question can get another answer an hour later.',
      rows: ENGINES.flatMap(([engine, name]) => {
        const rows = read.filter((answer) => answer.engine === engine)
        if (!rows.length) return []
        const cited = rows.filter((answer) => answer.result === 'cited').length
        const mentioned = rows.filter(
          (answer) => answer.result === 'mentioned',
        ).length
        return [
          {
            title: name,
            value: `${cited + mentioned} of ${rows.length}`,
            text: `Cited ${cited}, mentioned ${mentioned}.`,
          },
        ]
      }),
    })
    const questions = [...new Set(read.map((answer) => answer.question))]
    sections.push({
      key: 'by-question',
      title: 'Question by question',
      text: 'Which engines mentioned you, and the competitors they mentioned instead.',
      rows: questions.map((question) => {
        const rows = read.filter((answer) => answer.question === question)
        const engines = rows
          .filter((answer) => named(answer.result))
          .map((answer) => ENGINES.find(([id]) => id === answer.engine)?.[1])
          .filter(Boolean)
        const rivals = [
          ...new Set(rows.flatMap((answer) => answer.competitors)),
        ]
        return {
          title: question,
          value: `${engines.length} of ${rows.length}`,
          text: `${engines.length ? `Mentioned by ${engines.join(', ')}.` : 'No engine mentioned you.'}${rivals.length ? ` Competitors mentioned: ${rivals.join(', ')}.` : ''}`,
        }
      }),
    })
    if (found.shareOfVoice.length > 1) {
      sections.push({
        key: 'voice',
        title: 'Who AI answers mention on your questions',
        text: 'You and the competitors saved for this site, judged on the same answers.',
        rows: found.shareOfVoice.map((voice) => ({
          title: voice.domain,
          value: `${voice.cited + voice.mentioned} of ${voice.read}`,
          text: `Cited ${voice.cited}, mentioned ${voice.mentioned}.`,
        })),
      })
    }
    if (found.citedSites.length) {
      sections.push({
        key: 'cited',
        title: 'The sites AI answers cite most on your questions',
        text: 'These pages are what the engines read to write the answer. Review sites, lists and forums often lead. One that mentions your competitors and not you is worth a polite email.',
        rows: found.citedSites.slice(0, 8).map((row) => ({
          title: row.host,
          value: count(row.answers, 'answer'),
        })),
      })
    }
    if (found.searches.length) {
      sections.push({
        key: 'searches',
        title: 'What ChatGPT searched for to answer',
        text: 'ChatGPT reports the web searches it ran. Each is a search a page of yours could answer.',
        rows: found.searches.map((row) => ({
          title: row.query,
          value: count(row.answers, 'answer'),
        })),
      })
    }
  }
  if (paid.citations) {
    sections.push({
      key: 'citations',
      title: paid.citations.length
        ? `Google's AI Overviews cite ${site} for these searches`
        : `DataForSEO found no AI Overview that cites ${site}`,
      text: paid.citations.length
        ? "From DataForSEO's last record of each results page, biggest searches first. Volumes are estimates."
        : "DataForSEO's records of Google results show no AI Overview citing the site. Its records cover a sample of searches, not every one.",
      rows: paid.citations.map((row) => ({
        title: row.keyword,
        href: row.url,
        value: row.volume === null ? undefined : `${whole(row.volume)} a month`,
        text: pagePath(row.url),
      })),
    })
  }
  if (paid.counts?.length) {
    sections.push({
      key: 'counts',
      title: 'How often AI answers cite you in DataForSEO’s sample',
      text: "Counts of answers in DataForSEO's database of ChatGPT and AI Overviews answers, with each site's share. A sample of questions, separate from the live answers above, so never add the two.",
      rows: paid.counts.map((row) => ({
        title: `${row.site} in ${row.engine}`,
        value: count(row.mentions, 'answer'),
        text:
          row.share === null
            ? undefined
            : `${row.share}% of these sites' answers`,
      })),
    })
  }
  return sections
}

// Each page read for readiness, with the one thing to fix on it, or ready.
export function pagesSection(pages: AiPageReadiness[]): Section {
  const ready = pages.filter((page) => !aiPageFix(page)).length
  return {
    key: 'pages',
    title: pages.length
      ? `${ready} of ${count(pages.length, 'page')} that matter in AI search ${ready === 1 ? 'is' : 'are'} ready for AI answers`
      : 'No pages to check yet',
    text: pages.length
      ? "The pages AI answers send people to, the pages Google showed for questions from AI chats, and your home page. Each is read live, as a crawler that doesn't run scripts sees it, and checked in Google's URL Inspection."
      : 'Search Console has no AI or question pages for this property yet, and the home page could not be read.',
    rows: pages.map((page) => {
      const fix = aiPageFix(page)
      return {
        title: pagePath(page.url),
        href: page.url,
        value: fix ? 'Fix' : 'Ready',
        text: [
          fix ? `${fix.title}.` : '',
          page.indexed === 'indexed'
            ? 'Indexed in Google.'
            : page.indexed === 'not_indexed'
              ? `Not indexed${page.coverage ? ` (${page.coverage})` : ''}.`
              : 'Index status unknown.',
          page.textChars === null
            ? 'Text not read.'
            : `${whole(page.textChars)} characters of main text in the HTML${page.shell ? `, with ${page.shell}` : ''}.`,
          page.nosnippet
            ? 'Blocks snippets.'
            : page.snippetLimit !== null
              ? `Snippets up to ${whole(page.snippetLimit)} characters.`
              : 'Snippets allowed.',
          page.bing === 'noarchive'
            ? 'Not linked in Copilot (noarchive).'
            : page.bing === 'nocache'
              ? 'Title and snippet only in Copilot (nocache).'
              : '',
        ]
          .filter(Boolean)
          .join(' '),
      }
    }),
  }
}

// Whether AI engines can read the site: robots.txt, then each page.
export const readinessSections = (free: AiSearchFree): Section[] => [
  ...freeSections(free).filter((item) => item.key === 'crawlers'),
  pagesSection(free.pages),
]

// How the site does in AI search today, from its own accounts: Google's AI
// numbers, the questions from AI chats and the visits AI assistants send.
export function performanceSections(
  free: AiSearchFree,
  data: AiBreakdown | null,
): Section[] {
  const ai = data?.current.ai
  const before = data?.previous?.ai
  const change = ai && before ? moved(ai.clicks, before.clicks) : null
  return [
    data && ai
      ? {
          key: 'ai-numbers',
          title: `AI Overviews and AI Mode sent ${count(ai.clicks, 'click')} in the last 28 days`,
          text: `Google showed your pages ${count(ai.impressions, 'time')} in these AI answers${change === null ? '' : `, and clicks went ${upDown(change)} on the 28 days before`}. From Search Console's own AI data. The AI Overview traffic checker breaks these down by day, page and country.`,
          rows: data.pages.slice(0, 5).map((page) => ({
            title: pagePath(page.page),
            href: page.page,
            value: count(page.clicks, 'click'),
            text: `${count(page.impressions, 'AI impression')}`,
          })),
        }
      : {
          key: 'ai-numbers',
          title:
            'Google has no AI Overviews or AI Mode numbers for this site yet',
          text: "Search Console sends nothing when it has no AI impressions to report, so this is missing data, not a zero. A site turned off in Search Console's settings (Generative AI in Search) gets none.",
          rows: [],
        },
    ...freeSections(free).filter((item) => item.key !== 'crawlers'),
  ]
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
