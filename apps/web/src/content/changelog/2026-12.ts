import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-12-13',
    kind: 'Fixed',
    title: 'Cited pages work before you write a business context',
    text: 'Ask which pages AI answers cite for your site and you get the list from your latest check, whatever questions it asked. Before, it said there was no data until you had written a business context.',
    link: {
      href: '/docs/ai-visibility#see-which-pages-ai-answers-cite',
      label: 'See which pages AI answers cite',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Fixed',
    title: 'Exact ranking pages no longer time out',
    text: 'Ask for the exact pages ranking for a search and your agent gets them, even for five searches at once. Before, the wait could outlast your agent, so the call failed.',
    points: [
      'AI answer checks now count an AI Overview that links to your site as cited, with the page it links. Before, its links were hidden behind Google, so it could only count as a mention.',
    ],
    link: {
      href: '/docs/research#get-the-exact-ranking-pages',
      label: 'Get the exact ranking pages',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Fixed',
    title: 'Pages Google indexes behind a robots.txt block get flagged',
    text: 'Ask your agent why pages aren’t indexed and a page Google lists as indexed, though blocked by robots.txt, now needs a look, or a fix when your sitemap lists it, with what to change. Before, it could pass as indexed.',
    points: ['The weekly site audit lists these pages too.'],
    link: {
      href: '/docs/indexing#pages-google-indexes-though-robotstxt-blocks-them',
      label: 'Pages Google indexes though robots.txt blocks them',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Improved',
    title: 'Brand splits warn about Google’s new brand labels',
    text: 'Google counts fewer searches as brand from 5 December. Compare dates across that day and the report now says part of a brand drop can be Google’s new labels, not fewer people searching for you.',
    points: [
      'The report no longer tells your agent to save a search for the service you sell as a brand name just because Google labelled it brand.',
    ],
    link: {
      href: '/docs/report#brand-and-not-brand',
      label: 'Brand and not brand',
    },
  },
  {
    date: '2026-12-11',
    kind: 'New',
    title: 'Put your site’s result on seoskill.dev',
    text: 'If your clicks went up while your agent used SEO Skill, ask it to check your numbers and send your result. Once approved, it gets a card on the results page and a page of its own with your weekly chart.',
    link: {
      href: '/results#join-heading',
      label: 'Get your own result on this page',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Fixed',
    title: 'AI answers that fail no longer use your usage',
    text: 'When ChatGPT, Gemini, AI Mode or AI Overviews fails to answer one of your questions, that answer now costs nothing, and the result names it so your agent can ask just that question and engine again.',
    points: [
      'Paging through keyword ideas for several seeds keeps the same total on every page and never pays again.',
      'An overlap check leaves out a keyword whose search came back with no results, instead of showing it as no overlap.',
    ],
    link: {
      href: '/docs/ai-visibility#when-an-answer-fails',
      label: 'When an answer fails',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Fixed',
    title: 'Long date ranges no longer compare against empty months',
    text: 'Ask your agent for Search Console rows over a long range and the previous period no longer shows 0 for months Google no longer keeps. Those numbers stay empty, and the result says which dates the comparison covers.',
    points: [
      'Sorting by best position puts days with no position last instead of first.',
    ],
    link: {
      href: '/docs/data#the-previous-period',
      label: 'The previous period',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Improved',
    title: 'See what your fixes did, in the Monday email and from your agent',
    text: 'When fixes your agent made reach their 28 or 56 day result, the Monday summary now adds up their Google clicks before and after, such as 40 to 95, instead of only saying how many have results.',
    points: [
      'Ask your agent for the next step and it tells you the same total for every fix measured so far.',
    ],
    link: {
      href: '/docs/alerts#results-of-earlier-fixes',
      label: 'Results of earlier fixes',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Fixed',
    title: 'Rank tracker searches stay out of your AI questions',
    text: 'Searches a rank tracker runs with its job number in front, such as “15036: where does my website rank”, no longer count as questions people asked AI, so live AI answer checks never pay to ask them.',
    link: {
      href: '/docs/report#questions-people-ask-ai',
      label: 'Questions people ask AI',
    },
  },
  {
    date: '2026-12-11',
    kind: 'New',
    title: 'Audit how ready your site is for AI search',
    text: 'The new AEO readiness checker tests whether AI crawlers can reach your key pages, past robots.txt and firewalls, checks them for indexing, snippet limits and JavaScript-only content, and shows how you do in AI answers today.',
    points: [
      'A live check, paid from your free credit, asks ChatGPT, Gemini, AI Mode and AI Overviews the questions your visitors bring from AI chats, shows who they name instead of you and emails you the report.',
    ],
    link: {
      href: '/tools/aeo-readiness-checker',
      label: 'AEO readiness checker',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Fixed',
    title: 'Post ideas now skip searches from a brief viral spike',
    text: 'Ask what to post next on a social account, and your agent now suggests only searches where Google shows your posts on most days. Searches where a post appeared for only a few days, while it went viral, are listed separately. An average position of 6 is no longer described as ranking 6th.',
    points: [
      'A report on a social account no longer suggests rewriting the titles of posts nobody will go back and edit. Your agent points you to what to post next instead.',
    ],
    link: {
      href: '/docs/next#grow-a-social-profile-in-ai-search',
      label: 'Grow a social profile in AI search',
    },
  },
  {
    date: '2026-12-11',
    kind: 'Improved',
    title: 'See which pages AI assistants read for people',
    text: 'The log file analyzer now gives each AI crawler its own row and says what it fetched for: training, an AI search index, or a page ChatGPT, Claude or Perplexity opened to answer someone.',
    link: { href: '/tools/server-log-analyzer', label: 'Log file analyzer' },
  },
  {
    date: '2026-12-10',
    kind: 'New',
    title: 'See the sign-ups your SEO brings',
    text: 'Ask how many sign-ups your site has had since its baseline, and your agent counts them from Google Analytics, Clicky or Simple Analytics, each in its own terms. Your Monday summary shows them too.',
    points: [
      'Group your pages by kind, such as comparison, docs and blog, and your report shows which kinds bring sign-ups.',
      'Visits from ChatGPT and other AI apps now show the sign-ups they led to.',
    ],
    link: {
      href: '/docs/report#count-sign-ups-from-each-analytics-tool',
      label: 'Count sign-ups from each analytics tool',
    },
  },
  {
    date: '2026-12-10',
    kind: 'New',
    title: 'Sign out connected agents from your account page',
    text: 'Choose Sign out connected agents on your account page to revoke every MCP agent linked to your account without deleting your sites, keys or settings. Each agent asks you to sign in again when it next refreshes.',
    link: {
      href: '/docs/mcp#sign-out-connected-agents',
      label: 'Sign out connected agents',
    },
  },
  {
    date: '2026-12-10',
    kind: 'Improved',
    title: 'Before-and-after comparisons check the date',
    text: 'Ask your agent to compare before and after a change, and it now says whether traffic really moved on that day or earlier, leaves out a few odd days such as a burst of clicks, and says whether the change is bigger than normal swings.',
    link: {
      href: '/docs/compare#check-the-change-started-on-your-date',
      label: 'Check the change started on your date',
    },
  },
  {
    date: '2026-12-10',
    kind: 'Fixed',
    title: 'No more false zeros in big comparisons',
    text: 'On sites with thousands of pages, a page or search that still had traffic could show as zero in a before-and-after comparison, and look like a total loss. Its real numbers now show.',
    link: {
      href: '/docs/compare#check-the-change-started-on-your-date',
      label: 'Check the change started on your date',
    },
  },
  {
    date: '2026-12-10',
    kind: 'Improved',
    title: 'Report on your X, YouTube, Instagram and TikTok accounts',
    text: 'Ask your agent how a social account you added to Search Console did in Google, and it reports on it like a site, AI Overviews and AI Mode included. Ask what to post next, and it shows which posts AI answers pick up and the searches you could post about.',
    points: [
      'Add a social account to the weekly site audit, and every Monday you get its Google clicks and its AI Overviews and AI Mode numbers.',
    ],
    link: {
      href: '/docs/next#grow-a-social-profile-in-ai-search',
      label: 'Grow a social profile in AI search',
    },
  },
  {
    date: '2026-12-09',
    kind: 'New',
    title: 'Free AI Overview traffic checker',
    text: 'Sign in with Google and pick a Search Console property to see your AI Overviews and AI Mode clicks against the 28 days before, plus the pages to fix first, such as pages AI answers show but people rarely click.',
    link: {
      href: '/tools/ai-overview-traffic-checker',
      label: 'AI Overview traffic checker',
    },
  },
  {
    date: '2026-12-09',
    kind: 'New',
    title: 'See your clicks from AI Overviews and AI Mode',
    text: 'Ask your agent how your pages do in AI Overviews and AI Mode, and it reads Google’s own clicks and impressions by page, country or date. Your report and Monday summary show them beside web search, with no export needed.',
    link: {
      href: '/docs/data#ai-overviews-and-ai-mode',
      label: 'AI Overviews and AI Mode',
    },
  },
  {
    date: '2026-12-09',
    kind: 'Fixed',
    title: 'Announced Google updates no longer show as rolling out',
    text: 'When Google announces an update ahead of time, your agent, your alerts and the update checker now treat it as announced, not started, and measure it from the day Google releases it.',
    link: {
      href: '/docs/alerts#google-algorithm-update-alerts',
      label: 'Google algorithm update alerts',
    },
  },
  {
    date: '2026-12-09',
    kind: 'Improved',
    title: 'Find cited pages that mention competitors but not you',
    text: 'Ask your agent which pages AI answers cite, and the pages that mention your competitors but leave you out now come first. For each one, your agent quotes where you fit and gives one reason its readers are better off with you.',
    link: {
      href: '/docs/ai-visibility#turn-cited-pages-into-outreach',
      label: 'Turn cited pages into outreach',
    },
  },
  {
    date: '2026-12-09',
    kind: 'Improved',
    title: 'Catch a broken fix early',
    text: 'Your agent now checks each changed page live before it marks the job fixed. If a fixed page loses a quarter of its clicks or impressions in its first 7 days, your Monday summary says so.',
    link: {
      href: '/docs/alerts#early-drop-after-a-fix',
      label: 'Early drop after a fix',
    },
  },
  {
    date: '2026-12-09',
    kind: 'New',
    title: 'Hear when a plan payment fails',
    text: 'If Stripe can’t take your plan payment, your agent now tells you the next time it uses SEO Skill. Your alert emails say it at the top too. Both give the day your plan ends and how to update your card.',
    link: {
      href: '/docs/usage#if-a-payment-fails',
      label: 'If a payment fails',
    },
  },
  {
    date: '2026-12-09',
    kind: 'Improved',
    title: 'See whether a page change moves AI answers',
    text: 'When your agent changes a page so AI answers get it right, it asks the questions that page should answer before the change and again 3 days after, so you see what moved without waiting a month.',
    link: {
      href: '/docs/ai-visibility#see-whether-a-page-change-moves-ai-answers',
      label: 'See whether a page change moves AI answers',
    },
  },
  {
    date: '2026-12-08',
    kind: 'Fixed',
    title: 'Adding a card now starts your free credit',
    text: 'When your $1 free credit waits for a card, the button on your account page and the link your agent gives you now open Stripe, and a card you save there starts the credit, including one saved through Link.',
    link: {
      href: '/docs/usage#try-research-with-the-1-free-credit',
      label: 'Try research with the $1 free credit',
    },
  },
  {
    date: '2026-12-08',
    kind: 'New',
    title: 'A $20 plan and help picking the right one',
    text: 'There’s now a $20 plan between $10 and $50, with $20 of usage a month. Ask your agent which plan to pick and it works it out from your sites, the AI questions you track and the research you run.',
    points: ['The pricing page has a plan picker that does the same sum.'],
    link: {
      href: '/docs/usage#work-out-which-plan-you-need',
      label: 'Work out which plan you need',
    },
  },
  {
    date: '2026-12-08',
    kind: 'Improved',
    title: 'See where a redirected page ends up',
    text: 'When a page drops out of Google because it now redirects, your index email and your agent say where it ends up and whether Google indexes that page. If it doesn’t, your agent can offer to submit it.',
    points: ['Redirects that loop, chain or end on an error are flagged too.'],
    link: {
      href: '/docs/alerts#pages-that-now-redirect',
      label: 'Pages that now redirect',
    },
  },
  {
    date: '2026-12-07',
    kind: 'Improved',
    title: 'Know why DataForSEO refused your own key',
    text: 'When DataForSEO turns down your own key, for example because an IP allowlist blocks our server or your balance ran out, your agent now tells you what’s wrong and what to change.',
    link: {
      href: '/docs/keys#when-dataforseo-refuses-your-key',
      label: 'When DataForSEO refuses your key',
    },
  },
  {
    date: '2026-12-07',
    kind: 'New',
    title: 'Indexing results for pages you submit to Google',
    text: 'When you submit pages to Google for indexing on your plan, you can now see which ones Google indexed and which it still hadn’t after about 14 days. Ask your agent any time, read each site’s Monday summary or turn on a daily email.',
    link: {
      href: '/docs/alerts#google-submission-results',
      label: 'Google submission results',
    },
  },
  {
    date: '2026-12-07',
    kind: 'Improved',
    title: 'Follow up to 10 competitors',
    text: 'Your business context now keeps up to 10 competitors, up from 5. AI answer checks and your tracked searches judge every one of them at no extra cost.',
    points: [
      'The weekly competitor keyword check reads all of them too, within its usual spending cap.',
    ],
    link: {
      href: '/docs/ai-visibility#share-of-voice-against-your-competitors',
      label: 'Share of voice',
    },
  },
  {
    date: '2026-12-07',
    kind: 'Improved',
    title: 'Monday emails are quicker to read',
    text: 'Each Monday summary now gives one plain line for each part of your week. Your inbox shows the site’s clicks and impressions before you open it. Ask your agent for the detail behind any line.',
    points: [
      'AI answers now say whether an answer links to your site, mentions it, or stopped doing either.',
    ],
    link: {
      href: '/docs/alerts#weekly-summary',
      label: 'Weekly summary',
    },
  },
  {
    date: '2026-12-07',
    kind: 'Improved',
    title: 'Background runs that fail are given back and say so',
    text: 'When a weekly crawl, competitor or AI answer check, or internal links run stops on an error, what it used now goes back to your balance by itself. Your weekly audit and your agent tell you it stopped and wasn’t charged.',
    points: [
      'Your agent no longer starts a new internal links run after a failed one until you ask.',
    ],
    link: {
      href: '/docs/usage#when-a-run-fails',
      label: 'When a run fails',
    },
  },
  {
    date: '2026-12-07',
    kind: 'Fixed',
    title: 'Moving up to a bigger plan goes through',
    text: 'Moving to a bigger plan from the account page or your agent failed and said your card was the problem, though nothing was charged. It now goes through on your saved card, and a problem on our side no longer blames your card.',
    link: {
      href: '/docs/usage#let-your-agent-manage-the-plan',
      label: 'Let your agent manage the plan',
    },
  },
  {
    date: '2026-12-06',
    kind: 'Fixed',
    title: 'Weekly crawls finish when a page is listed twice',
    text: 'A weekly site audit stopped without findings when your business context listed the same conversion page twice, such as a sign-up page on two subdomains. It now counts the page once and the crawl finishes.',
    link: {
      href: '/docs/weekly-site-audit#the-weekly-crawl',
      label: 'The weekly crawl',
    },
  },
  {
    date: '2026-12-06',
    kind: 'Improved',
    title: 'Big sites get a full crawl when you want one',
    text: 'Your weekly site audit can now crawl up to 20,000 pages, and your agent tells you a site’s size and what a full crawl costs before it picks one, so a big site isn’t cut short without you knowing.',
    points: [
      'Internal link checks on a site over 500 pages ask which size you want first.',
    ],
    link: {
      href: '/docs/weekly-site-audit#crawl-a-bigger-site',
      label: 'Crawl a bigger site',
    },
  },
  {
    date: '2026-12-06',
    kind: 'Improved',
    title: 'Pages more than three clicks from your home page are flagged',
    text: 'A crawl now flags every page more than three clicks from your home page, down from four, and your agent links the ones that matter from a page nearer the top. Google says it can use that path to judge how important a page is.',
    link: {
      href: '/docs/crawl#pages-more-than-three-clicks-from-the-home-page',
      label: 'Pages more than three clicks from the home page',
    },
  },
  {
    date: '2026-12-06',
    kind: 'New',
    title: 'Find a competitor’s dead pages that still have links',
    text: 'Ask your agent for the pages a competitor removed that other sites still link to. It checks each one is really gone, lists the pages that link to it and drafts a note offering your page instead, for you to approve.',
    points: ['Your agent’s monthly link search now includes them too.'],
    link: {
      href: '/docs/research#find-a-competitors-dead-pages-that-still-have-links',
      label: 'Find a competitor’s dead pages',
    },
  },
  {
    date: '2026-12-06',
    kind: 'New',
    title: 'Find every search that fits a pattern',
    text: 'Put a * in a keyword idea, such as "best * software", and your agent returns every search that fits, with its volume and difficulty, at the same price as other keyword ideas.',
    link: {
      href: '/docs/research#find-every-search-that-fits-a-pattern',
      label: 'Find every search that fits a pattern',
    },
  },
  {
    date: '2026-12-06',
    kind: 'New',
    title: 'Find a free tool worth building',
    text: 'When your agent looks for new pages each month, it also looks for one free tool your buyers search for, such as a calculator or checker, and keeps it only when the top results are tools, not articles.',
    link: {
      href: '/docs/next#find-a-free-tool-worth-building',
      label: 'Find a free tool worth building',
    },
  },
  {
    date: '2026-12-04',
    kind: 'Improved',
    title: 'Get the exact pages ranking on Google',
    text: 'Ask your agent for the exact ranking pages and search results come back with each full URL instead of a shortened link, at the same price. Video results now always name their site.',
    link: {
      href: '/docs/research#get-the-exact-ranking-pages',
      label: 'Get the exact ranking pages',
    },
  },
  {
    date: '2026-12-04',
    kind: 'Fixed',
    title: 'Check pages on sites that aren’t yours',
    text: "Asking your agent to check a prospect's or competitor's page no longer fails with a Search Console error. You get the live status, redirects, title, description, H1, canonical and robots tags.",
    link: {
      href: '/docs/page#check-a-page-on-a-site-that-isnt-yours',
      label: 'Check a page on a site that isn’t yours',
    },
  },
  {
    date: '2026-12-04',
    kind: 'New',
    title: 'Bing data in the hosted MCP',
    text: "Connect Bing once and your agent sees Bing's clicks, impressions, queries and pages beside Google's straight from the hosted MCP, with no CLI to install.",
    link: {
      href: '/docs/bing#connect-bing-on-your-account',
      label: 'Connect Bing on your account',
    },
  },
  {
    date: '2026-12-04',
    kind: 'New',
    title: 'Find buying questions no brand owns in AI answers',
    text: "Your agent's monthly AI check now lists the buying questions where AI answers recommend no brand, or a different one each time, and turns them into page ideas. It reads answers the check already asked for, at no extra cost.",
    link: {
      href: '/docs/ai-visibility#find-buying-questions-no-brand-owns',
      label: 'Find buying questions no brand owns',
    },
  },
  {
    date: '2026-12-04',
    kind: 'Improved',
    title: 'Copy checks find sections that make no sense quoted alone',
    text: 'AI answers often quote one section of a page. When you check copy, sections that open with "It" or "This is" now come back to review, with a question asking you to name the thing instead.',
    link: {
      href: '/docs/lint#make-each-section-make-sense-on-its-own',
      label: 'Make each section make sense on its own',
    },
  },
  {
    date: '2026-12-04',
    kind: 'New',
    title: 'Order an SEO and AI search audit of your site',
    text: 'Sign in with Google, pick your site and pay $500 once. SEO Skill gathers your Search Console data, crawls the site and asks AI engines your buyers’ questions, then Ian checks each finding and emails you a playbook within 3 days.',
    points: [
      'You don’t need a paid SEO Skill plan, and the playbook comes with prompts for your agent to keep the work going each month.',
    ],
    link: { href: '/audit', label: 'See the audit and a sample report' },
  },
  {
    date: '2026-12-03',
    kind: 'Fixed',
    title: 'Long keyword lists keep the searches DataForSEO took',
    text: 'When you cluster more than 100 keywords and DataForSEO fails partway, the searches it already took are kept and read back at no cost, instead of the whole call failing and paying again. The answer names the keywords whose searches failed.',
    link: {
      href: '/docs/research#cluster-a-keyword-list-into-pages',
      label: 'Cluster a keyword list into pages',
    },
  },
  {
    date: '2026-12-03',
    kind: 'New',
    title: 'Crawls find old Universal Analytics tags',
    text: 'A crawl now flags pages that still load a Universal Analytics tag, which Google shut down, and says whether a GA4 tag is there too. It asks you to move the page to your GA4 ID first, because the old tag can still be what feeds GA4.',
    link: {
      href: '/docs/crawl#old-universal-analytics-tags',
      label: 'Old Universal Analytics tags',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Improved',
    title: 'Check a live page from the hosted MCP',
    text: 'Ask your agent to check a live page for AI writing patterns and weak copy, and the hosted MCP now reads the page itself. The page check can return its main content too.',
    link: {
      href: '/docs/lint#check-a-live-page',
      label: 'Check a live page',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Fixed',
    title: 'Reports and page checks flag redirects that point back',
    text: 'When a page in a report, or a URL you check, redirects to one that points back with a canonical tag or a redirect of its own, the answer now opens with it as the first thing to fix. Reports no longer count the two URLs as one page.',
    points: [
      'Crawls and the weekly site audit flag a redirect whose target names the first URL as its canonical.',
      'When Bing, DuckDuckGo and Yahoo send more search visits than Google, the report says so first.',
    ],
    link: {
      href: '/docs/report#redirects-that-point-back',
      label: 'Redirects that point back',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Fixed',
    title: 'Index checks no longer add a site to the weekly audit',
    text: "Asking your agent for a site's indexing used to add the site to your weekly site audit when you had a plan. Now it checks a sample of pages and keeps nothing, and a site joins the audit only when you ask.",
    link: {
      href: '/docs/indexing#sites-in-the-weekly-site-audit',
      label: 'Sites in the weekly site audit',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Improved',
    title: 'Put back a business context saved by mistake',
    text: 'Your agent now keeps the last 20 versions of each business context and can put any of them back. It asks you before a save that would lose part of it, and it can read the context without saving anything.',
    points: [
      'Your agent says what would go and waits for your yes before it removes a connection or a site from the weekly site audit.',
      'Changing how a job is marked keeps the old mark and its reason, so your agent can put it back.',
    ],
    link: {
      href: '/docs/next#undo-a-change-to-the-business-context',
      label: 'Undo a change to the business context',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Improved',
    title: 'Your report spots impressions that look automated',
    text: 'When a device or country gets a flood of impressions and almost no clicks, the report names it and shows your totals without it. Quick wins, low CTR pages, striking distance and the issues list leave it out.',
    link: {
      href: '/docs/report#impressions-that-look-automated',
      label: 'Impressions that look automated',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Improved',
    title: 'Repeat a search within an hour at no cost',
    text: 'When your agent runs the same search, index check or keyword lookup again within an hour, it gets the answer it already paid for, and your usage is not charged twice. The free tools on this site do the same.',
    link: {
      href: '/docs/research#repeat-a-request-without-paying-again',
      label: 'Repeat a request without paying again',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Improved',
    title: 'The copy check catches words tacked on after a comma',
    text: 'When your agent checks a draft or a page, it now flags a line that ends on a stray word after a comma, such as "Thirty articles a month, published", and asks for one plain sentence instead.',
    link: { href: '/docs/lint', label: 'Read the copy check docs' },
  },
  {
    date: '2026-12-03',
    kind: 'New',
    title: 'See which pages AI answers cite, and what to do about each',
    text: 'Ask your agent which pages AI answers cite for your questions. It lists every one, says whether it already mentions you, and gives the next step, such as pitching a list that leaves you out or building your own page.',
    points: [
      'Competitors you confirm with your agent are now the one list every check uses.',
    ],
    link: {
      href: '/docs/ai-visibility#see-which-pages-ai-answers-cite',
      label: 'See which pages AI answers cite',
    },
  },
  {
    date: '2026-12-03',
    kind: 'New',
    title: 'Learn from your pages that get the most clicks',
    text: 'Ask your agent for the pages that get more clicks than their position in Google predicts. Before it rewrites a page with few clicks, it reads those first and uses what works on your own site.',
    link: {
      href: '/docs/report#learn-from-your-pages-that-get-the-most-clicks',
      label: 'Learn from your best pages',
    },
  },
  {
    date: '2026-12-03',
    kind: 'New',
    title: 'Find pages kept out of Google AI answers',
    text: "Crawls and page checks now flag a page whose robots tag blocks Google's snippet, which keeps it out of AI Overviews and AI Mode.",
    link: {
      href: '/docs/crawl#pages-kept-out-of-google-ai-answers',
      label: 'Pages kept out of Google AI answers',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Fixed',
    title: 'Research works in every country DataForSEO lists',
    text: "Searches and keyword data for countries such as Turkey and Hong Kong no longer fail. If DataForSEO doesn't cover a country, your agent hears so before anything is charged, with the nearest countries it does cover.",
    link: {
      href: '/docs/research#what-you-can-ask-for',
      label: 'Countries research covers',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Improved',
    title: 'New page ideas name the kind of page to build',
    text: 'When your agent plans new pages, each idea now says which kind fits the searches, such as a tool, comparison, pricing page, case study or data study, and its brief says what a good one has, so you build landing pages instead of generic posts.',
    link: {
      href: '/docs/next#write-each-new-page',
      label: 'Write each new page',
    },
  },
  {
    date: '2026-12-03',
    kind: 'Improved',
    title: 'The copy check catches social post hooks',
    text: 'When your agent checks a draft post or page, it now flags the hooks that make writing read as AI on social media, such as "It\'s amazing what this can do", "insanely helpful", "Hot take:" and "Link below ↓".',
    link: { href: '/docs/lint', label: 'Read the copy check docs' },
  },
  {
    date: '2026-12-02',
    kind: 'Fixed',
    title: 'Your AI questions are paid for once a week',
    text: 'When your saved AI questions were checked in the last 6 days, by the weekly audit, a scheduled report or your agent, asking again reads that check back free, with every answer and the pages it cites. Ask to refresh to pay for a new one.',
    link: {
      href: '/docs/ai-visibility#check-whether-ai-answers-cite-your-site',
      label: 'Check whether AI answers cite your site',
    },
  },
  {
    date: '2026-12-02',
    kind: 'Fixed',
    title: 'Audit competitors match what you sell',
    text: "The weekly audit now starts from the competitors in your business context. When it suggests more, it skips searches with your brand name in them, so a brand that's also an everyday word no longer gets sites for the other meaning.",
    link: {
      href: '/docs/weekly-site-audit#competitor-keywords',
      label: 'Competitor keywords',
    },
  },
  {
    date: '2026-12-02',
    kind: 'New',
    title: 'Compare SEO and AEO prices',
    text: 'Compare a monthly quote with published SEO, local SEO and AEO prices. The free calculator includes pricing charts, searchable provider sources and downloadable data, with no account needed.',
    link: {
      href: '/tools/seo-cost-calculator',
      label: 'Open the SEO and AEO cost calculator',
    },
  },
  {
    date: '2026-12-02',
    kind: 'New',
    title: 'Paid plans send pages to Google for indexing',
    text: "Ask your agent to send a new or updated page to Google and it goes through Index My Site for $0.10 a page from your plan's usage, with nothing else to sign up for. Pages it skips or that fail are given back.",
    points: [
      "If Google doesn't index a page, you get the $0.10 back.",
      'Already have Index My Site credits? Connect your account and pages go on those instead.',
    ],
    link: {
      href: '/docs/submit#send-pages-to-google-with-index-my-site',
      label: 'Send pages to Google',
    },
  },
  {
    date: '2026-12-02',
    kind: 'Improved',
    title: 'Choose the AI questions you track with your agent',
    text: 'Your agent now drafts about 30 AI questions with you from what buyers already ask in Search Console, and saves only the set you approve. The weekly check asks all of them, so the trend compares the same questions.',
    points: [
      'Approving the set saves it in one step, after the questions you already track, and your agent tells you how many were saved.',
      "Every share of AI answers now shows its margin of error, such as ±8 points at 30 questions, so a small change isn't read as a trend.",
    ],
    link: {
      href: '/docs/ai-visibility#choose-the-ai-questions-to-track',
      label: 'Choose the AI questions to track',
    },
  },
  {
    date: '2026-12-02',
    kind: 'Improved',
    title: 'Missing pages and links come up every month',
    text: "Your agent now looks for the pages your site lacks and the sites that link to or cite your competitors once a month, beside fixing the pages that rank, instead of waiting until there's nothing left to fix.",
    points: [
      'The business context asks what you want from search, what a customer is worth and what to grow first, and new pages follow that.',
      'The monthly AI check shows which brands AI answers recommend, the reasons they give and where you are left out.',
    ],
    link: { href: '/docs/next#the-four-steps', label: 'How the loop works' },
  },
  {
    date: '2026-12-02',
    kind: 'Improved',
    title: 'Every AI answers check is kept, and compared by engine',
    text: 'Each AI answers check on your own site now joins its progress with the date, even with questions your agent picked. Progress shows the share of answers that mention or cite you in each engine, first check against the latest.',
    points: [
      'Only checks of the same questions in the same country are compared, and your agent is told when this week asked a different set.',
    ],
    link: {
      href: '/docs/ai-visibility#share-of-voice-against-your-competitors',
      label: 'Share of voice in AI answers',
    },
  },
  {
    date: '2026-12-02',
    kind: 'Fixed',
    title: 'The copy check no longer flags company names as AI words',
    text: 'A name such as Profound, written with a capital in the middle of a sentence, now counts as a name everywhere on the page. The same word in lower case still counts as filler.',
    link: { href: '/docs/lint', label: 'How the copy check works' },
  },
  {
    date: '2026-12-02',
    kind: 'Fixed',
    title: 'Large Search Console requests time out less often',
    text: 'Search Console now gets 45 seconds to answer a big request instead of 30. When it is still too slow, your agent is told to ask again once, and to ask for fewer days or rows if that fails too.',
    points: [
      'Reports that need many Search Console numbers, such as weekly progress, ask for a few at a time, and each request gets its full 45 seconds once it is sent.',
    ],
    link: { href: '/privacy#feedback', label: 'What a failure report holds' },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: "Add Google's Favorites button with your agent",
    text: 'For a site people come back to, your agent checks Google lists it in Favorites and adds the Add to favorites button, so readers who favorite you see more of your pages in AI Mode, AI Overviews and Top Stories.',
    points: [
      'Ask about any page and your agent says whether it has the button or the link, and flags old Preferred Sources wording.',
    ],
    link: {
      href: '/docs/next#add-googles-favorites-button',
      label: "Add Google's Favorites button",
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'New pages are built around what only you can show',
    text: 'Before your agent writes a page, its brief now names your own testing, data, photos or customer results for it, and asks you first when there are none. Comparison pages weigh the options from using them.',
    points: [
      'The copy check asks what only you can show when a title reads like "7 tips" or a blog draft has nothing first-hand in it.',
    ],
    link: {
      href: '/docs/next#write-each-new-page',
      label: 'How new pages are written',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: "Read Google's AI clicks and topics with your agent",
    text: "Once a month your agent asks for Search Console's AI report and AI query groups, then shows the pages people click from AI Overviews and AI Mode and the topics you sell where your share is low.",
    link: {
      href: '/docs/ai-visibility#read-search-consoles-ai-report',
      label: "Read Search Console's AI report",
    },
  },
  {
    date: '2026-12-01',
    kind: 'Fixed',
    title: 'A brief Google error no longer stops your report',
    text: 'When Google answers a Search Console or Google Analytics request with a passing server error, the request is tried once more, so your report or data usually comes back instead of a Google error.',
    points: [
      'When it still fails, the report we get says what Google answered, so we can tell a Google outage from a bug on our side.',
    ],
    link: { href: '/privacy#feedback', label: 'What a failure report holds' },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'Clearer link text for internal links',
    text: 'Suggested internal links now sit on a phrase that names the page, never a lone common word or words run together from a list, and a link with nothing to sit on is left out.',
    points: [
      'The free internal linking tool has our AI model judge each link in your first 3 checks a day.',
    ],
    link: {
      href: '/tools/internal-linking-tool',
      label: 'Check your internal links',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Fixed',
    title: 'A search you turned down stays turned down',
    text: 'When you tell your agent not to work on a search for a page, it no longer comes back as a new job when a different check finds the same search on that page.',
    points: [
      'Suggested competitors for the weekly site audit leave out Google, Medium and GitHub, which share searches with almost every site.',
    ],
    link: {
      href: '/docs/next#say-no-to-a-suggestion',
      label: 'Say no to a suggestion',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'Errors on our side are reported for you',
    text: "When a tool fails because of a bug on our side or a problem at Google or another provider, we're told straight away, and your agent tells you it has been reported, so you don't need to send feedback about it.",
    link: { href: '/privacy#feedback', label: 'What a report holds' },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'See what ChatGPT searches before it answers your buyers',
    text: 'The searches ChatGPT runs before answering your AI questions are now kept with every check, so your agent shows which ones keep coming back and turns them into sections and pages to build.',
    points: [
      'Your weekly email lists the searches ChatGPT repeats most across your checks.',
    ],
    link: {
      href: '/docs/ai-visibility#see-the-searches-chatgpt-runs',
      label: 'See the searches ChatGPT runs',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'Your agent can do everything your account page does',
    text: 'Ask your agent to add an Ahrefs key, a DataForSEO login, Bing, Index My Site or another Google account. It gives you a link to seoskill.dev where you sign in or type the key, so nothing secret goes into the chat.',
    points: [
      'It can also remove a connection, add or remove audited sites and their competitors, change your alerts, and give you a link to billing or to delete your account.',
      'Agents that run the CLI can do all of this too once it is linked with seo login, including the Stripe link to add a card and start your free credit.',
    ],
    link: {
      href: '/docs/keys#ask-your-agent-to-add-a-key',
      label: 'Add a key through your agent',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'A shorter, simpler account page',
    text: 'Your account page opens on your sites, and every connection, from Google to your API keys, sits in one short list that shows what is connected. Open a row to change it.',
    points: [
      'Pick which sites send each alert email from a short list with a filter, instead of a long column of checkboxes.',
    ],
    link: { href: '/account', label: 'Open your account' },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'See how often AI answers cite you next to your competitors',
    text: "Ask your agent how often ChatGPT and AI Overviews cite you and your competitors, and it counts the answers in a large sample, with each one's share and the sites cited beside them that you could get onto.",
    points: [
      'Your agent saves the counts for your own site once a month and shows what changed since the month before.',
    ],
    link: {
      href: '/docs/ai-visibility#count-how-often-ai-answers-cite-you-and-your-competitors',
      label: 'Count AI answer citations',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'See when any site started earning links',
    text: 'Ask your agent how many sites linked to a domain each month, and it shows two years of referring domains with those gained and lost, so you can spot the month a launch or free tool started bringing links.',
    link: {
      href: '/docs/research#see-when-a-site-started-earning-links',
      label: 'See link history',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'Find the other words buyers use for what you sell',
    text: 'Ask your agent for searches related to a keyword, and it finds the ones Google links to it that never contain it, such as other names for the same need and the rival products buyers look up.',
    link: {
      href: '/docs/research#find-related-searches',
      label: 'Find related searches',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'Find your real competitors from the searches your buyers make',
    text: 'Give your agent a few searches your buyers make, and it lists the sites that rank across them with their positions, instead of the big sites that share a few keywords with everyone.',
    link: {
      href: '/docs/research#find-competitors-from-your-keywords',
      label: 'Find competitors from your keywords',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'Comparison searches come first when improving pages',
    text: 'When your agent picks pages to improve, pages ranking for searches such as "vs" and "alternatives" come next after the ones that bring conversions, and it writes them to answer the buyer first, with an honest comparison.',
    link: {
      href: '/docs/next#the-four-steps',
      label: 'How your agent picks the next job',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'See which searches find a site without its name',
    text: 'Every keyword a site ranks for is now marked brand or not, and your agent can ask for non-brand searches only, page one only or above a search volume, so each row it pays for shows how the site wins new visitors.',
    points: [
      'AI answer checks show where you come in each answer among your competitors, such as 2nd of 3, and how often each is mentioned first.',
      'New page ideas are ranked by click value, so a comparison search advertisers pay for comes before a bigger one they ignore.',
    ],
    link: {
      href: '/docs/research#brand-and-non-brand-searches',
      label: 'Read the research docs',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'Catch AI answers that get your facts wrong',
    text: 'Once a month your agent asks AI assistants about your business by name, such as what it costs, and shows you where an answer contradicts your own pages, with the page to fix.',
    link: {
      href: '/docs/ai-visibility#check-what-ai-says-about-you',
      label: 'Check what AI says about you',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'See the pages AI answers cite most, week to week',
    text: 'Ask your agent which pages the AI answers to your questions cite most, and it compares this check with the last, so you can see which lists and threads to get your site onto.',
    link: {
      href: '/docs/weekly-site-audit#ai-answer-check',
      label: 'Read about the AI answer check',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: "Reverse-engineer any site's SEO and AI answer playbook",
    text: 'Give your agent any website, such as a competitor, and it finds when its Google traffic grew, which kinds of pages bring it, when it started earning links and where they and its AI citations come from, and the plays you can copy.',
    points: [
      'Your agent saves the report with the data behind every number, plus four slides, a short post and a page that lets you copy them into a post on X.',
    ],
    link: {
      href: '/tools/reverse-engineer-seo',
      label: 'See three example reports',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'See the visits AI assistants send you',
    text: 'Ask your agent how many visits ChatGPT, Perplexity, Claude, Gemini or Copilot sent, and it shows them from Google Analytics as their own channel, with the pages they landed on and the key events they led to.',
    link: {
      href: '/docs/data#analytics-landing-pages',
      label: 'Read analytics rows',
    },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'Internal links from the hosted MCP',
    text: 'Ask your agent for the internal links your site is missing, and it crawls the site on our servers. Every four weeks it suggests up to five links to pages at positions 4 to 15 and shows you each one before it adds any.',
    points: [
      'Links go only in body text, never headings, heroes, captions or code, and a page gets at most three new links at a time.',
    ],
    link: { href: '/docs/internal-links', label: 'Find internal links' },
  },
  {
    date: '2026-12-01',
    kind: 'New',
    title: 'Check internal links free without an account',
    text: 'Enter any public site on the internal linking tool and it reads up to 25 pages and shows the links to add and the pages nothing links to, ten times a day with no sign-in.',
    link: {
      href: '/tools/internal-linking-tool',
      label: 'Check your internal links',
    },
  },
  {
    date: '2026-12-01',
    kind: 'Improved',
    title: 'Track up to 30 AI questions',
    text: 'Your agent can now check up to 30 buying questions in AI answers instead of 10, for a fuller picture of where you show up. It tells you what each check costs before it runs.',
    link: {
      href: '/docs/ai-visibility#check-whether-ai-answers-cite-your-site',
      label: 'Check AI answers',
    },
  },
]
