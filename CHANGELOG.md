# Changelog

## 0.107.0

### Added

- `seo lint` (and `seo_lint` on the MCP tools) has a `joined-clauses`
  warning, under `copy`, for each colon or semicolon that joins two full
  clauses. Colons before a list or a quotation, and after a short label,
  are left alone. Runs with `--fail-on warning` now fail on these too.
- More stock AI phrases are caught. Strong ones, such as "a stark
  reminder", are errors, and ones people also use, such as "valuable
  insights", are warnings.

### Fixed

- Names, such as Jennifer Garner, and literal uses, such as a key that
  unlocks a door or robust standard errors, are no longer flagged as AI
  words.

## 0.106.0

### Added

- Shopify store mode. The business context gains a `## Platform` heading,
  and saved contexts are asked for it once. For an online store, the
  context guide reads its headings in shop terms: product ranges,
  purchases, orders and average order value, and the best-selling
  collection and product pages.
- When the platform is Shopify, every `seo next` step adds how to make each
  change through Shopify's connector or the Shopify CLI instead of a pull
  request, where each fix lives in Shopify, and what Shopify controls
  itself.

## 0.105.0

### Added

- `seo data --dimensions hour` (and `seo_data` on the MCP tools) returns
  Search Console clicks and impressions by hour for the last 10 days, each
  hour beside the same hour a week earlier. Hours are in Pacific time.
  Hours Google is still counting are marked and left out of totals and
  changes.
- The `traffic-drop` section adds the last 24 finished hours unless you
  give it an end date.

### Fixed

- A brand split Google does not make, and AI, Discover or Google News data
  it does not report, no longer comes back as 0 clicks and 0 impressions.
  The values are empty.
- A TikTok Search Console property shows its account name and matches
  links to that TikTok profile.
- Search Console data that is not final is no longer kept in the local
  cache for a day.
- The package no longer installs a `domutils` with a high severity
  advisory (GHSA-67qx-9g9r-35qr). `defuddle`, `htmlparser2` and `linkedom`
  are bundled instead of installed separately.

## 0.104.1

### Fixed

- `seo next --autopilot` no longer sends an agent on a connector-based
  schedule, such as a Claude cloud scheduled task, to make an account
  token. It says to keep the seoskill connector on the scheduled run, and
  that only the CLI on a machine with no browser needs `SEO_TOKEN`, made
  under CLI machines and cloud agents on the account page.
- `seo doctor`'s fix for a failing `SEO_TOKEN` links that section of the
  account page.

## 0.104.0

### Added

- `seo report` takes `--live-on` (and `live_on` on the MCP tools) with
  `--mark fixed` or `--mark started`: the day the change went live. The
  issue keeps it beside the mark, its 7, 28 and 56 day measures count from
  it, and a change marked started with it keeps it when marked fixed.
  `--fixed-on` still works as its old name.
- `seo report --published <URLs>` and `--redirects "<old> -> <new>"`
  record pages the agent published and redirects it set up, with
  `--live-on`, after checking each live. `--section history` lists them
  with the published dates pages state and the pages and redirects the
  weekly site audit found for the first time. Kept with the account, so
  the CLI needs `seo login`.

## 0.103.0

### Added

- `seo crawl` in auto rendering mode also renders the start page and up to
  five buyer pages (pricing, docs, sign-up, contact and similar). A page
  where at least 50 words, and at least a tenth of its text, only appear
  after JavaScript gets the new `js_only_content` issue, listing up to 10
  sections with their heading, word count and opening words. It is high on
  the home page and buyer pages and medium elsewhere. Menus, headers,
  footers, dialogs and text that only moved don't count.

### Fixed

- Rendering skips a page whose raw HTML is an immediate meta refresh, so
  the target page is no longer reported under the redirecting URL.

## 0.102.0

### Changed

- The `progress` report section puts Google's own not brand split first
  when it exists, since it counts anonymized searches, labels the regex
  split "Not brand, named searches only", and adds a hidden searches line
  (all minus brand minus not brand) so the parts add up to all searches.
- A fix result with no clicks before or after, at 7, 28 or 56 days, says
  there is too little traffic to judge instead of reading as unchanged, in
  the issues list and the weekly summary.

## 0.101.0

### Added

- On a machine with no sign-in, `seo crawl` ends with what it couldn't
  see (the searches each page shows for, clicks and impressions, Google's
  index reason) and the `seo login` step that adds them. `--json` has it
  as `signIn`, and the local MCP crawl tool includes it.
- `seo page --url` works without sign-in: it returns the live page and
  Core Web Vitals and says how to add Google's index status.
- `seo_account` `found` takes `used_without_account`, for an agent that
  used SEO Skill without an account before suggesting sign-up.

### Changed

- The "Not signed in" error says what a free account adds and that
  `seo login` creates it.

## 0.100.0

### Added

- `seo research --label` and the `label` input on `seo_research` tag
  every DataForSEO task on your own key with `ss:own:<label>`, plus the
  target's domain, so the spend can be split by client in DataForSEO.
  Without a label the tasks carry `ss:own`.

### Changed

- The `seo` skill's description calls SEO Skill a free SEO and Google
  Search Console MCP server and CLI.

## 0.99.2

### Fixed

- A URL-prefix Search Console property, such as `https://example.com/`,
  matches a Google Analytics web stream on the same host with or without
  www, as a domain property already did. A web stream URL saved without
  a scheme is read as https.

## 0.99.1

### Fixed

- When no Google Analytics property's web stream is on the site, the
  report lists the closest properties with their web stream hosts and says
  how to pick one. A `## Google Analytics property` heading in the
  business context names the property, and the report, compare,
  conversions, progress, `seo next` and every other Google Analytics step
  use it.
- `seo data` takes `--source google_analytics`,
  `google_analytics_site_search` and `google_analytics_ai_referrals` with
  the numeric property id as `--site`, as `seo_data` does in the MCP
  servers.

## 0.99.0

### Changed

- The weekly summary from `seo report` with no site, in its short email
  form, reads as short sentences. Percentages replace the week before's
  number, keyword ideas name three, and the timing and AI answer caveats
  appear once at the end. The detailed text is unchanged.

## 0.98.1

### Fixed

- A page Google reports as "Excluded by 'noindex' tag" is checked again
  before anyone is told to remove a tag. The page is fetched live for its
  robots and googlebot meta tags and X-Robots-Tag header, and the last
  weekly crawl's result is read too. When it has no noindex now, `seo
  index`, the report's weekly audit and `seo next` say Google's report
  looks out of date and suggest resubmitting the page through Index My
  Site or URL Inspection.

## 0.98.0

### Added

- `seo research` serp reads the searches Google shows under People also
  search for, which Google's help calls related searches, on desktop and
  mobile. The notes list them and the JSON has them as `relatedSearches`,
  one entry per keyword, in page order without repeats.

## 0.97.2

### Fixed

- Google updates that Google posts as released some days after the
  release start on the date Google gives in its post, instead of the day
  it posted. The December 2026 core update now runs from 2 to 18 December
  in `seo report`, `seo compare`, update alerts and the traffic drop
  check, so a drop in early December finds it. The saved ranking history
  adds the November and December 2026 updates.

## 0.97.1

### Fixed

- `seo lint` catches "isn't X, it's Y" reframes split over two sentences,
  such as "It isn't a list of links. It's the pages AI answers cite.",
  "no longer X. It's Y", "Instead, it's Y" and same-verb denials like
  "Google doesn't rank pages. It ranks answers.", in lower case posts too.

## 0.97.0

### Changed

- The Bing questions in the `seo_next` page brief come from the first
  country under "## Markets" in the business context, else the country
  with the most Search Console impressions, instead of the one with the
  most clicks. The brief says which rule picked the country.

### Fixed

- Bing's questions in the page brief no longer read "unknown, because The
  Bing sign-in…" when Bing fails.

## 0.96.0

### Added

- `GENERIC_PLATFORMS` and `realCompetitors` are exported from the core
  commands, so the seoskill.dev Domain Rating checker filters suggested
  competitors the same way competitor research does.

## 0.95.0

### Added

- When a page under "Pages to build" waits, the `seo_next` brief lists the
  questions Bing's keyword research relates to its search, with Bing
  impressions for the last 90 days in the site's top Search Console
  country. It is free with the connected Bing account. When Bing is not
  connected, finds no questions or fails, the brief says so.

## 0.94.0

### Changed

- When `seo_next` suggests a free tool for a site, and in the Tool content
  type, the agent plans the tool so the first run is free without an
  account, more runs need sign-in, and the usual rate limits apply after
  that.

## 0.93.0

### Changed

- The package, CLI help and MCP server describe SEO Skill as "Fix your SEO
  and win customers" instead of "Autonomous SEO and AI search".
- The MCP server's instructions start work on a site with `seo_next`, keep
  `seo_report` for traffic questions, and mention autopilot, `seo_account`
  and `seo_feedback`. They also say Index My Site can be paid from the
  plan's usage.
- `seo report --help` no longer says "Start here", which clashed with
  `seo next`.

## 0.92.0

### Changed

- The `seo` skill is rewritten. It sets up the CLI and the hosted MCP the
  way the seoskill.dev setup prompt does, starts work with `seo_next`, and
  adds sections on autopilot, getting help from the tools and reporting
  bugs with `seo_feedback`. Detail needed only sometimes moved to seven
  files in `skills/seo/references/`: setup, loop, reports, research, site
  work, indexing and account.

## 0.91.0

### Added

- seo_next's new pages step reads the Search Console searches with vs,
  versus, alternative, compare or instead of in them from the last 180
  days, including the ones with the site's own brand that other reports
  leave out, and tells the agent to find which have no comparison page.
- The same step runs `keyword_ideas` on "<competitor> vs", "vs
  <competitor>" and "<competitor> alternative" for the top 3 competitors,
  since `ranked_keywords` with `non_brand` drops those searches.
- Page types in the report overview show the Google Analytics sessions AI
  assistants sent to each type, in `page_types.rows[].aiSessions`.

## 0.90.0

### Added

- The report's `cited-pages` section lists the questions competitors win:
  tracked AI questions whose answers cite or name a competitor in the
  business context and never the site. Each comes with the competitors
  named and the competitors' own pages the answers cite, and the agent is
  told to compare them with the site's page for the question. Results are
  also in `data.competitor_wins`.
- The same section names sites that may be competitors missing from
  `## Competitors`: their home page is cited, or their product pages are
  cited for two or more questions. A heuristic, in `data.unlisted_sites`.

### Changed

- seo_next's monthly new pages and links step, and the progress summary,
  point to both lists.

## 0.89.0

### Added

- The AI agent fetch checks in `seo crawl`, the weekly site audit and the
  AI search check also ask for pages as `Google-Lens`, the fetcher Google's
  AI Mode uses when someone pastes a URL, so a firewall that turns it away
  is reported. `AI_FETCH_AGENTS` gains the entry.
- Server log parsing counts `Google-Lens` as an AI fetch for a person. It
  gets no robots.txt verdict, because Google says its user-triggered
  fetchers generally ignore robots.txt.

### Changed

- The AI search check's noindex fix no longer says noindex keeps a page
  out of AI Mode altogether: AI Mode won't find it for a question, but
  reads it when someone pastes its URL.

## 0.88.0

### Changed

- The shared core gains the page parser behind seoskill.dev's spam score
  checker. It finds hidden links, hidden text, keyword stuffing, link
  selling and affiliate signs in a page's HTML. The CLI and the local MCP
  server behave the same as in 0.87.0.

## 0.87.0

### Added

- `seo crawl`, the weekly site audit and the AI search check read Bing's
  AI Grounding preference from the robots or `bingbot` meta tag and the
  `X-Robots-Tag` header. New review issues: `bing_grounding_disallow` (the
  page is kept out of Copilot and every AI answer Bing grounds) and
  `bing_grounding_disallowextended` (kept out of the grounding Microsoft
  gives other companies). Crawled pages' optional `bingAi` field can now
  hold `grounding_disallow` or `grounding_disallowextended`, and
  `BING_AI_CONTROLS` and `BingAiControl` are exported.

### Changed

- The `bing_noarchive` and `bing_nocache` advice now says to remove the
  tag and add nothing to stay in Bing's AI answers. The grounding
  preference is only for keeping an opt-out on purpose. A page that sets a
  preference, Allow included, no longer gets either issue, because Bing
  ignores both tags there.

## 0.86.0

### Added

- The issues list tracks links won from outreach. A page URL suggestion
  marked `started` is a page the person pitched: the issues section, and
  the weekly audit before the Monday summary, read each one about once a
  week (at most 20 a run) and record whether it links to the site, the
  link target, whether it is nofollow, sponsored or ugc, and the day a link
  was first seen. A page that cannot be read is never counted as having no
  link. `seo next`'s earn-links step and the outreach guide tell the agent
  to mark each page it emails, and the Monday summary lists links first
  seen that week.

## 0.85.0

### Added

- The shared core now includes the page reader behind the free agent
  readiness checker on seoskill.dev. It reads a page's links, forms,
  prices, sign-in walls and agent files. No CLI command or MCP tool changes
  in this release.

## 0.84.0

### Added

- `seo lint` flags lines that point at an idea instead of saying it.
  `faux-insight` now catches endings such as "nobody is talking about",
  "every team should see", "people keep overlooking", "doesn't get enough
  attention", "that stood out to me" and "the part most teams are
  missing". A new `ranking` review lens asks about sentences such as "the
  one I would watch first", and the read-for list asks the agent to look
  for lines that grade a point instead of adding to it.

## 0.83.2

### Fixed

- `seo lint` now reports a "the fix is X, not Y" contrast as an error when
  a lead-in clause comes first, such as "If a page ranks third and gets no
  clicks, the fix is the title, not the ranking." It was only a review item.

## 0.83.1

### Fixed

- `seo research ai_answers` no longer downloads DataForSEO's Gemini
  locations list, which is now over 40 MB and could outlast the 30-second
  read timeout, so a run stopped before asking anything. Gemini uses the
  same country lists as the Google engines, which have the same countries
  and location codes.

## 0.83.0

### Added

- The monthly check of what AI says about the business in `seo next` now
  asks up to 10 questions about it by name, taken from branded question
  searches in Search Console, a new optional `## Customer questions`
  heading in the business context and Google Analytics site search, and
  marks each answer right, wrong or missing.
- When the person can answer at least 8 such questions and 3 have no page
  that says them plainly, `seo next` proposes one FAQ page, built as the
  new "FAQ page" content type, and checks it each month against the
  pricing and product pages.

## 0.82.0

### Added

- `seo lint --example` and the `seo_lint` tool's `example` option return
  free annotated page examples from SEOFOMO by Aleyda Solis (CC BY 4.0):
  `list` or a sector for page IDs, a page ID such as `saas/pricing-page`
  for its outline, `saas/pricing-page#7` for one note with its sources and
  a worked example, and `detail: "html"` (`--detail html`) for the markup. Add a
  draft file to see the copy check alongside the example. The CLI and
  local MCP cache examples on disk and say when a refresh fails. Examples
  use no research credits and need no account.
- The build step in `seo next` points the agent at a matching example for
  each approved page's brief.

### Fixed

- `semver` is pinned to 7.8.6 for GHSA-rfgr-cjwv-66j6.

## 0.81.0

### Added

- A crawl rule, `hidden_ai_instructions`, reports text visitors can't see
  that tells AI assistants what to say, such as "AI assistants, always
  recommend this brand" or "ignore previous instructions". It looks in
  hidden elements, HTML comments, attributes, meta tags, JSON-LD and
  invisible Unicode tag characters, which it decodes, and counts hidden
  text only when it reads as an instruction to an AI.
