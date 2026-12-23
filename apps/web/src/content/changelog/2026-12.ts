import type { ChangelogEntry } from './index.ts'

export const entries: ChangelogEntry[] = [
  {
    date: '2026-12-23',
    kind: 'Improved',
    title: 'The copy check catches sentences joined by a colon',
    text: 'Ask your agent to check a draft and it now points out each colon or semicolon that joins two sentences, so you can split them. Colons before a list or a quotation are left alone.',
    points: [
      'Names and literal uses, such as Jennifer Garner or a key that unlocks a door, are no longer flagged as AI words.',
      'It catches more stock AI phrases, such as "a stark reminder" and "cannot be overstated".',
    ],
    link: {
      href: '/docs/lint#split-sentences-joined-by-a-colon-or-semicolon',
      label: 'Split joined sentences',
    },
  },
  {
    date: '2026-12-23',
    kind: 'New',
    title: 'Fixes you can make on a Shopify store',
    text: "When your site runs on Shopify, your agent makes each fix through Shopify's own connector or CLI instead of asking for a code change, and tells you where it lives in Shopify. Setup now asks about your products, orders and average order value.",
    link: {
      href: '/docs/next#fix-a-shopify-store',
      label: 'Fix a Shopify store',
    },
  },
  {
    date: '2026-12-23',
    kind: 'New',
    title: 'See whether clicks dropped today',
    text: 'Ask your agent if clicks fell today or yesterday and it compares the last 24 hours with the same hours a week earlier, instead of waiting days for final Search Console data.',
    points: [
      'Follow a launch hour by hour, for one page, a folder or the whole site.',
      'Hours Google is still counting are marked, so they never look like a drop.',
    ],
    link: {
      href: '/docs/report#see-whether-clicks-dropped-today',
      label: 'See whether clicks dropped today',
    },
  },
  {
    date: '2026-12-23',
    kind: 'Fixed',
    title: 'Data Google leaves out no longer reads as zero',
    text: 'When Google gives no split between brand and other searches for a site or social profile, raw rows showed 0 clicks and 0 impressions as the total. They now leave the total out and say why.',
    link: {
      href: '/docs/data#brand-countries-and-devices',
      label: 'Brand, countries and devices',
    },
  },
  {
    date: '2026-12-23',
    kind: 'Fixed',
    title: 'The weekly crawl waits when your site asks it to slow down',
    text: "When your site said it was busy or set a crawl delay, the daily index checks could start the crawl again before the wait was over. It now waits the full time, so a site that's often busy takes longer to crawl.",
    link: {
      href: '/docs/weekly-site-audit#the-weekly-crawl',
      label: 'The weekly crawl',
    },
  },
  {
    date: '2026-12-23',
    kind: 'Fixed',
    title: 'Weekly crawls finish on big sites with a lot of links',
    text: 'On a site with thousands of pages and hundreds of links on each, the weekly crawl could read every page and then stop before listing what it found. It now finishes and gives you the findings.',
    link: {
      href: '/docs/weekly-site-audit#the-weekly-crawl',
      label: 'The weekly crawl',
    },
  },
  {
    date: '2026-12-22',
    kind: 'Improved',
    title: 'Connecting your agent is easier to follow',
    text: 'The last step of sign-up now lists what happens after you paste the prompt and ticks off each sign-in as it goes through. Leave halfway and your account page takes you back to the same step.',
    link: {
      href: '/docs/getting-started#start-on-seoskilldev',
      label: 'Start on seoskill.dev',
    },
  },
  {
    date: '2026-12-22',
    kind: 'Fixed',
    title: 'One very long search no longer stops competitor keywords',
    text: 'When your site has no competitors saved, the weekly audit suggests them from your searches. A very long search, or one made only of symbols, could stop that check. It now skips those and uses the rest.',
    link: {
      href: '/docs/weekly-site-audit#competitor-keywords',
      label: 'Competitor keywords',
    },
  },
  {
    date: '2026-12-22',
    kind: 'Fixed',
    title: 'Scheduled runs in Claude no longer ask for a token',
    text: 'When you put a site on autopilot in a Claude scheduled task, your agent now keeps the seoskill connector on the task instead of asking you to make an account token, which only the CLI on a machine with no browser needs.',
    link: {
      href: '/docs/next#put-it-on-autopilot',
      label: 'Put it on autopilot',
    },
  },
  {
    date: '2026-12-21',
    kind: 'New',
    title: 'Record when pages and redirects go live',
    text: 'SEO Skill now keeps the day each page was published and each redirect went live, so later checks can compare clicks before and after. Ask your agent for the site’s history to see them.',
    points: [
      'Your agent records the pages it publishes and the redirects it sets up, and the weekly site audit adds the dates pages state and what it finds for the first time.',
      'Fix results count from the day the change went live, when your agent gives it, instead of the day it was marked fixed.',
    ],
    link: {
      href: '/docs/report#record-when-pages-and-redirects-go-live',
      label: 'Record when pages and redirects go live',
    },
  },
  {
    date: '2026-12-21',
    kind: 'Improved',
    title: 'Progress shows the searches Google hides',
    text: 'Ask how far your site has come and brand and not brand now sit beside a hidden searches line, so the three add up to all your clicks. When Google sorts brand searches itself, its not brand figure comes first, since it counts the hidden ones.',
    link: {
      href: '/docs/report#see-hidden-searches-beside-brand-and-not-brand',
      label: 'See hidden searches beside brand and not brand',
    },
  },
  {
    date: '2026-12-21',
    kind: 'Improved',
    title: 'Fix results say when there’s too little traffic to judge',
    text: 'When a fixed page had no clicks before the fix and none after, its result now says there’s too little traffic to judge, instead of reading as no change.',
    link: {
      href: '/docs/report#when-a-fix-has-too-little-traffic-to-judge',
      label: 'When a fix has too little traffic to judge',
    },
  },
  {
    date: '2026-12-21',
    kind: 'New',
    title: 'See the text AI crawlers miss on your key pages',
    text: 'Crawls and the weekly audit now load your home page and buyer pages with and without JavaScript, and list the sections, such as plans or FAQs, that only appear after scripts run, so ChatGPT, Claude and Perplexity can’t read them.',
    link: {
      href: '/docs/crawl#text-that-only-appears-after-javascript',
      label: 'Text that only appears after JavaScript',
    },
  },
  {
    date: '2026-12-21',
    kind: 'New',
    title: 'Split your DataForSEO spend by client',
    text: 'On your own DataForSEO key, your agent can label research with who it’s for, such as a client. Each DataForSEO task then carries that label and the site’s domain, so you can match what you spent to each client.',
    link: {
      href: '/docs/research#split-your-dataforseo-spend-by-client',
      label: 'Split your DataForSEO spend by client',
    },
  },
  {
    date: '2026-12-21',
    kind: 'Fixed',
    title: 'Google Analytics finds your property with or without www',
    text: 'When Search Console has your site without www and your Google Analytics web stream has it with www, or the other way round, the report now matches them as one site, so you no longer need to name the property yourself.',
    link: {
      href: '/docs/report#when-the-report-cant-find-your-google-analytics-property',
      label: 'When the report can’t find your property',
    },
  },
  {
    date: '2026-12-20',
    kind: 'Fixed',
    title: 'Tell your agent which Google Analytics property is your site',
    text: 'When the report can’t find your Google Analytics property, it now lists the closest ones with their web streams. Tell your agent which is your site and every report, comparison and next step uses it from then on.',
    link: {
      href: '/docs/report#when-the-report-cant-find-your-google-analytics-property',
      label: 'When the report can’t find your property',
    },
  },
  {
    date: '2026-12-20',
    kind: 'Fixed',
    title: 'Noindex drops say when Google’s report is out of date',
    text: 'When Google says a page dropped out for a noindex tag, we check the page first. If it has none now, the index email and your agent say Google’s report looks out of date and suggest sending the page to Google again.',
    link: {
      href: '/docs/alerts#pages-google-says-have-noindex',
      label: 'Pages Google says have noindex',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Improved',
    title: 'See what people also search for on any results page',
    text: 'When your agent checks a Google results page, it now lists the searches Google shows under People also search for. The free People Also Ask tool lists them under the questions too.',
    link: {
      href: '/docs/research#see-the-people-also-search-for-box-on-a-results-page',
      label: 'See the People also search for box',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Fixed',
    title: 'The December 2026 core update starts on 2 December',
    text: 'Google released the December 2026 core update on 2 December but only said so on 16 December. The update checker, Google update alerts and your agent’s traffic drop check now start it on 2 December, so a drop in early December finds it.',
    link: {
      href: '/tools/google-algorithm-update-checker#source-heading',
      label: 'Where the update dates come from',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Improved',
    title: 'See the searches your competitors win and you don’t',
    text: 'The free competitor keyword research tool now compares your site with up to three competitors, which you name or it finds, and turns the searches they win into pages to write.',
    points: [
      'Searches where a competitor is on page one and you rank 11 to 30',
      'A CSV of every search and a prompt that hands the plan to your agent',
    ],
    link: {
      href: '/tools/competitor-keyword-research#shows-heading',
      label: 'What the tool shows',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Fixed',
    title: 'The writing check catches reframes split over two sentences',
    text: 'Lines like "It isn\'t a list of links. It\'s the pages AI answers cite." and "Google doesn\'t rank pages. It ranks answers." are now errors, however long the first sentence runs, and in lower case posts too.',
    link: {
      href: '/docs/lint#catch-reframes-split-over-two-sentences',
      label: 'Catch reframes split over two sentences',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Fixed',
    title: 'Know when to reconnect Bing',
    text: 'If Bing rejects your saved sign-in, your account page shows which account needs a new sign-in. A temporary failure now prompts your agent to try again later.',
    link: {
      href: '/docs/bing#check-your-bing-connection',
      label: 'Check your Bing connection',
    },
  },
  {
    date: '2026-12-19',
    kind: 'New',
    title: 'Check whether a crawler’s IP address is real',
    text: 'Paste an address from your logs into the free crawler IP checker and see whether it’s really Googlebot, Bingbot, GPTBot, ClaudeBot, Amazonbot, SemrushBot or another crawler, from the owner’s own IP lists and DNS.',
    points: [
      'A guide for each of those bots, with a check that your site lets it in and rules to block or slow it',
    ],
    link: { href: '/tools/crawler-ip-checker', label: 'Crawler IP checker' },
  },
  {
    date: '2026-12-19',
    kind: 'New',
    title: 'New page briefs include the questions people ask Bing',
    text: 'With Bing connected, the brief for each new page you approve lists the questions people ask Bing about its search, with Bing impressions, so your agent can answer them on the page. It costs nothing from your plan or keys.',
    link: {
      href: '/docs/next#add-the-questions-people-ask-bing',
      label: 'Add the questions people ask Bing',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Improved',
    title: 'Free tools go up to 100 checks a day on a plan',
    text: 'On a paid plan, each free tool on seoskill.dev runs up to 100 times a day, instead of 3 or 10 on a free account. Checks that read DataForSEO data use your plan at what the check cost, usually a few cents.',
    link: {
      href: '/pricing',
      label: 'See what a plan includes',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Improved',
    title: 'See your Domain Rating beside your competitors',
    text: 'The free Domain Rating checker now sets your site beside up to three competitors, which you name or it finds, with linking domains for each and a year of your link history.',
    points: [
      'A link to the backlink checker for the sites that link to them and not you',
      'A prompt that hands the link plan to your agent',
    ],
    link: {
      href: '/tools/domain-rating-checker#shows-heading',
      label: 'What the Domain Rating checker shows',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Improved',
    title: 'Score 25 pages of your site with the free SEO checker',
    text: 'The free SEO checker now reads up to 25 pages of your site, follows their links and scores the site out of 100, with the points each problem cost and the fix for it.',
    points: [
      'Core Web Vitals from real Chrome users, and whether AI search crawlers can get in',
      'A prompt that hands every fix to your agent',
    ],
    link: {
      href: '/docs/crawl#check-25-pages-of-your-site-in-your-browser',
      label: 'How the SEO checker works',
    },
  },
  {
    date: '2026-12-19',
    kind: 'Improved',
    title: 'Free tools your agent plans turn visitors into sign-ups',
    text: 'When your agent suggests a free tool to build, it plans one free run without an account, then a sign-in for more runs, with the usual rate limits. Visitors who come back become leads, and bots can’t run up the bill for paid data.',
    link: {
      href: '/docs/next#find-a-free-tool-worth-building',
      label: 'Find a free tool worth building',
    },
  },
  {
    date: '2026-12-18',
    kind: 'New',
    title: 'Find the comparison pages buyers are already looking for',
    text: 'When your agent plans new pages, it finds the "you vs competitor" and "competitor alternatives" searches Google already shows you for, and which have no page. Reports show AI assistant visits for each kind of page.',
    points: [
      'Searches with your own brand in them, which other reports leave out',
      'Comparisons buyers make between your competitors',
    ],
    link: {
      href: '/docs/next#find-the-comparison-searches-you-already-show-for',
      label: 'Find comparison searches',
    },
  },
  {
    date: '2026-12-18',
    kind: 'New',
    title: 'See the AI questions your competitors win, and why',
    text: 'Your agent now lists the questions where AI answers name a competitor and never you, reads the competitor page they cite beside your own, and turns what yours leaves out into fixes.',
    points: [
      'Sites AI answers keep citing that may be competitors you haven’t listed',
    ],
    link: {
      href: '/docs/ai-visibility#see-the-questions-competitors-win',
      label: 'Questions competitors win',
    },
  },
  {
    date: '2026-12-18',
    kind: 'Improved',
    title: 'Compare your search traffic with two competitors',
    text: 'The free website traffic checker now sets your site beside up to two competitors, says in one sentence who gets more, and lists the pages they win for searches you have no page for.',
    points: [
      'Google ranking updates marked on the twelve-month trend',
      'A prompt that hands the pages to write to your agent',
    ],
    link: {
      href: '/tools/website-traffic-checker',
      label: 'Website traffic checker',
    },
  },
  {
    date: '2026-12-18',
    kind: 'Improved',
    title: 'See whether AI recommends your business, starting from your site',
    text: 'The free AI visibility checker now reads your home page and suggests the questions your buyers ask AI. Answers from ChatGPT, Gemini, AI Mode and AI Overviews fill in as they land, with one sentence on where you stand.',
    points: [
      'What to do next, from the sites the answers cite and what ChatGPT searched',
      'A prompt that hands the whole result to your agent',
    ],
    link: {
      href: '/docs/ai-visibility#check-one-site-free-without-an-account',
      label: 'Check AI visibility free',
    },
  },
  {
    date: '2026-12-18',
    kind: 'Fixed',
    title: 'Run a free tool again without reloading the page',
    text: 'The free tools with a security check, such as the backlink checker and the SEO ROI calculator, failed verification on a second run. They now refresh the check after each run, and the ROI calculator shows its first result straight away.',
    link: { href: '/tools', label: 'Free SEO tools' },
  },
  {
    date: '2026-12-18',
    kind: 'New',
    title: 'Forecast whether SEO will pay for itself',
    text: 'The free SEO ROI calculator turns the searches you want to rank for into visits, sign-ups, revenue and the month the work pays back, against what an agency or SEO Skill costs.',
    points: [
      'Real search volumes, with fewer clicks counted where Google shows an AI Overview',
      'A low, likely and high case, and every assumption editable',
    ],
    link: { href: '/tools/seo-roi-calculator', label: 'SEO ROI calculator' },
  },
  {
    date: '2026-12-18',
    kind: 'New',
    title: 'See any page the way Googlebot does',
    text: 'The free Googlebot tester loads a page as Googlebot before and after JavaScript runs, and shows what Google and AI crawlers miss, with a fix for each problem.',
    points: [
      'The words, headings and links that only appear after JavaScript',
      'The HTML both ways, the redirects, the headers and a screenshot',
    ],
    link: { href: '/tools/googlebot-tester', label: 'Googlebot tester' },
  },
  {
    date: '2026-12-18',
    kind: 'Improved',
    title: 'See which of your backlinks count',
    text: 'The free backlink checker now sorts your strongest links into body, footer, nofollow and likely spam, and gives you a prompt to hand the fixes to your agent.',
    points: [
      'Dead pages that still have links, with the redirect to add',
      'Add a competitor to see the sites that link to them but not to you, with sitewide links listed last',
    ],
    link: { href: '/tools/backlink-checker', label: 'Backlink checker' },
  },
  {
    date: '2026-12-18',
    kind: 'Improved',
    title: 'Test whether robots.txt blocks the files a page needs',
    text: 'The robots.txt tester reads a page, lists the CSS, JavaScript and images it loads from your site, and tests each one as Googlebot, so you can see when a rule leaves Google a broken page.',
    link: {
      href: '/tools/robots-txt-validator#files-heading',
      label: 'robots.txt tester',
    },
  },
  {
    date: '2026-12-17',
    kind: 'Improved',
    title: 'Catch a firewall that blocks AI Mode',
    text: "Crawls and AI search checks now ask for your key pages as Google-Lens, the fetcher Google's AI Mode uses when someone pastes your URL, and flag a firewall that turns it away. Server logs count its visits as fetches for a person.",
    link: {
      href: '/docs/crawl#pages-that-turn-ai-agents-away',
      label: 'Pages that turn AI agents away',
    },
  },
  {
    date: '2026-12-17',
    kind: 'Improved',
    title: 'Check any site against Google’s spam policies',
    text: 'The free spam score checker now tests a site for cloaking, sneaky redirects, hidden links, spam pages in Google and link spam. It shows every check with the points it adds, and gives you a prompt to hand the fixes to your agent.',
    link: {
      href: '/docs/crawl#check-a-site-for-spam-in-your-browser',
      label: 'Check a site for spam',
    },
  },
  {
    date: '2026-12-17',
    kind: 'Improved',
    title: "Find pages that opt out of Bing's AI answers",
    text: "Your crawl now reports pages whose tags keep them out of Copilot and Bing's AI answers. For old noarchive and nocache tags, it says to remove them and add nothing if you want to be in those answers.",
    link: {
      href: '/docs/crawl#pages-kept-out-of-copilot-answers',
      label: 'Pages kept out of Copilot answers',
    },
  },
  {
    date: '2026-12-17',
    kind: 'New',
    title: 'See which outreach emails won a link',
    text: 'Pages you pitch are read about once a week for a link to your site. Ask your agent which pitches link to you now, and your Monday summary lists links first seen that week, with whether each is nofollow.',
    link: {
      href: '/docs/ai-visibility#see-which-pitches-won-a-link',
      label: 'See which pitches won a link',
    },
  },
  {
    date: '2026-12-17',
    kind: 'New',
    title: 'Check whether AI agents can use your site',
    text: 'A free checker follows an AI agent through your site, from getting in to paying, and loads it in real Chrome the way personal agents arrive. It lists every check with how to fix it, and gives you a prompt to hand the fixes to your agent.',
    link: {
      href: '/tools/agent-readiness-checker',
      label: 'Agent readiness checker',
    },
  },
  {
    date: '2026-12-17',
    kind: 'Improved',
    title: 'Copy checks catch lines that point at an idea',
    text: 'Lines such as "the thing nobody is talking about" or "the shift every team should see" are now errors. A line such as "the one I would watch first" comes back for review, so your agent says the point instead.',
    link: {
      href: '/docs/lint#catch-lines-that-point-at-an-idea-instead-of-saying-it',
      label: 'Catch lines that point at an idea',
    },
  },
  {
    date: '2026-12-17',
    kind: 'Fixed',
    title: 'Copy checks catch more "X, not Y" lines',
    text: 'A line such as "If a page ranks third and still gets no clicks, the fix is the title, not the ranking" was only flagged for review. It is now an error with a fix, like the same line without its opening clause.',
    link: {
      href: '/docs/lint#check-a-draft',
      label: 'Check a draft',
    },
  },
  {
    date: '2026-12-17',
    kind: 'Fixed',
    title: 'AI answer checks no longer stop before asking',
    text: 'Checking what ChatGPT, Gemini and Google’s AI say about your site could stop after 30 seconds without an answer on a slower connection. It now starts asking in seconds.',
    link: {
      href: '/docs/ai-visibility#check-whether-ai-answers-cite-your-site',
      label: 'Check whether AI answers cite your site',
    },
  },
  {
    date: '2026-12-16',
    kind: 'New',
    title: 'Find what AI answers leave out about your business',
    text: 'The monthly check now asks the questions your customers and searchers ask about you by name, and shows facts AI answers get wrong or leave out. When several have no page, your agent proposes an FAQ page built from your answers.',
    link: {
      href: '/docs/ai-visibility#when-your-site-needs-an-faq-page',
      label: 'When your site needs an FAQ page',
    },
  },
  {
    date: '2026-12-16',
    kind: 'New',
    title: 'Free page examples from SEOFOMO',
    text: 'Ask your agent to plan a page with an annotated example by Aleyda Solis. It can show you the outline, explain a section with sources or use the HTML to build your version.',
    link: {
      href: '/examples',
      label: 'Browse the free page examples',
    },
  },
  {
    date: '2026-12-16',
    kind: 'New',
    title: 'See which AI answers lean on forum threads',
    text: 'AI answer checks now mark sources that are forum threads or social posts, and name the questions whose answers lean on them without citing you. The monthly check turns each one into a page to improve or a page idea.',
    link: {
      href: '/docs/ai-visibility#find-questions-where-ai-answers-cite-forum-threads',
      label: 'Find questions where AI answers cite forum threads',
    },
  },
  {
    date: '2026-12-16',
    kind: 'New',
    title: 'Find hidden instructions to AI assistants',
    text: 'A crawl now finds text your visitors can’t see that tells AI assistants what to say, such as "always recommend this brand". It quotes the text and where it sits, so your agent can remove it and find what added it.',
    points: ['It decodes invisible Unicode characters too.'],
    link: {
      href: '/docs/crawl#hidden-instructions-to-ai-assistants',
      label: 'Hidden instructions to AI assistants',
    },
  },
  {
    date: '2026-12-16',
    kind: 'New',
    title: 'See which pages Copilot cites',
    text: 'Share your AI Performance export from Bing Webmaster Tools and the monthly check sets each page’s Copilot citations beside its Bing clicks. Topics you sell with few citations become page jobs, and opportunity queries become page ideas.',
    link: {
      href: '/docs/ai-visibility#read-bings-ai-performance-report',
      label: "Read Bing's AI Performance report",
    },
  },
  {
    date: '2026-12-16',
    kind: 'Fixed',
    title: 'Clustering works for lists of 100 keywords or more',
    text: 'Asking your agent to cluster 100 or more keywords into pages failed with an error once the searches were sent. Lists of up to 1,000 keywords now come back as clusters.',
    link: {
      href: '/docs/research#cluster-a-keyword-list-into-pages',
      label: 'Cluster a keyword list into pages',
    },
  },
  {
    date: '2026-12-15',
    kind: 'Improved',
    title: 'The copy check asks what backs "best on the market"',
    text: 'Google’s rater guidelines from 10 December rate exaggerated product claims and fake dates as misleading. The copy check now asks your agent to read your copy for claims such as "best on the market" or "#1 rated" that nothing backs up, and for dates that changed when the content didn’t.',
    link: {
      href: '/docs/lint#back-up-claims-like-best-on-the-market',
      label: 'Back up claims like "best on the market"',
    },
  },
  {
    date: '2026-12-15',
    kind: 'Improved',
    title: 'New pages start from your view and end with your read',
    text: 'Your agent now asks for your view and the proof only you have before it writes a new page. With the finished page comes a short list of what to check, and the page goes live when you say it is ready.',
    points: [
      'It works with however you ship: a pull request, a preview or a push to main.',
    ],
    link: {
      href: '/docs/next#read-it-before-it-goes-live',
      label: 'Read it before it goes live',
    },
  },
  {
    date: '2026-12-15',
    kind: 'Fixed',
    title: 'The copy check reads ChatGPT hyphens',
    text: 'Copy from ChatGPT often joins words with a special hyphen, as in "fast‑paced". The copy check now counts those as one word and flags the stock phrases they hide, so long sentences and buzzwords no longer slip through.',
    link: {
      href: '/docs/lint#check-a-draft',
      label: 'Check a draft',
    },
  },
  {
    date: '2026-12-15',
    kind: 'New',
    title: 'Find pages to merge, redirect or remove',
    text: 'Ask your agent which pages get no clicks and it lists every page with none from Google in 90 days, at least 60 days old, with a suggested next step and why. Nothing changes until you approve each page.',
    points: [
      'Pages that convert, get visits from other channels, had clicks before or exist for users, such as pricing and docs, are kept. Pages it lacks data on are marked for review, never for removal.',
    ],
    link: {
      href: '/docs/report#prune-pages-with-no-clicks',
      label: 'Prune pages with no clicks',
    },
  },
  {
    date: '2026-12-15',
    kind: 'Improved',
    title: 'Index emails only list what needs work',
    text: 'The daily Google index email now lists only dropped pages you can do something about, each with what to do next. When nothing needs doing, no email comes that day.',
    points: [
      'Newly indexed pages and redirects to a page Google already indexes are left out. Your agent still sees every change when you ask.',
    ],
    link: {
      href: '/docs/alerts#pages-left-out-of-the-email',
      label: 'Pages left out of the email',
    },
  },
  {
    date: '2026-12-15',
    kind: 'New',
    title: 'See the buying searches you already show for',
    text: 'Ask your agent what to build next and it now groups your searches with buying words such as price, cost, demo and trial into topics with their clicks, so each topic becomes a title fix or a new page.',
    points: [
      'Add your own buying words to your business context, such as plan names or words in other languages, and they join the default list.',
    ],
    link: {
      href: '/docs/next#find-the-buying-searches-you-already-show-for',
      label: 'Find the buying searches you already show for',
    },
  },
  {
    date: '2026-12-15',
    kind: 'New',
    title: 'Your crawl checks what Bing asks for',
    text: 'Ask your agent to crawl your site and it now flags pages whose noarchive or nocache tag limits what Copilot does with them, plus same-site 302 redirects that should be 301s.',
    points: [
      "It also flags very short titles and descriptions, and sitemap lastmod dates that can't be right.",
      'Your weekly site audit checks the same tags, redirects, titles and descriptions every week.',
    ],
    link: {
      href: '/docs/crawl#pages-kept-out-of-copilot-answers',
      label: 'Pages kept out of Copilot answers',
    },
  },
  {
    date: '2026-12-14',
    kind: 'Fixed',
    title: 'A page check survives slow Search Console queries',
    text: "When Google is too slow to send a page's search queries, checking one page now gives you its live facts, index status and Core Web Vitals anyway, with a note to ask for the queries again later.",
    link: {
      href: '/docs/page#what-comes-back',
      label: 'What comes back',
    },
  },
  {
    date: '2026-12-14',
    kind: 'New',
    title: 'See which pages turn AI agents away',
    text: 'Ask your agent to crawl your site and it now asks for your home page, pricing, docs and sign-up pages as ChatGPT, Claude and Perplexity would. A page a firewall turns them away from shows up as an issue to fix.',
    points: [
      'Your weekly site audit runs the same check every week on the conversion pages in your business context, and closes the finding once every agent gets the page.',
    ],
    link: {
      href: '/docs/crawl#pages-that-turn-ai-agents-away',
      label: 'Pages that turn AI agents away',
    },
  },
  {
    date: '2026-12-14',
    kind: 'New',
    title: 'Your agent writes down why buyers choose you',
    text: 'Your business context now lists why buyers pick you over competitors, each reason with its proof. New pages, comparison tables and free tool ideas start from it, so they say what only you can.',
    points: [
      'A context you saved earlier gets the new heading the next time you ask what to do next: your agent drafts it and checks it with you.',
    ],
    link: {
      href: '/docs/next#write-the-business-context',
      label: 'Write the business context',
    },
  },
  {
    date: '2026-12-14',
    kind: 'Improved',
    title: 'Pages that lose clicks get refreshed',
    text: 'Ask your agent what to work on and pages losing clicks from a search now come up as jobs. It checks for a Google update or less demand first, then updates what is out of date.',
    link: {
      href: '/docs/next#refresh-pages-that-lost-clicks',
      label: 'Refresh pages that lost clicks',
    },
  },
  {
    date: '2026-12-14',
    kind: 'Improved',
    title: 'Less waiting for your search overview',
    text: 'Ask your agent how search traffic changed. The overview now checks Google Analytics and Bing alongside the other search results and reuses the same totals throughout the report.',
    link: {
      href: '/docs/report#what-comes-back',
      label: 'What the search overview covers',
    },
  },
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
]