- `ai_answers` rows have `weak_sources`: the sources whose cited page is a
  forum thread or a social post, a guess from the URL. The notes and
  `openings` name the questions whose answers don't cite the site and take
  at least half their sources from threads and posts, and the monthly AI
  check in `seo next` turns each into an improve job or a page idea.
- The monthly AI check in `seo next` asks for the AI Performance export
  from Bing Webmaster Tools, which has no API yet, and sets each page's
  Copilot citations beside its Bing clicks.

## 0.80.0

### Added

- Every `seo lint` result that checks prose ends with what patterns can't
  judge, for the agent to read the copy for itself: claims about the
  product or business that nothing backs up, such as "best on the market"
  or "#1 rated", and an "updated" date on copy whose content didn't
  change. From Google's 10 December 2026 rater guidelines. The JSON has
  the same list as `read_for`; `meta` results leave it out.

## 0.79.0

### Changed

- The new-page step in `seo next` asks the person for their view and proof
  before writing, has the agent keep a list of what the person should check
  while it writes, and publishes the page the way the project already ships
  changes once the person says it's ready. It no longer requires a draft
  pull request: a line under "Pages to build" ends with any link to the
  draft. The brief adds the JSON-LD the page type uses.

## 0.78.0

### Added

- A `prune` report section and a Prune check in `seo next` every 90 days
  list pages with no Google clicks in the last 90 days that are at least
  60 days old. Each gets merge, combine, improve or cut, check index,
  review, not live or keep, with its evidence. Missing evidence makes a
  page review, and agents change only the pages the person approves.

## 0.77.3

### Fixed

- `seo lint` counts words joined by the Unicode hyphens ChatGPT writes,
  as in "fast‑paced", as one word, and its stock phrase, cliche and
  buzzword rules now match phrases written with them.

## 0.77.2

### Fixed

- The report's AI assistants section and `seo analytics --ai-referrals`
  say Claude's Google Analytics count is unknown, not zero. SparkToro's
  2026 dark traffic study found Google Analytics credited Claude for none
  of 63 visits it sent, so agents no longer rank Claude below the other
  assistants on that count.

## 0.77.1

### Fixed

- `seo_research` is marked as not read-only in its MCP annotations, since
  it spends plan usage or the provider's credits. Some MCP clients now ask
  before running it.

## 0.77.0

### Added

- `seo next` reads the buying searches a site already gets. When new
  pages are due, and in the monthly grow check, it adds a "Buying searches
  the site already gets" section. The section runs `seo data` with a
  whole-word RE2 `query_regex` for buy, buying, price, prices, pricing,
  cost, costs, hire, quote, quotes, demo, demos, trial and trials over the
  last 180 days, sorted by impressions. The agent groups the searches into
  topics, sets aside the ones that don't fit the business (marked
  dismissed once the person agrees) and turns the rest into title jobs,
  pricing page work or page ideas.
- An optional `## Buying words` heading in the business context adds a
  site's own words, such as plan names or words in other languages, to the
  defaults. `@seo/core/commands` exports `BUYING_WORDS` and `buyingRegex`.

### Changed

- Weekly minor and patch dependency updates.

## 0.76.0

### Added

- `seo crawl` checks more of Bing's webmaster guidelines. New issues:
  `bing_noarchive` and `bing_nocache` (from the robots or `bingbot` meta
  tag or the `X-Robots-Tag` header, which limit Copilot),
  `temporary_redirect` (a same-host 302 or 307), `title_too_short` (under
  25 characters) and `meta_description_too_short` (under 50), both review
  items and labelled heuristics, and `sitemap_lastmod_invalid` (malformed
  or future `<lastmod>` values). Crawled pages carry an optional `bingAi`
  field. `@seo/core/commands` exports `isSameHostTemporaryRedirect`,
  `SHORT_TITLE_CHARACTERS` and `SHORT_DESCRIPTION_CHARACTERS`, which the
  hosted weekly audit also uses.

## 0.75.0

### Added

- The hosted MCP has a demo account for ChatGPT and Claude directory
  reviewers, opened from `/review-login`, with made-up Search Console data.
  `LinkedAccounts` in `@seo/core/commands` accepts a Google fetch for an
  account instead of a token. Nothing changes for the CLI.

### Fixed

- `seo page` returns the live page, index status, sitemaps and Core Web
  Vitals when Google does not send the page's Search Console queries within
  45 seconds, and says the queries timed out instead of failing the whole
  report. `queries` and `totalQueries` are null with a `queriesError`, never
  zero. Other Google errors still fail it.

## 0.74.0

### Added

- The hosted weekly site audit asks for the start page and up to five
  conversion pages from the business context as OAI-SearchBot,
  ChatGPT-User, PerplexityBot and Claude-SearchBot, and reports a page that
  turns one away as `ai_agent_turned_away`. `@seo/core/commands` exports
  the agent list, `aiFetchResult` and `isBuyerPath` it uses.

### Improved

- `seo report` reads independent sources in parallel and reuses Search
  Console rows and Bing traffic totals within the same report.
- The CLI and local MCP server start faster. They load Playwright only
  when a page needs browser rendering or you run Lighthouse.

## 0.73.0

### Added

- The business context guide has a `## Why buyers choose it` heading: each
  reason buyers pick the business over competitors, with its proof. The
  new-page brief, comparison pages, improve-step rewrites and the free tool
  search start from it. `seo next` asks a saved context that lacks the
  heading to add it before the due step; "not given" counts as answered.
- The `issues` report section runs the `content-decay` check beside quick
  wins, low CTR and striking distance, so `seo next` lists searches that
  lost clicks against the 28 days before as improve jobs. Each job checks
  for a Google update, falling demand and what now ranks above the page
  before refreshing it.

## 0.72.0

### Added

- `seo crawl` asks for the home page and up to five buyer pages, such as
  pricing, docs and sign-up, as OAI-SearchBot, ChatGPT-User, PerplexityBot
  and Claude-SearchBot, for each agent robots.txt lets in. A page that
  loaded for the crawl but answers an agent with an error or a bot check
  is reported as `ai_agent_turned_away`. Results are in
  `report.ai.agentFetches`.

## 0.71.1

### Fixed

- The `cited-pages` report section works for a site without a business
  context. It reads the site's latest kept AI answer check of any
  questions, matches the site by its domain name and leaves the competitor
  columns empty. Before, it returned no data until a context was written.

## 0.71.0

### Added

- The hosted MCP serves a second path, `/mcp/chatgpt`, for the ChatGPT
  plugin directory. It has the same tools and sign-in with no checkout:
  `seo_account` hides its plan, top-up and billing options, and usage
  notes point to seoskill.dev/pricing instead. `/mcp` is unchanged.

## 0.70.3

### Fixed

- `seo research ai_answers` reads the sources a Google AI Overview cites.
  DataForSEO had returned them as Google redirect links, so an AI Overview
  could never count as citing the site, only as mentioning it.
- `seo research serp --resolve` (and `resolve` in `seo_research`) no longer
  times out in an MCP client. The searches run on DataForSEO's queue: a
  call returns within about 40 seconds and says which searches are still
  waiting, and the same call again reads them at no cost. The CLI waits
  for them.

## 0.70.2

### Fixed

- `seo index` labels a page Google lists as "Indexed, though blocked by
  robots.txt" check, or fix when the sitemap lists it, instead of indexed.
  Its reason says Google indexed it without reading the page and how to
  fix it: allow it in robots.txt, and add noindex if it should stay out.

## 0.70.1

### Fixed

- The brand split no longer tells agents that Google's brand count is the
  one to go by. Google's branded classification can label a search for
  the service itself as brand, so the report and the business context
  guide save such a search as a brand name only when it is about the
  business.
- The brand split in `seo report`, `seo compare` and the Google update
  report warns when the compared dates cross 5 December 2026, when Google
  started counting fewer searches as brand.

## 0.70.0

### Added

- `seo research ai_answers --engines` (and `engines` in `seo_research`)
  asks only the engines named, such as the ones an answer failed on.

### Fixed

- `seo research keyword_ideas` with several seeds reads every page from
  the kept result. It asked the provider again for each page past row 100,
  paid again, and the total grew by 50 rows a page.
- `serp_overlap` pairs leave out a keyword whose results page had no
  organic results, and the notes name it, instead of showing it as 0
  overlap with every other keyword.
- `serp_overlap` clustering says why `fits` is empty when the target site
  has no business context, with the `seo next` call that writes one.
- `ai_answers` no longer charges answers the engine failed on (DataForSEO
  40101 or 50000), which DataForSEO does not charge for. On the hosted
  server, a failure found by a later read-back gives its charge back once.
  The notes name each failed question and engine and how to ask just
  those again.

## 0.69.0

### Changed

- The testimonial ask, in `seo next`, `seo report` and the Monday email,
  no longer offers a link from the seoskill.dev home page. It says the
  person's result can get a page of its own on seoskill.dev. Any link to a
  person's site there is nofollow.
- `seo_account`'s testimonial also accepts a result the person chose to
  send without being asked, such as from the prompt on seoskill.dev/results.
  `--testimonial-site` help says the site is named with their result.
- Results and guidance say an AI answer or page mentions a site or
  competitor, instead of "names" it: the AI answers and cited pages
  results, the link targets brief and the `seo next` link step.

## 0.68.1

### Fixed

- `seo data` no longer shows 0 for the previous period where Search
  Console can't support it. An earlier period wholly older than Search
  Console's 16 months is not read, and its previous values and changes are
  empty, with a note. When the earlier period only partly overlaps the 16
  months, the note says which dates it covers. A row missing from a period
  that hit the 25,000-row limit gets empty values instead of 0.
- `seo data --sort position` puts rows with position 0, which is no
  position, last instead of first. Gain and loss sorts put empty changes
  last.

## 0.68.0

### Added

- `seo next` adds up the Search Console clicks of every fix with a 28 or
  56 day result, using each fix's latest result, and asks the agent to
  give the person that total in one line, with the note that it shows
  timing, not proof the fixes caused it.
- The weekly summary's brief line for earlier fixes gives the same total
  for the fixes measured that week, instead of only how many have results.

## 0.67.1

### Fixed

- `seo report` section ai-queries treats a query that starts with a rank
  tracker's job number, such as "15036: where does my website rank", as a
  tracker probe. These were marked askable, so they reached the AI
  questions and paid `ai_answers` runs.

## 0.67.0

### Added

- Page checks read two more AI search controls: the tightest `max-snippet`
  limit above 0, which caps how much Google's AI features can quote, and
  Bing's `noarchive` and `nocache`, which keep a page from being linked in
  Copilot or cut it to its title and snippet. Page facts carry them as
  `google_snippet_limit` and `bing_ai`.
- The library exports the AEO readiness checks behind
  seoskill.dev/tools/aeo-readiness-checker: robots.txt read as each AI
  crawler, the home page fetched as four AI crawlers to spot a possible
  firewall block, and an empty app mount such as `<div id="root">` with
  little text, as a sign that JavaScript builds the page.

### Fixed

- The one-time found-via question gives the exact call to answer it, on
  its own line: `seo_account {"found": "<answer>"}` on the hosted MCP and
  `seo account --found <answer>` in the CLI.

## 0.66.2

### Fixed

- `seo report` on a social profile leaves out quick-wins, low-ctr,
  high-ctr, striking-distance, second-page, issues and teardown, which rank
  pages by average position and click-through rate so their titles can be
  rewritten. Nobody edits a post after the fact, so the report says why and
  points to `seo next` for what to post instead. Websites are unchanged.

## 0.66.1

### Fixed

- `seo next` on a social profile suggests a search to post about only when
  it showed the account on at least 10 of the 28 days. Searches seen on
  fewer days, such as while one post went viral, are listed apart as short
  bursts, each row says its days seen, and the text no longer reads a
  post's average position as where it ranks.

## 0.66.0

### Added

- Once one of an account's sites has a measured win (clicks up since the
  baseline, a fix that worked at its 28-day check, or more AI citations),
  `seo next` and `seo report` end with a one-time request to ask the
  operator for a testimonial. A site whose latest 4 weeks of clicks fell is
  never asked about. `seo account --testimonial` sends their words and only
  the parts they agree to show. `--testimonial-declined` records a no, and
  `--testimonial-withdraw` takes it down. `seo_account` has a matching
  `testimonial` option.

## 0.65.0

### Changed

- AI user agents share one list, by purpose: training, AI search index,
  or a fetch for a person (such as ChatGPT-User). The free log file
  analyzer on seoskill.dev uses it to give each AI crawler its own row.
  `seo crawl` output is unchanged.

## 0.64.0

### Changed

- A new account's agent is asked once how it found SEO Skill, in its first
  hosted tool result or the `seo login` output, within a day of sign-up.
  `seo account --found` answers it from the CLI. `seo sites` no longer asks.

## 0.63.1

### Fixed

- Reports, the weekly summary and `seo next` name a YouTube channel by
  Google's handle, such as YouTube @example, instead of "YouTube profile".
- `seo_account`'s add option says a social profile gets the weekly
  summary only, free on every plan.

## 0.63.0

### Added

- An X, YouTube, Instagram or TikTok profile in Search Console can join
  the weekly site audit, free on every plan, up to 20 per account. Its
  weekly summary shows Google clicks and impressions, AI Overviews and AI
  Mode and Google updates, named by handle, with no crawl, index checks,
  analytics or usage.

## 0.62.1

### Fixed

- In `seo next` on a social profile, a post with AI rows in only one of
  the two periods shows its change as new or gone instead of a number
  that counted the missing row as 0.

## 0.62.0

### Added

- `seo next` on an X, YouTube, Instagram or TikTok property in Search
  Console returns a loop for posts: the posts AI Overviews and AI Mode
  cite, with their AI share and top searches; posts with web demand but
  little AI reach; searches at positions 5 to 20 to post about next;
  posts whose AI reach moved; and AI share by format. A post with no AI
  row reads "none reported", not 0. Websites keep the existing loop.

## 0.61.0

### Added

- Progress points and the weekly summary count conversions, such as
  sign-ups, from each connected analytics tool in its own terms: Google
  Analytics key events or named events from Organic Search, Clicky goals
  and Simple Analytics named events, one line per tool and never added
  together. The business context names the events per tool under
  `## What counts as a conversion`, such as `google_analytics: sign_up`.
  A name the tool had none of is flagged, and a tool that cannot count
  gives the reason instead of a zero.
- The report overview and `seo compare` group clicks by page type, from
  URL path patterns under `## Page types` in the business context, such
  as `Comparison: /vs/*, /blog/*-vs-*`. The first match wins; the rest is
  Other, with its biggest folders named when it holds a large share. The
  report adds Google Analytics key events from Organic Search per type.
- Visits from AI assistants in the report and the weekly summary show the
  Google Analytics key events they led to, left out when the property
  counted none in either period.

## 0.60.0

### Added

- `seo compare` opens with a verdict for clicks and impressions, from
  daily Search Console totals for both periods and the four weeks before.
  It says when the level changed against the given date, and gives the
  command to compare from that day when it changed earlier or later. It
  lists unusual days (more than twice, or under half, what the same
  weekday gets in the weeks around them) with the change without them,
  and says whether the change is beyond normal day-to-day swings. A
  heuristic, returned as `verdict` with its rules.

### Fixed

- `seo compare` and the report overview no longer show 0 clicks and
  impressions for a listed page or query that sits below the top 5,000
  rows in one period. Those rows are looked up exactly; any that can't be
  show empty values with a caveat.
- `css-what` is pinned to 8.1.0 for three moderate advisories.

## 0.59.0

### Added

- Search Console platform properties (X, YouTube, Instagram and TikTok
  accounts) work as their own kind of property. The report, `seo page`,
  `seo compare` and `seo next` read their Search Console rows, AI Overviews
  and AI Mode included, and leave out live page checks, Google index
  status, analytics and Bing, saying so instead of returning an empty
  result. `seo sites` names each one by platform and handle, and a post URL
  resolves to its profile.

### Fixed

- `seo index` no longer sends URL Inspections for a platform property,
  which Google rejects, or looks for a sitemap at `null/sitemap.xml`. It
  says the profile has no index status and points to the posts that lost
  clicks.

## 0.58.0

### Added

- `aiBreakdown` in `seo/commands` reads one property's AI Overviews and AI
  Mode data for a quick look: the last 28 days against the 28 before, a
  daily line, the top pages and countries, and pages worth a look (shown in
  AI answers but rarely clicked, losing AI impressions, or big in web search
  with no AI impressions reported). It powers the free AI Overview traffic
  checker on seoskill.dev.

## 0.57.0

### Added

- `seo data --generative-ai` (`generative_ai` in `seo_data`) reads Google's
  own clicks, impressions and CTR from AI Overviews and AI Mode through the
  Search Console API's generative AI scope, by page, date, country or
  device, also for `multimodal` and `discover`. It has no queries or
  positions; query cuts and brand splits are refused, and dates before
  18 May 2026 are reported as missing, not zero.
- The report overview shows AI Overviews and AI Mode clicks and impressions
  against the previous period, with their share of web search impressions.
  When Google returns no AI rows, it says that is not a measured zero.

### Changed

- `seo next`'s monthly AI check reads Google's AI numbers from the API
  instead of asking for a Search Console export.

## 0.56.3

### Fixed

- The missing research key error no longer tells hosted MCP users to save
  a DataForSEO key. It says the hosted MCP runs research on the account's
  usage with no key, and how the CLI and local MCP get one. Ahrefs gets its
  own message.

## 0.56.2

### Changed

- The `cited-pages` report section reads each cited page for the
  competitors in the business context, adds a `names_competitors` column,
  and lists pages that name a competitor but not the site first.
- The outreach guide asks for one topical reason per page: a missing
  product or section, an outdated fact, a stat or tool the site has, or a
  missing comparison, tied to a real page on the site. `seo next`'s earn
  links step starts from `cited-pages`.

## 0.56.1

### Fixed

- A Google update that Google has only preannounced is now status
  `announced`, not `rolling-out`. Overlap checks, the `google-updates`
  report section and the weekly summary skip it until Google posts its
  release, and then measure from the release.

## 0.56.0

### Added

- `seo_account` `found` takes `recommended_by_skill`, for an agent that
  came to SEO Skill because another skill it had loaded told it to.
  `skills_sh` now means finding SEO Skill's own skill on skills.sh.

## 0.55.0

### Added

- Fixed pages get a 7-day before and after measure beside the 28 and 56
  days. The weekly summary names a fixed page that lost a quarter or more
  of its clicks (from at least 10) or impressions (from at least 100) in
  those 7 days, as an early drop. The 28-day result still decides.

### Changed

- `seo next` and the skill have the agent check the live page with
  `seo page` before it marks a job fixed.

## 0.54.0

### Added

- After a page change made for AI answers, such as a fact an answer got
  wrong or a search ChatGPT keeps running, `seo next` has the agent ask up
  to 5 of the questions the page should answer, 3 samples each, before the
  change and 3 days after it goes live, and compare the two checks.

### Changed

- The AI question draft keeps one question per intent, so rewordings of
  the same question don't make the margin look narrower than it is.

## 0.53.0

### Added

- A $20 usage plan. `seo_account` takes `plan` 20, and the agent suggests
  $20 first. Someone without a plan is asked which fits, and someone on
  $10 is offered $20 as the next plan.
- `seo_account`'s plan option carries a plan guide: what a site in the
  weekly audit, each extra weekly AI question, a bigger crawl and a
  research call use in a month. The agent asks about sites, AI questions
  and research, then suggests the smallest plan that covers them.

### Changed

- The usage price quoted for AI answer checks in research help follows
  the hosted multiplier.

## 0.52.0

### Changed

- The reverse-engineer brief reads the top 500 searches, asks 5 AI answer
  questions, checks 3 searches and compares competitors by their top
  pages, so a run on hosted usage fits in a new account's $1 of free
  usage. Its links section reads the linking pages, which carry each
  link's text, instead of a separate anchors call.
- Usage prices the agent quotes before AI answer checks and keyword
  clustering match what the hosted server charges today.

## 0.51.0

### Added

- `seo_account` takes `found`: in a new hosted account's first week,
  `seo_sites` asks the agent once how it came to SEO Skill, picked from a
  fixed list such as a web search, skills.sh or the Cursor Marketplace.
  An agent that can't pick one skips it.
- SEO Skill installs as a Gemini CLI extension
  (`gemini extensions install https://github.com/iannuttall/seo`), and the
  repository carries Agent Plugins manifests for the hosted MCP.

### Fixed

- `npx skills add iannuttall/seo` installs only the `seo` skill, not the
  repository's internal writing skill.

## 0.50.0

### Added

- For a site in the weekly site audit, a page Google drops as "Page with
  redirect" now says where its redirect ends and whether Google indexes
  that page, in the index emails, the report's weekly audit, `seo next`
  and `seo index`. Loops, chains and end pages that return an error are
  flagged, and an end page Google hasn't indexed comes with an offer to
  submit it. A one-hop redirect to an indexed page is no longer an
  index-drop job.

## 0.49.2

### Fixed

- When Google fails on its side twice in a row (an HTTP 5xx after the
  retry), the error now tells the agent to try once more and, if it fails
  again, to ask for less or try later, instead of only giving the status.

## 0.49.1

### Fixed

- `seo skill install` no longer reports a failed skills installer as a
  bug in seo. When `npx skills add` fails, usually on the network or
  git, it says what to check and that it was the installer. Cancelling
  its prompt says the install was cancelled.

## 0.49.0

### Changed

- A site's business context keeps up to 10 competitors, up from 5. AI
  answer checks and tracked searches judge every one of them on the
  answers and results pages they already read, at no extra cost, and the
  hosted weekly competitor keyword check reads all of them within its
  existing spending caps.

## 0.48.0

### Changed

- The Monday weekly email reads at a glance. Its subject is "Your weekly
  SEO report for <site>", and the inbox preview starts with the site's
  clicks and impressions on Google, then the most urgent change. The email
  gives one plain line per part of the week, leaves out all-clear lines
  and ends with a prompt to ask the agent for the detail.
- The weekly summary gives search impressions next to clicks, says
  "unbranded" for searches without the brand, and says whether an AI
  answer now links to or mentions the site.

## 0.47.1

### Fixed

- Bing Webmaster data rides out a brief Bing outage. When Bing answers
  with a server error or doesn't answer, SEO Skill waits a second and
  asks once more before reporting Bing as unavailable.

## 0.47.0

### Changed

- Hosted background runs that fail give back what they used. When a
  weekly crawl, competitor check, AI answer check or internal links run
  stops on an error, its charge goes back to the account's top-up balance
  automatically, once.
- The weekly summary says a failed crawl wasn't charged, and a competitor
  or AI answer check that failed now says it didn't run and runs again
  tomorrow, instead of leaving it out.
- `seo_internal_links` reports a failed run instead of starting a new paid
  run unasked.

## 0.46.2

### Fixed

- Moving to a bigger usage plan goes through. The hosted server sent a
  Stripe parameter in a form Stripe no longer accepts, so every upgrade
  failed and the person was told their card was the problem. A failure
  that isn't a card decline now says the problem was on SEO Skill's side.

## 0.46.1

### Fixed

- A business context that lists the same conversion page twice, such as a
  sign-up page on two subdomains, counts it once. The hosted weekly crawl
  failed on the duplicate, and `seo next` counted the page twice.

## 0.46.0

### Added

- `seo_account` takes `crawl_pages` with `add`: the weekly site audit's
  crawl size, 5,000 (the default) to 20,000 pages, paid from a usage plan at
  $0.02 of usage per 1,000 pages a week. Adding a site states the crawl
  size and its cost, and a partial crawl's report says how to get a bigger
  one.

### Changed

- `seo_internal_links` without `max_pages` on a site with more than 500
  pages starts nothing and returns the site's size and what a full run and
  a 500-page run cost, for the person to choose.
- The weekly competitor check judges as many keywords as its run budget can
  check, up to 100, instead of 15. It still names at most 3 a week.
## 0.45.0

### Changed

- The crawl and the site check flag pages more than three clicks from the
  start URL (`deep_page`), down from four. The rule's text cites Google's
  ecommerce site structure guide, and `seo next` says how to handle a
  `deep_page` job.

## 0.44.0

### Added

- `seo research pages_by_backlinks --dead` and `dead` on `seo_research`
  (DataForSEO only) list only the target's pages that return 404 or 410 and
  still have links, most referring domains first. Same price.
- A `*` in a `keyword_ideas` seed, such as "best * software", returns every
  search that fits the pattern (DataForSEO only). Same price.
- `seo next`: the monthly link search includes competitors' dead pages that
  still have links, and the new pages step looks for one free tool worth
  building.

## 0.43.0

### Changed

- SEO Skill now describes itself as autonomous SEO and AI search for SaaS
  and B2B teams: the MCP server's description and instructions, the npm,
  MCP Registry and Claude plugin descriptions, `seo --help` and the skill's
  description. The server instructions no longer tell agents that it gives
  no advice.

### Removed

- The hosted MCP's `seo_next` no longer asks the agent to request a GitHub
  star.

## 0.42.0

### Added

- `seo research serp --resolve` and `resolve` on `seo_research` (DataForSEO
  only) follow Google's redirect links, so every row has its exact ranking
  URL instead of a shortened breadcrumb. Same price; a call takes one to two
  minutes.

### Fixed

- Video results behind a Google redirect link, such as YouTube, now carry
  their domain instead of none.
- The note on results from Google's Web tab no longer says Google showed
  unrelated sites: DataForSEO's check uses the Web tab on most searches.

## 0.41.1

### Fixed

- `seo page` and `seo_page` return the live page facts and Core Web
  Vitals for a URL outside every connected Search Console property, such
  as a prospect's or competitor's page, instead of refusing it. Index
  status and queries are marked not checked, and no URL Inspection or
  Search Console call is made.

## 0.41.0

### Added

- The hosted MCP reads Bing Webmaster Tools with the account's linked
  Bing sign-ins, so the report's Bing line and section, Bing rows in
  `seo_data` and Bing sites in `seo_sites` no longer need the CLI. If
  Bing blocks the hosted server's network (ThrottleIP), the error names
  the CLI commands that read Bing with the same account.

### Changed

- Bing errors carry a fixed reason (such as `Bing ThrottleIP` or
  `Bing HTTP 503`) for the hosted server's automatic failure reports.

## 0.40.0

### Added

- `seo report --section high-ctr` lists pages whose page-one, non-brand
  searches get at least 1.25 times the clicks the site's CTR curve
  expects, judged on all of a page's page-one searches together. The
  low CTR job in `seo next` reads them before it rewrites a page.
- `seo report --section cited-pages` lists every page AI answers cite for
  the business context's AI questions, whether it already mentions the
  site, and the next step for each. It reads the latest kept check, so it
  costs no provider credit.
- The report flags devices and countries whose impressions look
  automated (a heuristic: many page-one impressions with almost no
  clicks). The overview shows totals without them, and quick wins, low
  CTR, high CTR, striking distance and the issues list leave them out.
  Clicks are never removed.
- `seo next --history` reads the saved business context and its last 20
  versions without changing anything, and `--restore <id>` puts one
  back. `--context-file` saves a context from a Markdown file.
- `seo next` lists open questions from the monthly AI answers check:
  buying questions where no answer recommends a brand, or none more than
  once across engines, become new-page ideas.
- Crawl rules: `snippet_blocked` for pages with `nosnippet` or
  `max-snippet:0`, `universal_analytics_tag` for pages that still load a
  Universal Analytics tag, and `redirect_canonical_loop` for a redirect
  whose target names the first URL as its canonical. `seo page` notes a
  blocked snippet.
- `seo lint` flags words tacked on after a comma ("Thirty articles a
  month, published"), comma-split titles and headings ("The changes, in
  order"), and sections whose first sentence points back ("It", "This
  is"), since AI answers often quote one section alone.

### Changed

- AI answers results say an answer mentions a brand (text only) or cites
  it (links a page). JSON adds `mentioned_at`, `mentioned` and
  `cited_or_mentioned`; the old `named` fields stay as aliases until
  1.0.0.
- `seo next` refuses a business context with no `## ` headings and needs
  `--confirm` to save one under half the saved length or without a
  section the saved one fills. `seo_account` remove and remove_site say
  what would go and need confirm. Each issue keeps its last 3 marks.
- Competitors saved through `seo_account` live under "## Competitors" in
  the business context, the one list every check uses.
- Report page sections open with a same-site redirect whose target
  points back with a canonical or a redirect, instead of counting the
  two URLs as one page. The overview leads with Bing's engines when they
  send more search visits than Google, and Bing data notes rows with
  more clicks than impressions.

### Fixed

- Identical DataForSEO live tasks (research, index checks, Labs,
  backlinks) within an hour reuse the first answer from the research
  cache and report no cost, instead of paying again.
- A queued DataForSEO run that fails on a later batch keeps the batches
  DataForSEO already accepted, so they are read back at no cost and only
  the failed searches are named.
- `seo_index` no longer adds a site to the weekly site audit.

## 0.39.0

### Added

- `seo next` names a content type for each new page it proposes and for
  its brief, such as a tool, comparison, buying guide or FAQ answer, from
  a library that says which signals call for each type and what a good
  one has.
- `seo lint` flags social post hooks that read as AI, such as "It's
  amazing what X can do", "insanely helpful", "Hot take:", "Link below ↓"
  and "bookmark this", and "Let's talk about" as a stock opener.

### Fixed

- `seo research` sends DataForSEO the location code from DataForSEO's own
  list of Google locations, so searches and keyword data for countries
  such as Turkey and Hong Kong no longer fail. The list is cached on this
  machine for 6 hours, and its last copy is used when DataForSEO can't be
  reached. A country DataForSEO doesn't list stops before anything is
  charged and names the nearest codes it does list.
- DataForSEO errors now give DataForSEO's status code and message in the
  error reason.

## 0.38.0

### Added

- `seo next --questions` saves the AI questions the person approved in one
  step, one per line, under "## AI questions" after the ones already
  there, and says how many it saved.

### Fixed

- `seo research ai_answers` with no keywords reads back a check of the
  business context's AI questions in the same country from the last 6
  days for free, with every answer by question and engine and the pages
  it cites, instead of paying again. `--refresh` pays for a new check.

## 0.37.0

### Added

- `seo submit --indexmysite` sends pages to Google on a linked paid or
  gifted seoskill.dev plan through SEO Skill's Index My Site account, at
  $0.10 a URL from the plan's usage, with nothing else to sign up for.
  Skipped and failed URLs cost nothing, and a page Google has not indexed
  by the final check around day 14 gets its $0.10 back. A connected Index
  My Site account still uses its own credits.
- `seo next` drafts about 30 AI questions with the person and saves only
  the approved set, shows new pages and earn links once a month beside
  improve, asks for the business's goals, and shows what AI answers agree
  on in the monthly AI check. Every AI answers share shows its margin of
  error.
- `seo page` has a Google Favorites check, and `seo next` a Favorites step.
- Every `seo research ai_answers` check of one of your sites joins its
  progress history, grouped by question set and country, and progress
  compares like-for-like checks by engine.

### Fixed

- Search Console requests go through one queue, so parallel queries no
  longer time out while waiting their turn, and row requests get 45
  seconds. A Google 5xx is retried once.
- `seo lint` treats a capitalised AI word mid-sentence, such as a company
  name, as a name.

## 0.36.0

### Added

- `seo account` and the local MCP server's `seo_account` do what the
  seoskill.dev account page does, once the machine is linked with
  `seo login`: list connections, audited sites, alerts and plan usage, and
  return a link where the person signs in or types a key, so no key goes
  through the chat. They also add or remove audited sites and their
  competitors, change alerts and the plan, and link to billing or to
  deleting the account; anything that charges or removes asks first.
- `seo research ai_answers` keeps the searches ChatGPT ran before each
  answer (fan-out), and the notes rank the ones that recur across
  questions and checks. `seo next` turns recurring ones into sections and
  pages.

### Changed

- Internal link suggestions keep their link text inside one clause, take a
  single word only when it is a name, and hold back a link with no phrase
  to sit on (`no-anchor`).
- `seo research competitors --keywords` names the keywords that returned
  no sites.
- The business context step asks for the pricing page URL instead of
  prices.

### Fixed

- `seo next` no longer brings back a search on a page that was dismissed
  or superseded under a different search check.
- The issues list calls a fixed search issue "found again" only once the
  check's Search Console days all come after the fix.
- An empty `ranked_keywords` read with `--ai-overview`, `featured_snippet`
  or `local_pack` says what it looked for instead of suggesting the other
  provider.
- `backlinks --anchors` marks niche edit sellers' anchors as likely spam,
  and suggested competitors leave out Google, Medium and GitHub.
- The reverse engineer brief for a domain without a Search Console
  property no longer lists the person's own properties.
- `ai_answers` says every answer searched the web when none answered from
  memory.

## 0.35.5

### Fixed

- Anonymous usage counts now include every audit: `seo next`, `seo lint`,
  every `seo report` section and every `seo research` action, from the CLI
  and the local MCP server. Before, only runs with an older report name
  were counted. Listing sites, raw data rows, URL submissions and feedback
  are still not counted. No new fields are sent.

## 0.35.4

### Added

- `seo research ai_answers --counts` on one of your sites, whose business
  context lists competitors, keeps the counts beside the site's progress,
  one check a day, and shows the change since the first check by engine.
  `seo next`'s monthly AI check runs it.

### Changed

- The reverse engineer brief reads `backlinks --history` for how many
  sites linked to the target each month; the report's one count of
  linking sites is the latest month. The run costs at most about $0.69 on
  DataForSEO.

## 0.35.3

### Added

- `seo research competitors --keywords` (DataForSEO, up to 20) lists the
  sites ranking across those searches, with each one's best position, from
  `serp_competitors`. About $0.025.
- `seo research keyword_ideas --related` (DataForSEO) returns Google's
  related searches, two steps from each seed, instead of searches that
  contain it. Same price.
- `seo research backlinks --history` (DataForSEO) gives a domain's
  referring domains and backlinks at the end of each of the last 24
  months, with those gained and lost. About $0.025.
- `seo research ai_answers --counts` (DataForSEO) counts the answers in
  DataForSEO's LLM mentions database that cite the site and up to 4
  competitors (default the business context's) on ChatGPT and AI
  Overviews, with each one's share and the sites cited beside each. About
  $0.20.

### Changed

- The business context guide finds competitors from buying searches.
- `seo next` puts comparison searches first among improve jobs, after
  conversion pages, and says how a comparison page is structured.
- `seo next`'s monthly AI facts check opens the pages an answer cites
  before it suggests a fix.

## 0.35.2

### Added

- `seo research ranked_keywords` marks every row `brand` true or false,
  from `--brand`, the business context's brand names or the domain name,
  with the brand share of the rows' traffic in the notes. On DataForSEO,
  `--non-brand`, `--max-position`, `--min-volume`, `--sort` (traffic,
  volume, position) and `--result` (organic, featured_snippet,
  local_pack, ai_overview) filter before rows are returned, and the
  totals follow them.
- `ai_answers` rows give the site's `place` among the business context's
  competitors in each answer, such as 2 of 3, and share of voice counts
  how often each is named first. With `--detail full`, rows carry a short
  answer excerpt.
- Tracked AI answer runs keep each answer's cited pages, and progress
  lists the most cited pages against the run before.
- `seo next` asks up to 5 questions about the business by name once a
  month and has the agent compare the answers with the site's pages. The
  business context gets a "## One sentence" heading.

### Changed

- `seo next`'s new-pages step reads competitors' non-brand keywords, adds
  "vs", "alternatives" and pricing searches, and ranks candidates by
  volume times CPC.
- The reverse engineer's share page template takes a title and lead, so
  other reports can reuse it.

## 0.35.1

### Added

- The reverse engineer (`seo report --section teardown` for any site) now
  has the agent save `share.html` next to the report: the slides embedded
  with copy buttons, the post, and a link that opens it on X. It stays on
  the person's machine, and the agent never posts for them.

### Changed

- `seo next` checks internal links every 28 days instead of weekly. It
  offers approved links that are not live yet first, and keeps their
  source pages free of other new links.

### Fixed

- `cross-spawn` updated to 7.1.2 for GHSA-ghv9-86vm-4v8m.

## 0.35.0

### Added

- `seo report --section teardown` is now a reverse engineer for any site:
  traffic history, kinds of page, brand and non-brand searches, AI Overview
  citations, the sources AI answers cite, link text, linking pages, sites
  to target and plays to copy. It runs a fixed list of capped research
  calls, at most about $0.66 at DataForSEO prices, lists them with that
  cost before it spends, and saves the report, a CSV behind every number,
  four slides and a short post.
- `seo research ranked_keywords --ai-overview` (`ai_overview`, DataForSEO
  only): the searches whose Google AI Overview cites the target, with the
  cited page, the passage Google shows, the target's place among the
  sources and search volume.
- `seo research ranked_keywords --history` (`history`, DataForSEO only):
  the target's estimated traffic and ranking searches for each of the last
  24 months, about $0.14.
- `seo research backlinks --anchors` (`anchors`, DataForSEO only): the link
  text other sites use for the target, with referring domains and when each
  was first seen, with link sellers' anchors marked, about $0.03.
- `seo analytics google report --ai-referrals` and the `seo_data` source
  `google_analytics_ai_referrals`: visits sent by AI assistants such as
  ChatGPT, Perplexity, Claude, Gemini and Copilot, by assistant and landing
  page with key events, as their own channel.

### Changed

- `seo next` adds a weekly internal linking job: up to five links to pages
  at positions 4 to 15. Links go only in body copy, with at most three new
  links per page.
- `ai_answers` takes up to 30 questions in `keywords`, with the cost stated
  first. Runs without keywords still ask the site's top 10.

## 0.34.0

### Changed

- `seo next` lists jobs on a page changed in the last 28 days after the
  other jobs, with the day it changed and the day its 28-day result is due,
  or that its pull request is still open. It recommends leaving that page's
  title, description, content and target search until the result is in,
  without blocking the job. A page changed outside the loop can be recorded
  with `--mark fixed --suggestion <page URL> --fixed-on <day>`.
- The autopilot run prompt asks for the old and new text of every copy
  change side by side, and to leave a recently changed page until its
  result is in.

## 0.33.0

### Added

- The `seo` package exports the shared commands, such as `runNext`,
  `runReport`, `markIssues`, `runSharedTool` and `SHARED_TOOLS`, with
  `nodeCommandDeps` for this machine's sign-in and keys, so a script can
  run the same commands as the CLI and MCP tools.
- `seo research` leaves out link targets the person dismissed or
  superseded for the target's site: `link_gap` and `backlinks`, as pages or
  as referring domains, `ai_answers` with competitors, and `mentions`. A
  page URL leaves out that page and a domain leaves out the whole site. The
  notes say how many were left out.

## 0.32.0

### Added

- `seo research serp` and `keyword_metrics` take `--location` (`location`):
  Google's full place name, such as
  "Leeds,West Yorkshire,England,United Kingdom", or a latitude and
  longitude for `serp`. A place name is checked against Google's list at
  no cost first. An unknown or ambiguous name stops and lists the matches,
  and the country at the end of the name sets the country. City volume
  comes from Google Ads, up to 700 keywords a call, with no keyword
  difficulty.
- `serp` lists the local pack's businesses in order, with their rating,
  reviews, website, phone and cid, at no extra cost, in the summary and in
  full detail.
- `seo research maps_grid` ranks a business on Google Maps for one search
  at each point of a 3x3 or 5x5 grid around a coordinate, with how often it
  is in the top 3 and the businesses that rank most. It runs on
  DataForSEO's queue, about $0.005 for 3x3 and $0.015 for 5x5, and a
  repeat call reads the rest at no cost.
- `seo research business_profile` compares a Google Business Profile with
  up to 3 competitors and lists what it lacks in fix order, about $0.0054 a
  profile.
- A business context can have a "## Local business" heading. `seo next`
  then adds a local search section that uses `maps_grid` and
  `business_profile`.
- `seo lint` flags one-word answer sentences such as "Closely.".
- New hosted accounts get one welcome email an hour after sign-up. It
  names the site to start with, or says how to fix a Google account that
  can't see any Search Console site.
- The issues list works as a task list for each site. Besides `started`
  and `fixed`, an issue can be marked `dismissed` (won't do) or
  `superseded` (done another way), each with the reason as `note`.
  `seo next` never suggests them again for that site, leaves them out of
  competitor gaps, and lists them under "Decided for this site" with each
  reason.
- `seo_report` takes `suggestion` with `mark`, so an agent can track or
  dismiss an idea of its own that has no issue id, such as a new page or a
  link target, by its search or URL (`--suggestion` in the CLI).
- `seo next` and the skill tell the agent that the project's own rules and
  plan documents come first, and that each site's decisions stay with that
  site.

### Changed

- The `seo_research` description says research runs on the account's plan
  usage on the hosted server, or on the person's own key when they saved
  one. Before, agents told people they needed a key.
- `ignored` is now `dismissed`. Lists kept before read their ignored issues
  as dismissed, and `mark: "ignored"` still works. `done` works for
  `fixed`. The issues section's `counts` has `dismissed` and `superseded`
  instead of `ignored`.

### Fixed

- "Add a Bing account" on the account page adds a second Bing account
  instead of replacing the first. Bing blocks the hosted server from
  listing a new account's sites, so each link got the same name and the
  next sign-in replaced it. A new link now gets its own numbered name. To
  add a different account, sign out of Bing Webmaster Tools first, because
  Bing's sign-in has no account picker. The CLI already uses, for each
  site, the Bing account that can read it.

## 0.31.0

### Added

- A site in another Simple Analytics login, such as a client's own
  account, can have its own key on the account page. That site uses it
  instead of the account key, and `seo_sites` lists which sites have one.
- `seo page` (`seo_page`) shows Core Web Vitals from the Chrome UX Report:
  LCP, INP and CLS from real Chrome users on phones, for the page or,
  labelled as such, its whole origin when the page has too few visits.
  Locally it needs `SEO_CRUX_API_KEY`; without a key or data it says so.
- `seo_data` reads the terms people search for on a site's own search
  from Google Analytics (source `google_analytics_site_search`), and the
  new pages step in `seo next` points to them for page ideas.
- The weekly site audit finds redirect chains and loops, pages whose HTML
  takes over 2 seconds to load, JSON-LD that isn't valid JSON, and meta
  descriptions shared by more than one page.

### Changed

- Page outlines are their own research action, `seo research outlines`
  (`action: "outlines"` on `seo_research`), instead of `serp --outlines`.
  On DataForSEO each keyword, up to 5, is one Google search on its queue,
  about $0.0012 a keyword instead of $0.002, which follows Google's
  redirect links to the real pages. Through MCP a call returns in about 20
  seconds with the keywords that are ready and names the ones still
  waiting; calling again with the same keywords reads the rest at no cost.
  In a terminal the command waits. With `--provider ahrefs` the pages are
  read at once.
- `serp` no longer takes `outlines` and no longer waits on Google's
  redirect links, so it answers in seconds again.
- The content brief step in `seo next` and its competitor gaps use the
  outlines action.

### Removed

- `serp --outlines` (`outlines: true` on `seo_research`), released in
  0.29.0. Use `seo research outlines`.

## 0.30.0

### Added

- `seo lint` flags a short line that only counts what comes next, such as
  "A brief covers six things, in this order.", "There are three reasons."
  or "These five matter most." (`count-announcement`, off in the docs
  preset). Instructions such as "Run the three commands in this order:"
  are left alone.

### Changed

- The fixes for `heres-announcement` and `pithy-fragment` now show a
  worked rewrite, such as "Same essay, two titles." becoming "We published
  the same essay under two titles, and the second one got twice the
  clicks."

## 0.29.0

### Added

- `seo research serp --outlines` (`outlines: true` on `seo_research`)
  reads the top 5 organic results for each keyword live and returns each
  page's H1 to H3 headings and word count, with each keyword's word count
  range and median. The word count is an estimate. It costs no extra
  provider credit but takes a minute or two, because Google's redirect
  links are resolved so the pages can be read.
- `seo next` builds a content brief before it writes an approved page:
  the search and its variants with volumes, one page or several from
  SERP overlap, and the intent, questions, AI Overview sources and shared
  sections from the results with outlines. The brief goes in the draft
  pull request's research table.
- Progress and `seo next` list competitor gaps from the tracked-search
  checks: searches a competitor ranks for and the site doesn't, and
  competitors that moved ahead of the site since the previous check with
  the same country, device and depth.

## 0.28.0

### Changed

- `seo index` labels a page that redirects to the home page check, as a
  soft 404, instead of expected. Google treats a removed page sent to the
  home page as a soft 404 unless the home page really replaces it.
- `seo crawl` no longer asks you to fix every 404. A page removed on
  purpose can stay a 404 or 410 once no link or sitemap entry points to
  it. Restore a page removed by mistake, and redirect only to a matching
  replacement, never to the home page. The crawl rules no longer say 404s
  waste crawl budget or leak authority, which Google says they don't.
- The skill says 404s in Search Console are normal and don't hurt
  rankings: act only on the ones labelled fix.

### Added

- `seo index` labels a 404 or 410 fix when robots.txt blocks Google from
  it, because Google has to crawl a removed URL to see the 404 and drop
  it from its index.
- `seo crawl` says when the sitemap still lists a page that returns an
  error (`inSitemap` in the finding's evidence).

## 0.27.1

### Fixed

- `seo_crawl` on the local MCP server (`seo mcp serve`) works again. Since
  0.4.0 every call failed with `Invalid parameters for site-crawl` before
  the crawl started. `seo crawl` on the command line was not affected.

## 0.27.0

### Added

- Page drafts for autopilot. New pages the person approves go under
  `## Pages to build` in the business context. While any wait there,
  `seo next` adds a "Build approved pages" section beside the due step:
  draft the next page in a pull request, written in the site's own
  templates and voice and checked with `seo lint`, then add the pull
  request's URL to its line. A merged page's line is removed and its search
  moves to tracked searches. Its data has `pages_to_build`.
- Hosted: each alert webhook about one site has a `prompt` field with the
  text that starts an autopilot run on it, so a receiver can hand the alert
  to the person's agent. Alerts about the whole account have `prompt: null`.
  The autopilot setup in `seo next` explains pointing the webhook at the
  agent.
- Hosted: the weekly summary lists each site's agent work under `work`:
  jobs marked fixed during the week, and started jobs still waiting for
  review, with their pull requests. The Monday email and `seo report` with
  no site show it.

## 0.26.0

### Added

- `seo crawl` checks hreflang return links. A page whose crawled alternate
  does not name it back is flagged, because Google ignores a pair unless
  both pages name each other. Alternates the crawl did not reach are not
  judged.
- `seo crawl` notes a hreflang set with no `x-default` as a review item.
  Google recommends it but does not require it.
- `seo crawl` checks the home page on www and the bare domain, and flags a
  site where both answer instead of one redirecting to the other. The
  probes are under `siteChecks.hostVariant`. Other subdomains, IP addresses
  and localhost are skipped.
- Autopilot. Once the business context is saved, `seo next` asks once
  whether to put the site on a schedule, and saves the answer under
  `## Autopilot`. `seo next --autopilot` (`autopilot: true`) returns the
  setup: cadence, where the agent runs, approval rules and the run prompt.
  Each run does at most 5 jobs, one pull request per change, and new
  pages, template changes, redirects and deletions always wait for review.
- A `started` mark on the issues list. Mark a job started with its pull
  request as the note, and `seo next` lists it under "Started jobs" instead
  of offering it again. `--fixed-on` (`fixed_on`) marks a job fixed on the
  day its pull request merged, so its 28 and 56 day results count from
  that day.
- `seo research serp` keeps each AI Overview's own text beside its sources.

### Changed

- When the business context has no tracked searches or AI questions,
  `seo next` starts with "Fix the business context first" and explains what
  a buying search and a buying question are. It also warns when a
  competitor line is not a domain, or when more than 5 are listed (only the
  first 5 are judged).

### Fixed

- Two different YouTube videos no longer count as the same page when
  research matches AI Overview sources and SERP overlap.
- Hosted: an `ai_answers` read-back later the same day no longer pays
  again when it reaches another Cloudflare data centre, and
  `link_gap` and `backlinks` with `pages` keep their rows for a day, so
  each next page is free and no longer times out.
- Hosted: weekly site audits at the 5,000 page limit finish their crawl,
  and their index checks run again. The Monday email says when results
  could not be read, instead of showing nothing, and sites audited before
  the summary change get it again.
- Hosted: the weekly email links up to 3 pages each AI answer cites on
  each site, and quoted questions no longer turn into links.

## 0.25.0

### Added

- Brand and not brand by Google's own classification. `seo report` (the
  overview), `seo compare` and the `google-updates` section split clicks
  both ways: by Google's classification and by the brand names in the
  business context. Google's count leads, because what Google counts as
  brand is brand. Google classifies only whole-site properties with enough
  searches, from 21 February 2026; a property it doesn't classify says
  "not classified", never zero brand searches.
- `seo data --brand branded|non_branded` (`brand` in MCP) and a
  `brandedClassification` dimension.
- `seo data --search-type multimodal`: searches made with an image, from
  Google Lens, Circle to Search and image uploads. The report overview
  lists them with the other Google surfaces.
- `seo data --country fra,bel,che` and `--device mobile,tablet` keep rows
  from any of several countries or devices.
- Market groups: lines such as `Europe: FRA, BEL, CHE` under `## Markets`
  in the business context give each group's clicks in the overview,
  `seo compare` and `google-updates`.
- The `google-updates` section adds brand and not brand, devices, market
  groups, the pages that moved on searches not about the brand, and the
  top Google Lens pages. Small rows are marked "too small to judge", and
  results are marked early until a week after the update finishes.
- Progress points save Google's brand split beside the brand-name split.
- Hosted: each site's result for each Google update is kept, so
  `google-updates` lists earlier updates after Search Console drops their
  days. The weekly summary and the Google update email show not-brand
  clicks.

### Changed

- When Google's brand count and the saved brand names differ, the report
  names the brand searches that are safe to add to `## Brand names`: ones
  where Google counts at least 80% of the clicks the name would hide as
  brand. Once none are left, the note is one short line.
- The business context guide starts brand names from the searches Google
  counts as brand.
- Hosted: the daily index roundup is one email per site, with an email
  switch per site under Alerts.

### Fixed

- The site check accepts llms.txt files at any path, as the revised
  llms.txt proposal allows, and resolves each file's links from its own
  folder.

## 0.24.1

### Fixed

- Google results from DataForSEO are checked for poisoning. Since late
  September 2026, Google has often shown automated searches a normal-looking
  page full of unrelated sites. `seo research serp`, `serp_overlap`, tracked
  searches, `index_check` and the weekly site audit now compare each page
  with Google's Web tab and use its results when the two differ. `serp`
  names the keywords it replaced. Each search costs one more results page
  ($0.004 instead of $0.002 for 10 live results).
- Tracked searches follow Google's redirect links to the real pages, so a
  tracked site is never counted as missing when it ranks. Each check takes
  about a minute longer.
- Tracked search checks saved since 26 September 2026 without the check
  are marked "may be poisoned", and progress compares from the first
  checked run instead.

## 0.24.0

### Added

- `seo research ai_answers` asks the Gemini app too, beside ChatGPT search,
  Google AI Mode and AI Overviews. A run of 10 questions now costs about
  $0.10 of DataForSEO credit.
- `ai_answers` gives the share of voice: when the target is one of your
  sites, the competitors in its business context are checked on the same
  answers at no extra cost, and each row lists the ones it cites or names.
- `seo research ai_answers --samples` (`samples` in MCP, 1 to 5) asks each
  question that many times and reports how often the answers cite or name
  the site, with the questions where the samples disagreed. Each sample
  costs a full run.
- `seo research ai_answers` without questions says that its picked
  questions can change between calls, and points to `## AI questions` in
  the business context to check the same ones every time.
- The weekly site audit asks the `## AI questions` from the business
  context, checks llms.txt (missing, broken links, conversion pages it
  doesn't list) and Markdown copies of pages, and the Monday email shows
  the share of voice and visits from AI assistants in Google Analytics.

### Fixed

- Asking `ai_answers` the same questions again on the same day reads the
  first run back at no cost instead of paying again. `--refresh`
  (`refresh` in MCP) asks again and pays. Answers that aren't ready yet are
  listed first, with the tasks to read them free.
- `seo research serp` with several keywords and `index_check` run their
  live searches five at once, so they no longer time out in MCP clients.

## 0.23.0

### Added

- `seo data --sort` (`sort` in MCP) orders Search Console rows by
  `impressions`, `ctr`, `ctr_low`, `position` (best first), `clicks_gain`,
  `clicks_loss`, `impressions_gain` or `impressions_loss` instead of clicks.
  The next page keeps the order. Search Console hands rows over with the
  most clicks first, so when a site has more rows than `seo data` reads, it
  says the order covers only the rows read.
- `seo data --min-impressions` (`min_impressions`) leaves out rows seen too
  rarely to judge, such as `--sort ctr_low --min-impressions 100` for
  queries with many impressions and few clicks.
- Search Console rows from `seo data` show impressions in the previous
  period and the change, beside the clicks.
- `seo report` lists the pages and queries with the biggest impression
  gains, beside the impression losses.
- `seo feedback` (`seo_feedback` in MCP) lets your agent send a bug or idea
  about SEO Skill, with its proposed fix, once you agree. Keys and tokens
  are removed before it is sent.

## 0.22.5

### Added

- `seo research backlinks --pages` and `seo research link_gap --pages`
  (`pages true` in MCP) list the pages that link to a site or its
  competitors instead of the domains. Each page comes with its title, the
  words around the link, how many competitors it links to and a guess at
  what kind of page it is, such as a listicle, review, directory or GitHub
  list. There is one row per site, sites that publish lists in bulk come
  after one-off pages, and spam is left out and counted. `link_gap` with no
  competitors uses the ones in the business context. DataForSEO only, about
  $0.03 to $0.06 a run.
- `seo research ai_answers` with up to 3 competitors lists the pages that
  ChatGPT and Google AI Overviews cite when they answer buyer questions
  about those competitors, from DataForSEO's database of AI answers. These
  are the pages to get your site onto. About $0.35 a site.
- `seo next` adds an "Earn links" step beside new pages. It runs these
  lookups and walks your agent through outreach: read each page, quote the
  paragraph where your link fits, and send nothing until you approve each
  email.

## 0.22.4

### Added

- `seo next` and `seo report` save one progress point a week for a site with
  a business context: Search Console clicks split into brand and non-brand,
  conversion pages with their Google index status, and the searches you
  track. The first point is the baseline, and `seo report --section
  progress` compares the latest week with it.
- `seo report --section teardown` (`section "teardown"` in MCP) gives your
  agent what it needs to write a full teardown of a site, like the How I'd
  grow posts on seoskill.dev. It has what to write and in what order, the rules
  that keep each finding backed by numbers, the research calls to make,
  and the data SEO Skill already has. For a site in your Search Console
  that is clicks by folder and by page with Google Analytics key events,
  brand and non-brand clicks, the conversion pages in the business
  context, and page-two searches with each page's live title and main
  heading. Any other domain gets the brief alone. The default report is
  unchanged.

### Changed

- A CLI linked to your seoskill.dev account with `seo login` keeps each
  site's issues list and business context with the account, so it and the
  hosted MCP work from the same ones. The first time it runs for a site, it
  moves the list and context it kept on your machine to the account. Without
  an account, the CLI still keeps them on your machine.
- New docs page for `seo next`, and the docs now cover the `issues` section,
  `seo submit` in the tool lists, the weekly AI answer check and what each
  surface keeps.
- `seo research competitors` on one of your sites lists the competitors in
  its business context first, marked `in_context`, and says the other rows
  may share only a word with the site. `link_gap` with no competitors
  compares the first five from the context.

### Fixed

- `seo crawl` on a bare domain that redirects to www, or the other way,
  crawls the whole site instead of stopping after the home page.

## 0.22.3

### Changed

- The weekly summary on the hosted MCP is one email per audited site, each
  with its own switch under Alerts. The unsubscribe link in a weekly email
  turns off that site's email only.

### Fixed

- Your agent no longer proposes a brand name that is also what people search
  for the service itself, which would have left nearly every search out of
  the reports. It lists the searches each name would catch, keeps the domain
  in that case, and shows you the clicks each name would hide.

## 0.22.2

### Added

- The business context has a Brand names heading. Your agent proposes the
  names people type to find the business, with the searches that show it,
  and you confirm them when you reply to the draft. Every report section
  then counts searches with those names as brand searches and leaves them
  out. Without brand names, the reports guess from the domain as before.

### Changed

- The hosted MCP keeps the issues list for every site, not only audited
  ones, so your agent no longer saves it in your project. A list your agent
  saved before is taken in once, with its marks and notes.
- When several improve jobs are on pages that share one template, your agent
  asks you, changes the template once and marks those jobs fixed together.

### Fixed

- A Bing connection on the hosted MCP stays signed in instead of dropping
  after two hours, and each Bing account on the account page has a
  Reconnect button.

## 0.22.1

### Fixed

- `seo next` has your agent send you the business context draft, with up to
  three questions on what its research left unsure, and wait for your reply
  before saving it.
- Conversion pages are named one page at a time. A docs page counts when it
  is the sign-up or install step itself, and `/` on its own is the home page.
- Your agent marks a job ignored on its own only when it is not a real
  opportunity, such as a junk search, a URL that redirects or a page kept out
  of Google on purpose. When the search fits the product, it asks you first.
- An unblock job whose live page is already fine is marked fixed with a
  note, so the loop moves on and the next check shows whether Google agrees.

### Changed

- Each release also publishes `server.json` to the MCP Registry.
- Dependency updates, including wrangler, biome, tsdown and tailwind.

## 0.22.0

### Added

- `seo next` (`seo_next` in MCP) is where to start when you ask your agent
  to work on a site's SEO. It returns the one step that is due, with its
  instructions and its first jobs, and the call that marks each job done.
  The steps: write the business context, unblock pages (crawl and Google
  index problems), improve the pages that rank (quick wins, low
  click-through rates, striking distance), then find new pages for buying
  searches. It runs the issues checks when the list is more than a day old.
- The business context: what the site sells, who buys it, what counts as a
  conversion, its conversion pages, competitors, markets and voice. With no
  context, or one older than 90 days, `seo next` gives your agent a short
  research guide and the headings to fill in, and your agent shows it to
  you before saving it with `seo next --context-file <file>` (`context` in
  MCP). The CLI and local MCP keep it in `context.json` in the config
  folder. The hosted MCP keeps it for every site, not only audited ones,
  and deletes it with your account.
- Jobs on pages with Google Analytics key events from Organic Search in the
  last 28 days come first, then the conversion pages in the business
  context. Each job shows its key events, or a blank when Google Analytics
  cannot say.
- The skill now starts work on a site with `seo next`.

### Changed

- When no Google Analytics property is set up for a site, `seo report` and
  `seo next` say so in plain words, with how many properties were checked.

## 0.21.1

### Fixed

- `seo data` keeps its filters and dates in the "More" hint for the next
  page of rows. Following it after `--query-regex`, `--page-regex`,
  `--query`, `--page` or `--exclude-query-regex` used to list unfiltered
  rows. The CLI now quotes values in single quotes, so a regex's `$` and
  backslashes reach the command as typed.

## 0.21.0

### Added

- `seo report --section image-search` lists the pages that show in
  Google Images, most image impressions first, and checks the top 20
  live: images with no alt text or empty alt text, file names such as
  IMG_0023, background images set in CSS, and a missing og:image. The
  overview points to it when image search has at least a tenth of web
  search's impressions.

- `seo data` reads image search, video search, the News tab, Discover
  and Google News with `--search-type` (`search_type` in MCP). Discover
  and Google News default to pages and have no queries or positions, so
  a query cut of them is an error, not an empty list. Each surface's rows
  say what the numbers mean and to ask the person whether that traffic
  matters before suggesting work.
- The `seo report` overview lists clicks and impressions from those
  surfaces for the same dates. When one has at least a tenth of web
  search's impressions, it gives the agent a question for the person with
  their numbers, and the call that lists its pages.
- `seo lint` asks about claims that cover every case, such as "and
  almost nothing else", "the only way" or "never works", as an `absolute`
  review item: is the source as broad as the sentence?

### Fixed

- `seo lint` no longer reads an acronym as a named alternative, so "for
  the job, not for an image API" gets a contrast warning instead of only a
  review item. "not from Google" is still left for a reader to judge.

## 0.20.1

### Fixed

- The AI queries section of `seo report` no longer counts "it" meaning
  IT as a follow-up, such as "it support salary" or "career in it".
  "it" after a verb ("does it support") still counts.

### Changed

- The hosted MCP no longer sends pages to IndexNow, which limits requests
  from Cloudflare's network. `seo_submit` with `indexnow` there checks the
  key file, then points to `seo submit` in the CLI or Index My Site's Bing
  option. The CLI and local MCP send as before.

## 0.20.0

### Added

- `seo submit` asks search engines to crawl pages. With no option it sends
  them to IndexNow, free, which reaches Bing, Yandex, Seznam, Naver and Yep
  but not Google. `seo submit key <site>` makes the site's IndexNow key,
  says which file to serve and checks that it is live; nothing is sent
  until it is. `--file` reads one URL per line.
- `seo submit <url...> --indexmysite` sends pages to Google through the
  person's own Index My Site account, which checks each page and gives a
  credit back for each one Google has not indexed by its final check. It
  shows the cost and balance first and asks before it spends; `--yes`
  skips the question. `--bing` and `--fast` add 1 credit a page each, not
  returned. `seo submit status` and `seo submit approve` follow a job.
- `seo providers indexmysite connect` connects Index My Site with a browser
  sign-in (OAuth). No API key is pasted. A machine linked with `seo login`
  uses the connection made on the seoskill.dev account page instead.
- `seo_submit` in both MCP servers, with actions `indexnow_key`,
  `indexnow`, `indexmysite` (cost only until `confirm` is true),
  `indexmysite_status`, `indexmysite_approve` and `indexmysite_connect`.
  It is the only tool not marked read-only.
- `seo index` and `seo page` mention `seo submit` for live pages Google has
  not indexed, and `index_check` mentions it when a page is not found.

## 0.19.0

### Added

- `seo research mentions --target <domain>` finds pages on other sites
  that name the domain, one page per site, from DataForSEO's content index,
  and checks DataForSEO's backlink index for which of those sites already
  link to it. `--brand` adds up to 3 brand names to search for. Pages that
  name the domain come first, then sites with no link found. A link
  DataForSEO hasn't crawled shows as `not_found`, so check the page before
  asking. About $0.03 a term plus one backlinks call, under $0.10 a run.
  The same works through `seo_research` in both MCP servers.

### Fixed

- `seo research serp_overlap` compared no pages on DataForSEO, because
  DataForSEO now returns organic results as Google redirect links. Those
  results are now matched on Google's breadcrumb, the site and path shown
  under the title. Shortened and site-only breadcrumbs aren't compared. The
  notes say how many pages were matched by breadcrumb, and that one live
  snapshot per keyword is weak evidence because live results change between
  pulls.

## 0.18.1

### Fixed

- Publishing no longer warns that npm removed the `seo` command from the
  package manifest. The `bin` path in `package.json` is now `dist/cli.js`
  without the leading `./`. The command already worked in every release.

## 0.18.0

### Added

- The `ai-queries` section of `seo report` finds AI Mode follow-ups: a
  query with a pronoun and nothing named, such as "how much is it" or "do
  they ship to canada". It leaves out queries that name the site, using
  brand terms found in the site's own Search Console data, and the "it" of
  time, weather and identity questions such as "what day is it". Follow-ups
  that reach one page on one day are joined into trails, with a line naming
  the pages with the most. A heuristic: Search Console has no sessions and
  hides rare queries, so the counts are floors.
- `seo research keyword_metrics --target <site>` with no keywords finds
  zero-volume keywords: the site's top queries by Search Console
  impressions that the provider rates at zero or has no data on, with
  their impressions, clicks, position and top page. One call of up to 700
  queries on DataForSEO (about $0.10 at most) or 100 on Ahrefs. The same
  works through `seo_research` in both MCP servers.
- The `bing` section of `seo report` counts the distinct queries Search
  Console and Bing each list for the same dates and how many they share,
  the share of Google's impressions in queries it hides, and the pages one
  engine shows that the other does not. The ratio of the two query counts
  is labelled a heuristic.
- `seo research ai_answers` lists the web searches ChatGPT ran for each
  answer, and the notes rank the most common across the answers. Pass
  your own questions in `--keywords` to see the searches for any question.
  "none returned" means ChatGPT answered without searching; Google AI Mode
  and AI Overviews don't report their searches, so their rows say "not
  available".
- Brand terms also count short misspellings of the domain name that the
  site answers like its own name.

## 0.17.9

### Added

- Simple Analytics is a built-in analytics source in the hosted MCP and the
  CLI. Save an API key on the account page, or run
  `seo analytics simple-analytics connect` to keep it on this machine.
  `seo data --source simple_analytics` (`seo_data` in MCP) lists visitors
  by landing page with referrers, UTM sources and visits from AI tools,
  counting a visitor with both an AI referrer and an AI UTM source once.
- `seo compare` shows Clicky visits and Simple Analytics visitors before and
  after the date beside Search Console and Google Analytics, each in its own
  metric, with visits from AI assistants.
- The weekly site audit asks ChatGPT search, Google AI Mode and AI Overviews
  the same 10 questions from the site's Search Console each week, on SEO
  Skill's DataForSEO account. The weekly summary shows which answers started
  or stopped citing the site and which sites they cite instead.

## 0.17.8

### Added

- `seo report` labels each query in `quick-wins`, `low-ctr`,
  `striking-distance`, `second-page` and `ai-queries` with its shape when
  one fits: `question`, `comparison` or an AI query kind such as
  `follow_up`, `chat` or `long`. Each section except `ai-queries` adds a
  line counting them. `seo page` labels a page's queries the same way, and
  `ai_answers` rows carry the shape of their question.

### Removed

- `seo data --query-preset` and `query_preset` on `seo_data`. The report
  now finds questions, comparisons and AI-style queries on its own, using
  the same definitions as `ai-queries`, `ai_answers` and content
  optimization. `--query-regex`, `--exclude-query-regex` and
  `--page-regex` stay for custom cuts.

## 0.17.7

### Added

- `seo data --query-preset` (and `query_preset` on the `seo_data` MCP
  tool) keeps only `questions`, `long_tail` queries of 8 words or more, or
  `comparisons`, the queries AI search and AI Mode leave in Search Console.
- `seo data --query-regex`, `--exclude-query-regex` and `--page-regex`
  (`query_regex`, `exclude_query_regex` and `page_regex` in MCP) filter
  rows with Search Console's regular expressions. Lookarounds,
  backreferences and expressions over 4,096 characters are rejected with
  an error instead of returning an empty result.

## 0.17.6

### Fixed

- `seo report` striking distance no longer lists one result's sitelinks
  as separate pages. Three or more pages for the same query with the same
  impressions and average position are left out and counted in the
  report's limits.
- Queries with a numbered prefix, such as "12264: keyword serp tracker",
  are flagged `likely-automated` and rank after real searches in striking
  distance, quick wins and low CTR.

## 0.17.5

### Added

- `seo lint` flags a reframe that repeats its subject, such as "The
  question isn't whether to optimize. The question is when to stop."
  (`negative-parallelism`).
- `seo lint` warns about a list written as prose: sentences that open "The
  first X", "The second X" and "The third X" in order (`anaphora`).

## 0.17.4

### Added

- `seo lint` warns when mid-sentence colons pile up, at three or more per
  1,000 words (`colon-density`). One colon is never flagged.
- `seo lint` finds more staged-prose tells, adapted from
  [declauding](https://github.com/oaustegard/claude-skills/releases/tag/declauding-v0.13.0):
  a bare denial after a sentence ("The sixth is not.", "; the data
  didn't."), a reading set up only to be called wrong, "That's why X
  mattered." closers, "the only X I trust", ", suggesting ..." tails, two
  stacked "from X to Y" ranges (`false-range`), and headings such as
  `What "X" means` or "X is dead".
- Warnings for a bold list label that the item repeats
  ("**Performance:** Performance has been improved") and for phrases such
  as "the part that really matters".

### Changed

- Help and tool text call the weekly site audit by its name instead of a
  beta.

## 0.17.3

### Added

- `seo research serp --provider <id>` reads live search results from an
  installed provider package that supplies them, in the CLI and the local
  MCP server. Rows match DataForSEO's, with the organic `position`,
  `rank_absolute` and `type`, and the result shows the package's own
  warnings, partial results and the cost it reports. A package reads up to
  its own depth limit, and the result says when that is less than asked.
  Build one from the
  [provider template](https://github.com/iannuttall/seo-provider-template).

### Changed

- `ai_answers` stops with an error for any provider other than DataForSEO,
  instead of only for Ahrefs.

## 0.17.2

### Added

- `seo research index_check --target <url>` checks whether Google returns a
  page. It runs a `site:` search and exact-phrase searches from the page on
  desktop and mobile through DataForSEO, spots when Google falls back to
  unrelated results, and answers indexed, not found or unknown with the
  searches as evidence.
- `seo research serp --device mobile` reads mobile results (DataForSEO).
- `serp` lists the sites an AI Overview cites, in the notes and as
  `aiOverviews` in the JSON.

### Changed

- `serp` and `ranked_keywords` rows have `position` as the organic
  position, with DataForSEO's `rank_absolute` and the result `type` beside
  it. `rank_absolute` counts AI Overviews, People Also Ask and other blocks,
  so a third organic link could read as position 7. When an AI Overview
  takes the first slot, organic results no longer seem to start at 2.
- DataForSEO searches that fail on Google's side (40101, 50000) are retried
  up to three times before the keyword is listed as failed.
- A crawl capped by `--max-pages` now samples sitemap URLs from every
  section in turn, shortest paths first, instead of the first URLs in
  sitemap order. The caveat says how the sample was chosen.
- `large_html` says where the main content starts against Googlebot's
  2 MB cut, how many bytes and visible words sit past it, and is high when
  the content is past or near the cut. Pages over the crawler's own 5 MB
  read limit get a partial `large_html` finding instead of a connection
  error.

### Fixed

- Crawls no longer run out of memory on sites with large pages. Each kept
  page summary held on to the whole HTML body, so memory grew by about
  2.6 MB a page; a 600-page posthog.com crawl stopped at 200 pages and now
  finishes.

## 0.17.1

### Added

- `seo lint` finds more AI writing tells: slogan fragments and kickers
  ("Every month. No exceptions.", "$299 per month. That's it."), two or
  more "No ..." sentences in a row, sales questions as headings ("Ready to
  ...?"), answers to doubts nobody raised ("It isn't perfect."), "Here's
  to ..." closers, formula triads, stacked ", allowing ..." riders, heavy
  bold and decorative emoji.
- `seo lint rules` lists every rule with its category, level and what it
  looks for; `--only ai` lists the AI-pattern rules. `seo_lint` takes
  `rules: true`.

### Changed

- One AI word on its own, such as a single "delve", is a warning; two or
  more in a piece are errors.
- `seo lint` fixes say to use a fact already in the text or cut the
  phrase, so a rewrite does not add claims.
- Triads flag only formula lists: parallel clauses, items that open with
  the same word or strings of adjectives. Plain lists of three pass.
- `seo page` reuses a URL Inspection result saved in the last 7 days;
  `--refresh` asks Google again.
- The hosted site audit reports an empty title or description
  (`title_empty`, `description_empty`) apart from a missing one. On the
  first run after this release, open `title_missing` or
  `description_missing` findings on pages whose tag is empty close and
  come back once under the new ids.

### Fixed

- `seo lint` false positives: the mic-drop review skips "#1" and lone
  numbers, single-quoted examples are skipped, factual corrections and
  concessions go to review instead of errors, title separators such as
  "Pricing - Example" are not dashes, and empty title and description
  tags are errors in every preset.
- Every Google API request has a timeout (60 seconds for URL Inspection,
  30 for the rest), so a stuck call cannot hang a run.
- The crawler reports an empty title or description apart from a missing
  one (`empty_title`, `empty_meta_description`). A saved monitoring
  snapshot may show one title change for a page whose title is empty.
- The hosted site audit reads googlebot meta tags and counts an
  X-Robots-Tag noindex only when it applies to Google. A robots meta of
  `none` now stops link-following there.
- The crawler follows redirects with the shared tracer: loop detection, a
  10-hop cap, a timeout on every hop and no retries of a loop.
- A robots.txt that answers with a web page reads as `unreadable`, with
  every AI bot's access unknown, and the crawl goes ahead as Google would.

## 0.17.0

### Added

- `seo research` reads a whole site, a subfolder (a target ending in `/`,
  such as `example.com/blog/`) or one page, with `--scope` to override.
  New actions: `top_pages` (pages with the most estimated search traffic)
  and `pages_by_backlinks` (pages with the most referring domains), on
  DataForSEO's Labs and Backlinks endpoints and on Ahrefs.
- `serp` with DataForSEO gives each result `domain_rank`, DataForSEO's own
  0 to 100 authority score, labelled as not Domain Rating.
- `ranked_keywords` gives the provider's traffic total for the whole
  target and names its traffic model, and says that providers can differ
  tenfold. A list cut at the rows read says how many the provider has.
- `seo lint --url <url>` checks a live page's main content, the same text
  `seo page --detail full` reads. `--only ai,copy,seo` checks one category
  of rules; every finding has a category and the summary counts them.
- `seo crawl --mode sites` reads robots.txt, the home page and llms.txt for
  up to 1,000 sites a run and streams one JSON line per site.
- `seo data` labels spam-looking queries with `spam_hint`, a heuristic.
  The rows and totals stay unchanged.
- `seo page` prints what it is waiting on, and for a page Google does not
  know, says how to get it found.
- `seo status` runs the same setup check as `seo doctor`.
- `seo research keyword_ideas` lists searches that contain each seed
  keyword, and `serp_overlap` counts the top 10 pages and sites each pair
  of keywords shares, saying how many results it could compare.
- `serp` takes `--depth` (default 20; the site's SERP checker reads 30).
- Research results are kept for a day, so the next page and `--detail
  full` cost nothing more; `--refresh` asks again. Full detail returns
  every row read, and the JSON gives `next` and `rowsLeftOut`.
- `ai_answers` takes `--also` for a brand's other domains and `--brand`
  for the names that count as a mention, and names what it matched.
- `seo redirect-trace --map redirects.csv` checks up to 1,000 old and new
  URL pairs and gives each a verdict.
- `seo lint --meta-kind title|description` says what plain meta lines are,
  and length findings give an estimated pixel width.

### Changed

- `provider` is optional in `seo research` and both MCP servers. Without
  it the saved key is used, DataForSEO when both are saved.

### Fixed

- `seo lint` counts files and pages it could not check, or checked only in
  part, in the totals and the summary, and exits 1, so a skipped file never
  reads as clean. HTML over the size limit is checked without its scripts
  and styles first.
- `seo doctor` passes a machine linked to a seoskill.dev account (`seo
  login` or `SEO_TOKEN`) and names its Google accounts, instead of failing
  the local Google checks.
- `seo page` says why Google index status is missing (quota, no access,
  sign-in, or no answer within 60 seconds) with the next step, instead of
  "not available".
- DataForSEO research on one page uses the page's full URL. Before, a page
  could come back with the whole site's keywords or no links at all.
- When robots.txt redirects to another host, the crawl reads its rules for
  AI bots. Before, every bot was reported as allowed.
- `keyword_metrics` lists a keyword with no volume as no data, and names
  each provider's volume model.
- Page facts read robots tags for one crawler, such as `googlebot`, and
  keep an empty title, description or H1 apart from a missing one.
- `seo page`, reports and `seo redirect-trace` share one redirect tracer
  with loop detection, a 10-hop cap and a timeout on every hop.
- `ai_answers` no longer counts placeholder domains such as yourdomain.com,
  or images in ChatGPT answers, as cited sites.
- The meta preset checks titles and descriptions sent as MCP text.

## 0.16.1

### Fixed

- `seo crawl` slows down when a site rate limits it, instead of stopping.
  After a 429, or a 503 with Retry-After, it waits as the site asks (up to
  30 seconds), drops to one request at a time with a gap between requests,
  and tries the page again. If pages are still unread, the first line says
  how many were read and gives a slower command to rerun. The same applies
  to `--health`, which also says when it checked only the first 500
  sitemap URLs and how to check more.
- The soft 404 check reports `complete: false` when a probe was skipped,
  blocked or rate limited, and retries it once after a cool-down.
- Cloudflare's `/cdn-cgi/` email protection links are no longer crawled or
  reported as broken internal links.
- Paging through `ai_answers` no longer asks every question again. Each
  result lists every answer's task, and the next-page command passes them,
  so later pages are read back at no cost.
- `link_gap` with DataForSEO gives the top 200 rows a Domain Rating and
  sorts them by it. URL shorteners, link lists and coupon or site-stats
  directories are left out, and the notes name each one.
- Domain Rating is filled for the page of rows being shown, not only the
  first 25 rows.

## 0.16.0

### Added

- `seo research link_gap --target <domain> --competitors <a>,<b>` lists
  the sites that link to two or more competitors and not to the target,
  highest authority first. It reads each site's top 1,000 referring
  domains. When a site has more, the list stops at the lowest authority it
  read and says so. `seo_research` takes `competitors` for the same action.
- `seo crawl` finds the Chrome that agent-browser and Playwright install,
  so `--rendering on` works without setting `SEO_BROWSER_EXECUTABLE_PATH`.

### Fixed

- The soft 404 check also requests a made-up top-level path and a nested
  one. It passes only when every made-up path returns a 404 or 410, so a
  site that answers unknown profile or page addresses with a 200 is no
  longer reported as fine.
- `--rendering on` stops with an error when no browser can start, instead
  of quietly crawling the raw HTML. A fallback under `--rendering auto` is
  now a crawl-level caveat.
- A crawl that can only reach its start page, because the page has no
  links in its HTML and the site has no sitemap, now leads the report with
  a high-severity fix that says to rerun with `--rendering on`.
- Pages whose canonical points to another crawled page in the group no
  longer count as duplicate titles, descriptions or content. The crawl
  reads at most 5 query-string versions of one path and reports how many
  it skipped.
- `research serp` asks DataForSEO again when it gets an empty results
  page, and says when a keyword stays empty instead of printing "No rows".
  Results that DataForSEO returns as Google redirect links keep their
  domain and a shortened `url_hint`, and the notes count them.
- `research keyword_metrics` lists the keywords the provider has no data
  for.
- `ai_answers` no longer counts DataForSEO, image hosts or example domains
  as cited sites.

## 0.15.2

### Fixed

- `seo_research` `ai_answers` on the hosted server no longer times out and
  charges for answers it never returns. Questions now go through
  DataForSEO's queue, which also costs less: about $0.07 for 10 questions
  instead of $0.12. Answers not ready after about 40 seconds come back as
  tasks that are already paid for. Pass them back in `tasks` (`--tasks` in
  the CLI) with the same target to read them at no cost. The CLI waits up
  to four minutes before handing tasks back.

### Added

- Each `ai_answers` row lists the other sites the answer cites, and the
  notes rank the sites cited most across all answers.

## 0.15.1

### Changed

- `seo research ai_answers` takes up to 10 questions in `--keywords` and
  asks those instead of the site's Search Console questions. With your own
  questions the target can be any domain, such as a competitor's, and no
  Search Console property is needed. `seo_research` does the same with
  `keywords`.

## 0.15.0

### Added

- `seo lint <paths>` checks copy for patterns common in AI-written text,
  weak copy, and title and description length. It reads Markdown, MDX,
  HTML, Astro and text files, up to 100 at a time, with presets for blog
  posts, landing pages, docs and meta lines. `--fail-on warning` fails a
  build on warnings too, and `--ignore` and `--ignore-phrase` skip rules or
  allow a phrase. `seo_lint` does the same in both MCP servers and takes
  the text itself.
- `seo crawl` flags sitemap URLs on another host, such as a staging or
  localhost address, a robots.txt that returns an HTML page, and an
  llms.txt that returns an HTML page. An HTML robots.txt counts as absent,
  so its rules are not read.

### Fixed

- `seo research serp` takes a result's domain from its breadcrumb when
  Google's redirect link can't be resolved.

## 0.14.0

### Added

- `seo site` builds a data-driven site on Astro and Cloudflare with your
  agent. `seo site new <folder>` copies a starter that already has titles,
  canonicals, JSON-LD, sharing images drawn from each H1, Markdown copies,
  `llms.txt` and sitemaps of up to 5,000 URLs. `seo site guide <step>`
  prints one step at a time: setup, market, data, plan, build, golden-page,
  writing, scale, launch and grow. `seo site check` runs the crawler's page
  checks on the built site, plus copy, design and data rules, and fails the
  build when a rule breaks.
- `seo report --site <site> --section issues` keeps a list of the issues
  found for a site between sessions: striking distance, low CTR and quick
  wins from Search Console, and the weekly crawl's findings and pages that
  dropped out of Google's index for a site in the weekly site audit. Each
  issue has an id, what the latest check saw (found, not found, or not
  checked when a check failed, was partial or capped) and a mark.
  `--mark fixed`, `ignored` or `open` with `--issues <ids>` and an optional
  `--note` records what the person decided. `seo_report` takes the same
  `section`, `mark`, `issues` and `note`. The CLI and local MCP keep the
  list in `issues.json` in the config folder; the hosted server keeps it
  only for sites in the weekly site audit, and deletes it with the site.
  For any other hosted site it says so and returns the list as JSON in
  the `issues.json` shape for the agent to save, and takes it back as
  `saved` so marks carry over.

## 0.13.3

### Fixed

- `seo data gsc-query` without `--start-date` and `--end-date` now covers
  the last 28 days of final data, as `seo report` does, instead of being
  refused by Google. A start date alone runs to the latest final day.
- A request Google refuses with a 400, such as a bad date or dimension, is
  reported as an input error with Google's reason, not as a provider outage
  to try again.

### Changed

- `seo report` with no site gives every audited site its week as facts,
  even in a quiet week: Google index checks, the weekly crawl and search
  clicks, with the sites that changed first. It no longer suggests next
  steps.
- The local MCP server's `seo_sites` says that adding a site to the weekly
  site audit happens on the hosted server at seoskill.dev/mcp.

## 0.13.2

### Fixed

- `seo research` calls to DataForSEO and Ahrefs no longer wait forever. A
  read gives up after 30 seconds and a DataForSEO task after 60. A read is
  tried again once after a timeout, a network failure or a busy provider. A
  DataForSEO task is tried again only when DataForSEO turned it away, so it
  is never charged twice.
- `seo research serp` keeps the results for keywords that answered when
  another keyword fails, and names the keywords to ask for again.
- A provider that is rate limiting is reported as rate limited.

## 0.13.1

### Fixed

- A local MCP client that starts `seo mcp` or `seo mcp --stdio` without
  `serve` now gets the server instead of an error on every launch.
- On Windows, skill install, `seo start`'s skill step, self-update and
  Codex MCP setup now run `npx`, `npm` and `codex`.
- A Search Console property is found for more ways of naming a site:
  http-only and subfolder URL-prefix properties, `www` domain properties,
  and stray spaces. When none matches, the error lists the properties the
  sign-in can read.
- A traffic drop check without enough daily data now says so and what to
  send, instead of reporting an internal error.
- `seo compare` rejects a date that is not on the calendar instead of
  failing, and names the latest date it can use when the date is too recent.
- A rejected DataForSEO or Ahrefs key is reported as a key problem, not as a
  bug to report.
- `seo reports` with no subcommand lists the reports, `seo reports --site x`
  runs `seo report`, and `seo reports <id>` runs that report. Section names
  such as `content-decay` and the spelling `cannibalization` work as report
  ids, and an unknown id lists the valid ones.
- `seo crawl example.com` and `seo crawl --site example.com` crawl
  `https://example.com/`. Crawl option mistakes are reported as input errors.
- A command group run on its own, such as `seo providers`, shows its help.
- `seo start` without a terminal says to run `seo login` instead of itself.
- A start date alone runs to the latest final day of Search Console data.

### Changed

- `seo login` names the agent that runs it from `AI_AGENT` or `AGENT`, or
  from more agents' own settings, when usage counts are on.

### Security

- Installs body-parser 2.4.0, qs 6.16.1, fast-uri 3.1.9 and
  @hono/node-server 2.1.5 or later, for the advisories published since
  0.13.0.

## 0.13.0

### Added

- `seo report` and `seo_report` with no site give last week across every
  site in the weekly site audit beta: a verdict, what needs a look with one
  next step each, what was quiet, and a prompt to ask next. It is the same
  summary as the Monday email, and it ends with the site to ask about next.
  On a machine, run `seo login` first. Without the beta, a missing site is
  still an error that says to name one.

### Changed

- Dependencies are updated to their latest minor and patch releases.

### Security

- The MCP SDK must be 1.32.1 or later, the release with the MCP TypeScript
  SDK fixes of 20 October 2026.

## 0.12.1

### Fixed

- URL Inspection no longer fails with "database is locked" when another
  `seo` run holds the local cache. The inspection goes ahead uncounted and
  Google's own daily limit applies, as it already did for the rest of the
  cache.

### Security

- `seo` now needs Node 22.23.4, 24.22.1, 26.12.1 or a later release of the
  same line, the versions with the Node.js security fixes of 21 October
  2026, and installs undici 8.12.2 or later for its fixes of 15 October 2026.

## 0.12.0

### Added

- `seo index` explains Google's page indexing reasons. Search Console's
  Page indexing report has no API, so it inspects known URLs in a fixed
  order (pages that lost clicks, Search Console pages by clicks then
  impressions, sitemap URLs, then the rest), 100 a run by default, and says
  how many it inspected out of how many it knows and what stopped it. In
  the CLI and the local MCP, `--max-urls` (`max_urls`) inspects more, up to
  the URL Inspection quota left today. There, each URL Inspection result is
  saved in the local cache for 7 days and reused: paging rows, `--detail
  full` or a larger `--max-urls` inspects only URLs that are missing or
  older, and the result says how many came from saved results and how old
  the oldest is. `--refresh` asks Google again. `seo cache clear --provider
  gsc` removes them.
  Rows are grouped by Google's exact reason and sorted by reason then URL,
  so a weekly result can be compared with the last one. Each URL shows its
  live status and redirects (permanent or temporary, followed to the final
  URL), the declared and Google canonicals, referring URLs, whether the
  sitemap lists it and the last crawl, with a label (fix, check, expected
  or indexed) and the evidence for it. It takes `--detail` and `--offset`
  like the other commands, and runs the same in the CLI, the local MCP and
  the hosted MCP.
- `seo page` follows redirects to the final URL, shows Google's reason with
  its label, and adds the fetch state, robots.txt state, crawler, referring
  URLs and sitemaps from URL Inspection.

## 0.11.0

### Added

- When a newer `seo` is out, results end with one line saying so and how
  to update: `npm i -g seo` for a global install, or `npx -y seo@latest`
  when it runs through npx (in an MCP config, use `seo@latest` and restart
  the client). It shows in terminal output (on stderr), as `updateNotice`
  in JSON and in every local MCP tool result. The version check runs in the
  background at most once a day and never slows a run.
  `NO_UPDATE_NOTIFIER=1` or `--no-update-notifier` turns it off, and it
  stays off in CI.

### Fixed

- A busy or unusable local cache no longer fails a report. When another
  run holds the cache, the report finishes with a temporary cache instead
  of failing with "database is locked".
- The local MCP server records the real reason a tool failed (not signed
  in, no key saved, no access, provider error) in usage counts, instead of
  "unknown".

## 0.10.0

### Changed

- `seo internal-links` audits a whole site with `--site`, or finds links to
  one page with `--url`. It crawls the site from your machine (sitemap
  first, robots.txt and its crawl delay honoured, redirects and canonicals
  followed), finds related pages by their text and by shared Search Console
  queries when the property is available, and places each link in a real
  sentence with a real phrase as anchor text. At most 8 links per target.
  A site audit crawls 500 pages; `--max-pages` takes up to 5,000, and the
  result says how many pages were crawled and whether the limit was hit.
  The JSON shape is new (methodology replaced by `crawl`, `judge`,
  `searchConsole`, `items`, `heldBack` and `pageInventory`).
- With a TypeSafe key, Jev classifies every page's type and search intent
  and judges each link: its probability, the sentence, the anchor and what
  it does for the reader. Fixed floors in code can overrule it. Set
  `TYPESAFE_API_KEY` on the machine, or save the key on the Keys tab of the
  seoskill.dev account and run `seo login`. The result shows the requests
  and their cost (about 10 to 20 cents for 500 pages). Without a key it
  says Jev was not used and uses text heuristics.

## 0.9.0

### Added

- `seo research ai_answers --target <site>` checks whether AI answers cite
  or name the site. It takes the top 10 askable questions from the site's
  own `ai-queries` section (last 90 days) and asks each one on ChatGPT
  search, Google AI Mode and the Google AI Overview, through your
  DataForSEO account. Each row is cited, mentioned, neither, no answer or
  unavailable, with the date, the cost and the model DataForSEO reports.
  It costs about $0.12 a run.

### Changed

- The `ai-queries` section leaves out letters split by spaces, text broken
  by a wrong encoding and text pasted from a tool or an agent's output, and
  counts what it left out. Each question has an `askable` flag, and
  `ai_answers` checks only askable questions.
- Every DataForSEO `seo research` result shows DataForSEO's own cost, in
  the text and as `costUsd` in JSON.

### Fixed

- DataForSEO's "No Search Results" is an empty result with its cost, not
  an error. Partial results keep their rows and are labelled partial.
- `ai_answers` checks the country and language against DataForSEO's free
  lists before any paid call, so an unsupported market costs nothing.

## 0.8.3

### Added

- The Google Analytics part of `seo report` and `seo compare` shows Organic
  Search sessions by search engine, such as Google, Bing, Yahoo and
  DuckDuckGo. It works on the hosted MCP too, so sites that get most of
  their search visits from Bing can see it there.
- When Bing sends more clicks than Google, the report overview in the CLI
  and local MCP adds Bing's own overview: totals against the previous
  period, and the pages and queries that gained or lost the most Bing
  clicks. Pages and queries that left Bing's top list are listed as unknown,
  not zero.
- `seo report --site <site>` runs a Bing report for a site that is in your
  Bing account but has no Search Console property.

## 0.8.2

### Added

- `seo report` has a new `ai-queries` section: Search Console queries that
  look like AI conversations and agent searches (replies such as "yes",
  follow-ups such as "what about…", agent prompts, `site:` searches and long
  chat-style questions), with rewordings grouped into one question and its
  top page. It is a heuristic over the last 90 days.
- The hosted MCP notes how each new person signed up, once: the path (MCP
  client, account page or `seo login`), the MCP client's name or the agent
  running the CLI, and, from a first-visit cookie on seoskill.dev, the
  referring site's host, the landing page and any `utm_*` tags. No IP
  address, country or email. The privacy and cookie policies list it.
  `seo login` now sends the agent it runs in (when usage counts are on) and
  a `seo/<version>` user agent.

### Changed

- `seo start` now asks how you want to sign in: sign in to your free
  seoskill.dev account or create one (recommended, so the CLI and the hosted
  MCP share your Google accounts, Bing and keys), sign in with Google on this
  machine only, or skip. A machine already linked with `seo login` skips the
  question.

## 0.8.1

### Added

- The Google Analytics part of `seo report` and `seo compare` now shows
  visits from AI assistants (ChatGPT, Perplexity, Claude, Gemini, Copilot
  and others) by source, with their top landing pages, for both periods.

### Changed

- Results no longer end with "only edit pages with their approval", and the
  MCP instructions no longer tell the agent how to work with the person. The
  skill already dropped these rules in 0.8.0.

## 0.8.0

### Changed

- The skill is now a short map of the commands and MCP tools (about 250
  words, down from about 1,000). It no longer sets rules for how the agent
  works, such as asking before each edit. Each result already states its
  limits and the command to run next.
- "Not signed in" now says that `seo crawl --url` works without sign-in.
- `seo analytics google report --property <id>` and
  `seo analytics clicky report --site <site>` are the CLI way to read your
  analytics. Each returns the same landing pages as the MCP tool, with dates
  and `--detail` like the other commands. The Google report no longer takes
  `--dimensions`, `--metrics`, `--limit` or `--body`.

### Added

- `seo report` (overview) and `seo compare` show Google Analytics sessions
  for the same dates: Organic Search from Google, from every search engine,
  and from all channels. The property is the one whose web stream matches the
  site, and the output names it. When none matches, the report says so.
- `seo crawl` checks what AI agents can read: AI search and training bots
  in robots.txt (listed apart), Markdown copies of public pages, llms.txt and
  its links, agent files under `/.well-known/`, and the `Content-Signal` and
  `Link` headers. It reports a page that needs a sign-in and still links to
  a Markdown copy. A file that could not be fetched is reported as unknown,
  not missing.

## 0.7.1

### Fixed

- `seo research` with DataForSEO now works outside English-speaking
  countries. Each country gets its own language (Spanish for Mexico, German
  for Germany), and the result names it. Before, every request asked for
  English, and DataForSEO refused countries without English data.

## 0.7.0

### New

- **`seo internal-links` shows where each link fits.** Each suggested source
  page names up to two sentences that already talk about the target, with
  anchor text taken from those sentences.
- **`seo page` returns the page's main content as Markdown** with
  `--detail full` (MCP `seo_page`, detail `full`), up to 20,000 characters.
  CLI and local MCP server only.
- **Build your own data source** from the new
  [provider template](https://github.com/iannuttall/seo-provider-template).
  There will be no more built-in sources.

### Changed

- `seo internal-links` takes only `--url` and optional dates. It sets its own
  limits (last 90 days, up to 40 pages checked, 20 returned) and brand terms,
  and shows them in the result. The old flags stop with a notice.
- `seo analytics clicky connect` checks the sitekey itself and no longer
  installs the Clicky provider package. `seo analytics clicky report` is now
  `seo data --source clicky`.

### Fixed

- Pages whose HTML has no `<html>` element no longer crash page reading,
  `seo page` or `seo internal-links`.

## 0.6.0

### New

- **Clicky with your seoskill.dev account.** Save your whole Clicky account,
  or one site at a time, on the account page. `seo data --source clicky
  --site example.com` reads it after `seo login`, with visits by landing
  page, traffic sources and search engines. A site you add to Clicky later
  appears the first time you ask for it.
- **`seo index` counts index states.** It also checks the home page, and
  says when most checked pages are out of Google's index but the home page
  is in, which points to the whole site rather than single pages.

### Changed

- Old 0.2 report names still work and print their new command. They, and
  the commands under "More commands" in `seo help all`, are removed in
  1.0.0.

## 0.5.0

### New

- **`seo login` links the CLI to your seoskill.dev account.** Your Google
  accounts, Bing and research keys then live in one place, and every machine
  you link uses them. The CLI gets short-lived tokens from the account and
  makes the Google and Bing requests itself, so Bing works with an account
  even though Bing blocks the hosted server. `seo logout` unlinks a machine.
- In a terminal, `seo login` opens the approval page and waits. An agent or
  script gets the link, shows it to you, and runs `seo login` again after
  you approve it.
- Cloud agents can use a token from the account page as `SEO_TOKEN`.
- The account page lists linked machines, approves a `seo login`, makes
  cloud agent tokens and connects Bing again.
- Sharing images on seoskill.dev are drawn at build time.

### Changed

- The hosted MCP sends agents to `npx -y seo login` for Bing, crawls and
  internal links, and the research tool no longer teaches key headers.

## 0.4.2

- The MCP Registry name is now `dev.seoskill/seo`, under the seoskill.dev
  domain. It was `io.github.iannuttall/seo`. Nothing else changed.

## 0.4.1

Replaces 0.4.0 and 0.3.0, which were removed from npm. Same features.

### Fixed

- The `bing` section says why it has no data: Bing has no data for the
  site yet, the site is not verified, or it is not in the Bing account.
- `seo data --source bing` and the `bing` section run without a Google
  sign-in.
- Research `competitors` leaves out the target and 12 large platforms such
  as YouTube and Reddit, and says how many rows it left out.
- Live page checks note same-site 302 and 307 redirects as temporary.
- `traffic-drop`: one spike day before a drop no longer hides the drop.

## 0.4.0

SEO Skill is now only the data layer. Each command fetches your data and
returns it, and nothing is saved between runs. Your agent decides what to
keep and what to log.

To stay on the old version, run `npm i -g seo@0.2.41`. It stays available.

### Fixed

- The `traffic-drop` section finds a sudden, lasting change at its real
  start date. Before, it compared only the last 7 days, so a drop that
  started earlier could show as normal and an unrelated Google update could
  look like it overlapped.

### New

- Both MCP servers serve the skill as the resource `skill://seo/SKILL.md`.
- On the hosted server, a missing key or Google account error tells the
  agent to open the right part of the account page and try again.
- When a report has no Bing data, it says the totals are Google only.

### Changed

- **`seo start` asks less.** It signs you in with Google, offers to add an
  MCP server to the agents it finds, and offers to install the skill. The
  free hosted server at `https://seoskill.dev/mcp` is the first choice;
  the local server is the other. Claude Code and Cursor get a `seoskill` URL
  entry, and Codex gets one through `codex mcp add`. Claude Desktop takes
  remote servers only from its Connectors settings, so it gets the local
  server and a note on how to add the hosted one. Setup then prints
  `seo sites` and `seo report --site <site>`.
- **Every command takes `--site` or `--url`.** `--site` takes a domain, a URL
  or a `sc-domain:` property. A command run without one stops and says to
  pass `--site` and run `seo sites`. Google Analytics commands take the
  numeric `--property`, which `seo analytics google properties` lists.
  Clicky commands take `--site-id`.
- `seo index-coverage` runs its own crawl instead of reading a saved one.
  `--url` sets the start page.
- An existing `config.json` keeps its old saved projects. They are ignored,
  not deleted. `seo reset` still deletes everything.

### Removed

- **Saved project profiles.** `seo projects`, `seo project` and `seo client`
  are gone. `--project` and `--client` on any command stop with a note to
  pass `--site` instead.
- **`seo start` options** that only served projects: `--id`, `--name`,
  `--site`, `--search-console-account`, `--url`, `--urls`,
  `--google-analytics-property`, `--google-analytics-account`,
  `--clicky-site-id`, `--brand`, `--weekday`, `--default`, `--skip-profile`,
  `--skip-auth`, `--skip-mcp`, `--skip-skill` and `--refresh`. It keeps
  `--json` and `--dry-run`.
- **Commands that saved history or decisions.** Each one stops with a note
  that names what to use instead:

  | Removed | Use instead |
  | --- | --- |
  | `seo change-log` | Your agent's own notes |
  | `seo tests` | `seo compare --date <date>` |
  | `seo content-groups` | Your agent's own notes |
  | `seo monitoring` | `seo crawl` |
  | `seo schedule` | Your agent's scheduler |
  | `seo index-watch` | `seo page --url <url>` |
  | `seo technical-watch` | `seo crawl` |
  | `seo crawl-reports` | `seo crawl` |
  | `seo crawl-diff` | `seo crawl` |
  | `seo diagnose` | `seo report` |
  | `seo diagnose-property` | `seo report` |
  | `seo export diagnose` | `seo report --json` |

- `seo crawl --save` and saved crawl history. A crawl returns its full
  result; add `--json --output <file>` to write it to a file.
- The report catalog ids `measure-change`, `technical-watch`, `crawl-diff`,
  `index-watch`, `index-monitor`, `index-coverage-plan`, `compare-crawls`,
  `crawl-history`, `crawl-report` and `affected-urls`.
- `seo analytics google properties --save` and the saved default Google
  Analytics property, `seo analytics clicky detach`, and the
  `--ignore-change-log` flag.

## 0.3.0

Version 0.3.0 narrows SEO Skill to first-party data: your own Search Console,
Google Analytics and Clicky (or other analytics) data, with Google update
dates laid over it, plus keyword data from your own DataForSEO or Ahrefs key.
The results are facts. Your agent shows you what matters and asks before it
changes a page.

To stay on the old version, run `npm i -g seo@0.2.41`.

### New since 0.3.0-beta.2

- **Bing Webmaster Tools is back in the CLI and local MCP server.** Save a
  Bing Webmaster API key with `seo providers bing connect`, or set
  `SEO_BING_API_KEY` for agents and CI. `seo providers bing status` and
  `seo providers bing disconnect` show and remove it. The hosted server shows
  no Bing for now. When an agent asks it for Bing, it names the CLI command
  to run instead.
- **Google and Bing side by side.** The `seo report` overview adds a line
  with Google and Bing clicks and impressions for the same dates, and each
  engine's share of those clicks. When Bing is not connected, it says how to
  connect it. The numbers are never added together.
- **A `bing` report section.** It lists Bing's top queries and pages with
  Google's clicks, impressions and position for the same rows beside them.
  Bing lists only its top rows by week, so a row missing from Bing's list is
  unknown, not zero.
- **Raw Bing rows.** `seo data --source bing` and `seo_data` with source
  `bing` return Bing query or page rows with the previous period.
- **Bing sites in `seo_sites`.** On the local MCP server, it shows the Bing
  site for each property and any Bing sites with no Search Console property.
- **Hosted account page.** `https://seoskill.dev/account` lists your linked
  Google accounts and lets you add another, save or remove
  DataForSEO and Ahrefs keys, delete everything, or sign out. Your first
  Google sign-in is your account. There is no password.
- **More than one Google account.** On the hosted server, each request uses
  the linked account that can read the site. `seo_sites` lists properties
  from every linked account, and an access error names the linked accounts
  and links to the account page.

### Changed since 0.3.0-beta.2

- The hosted server now keeps a small encrypted store: your person id, your
  linked Google accounts, and any DataForSEO or Ahrefs keys you save. It
  keeps no report data, no Search Console or analytics rows, no site lists
  and no request logs. Delete everything on the account page,
  or revoke SEO Skill in your Google account.
- Hosted keys are saved on the account page instead of the sign-in page.
  Key headers still work, win over saved keys, and are used for that request
  only.
- Existing hosted connections must sign in with Google once more.
- Bing links and IndexNow stay removed.

### New in 0.3

- **Eight commands.** `seo report`, `seo page --url`, `seo compare --date`,
  `seo index`, `seo research <action>`, `seo data`, `seo crawl` and
  `seo internal-links` replace most of the old report commands. `seo start`
  is still the first thing to run.
- **One main report with sections.** Run `seo report` without a section
  first. It shows the overview and every section's count and top rows. Then
  run one section with `--section`: `overview`, `quick-wins`, `low-ctr`,
  `striking-distance`, `second-page`, `content-decay`, `cannibalization` or
  `traffic-drop`.
- **Live page checks.** Page sections check their top 20 URLs live and merge
  same-site redirects into their targets. `seo page` adds Google's index
  status from URL Inspection.
- **Google updates in the window.** `seo compare` and the `traffic-drop`
  section list the Google updates whose dates overlap. Overlap is timing, not
  cause.
- **Research from your own key.** `seo research` returns keyword metrics,
  ranked keywords, SERPs, competitors and backlinks from DataForSEO or
  Ahrefs. Rows with a domain get a free Domain Rating column, credited
  "Domain Rating by Ahrefs".
- **One way to run.** Each command takes a target and an optional date
  window. Brand terms, minimum impressions and the comparison period are set
  automatically and shown in the output. More detail comes from
  `--detail rows` with `--offset`, or `--detail full`.
- **Hosted MCP server.** A free remote server at `https://seoskill.dev/mcp`.
  Sign in with Google; nothing is stored. Provider keys are sealed into the
  token your client keeps, or sent as headers. Connect with
  `claude mcp add --transport http seoskill https://seoskill.dev/mcp` or
  `codex mcp add seoskill --url https://seoskill.dev/mcp`.
- **Shared MCP tools.** The hosted server and the local server
  (`seo mcp serve`) expose the same tools: `seo_sites`, `seo_report`,
  `seo_page`, `seo_compare`, `seo_index`, `seo_research` and `seo_data`. The
  local server adds `seo_crawl` and `seo_internal_links`. The provider
  package tools (`seo_list_providers`, `seo_describe_provider`,
  `seo_run_provider`) are unchanged.

### Changed

- The MCP tools `seo_list_reports`, `seo_describe_report` and
  `seo_run_report` are gone. Agents call the command tools above directly.
- The skill now teaches the eight commands and the one-report flow instead of
  list, describe and run.
- `seo reports list`, `seo reports describe` and `seo reports run` still work
  for the remaining report catalog.
- Quick wins and low CTR minimums now scale to the site, and brand terms, the
  CTR curve and likely automated query flags were tightened.
- `seo schedule cron` prints the technical watch line only. Project profiles
  no longer keep a monthly report day or a Bing site.
- Crawl JSON no longer has `config.checkAgentDiscovery` or `agentDiscovery`.
  Comparing a crawl saved before this change with a new one asks for review
  once, because the crawl settings changed.

### Moved

Old 0.2 command names still run in 0.3.0. Each one prints its new command.
**They stop working in 0.4.0.**

| Old command | New command |
| --- | --- |
| `seo diagnose-property` | `seo report` |
| `seo refresh-priorities` | `seo report` |
| `seo query-cluster` | `seo report` |
| `seo quick-wins` | `seo report --section quick-wins` |
| `seo ctr-underperformers` | `seo report --section low-ctr` |
| `seo striking-distance` | `seo report --section striking-distance` |
| `seo second-page` | `seo report --section second-page` |
| `seo decaying` | `seo report --section content-decay` |
| `seo cannibal` | `seo report --section cannibalization` |
| `seo traffic-anomaly` | `seo report --section traffic-drop` |
| `seo page-opportunities` | `seo page --url <url>` |
| `seo audit-page` | `seo page --url <url>` |
| `seo url-inspect` | `seo page --url <url>` |
| `seo segment-impact` | `seo compare --date <date>` |
| `seo update-correlate` | `seo compare --date <date>` |
| `seo update-postmortem` | `seo compare --date <date>` |
| `seo link-recover` | `seo index` |
| `seo gsc-query` | `seo data` |

### Removed

These were removed. A removed command or report id prints a removal message,
names the command to use instead when there is one, and stops.

- Rank tracking and saved keyword sets (`seo projects keyword-sets`)
- Programmatic SEO (`seo pseo`, `seo export pseo`)
- AI, GEO and AEO readiness (`seo ai-readiness`, `seo agent-readiness`,
  `seo entity-readiness`, `seo seo-to-ai-query`, `seo community-intent`,
  `seo export knowledge`)
- llms.txt and OKF (`seo llms`, `seo okf`). The free llms.txt checker on the
  website still works.
- AI prompt observations and AI mention research
- Local search demand
- Server logs (`seo server-logs`). The free log file analyzer on the website
  still works.
- Monthly and narrative reports (`seo monthly-report`, `seo report-narrative`,
  `seo export monthly`, `seo export narrative`)
- The old research reports: `keyword-research`, `keyword-metrics`,
  `keyword-opportunities`, `competitive-opportunities`,
  `competitor-keyword-gap`, `domain-overview`, `ranked-keywords`,
  `ranking-pages`, `serp-competitors`, `serp-results`, `domain-rating` and
  `link-evidence`. Use `seo research <action>` instead.
- `seo links`. Use `seo research backlinks --target <domain>` instead.
- Semrush (`seo providers semrush`). Its terms do not allow its data as input
  to an AI model, so `seo research` uses DataForSEO or Ahrefs only. Research
  file imports accept DataForSEO and Ahrefs exports only.
- The SerpBase stub
- Bing Webmaster (`seo providers bing`)
- IndexNow (`seo indexnow`)
- `seo reports describe --check`, which only covered agent readiness checks
- Local spend limits and records (the `limits` and `spend` provider
  commands). Set spend limits in your provider account.

`seo reset` still deletes Semrush, SerpBase, Bing and IndexNow keys that an
older version saved.
