---
name: writing-how-id-grow-posts
description: "Researches, writes and launches a \"How I'd grow <company>\" AI search and SEO teardown on the seoskill.dev blog: SEO Skill data for every domain the company owns, an interactive MDX post, seo lint, a sceptical review, an Amp draft document for Ian's review, and an @seoskilldev X post tagging the company. Use when asked to write, draft, update or publish a How I'd grow post or teardown, or to pick the next company for the series."
metadata:
  internal: true
---

# Writing How I'd grow posts

One post a week: an AI search (AEO) and SEO teardown of a company people know, built from SEO Skill data, written as interactive MDX in `apps/web/src/content/blog/<slug>.mdx`, and shared from `@seoskilldev` on X with the company tagged ("How I'd grow @every with SEO"). SEO and AEO are the same work, and AI search is the hook that gets people's attention, so the lead, meta description, opening section and X post lead with it. Every post markets SEO Skill and Index My Site by showing how it was made and ending with both.

Read `CONTENT.md`, `apps/web/AGENTS.md` and `apps/web/POSITIONS.md` before drafting. Use `apps/web/src/content/blog/how-id-grow-trigger-dev.mdx` as the reference for the scannable layout (`SummaryStats`, `PromptCard`, `ActionCards` and multi-page `SearchResult`), `how-id-grow-every.mdx` (portfolio company) and `how-id-grow-monologue.mdx` (single product inside a portfolio) for voice and additional exhibits, and `apps/web/src/pages/alternatives/[slug].astro` for honest comparison and alternatives pages. Where the November posts differ from this skill (for example putting AI search near the end, recommending brand-owned best-of lists, or stacking long prose blocks), this skill wins.

## 1. Pick the company

- Start from the prospect list artifact in the thread folder "How I'd grow", or Signpost (topic `x-growth`).
- Good targets: a company Ian's audience knows, a founder active on X, a clear gap between authority or product reputation and non-brand search / AI visibility, and ideally several brands or domains. Portfolio links and weak product pages are where the fastest wins usually sit.
- List every domain and brand it owns before any research. Check whether a "small" site actually moved domain by following redirects from the old one. Check alternate TLDs (.app, .net, .ai) for full mirrors that return 200, not only redirects. Leave out a domain you can't tie to the company.
- Note related companies that are not owned, such as a former parent or spin-out. Their links to the company still count, but describe them as a separate company.
- Check whether the company's current search or AI traffic relies on a working tactic that public attention could hurt (for example a single list page carrying most of their traffic, or an outsourced AI answers hub). Never pick a company just to expose a working tactic, and never single out or dissect one in the post; count that traffic in the totals and focus on the upside the company is missing.
- Read the X handle from the company's own site (footer, author pages). Never guess one. It goes in frontmatter `x.company`: the account that speaks for the brand. When there is no company account and the founder is the brand (a personal newsletter), use the founder's handle there.

## 2. Pull the data with SEO Skill

Setup in a fresh orb: if the work comes from another thread, pull it with `download_thread_changes` and `overwrite: true` (without it, modified tracked files are skipped). Then run `pnpm build` once before `pnpm build:package && node dist/cli.js ...`, or the CLI can't find `@seo/core`.

Sources:

- **`seo_research` (DataForSEO)** is the primary research source. It now covers `top_pages`, `ranked_keywords` (with `history: true` for 24 months of traffic, `ai_overview: true` for Google AI Overview citations and quoted passages, `non_brand: true`, `brand`, `max_position`, `min_volume`, `sort`, and `result: 'featured_snippet' | 'local_pack'`), `keyword_metrics`, `keyword_ideas` (`related: true` and `*` wildcards such as `"best * software"`), `serp` (`resolve: true` to follow Google redirect links to exact ranking URLs at the same price, with poisoned-SERP Web-tab checks), `outlines` (top-5 organic headings and word counts), `serp_overlap` (clustering 11 to 1,000 keywords into one page per topic), `competitors` (by domain or across up to 20 buying keywords), `backlinks` (`history: true`, `anchors: true`, `pages: true`), `pages_by_backlinks` (`dead: true` for competitor 404/410 pages with links), `link_gap` (`pages: true`), `mentions` (unlinked brand mentions), `index_check`, and `ai_answers`.
- **Ahrefs MCP directly** (find it with `tool_search`) when you want Ahrefs Domain Rating, cross-checks, or a full Ahrefs table. Ahrefs MCP calls return the data JSON, then a second JSON object (`{"apiUsageCosts":...}`) and a line starting "Display these"; cut the raw text at `\n{"apiUsageCosts"` (or `\nDisplay these`) before parsing, and ask SERP overviews for one keyword per call.
- **One provider per table**, named in the caption. Ahrefs and DataForSEO volumes can differ by 7 times for the same search.
- **`seo_page`** works on any public URL, not just verified Search Console properties: it returns live status, redirects, title, description, H1, canonical, robots, Google snippet limits (`max-snippet`, `nosnippet`), Bing Copilot controls (`noarchive`, `nocache`), main content, and mobile CrUX Core Web Vitals.
- **`seo_report` with `section: 'teardown'`** returns a fast reverse-engineer baseline brief for any domain (same engine behind `/tools/reverse-engineer-seo`).
- **The CLI (`seo crawl`)** for site crawls. Hosted platforms (Substack, Webflow, Shopify) rate-limit, so crawl them with `--concurrency 2 --fetch-interval-cap 1 --fetch-interval-ms 1200 --refresh`.

Save raw output under `.amp/in/research/<slug>-<date>/` (biome ignores `.amp/`), with a `sources.md` that lists every number, its exact tool call, provider and run date. Transcribe MCP output there by hand, since `code_exec` can't write files. Never commit real data outside the post itself.

Run these checks for the company and its domains, keeping only what turns into a real finding:

1. **AI answers, product facts and query fan-out (the hook):** Write 10 to 30 questions before running anything and save them in the research folder so they can't be swapped after seeing the results. Split them into three kinds: product questions (what it does, price, plans, setup, features, limits), category or how-to questions (what something is or how to do the job), and buying/choice questions (`best`, `vs`, `alternatives`, `for <use case>`). Run `seo_research` with `action: 'ai_answers'` across all four engines (**ChatGPT search, Gemini app, Google AI Mode, Google AI Overviews**), passing `brand` (when the brand name differs from the domain) and `also` (for sister domains). Run the same questions for the top 1 or 2 competitors, or include them in the comparison.
   - **Check whether AI gets the product facts right:** Compare what each engine states on product and brand questions (what the company does, who it suits, current product lineup, pricing and plans, key features, limits) against the live site. Flag wrong, outdated or vague claims (old pricing, missing newer products, wrong category, mixed-up features) and trace why: facts missing or buried in JS/images/PDFs on the company's own pages, or conflicting descriptions across its homepage, product pages, pricing, About, docs and the off-site profiles and lists AI cites.
   - Read **ChatGPT's query fan-out searches** returned on each ChatGPT row and ranked in the notes. Repeated fan-out searches show the sub-questions a topic or product page must answer as sections (never build one page per fan-out query).
   - If an engine fails on any question, rerun only the failed engine with `engines` (failed answers cost nothing). Before resting a claim on one answer or a 1-to-2 answer margin, rerun those questions with `samples: 2` or `3`; if the result flips, drop the claim or report both.
   - Pull **Google AI Overview citations** with `ranked_keywords` (`ai_overview: true`) to see which pages Google already quotes, the exact passage it lifts, and the source rank.
   - Optionally run `ai_answers` with `counts: true` and up to 4 competitors for DataForSEO's large-sample database counts on ChatGPT and AI Overviews, plus co-cited third-party sites. Keep database counts strictly separate from live runs and never add engines together.
   - Run `ai_answers` with `competitors` (up to 3) to list third-party pages cited in buyer answers that mention competitors.
   - Read results against normal patterns: ChatGPT usually cites a brand it mentions; Google AI Mode and AI Overviews usually cite lists, videos and forums on choice questions even when they mention the brand; all four usually cite the company's own page on product questions. Findings are: (a) wrong, outdated or vague product facts in AI answers and the missing or inconsistent on-site/off-site sources feeding them, (b) a product or category question that cites a third party or the wrong company page, (c) a buying/choice question where a competitor's own page is cited, (d) the third-party lists, reviews and threads cited instead (outreach targets), and (e) open buying questions where no brand is consistently recommended.
2. **AI readiness, what agents can read, and full `seo crawl` findings (required pass):** Run `seo crawl <url> --max-pages 600` on every owned domain and read its **whole output** (agent-ready and Markdown checks, canonicals, soft 404s, click depth, duplicates, broken links, redirects), paired with `seo_page` and live `curl` header checks. Log every check below in `sources.md`:
   - `robots.txt` per AI search crawler vs training crawler (keep training crawlers separate because blocking them is a choice; flag `Google-Extended` because blocking it also keeps a site out of Gemini answers).
   - `llms.txt`, `llms-full.txt` and docs `llms.txt`: status, byte size, whether dated, and whether sampled links resolve.
   - Markdown copies via both `<url>.md` and `Accept: text/markdown`, checking `Vary: Accept` and a `Link: <html-url>; rel="canonical"` header back to the HTML page.
   - Whether the Markdown copy of each money page carries the product facts (flag thin, stale or missing `.md` copies such as `/index.md` 404 or thin product `.md` files).
   - Structured data (`application/ld+json`) on pricing and product pages (`SoftwareApplication`, `Offer`, `FAQPage`, etc.).
   - Canonicals checked in **both** the HTML (`<link rel="canonical">`) and the HTTP `Link` header before calling one missing.
   - Live `curl -A "<user agent>"` checks on the homepage and one product/article page as a browser vs `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot` (plus `GPTBot` and `ClaudeBot`) for CDN/firewall 403s or bot challenges, plus JS-only rendering, `noindex`, `nosnippet`, `max-snippet`, and Bing `noarchive`/`nocache`.
   - Carry every crawl finding that is real, live-verified and specific to the company into the post, with the exact page and fix; log the rest in `sources.md` and never pad with generic best practice. Give credit for what's right in a compact checklist before listing gaps. Always frame `llms.txt` and Markdown copies as **what agents can read**, never as a way to win AI citations (`apps/web/POSITIONS.md`). Pair access with step 1: an AI crawler that gets full HTML yet earns zero citations proves the gap is content, product pages or brand mentions, not crawler access.
3. **Where search traffic lands, non-brand share, and conversion paths:** Pull `top_pages`, 24-month `ranked_keywords` (`history: true`), and non-brand rankings (`ranked_keywords` with `non_brand: true` and `brand`). Group pages by kind (sells something, brand searches, product/docs, editorial/glossary, typos/off-topic) for the `TrafficMap`. When traffic history swings, check whether rankings moved or whether an ambiguous brand term's click estimate changed. Ask the conversion question explicitly: do non-brand and AI visits land on pages that turn into sign-ups, demos or purchases, or on dead-end brand/glossary traffic? Note what cannot be seen from outside (real sign-ups and AI referral conversions) so the plan and closing section show what first-party analytics in SEO Skill (`seo_report` page types and conversion counts, `seo_data` with `google_analytics_ai_referrals` and `search_console` `generative_ai: true`) will measure.
4. **Product pages and revenue lines first:** Inspect every product, pricing, feature, security, integration, About and use-case page with `seo_page` and live reads. Check whether each page puts concrete buyer facts in plain HTML where Google and AI answers can quote them (what the product does, who it is for, pricing and plans, limits, how setup works, real screenshots, and customer-focused FAQs), and whether those core facts are **surfaced in the right places and consistent across the site** (no stale pricing on older pages, contradictory positioning between home, product and docs, or key facts trapped inside JS widgets, images or PDFs). Match each revenue line against buyer searches (`keyword_metrics`, `keyword_ideas` with `related: true`, `serp` with `resolve: true`). Every keyword table shows volume and who ranks, never CPC alone. Check page-two searches (`ranked_keywords` per section with `non_brand: true`, `max_position: 20`) against each ranking page's live title, H1 and copy; leave out off-intent dictionary lookups, and recommend the section or clearer wording the buyer needs, never keyword stuffing.
5. **Portfolio and multi-domain links:** List every host the company runs (site links, newsletter links, `https://crt.sh/?q=%25.<domain>&output=json`, Wayback CDX). Record what each serves, status and referring domains to back the one-domain recommendation. Because crawlers treat other subdomains as off-origin, extract body links across owned domains from crawl JSON and test targets for 404s, homepage redirects and missing deep links to product or comparison pages.
6. **Honest comparisons and alternatives:** Find buying-stage comparison searches using `competitors` (with up to 20 buying keywords so real rivals show up instead of mega-publishers) and `keyword_ideas` with `*` wildcards (`"* alternative"`, `"* vs *"`) and `related: true`. Check `serp` (`resolve: true`) to see whether vendor pages rank. Plan two kinds of honest pages:
   - **Head-to-head and multi-way vs pages** (`<Company> vs <Rival>`, `<Rival A> vs <Rival B>`, or `<Rival A> vs <Rival B> vs <Company>`): a multi-way comparison that includes the company on equal terms is fine when the rivals do the same job and the comparison is tested side by side with concrete specs, pricing and trade-offs, stating plainly where each one wins.
   - **Alternatives pages** modeled on `seoskill.dev/alternatives` (`apps/web/src/pages/alternatives/[slug].astro`): rank the real best alternatives by who each product suits, and place the company **outside the ranking** in a separate "Where \<Company\> fits" callout so the list stays credible.
   - Do **not** default to brand-owned "best X" blog lists (Google AI citations of brands' own best-of lists dropped sharply in 2026). Target the third-party lists AI answers actually cite instead.
7. **Competitor content gaps, expert domain knowledge, free tools, and selective programmatic pages (aim for ~20 content ideas total):** Pull non-brand organic keywords and top blog/guide pages for 2 to 3 direct competitors (`site_explorer_organic_keywords` with `is_branded: false` or `seo_research` `ranked_keywords` with `non_brand: true`) alongside the company's own rankings. Look for what direct rivals already rank for and get cited on that the company does not cover yet. Group high-value gaps with `serp_overlap` (11 to 1,000 keywords into one page per topic, never one page per fan-out query) and inspect top-5 structure with `outlines`. Build toward **around 20 concrete content ideas total** across the teardown: commercial, product and comparison pages first, then a second wave of expert-knowledge content that earns links, traffic and AI citations across bottom-, mid- and top-of-funnel searches:
   - **Two sides of expert content:** Every guide must combine (a) real, unique expertise or production data from the company's own team with (b) the exact search terms, questions and formats buyers already use in Google and AI answers (backed by keyword volumes and competitor SERPs). Neither generic SEO filler nor unsearchable thought leadership works alone.
   - **Expert-authored guides and customer case studies** led by named practitioners, targeting real searches competitors already win (for example technical explainers, architecture comparisons, reliability/troubleshooting guides, and practical playbooks).
   - **Original research, interactive charts and data studies** built from proprietary company data (usage numbers, benchmarks, anonymized aggregates), each with a concrete headline a journalist and an AI answer could quote. Check who covered prior studies (`serp` for the topic plus `"study"`, `"report"` or `"data"`).
   - **Free tools** only when `serp` shows tools actually rank for the search and the company already has the data, API or product feature to power it. Audit existing tool pages as full landing pages (explanation, how to read the result, limits, next step into the product), flagging bare tool widgets.
   - **Programmatic pages** only as a nuanced, later call after product pages and comparisons are solid, and only when every page has unique data or utility tied closely to the product (never mass-written templates or thin blog volume).
   - **Founder and company social posts:** pull recent X posts via FxTwitter (`https://api.fxtwitter.com/2/profile/<handle>/statuses`, with a user agent and retries on 404) and linked older posts via `/2/status/<id>`. For high-engagement evergreen posts with no ranking web copy, map them to lasting web pages with search demand.
8. **Off-site brand, fact consistency, concrete link-gap outreach and PR:** Run `backlinks` (`history: true`, `anchors: true`, `pages: true`), `link_gap` (`pages: true` against 2 to 5 direct competitors), `pages_by_backlinks` (`dead: true` to find competitor 404/410 pages that still have links, verified live with `seo_page`), and `mentions` (unlinked brand mentions). Combine with the third-party lists and reviews cited in step 1's `ai_answers`. **Verify 5 to 8 concrete link-gap editorial pages live** (HTTP 200, exact URL, Domain Rating from one provider, which direct rivals the page covers and how many times, and confirm the company is genuinely missing from the visible page text) so the post shows real, ready-to-pitch examples in a `UrlMap` or table rather than only quoting an aggregate count. Leave out sites that sell links or lack topical fit (`https://ian.is/cold-outbound-backlinks`). Check whether off-site places AI answers read (company and founder bios, GitHub, G2/review profiles, Crunchbase, marketplaces, agent directories such as `skills.sh`, MCP registries and Slack/Claude/Cursor directories, plus cited third-party articles) repeat the same current one-line brand description, product lineup and pricing, or still carry stale facts that AI answers repeat.
9. **Technical checks (live-verified only):** Confirm every crawl issue on a live page before writing about it. Check sitemap against navigation, unknown URLs (soft 404s or 200 sign-in walls), canonicals on money pages, redirect-back canonical loops, pages more than 3 clicks from home, old Universal Analytics tags, and dead or moved sections via Wayback Machine CDX (`https://web.archive.org/cdx/search/cdx?url=<host>/*&output=json&fl=original&collapse=urlkey`) tested with `seo crawl --mode list --urls-file <file>`.

Call third-party numbers estimates, and treat a small estimate as a floor because provider databases miss the long tail. Keep every run date in `sources.md`; do not put run or research dates in the post copy or exhibit captions (`apps/web/AGENTS.md`).

## 3. Write the post

Frontmatter:

```yaml
title: How I'd grow <Company> with SEO        # 30 to 60 characters; keep this exact format
description: ...                              # one plain sentence, 70 to 160 characters; lead with AI search
heading: How I'd grow <Company>
lead: One or two short sentences, as you'd say it out loud, leading with AI search.
date: 'YYYY-MM-DD'                            # the day it ships on the weekly cadence
topic: teardowns
company: <Company>
x:
  company: <handle without @>
draft: true
cover:
  alt: What the art shows, in one sentence.
  title: center                               # or left when the subject stands on the right
```

Cover: every post gets illustrated art, saved as `apps/web/public/blog/covers/<slug>.webp`. The post shows it above the article, and the build draws the title over it for the sharing card.

- Make the company's mascot or mark the hero when it has one (Ben's Bites' red mascot, Amp's olive green Puck), drawn in its real colours.
- Give each post its own style and palette (screenprint, risograph, engraving, film still) so the covers don't look alike. Take the colours from the company's brand.
- The scene shows the post's main finding as a picture a reader gets at a glance.
- Draw it as a real scene: correct perspective, hands that hold things naturally, and anything a person reads facing them. The full rules are under "Blog covers" in `apps/web/AGENTS.md`; check the art at full size before using it.
- Leave a calm band where the title goes: the middle for `center`, the left half for `left`. No text in the art.
- Save it at 1200×630: `magick in.png -resize 1200x630^ -gravity center -extent 1200x630 -quality 70 -define webp:method=6 <out>.webp`, under about 250 KB.
- Build the site and check `dist/blog/<slug>/index.png`: the title must be legible and clear of the subject.

Voice (from Ian, November 2026; applies to every blog post):

- **Write it like Ian talking to someone he respects, with an opinion.** The research makes the post right; it isn't the post. A teardown is still a person saying what they'd do and why, not a report.
- **Keep the description and lead short and plain.** Say what the post is about in the words you'd use out loud. Don't stack the finding, the method and the promise into one sentence.
- **Don't open on whatever prompted the post.** A tweet, a thread or a conversation can be the idea without being cited, credited or dated in the opening. If it earns a mention, put it lower down.
- **Not every point needs a number or a date.** Use one where it changes what the reader believes. A paragraph can just be an opinion, an example or what Ian would do. Avoid a date or count in every sentence and every heading.
- **Skip the formula in prose.** No heading that is a stat with a count, and no "N things" framing when plain words work. Vary the shape of sections; they don't all need claim, source, number, steps. (Teardowns do open with a 2×2 `SummaryStats` strip and a short "The short version" `Callout` so a founder sees the upside in 30 seconds; skip key-findings boxes on essay posts.)
- **Say only what the reader needs.** No background, history or naming for its own sake: "AEO, also called GEO" is enough, not which term is older. Cut any sentence that doesn't help the reader understand the point or act on it.
- **Headings name the thing.** Every H2 says plainly what the section is about: "Where AEO and SEO actually differ", not "So what actually changed?". No teaser or rhetorical headings. They don't have to carry a keyword, and never stuff one in.
- **Sources back up a point; they aren't the structure.** Quote one or two lines that make the point better than paraphrase, link the rest.

Series rules:

- **Target about 2,500 words (rendered content, not MDX props), all value and no filler.** Cut anything that restates a card, chart or table, along with background, hedges and any sentence a reader wouldn't act on. Before the sceptical review, run an explicit **cut pass**: for every paragraph, ask whether it gives a finding, a number or an action, and cut it if not.
- **Make the value scannable in 30 seconds.** Open with a 2×2 `SummaryStats` strip with the four headline numbers (covering all four tested AI engines in plain words on the buying-answers card rather than hiding three engines in prose below), then a short `Callout` ("The short version") stating what we found and where to start. Never stack more than two short paragraphs in a row anywhere in the post: break up prose with an exhibit, a card, a table, or a short list so the page never reads as a wall of text.
- **Show AI prompts in `PromptCard`, never in bare count tables or raw query dumps.** Put each buyer question you feature inside a `PromptCard` (engine label, exact question, what happens to the company today on the left, who AI cites today on the right, plain-English verdicts). Never invent unmeasured "after" results inside a prompt card. Never use cryptic slash-count tables (`6/0/4/2`), dense `<small>` statistical footnotes (`±10 points`), or raw ChatGPT fan-out query strings: state the sample size plainly once in prose, and turn repeated fan-out sub-questions into plain-English buyer questions inside an exhibit or `ActionCards` item.
- **Put every page title rewrite in one `SearchResult` toggle.** When several product or landing pages need new `<title>` tags and meta descriptions, put all of them into a single `SearchResult` with the `pages` prop so readers can toggle between pages in one block instead of hunting through paragraphs.
- **Prove every technical fix with live evidence, and keep preventative fixes brief.** Before recommending a technical fix such as missing canonical tags, redirects or crawl traps, check Google for actual evidence of the problem (such as indexed duplicates or parameterised URLs), and verify canonicals in both HTML and HTTP `Link` headers. When live evidence shows an active problem, show it with a dedicated exhibit. When a specific `seo crawl` finding has no active duplicate indexing (preventative best practice), leave it out of `SummaryStats` and skip any dedicated `BeforeAfter` exhibit; put it as a single concise `Fix` row inside the compact Section 5 `UrlMap` checklist (labeled as preventative best practice) or a 1-to-2 sentence housekeeping note at the end.
- **Compare product-page traffic against real competitors' product pages.** Pull top pages for the company and its direct competitors from the same provider so the teardown shows estimated monthly Google visits to product, feature and pricing pages side by side (`CompareBars` + `TrafficMap`), not only total domain traffic.
- **Target searches where real direct competitors rank, not enterprise head terms.** Never fill `KeywordTable` with broad head terms owned by IBM, AWS, Wikipedia or Gartner when the company is a focused product. Pull the non-brand searches where the company's actual competitors and similar- or lower-DR peers rank in the top 10, including page-two buying searches where the company can win with its existing authority.
- **Give around 20 concrete content ideas total: commercial pages first, then expert domain knowledge.** Every teardown should leave the company with a full ~20-idea content roadmap rather than stopping at three or four pages. Lead with the highest-priority commercial work (product page rewrites, honest comparisons and alternatives, migration and use-case pages), then add a second-wave sortable `KeywordTable` covering commercial gaps, expert-knowledge guides based on what direct competitors already rank for, original data studies and tool-intent free tools across bottom-, mid- and top-of-funnel searches. State both sides of expert content plainly: it must share genuine, unique domain expertise or first-party data, AND be titled and structured around the exact searches and formats buyers already use in Google and AI search.
- **Show concrete link-gap outreach targets in a `UrlMap` or table.** Never mention an aggregate link-gap count ("440 sites") on its own. Show 5 to 8 live-verified editorial pages that link to direct competitors without mentioning the company, with each site's Domain Rating, exact path, and which competitors it covers, so the company can act on them immediately.
- **Lead with AI search, then prove it with search and brand data.** AI search (ChatGPT, Gemini, Google AI Mode, AI Overviews) is the hook that gets readers in; SEO and AEO are the same work underneath.
- **Check whether AI has the right product facts, and surface them consistently.** Test whether AI answers describe the company's products, pricing, limits and audience accurately. When AI gets facts wrong or stays vague, trace why and show where to surface the same plain, current facts consistently across the company's own key pages (home, product, pricing, About, docs) and the off-site profiles, directories, reviews and third-party lists AI reads.
- **Quality over quantity, product pages first.** Recommend fewer, deeper pages aimed at buying searches and buyer questions, starting with the company's product, pricing, feature and use-case pages. Do not recommend blog volume or self-ranking "best X" listicles as default wins. Treat programmatic pages as a nuanced, later call only when each page has unique product data or utility.
- **Honest comparisons only.** Never advise putting the company first on its own comparison or list page. Recommend who each product actually suits. For alternatives lists, follow `seoskill.dev/alternatives` (`apps/web/src/pages/alternatives/[slug].astro`): rank the real alternatives honestly and mention the company in a separate "Where \<Company\> fits" callout outside the ranking.
- **Conversions, not vanity traffic.** Judge search and AI visibility by whether it reaches pages that convert into sign-ups, demos or revenue, not raw traffic counts. Say plainly what third-party data cannot see and what first-party analytics in SEO Skill will measure.
- **Brand and expertise beat generic articles.** A product people love and talk about matters more than content volume. Turn the company's own expertise and data into things people use and cite: original research, interactive charts, free tools that match tool-intent SERPs, customer proof, and off-site presence where AI answers look.
- **One domain beats subdomains; less is more.** Recommend folding subdomains and side sites into subfolders on the main domain, or into the platform's post path when it can't serve folders, with a 301 from every old address. Make an exception only with evidence against it, and say what the evidence is.
- **Turn the best social posts into lasting pages.** When step 7 finds evergreen social posts with strong reach and no ranking web copy, propose the playbook: the long version on the web, a short post that links to it, and the link in a reply under the original post.
- **Lead with the upside.** The title, the lead and the opening section open on what the company could win (AI recommendations, buying searches, proprietary data, what already works), never on spam, penalties or link-profile cleanup. Put spam or hijacked pages last in a short neutral housekeeping note, and keep the numbers. Order fixes by the revenue growth they bring.
- **Never expose a working tactic that could hurt the company.** A teardown never singles out or dissects a tactic that is working for the company today when drawing public attention to it could hurt them (for example a list page that carries most of their traffic, or an outsourced AI answers hub). The post can count that traffic in its totals, and it focuses on the upside the company is missing.
- **An Ahrefs or DataForSEO count is a minimum.** A count of ranking pages, spam accounts or links is the floor, not the total: write "starting with the 24 that rank", not "the 24 accounts".
- **Brand search is a strength, not a problem.** Call searches for the company's own name brand searches (or brand search, brand demand), never "people typing its name". Frame the gap as non-brand search: people who need the product and don't know the brand yet. Leave brand searches out of keyword gap tables and say so in the caption. When the name is an ordinary word (Amp, Linear, Notion), say what else the word means and count only clearly branded searches as brand.
- **Say "mentions" and "cites", never "names" (`CONTENT.md`).** An AI answer or page **mentions** a brand when it uses its name and **cites** it when it links to it.
- **No run or research dates in page copy or captions (`apps/web/AGENTS.md`).** Do not write "checked 14 November 2026" or "as of December 2026" in prose or exhibit captions; the post's publish `date` covers when it ran, and month labels inside time-series charts (`VerticalBars`, `TrafficCurve`) are fine. Keep exact run dates in `sources.md`.
- **Only findings go in the post.** The research steps are a checklist for you, not a list of sections. When a step finds nothing to act on, leave it out: no heading, no "I checked X and found nothing". Keep an absence only when the absence is the finding ("Amp was cited in none of 28 AI answers").
- **Lead with the point, not the method.** Open a section with what's true, not "I requested..." or "I pulled...". The method goes in a short clause or the exhibit caption.
- **No judgment words.** "Unusually", "remarkably", "impressively", "well set up", "strong" and the like say nothing a reader can check. State the fact instead.
- Load the `writing-research-led-content` skill for the research and accuracy standard. Where its structure rules (counts in headings, key findings, a date on every claim) conflict with the voice rules above or `apps/web/AGENTS.md`, the voice rules and `apps/web/AGENTS.md` win.
- **Real tables, not code blocks.** Never line up columns with spaces in a code block. Use `UrlMap`, `KeywordTable` or a Markdown table, and check it at 390px.

Sections, in this order, adjusted to the company (omit any section with no real finding). Keep each section visual and scannable: lead with what we found, then what to do, with at most two short paragraphs in a row.

1. **Opening (30-second view):** open directly with a 2×2 `SummaryStats` strip of the four headline numbers (covering all four tested AI engines in plain words on the buying-answers card), followed by a short `Callout` titled "The short version" stating the gap and the first move.
2. **What we found in AI search (the hook):** two to four `PromptCard` blocks showing the real buyer questions across ChatGPT, Gemini, Google AI Mode and Google AI Overviews (what happens to the company today beside who AI cites today), plus one visual (`CompareBars` or `TrafficMap`) showing how the company stacks up against its main rivals on citations and non-brand traffic, and a short note on **whether AI gets the company's product facts right** (pricing, plans, features, limits). Never dump raw fan-out strings or bare `6/0/4/2` tables here.
3. **Where search traffic lands, and whether it converts:** `TrafficMap` (and 24-month trend when it tells a story) showing non-brand share and whether search and AI visits reach pages that can turn into sign-ups or dead-end on brand, docs or off-topic pages.
4. **What to do first (numbered action sections, closest to revenue first):** break the concrete fixes into clear, scannable sections rather than one long narrative:
   - **Product pages and revenue lines first:** show missed buying searches (`KeywordTable`) and put every suggested title and meta description rewrite into one tabbed `SearchResult` (`pages` prop), with the key buyer facts each page should state in plain HTML (including repeated fan-out sub-questions as sections on that page). Include portfolio/sister-site cross-links when the company owns multiple domains.
   - **Honest comparisons and alternatives:** show the `"vs"` and `"alternatives"` buying searches competitors win today in `ActionCards` or `KeywordTable`, proposing real head-to-head pages (tested trade-offs) and `/alternatives`-style pages (honest ranking of rivals with the company in a separate "Where \<Company\> fits" callout).
   - **Next wave: expert domain knowledge, original data and free tools (to ~20 content ideas total):** explain how the company becomes the brand AI answers cite as the category leader once the first commercial pages ship, pairing its own unique engineering/domain expertise and first-party data with the real searches and formats buyers already use. Highlight flagship data studies or tool-intent free tools in `ActionCards`, and list the full next wave in a sortable `KeywordTable` (page idea/topic, kind/funnel stage, US search volume, and the direct rival ranking today) so the teardown delivers around 20 concrete page ideas in total. Keep programmatic pages as a selective, later call.
   - **Off-site mentions, link-gap outreach and fact consistency:** show 5 to 8 live-verified editorial pages linking to direct rivals without mentioning the company in a `UrlMap` (DR badge, exact path, rivals covered and gap note), alongside updating stale third-party profiles, directories, reviews and cited lists so every source AI reads repeats the same current facts.
   - **What agents can read and specific `seo crawl` fixes (compact checklist):** use a compact `UrlMap` (`Pass` rows first giving credit for what's right, then `Fix` rows for real, live-verified crawl findings specific to the company with the exact page and fix, such as missing `.md` copies, thin Markdown pages, or canonicals verified missing in both HTML and HTTP `Link` headers). Always frame `llms.txt` and Markdown copies as what agents can read, never a way to win citations, and never pad with generic best practice.
5. **The plan and conversion checks:** under a heading that states what the company gets in plain words (for example "What I'd change to win AI answers and developer sign-ups"), never a bare "The plan": every change as a numbered list (`PlanSteps`, no "Agent 1" labels), then how to check results (`PlanSteps` with `marker: "Day 0"`, `"Day 3"`, `"Day 7"`, `"Day 14"`, `"Day 30"`). Measure real outcomes: indexing, product and comparison impressions, **sign-ups and conversions by page type and from AI assistants** (in Google Analytics, Clicky or Simple Analytics via SEO Skill), Google AI Overviews and AI Mode clicks, rerunning the fixed AI question set (noting margin of error), and checking whether AI answers now state the product facts accurately. No implementation timelines, sprints or parallel-agent hype.
6. **Get the changes seen quickly:** Index My Site (`https://indexmysite.app/`, or `seo_submit` on a paid SEO Skill plan, plus free IndexNow for Bing and Copilot) for changed, retitled and redirected URLs.
7. **How I ran this:** one prompt for the reader's agent, not setup steps or terminal commands. Wrap the audit prompt as `<CodeBlock prompt value={taskPrompt(`...`, 'research', true)} />` (import `taskPrompt` from `@/content/setup-prompts`). In the prose above it, explain that SEO Skill sets up the free hosted MCP and CLI crawl automatically, new accounts get $1 of free research credit once Search Console is connected (or can connect their own DataForSEO or Ahrefs key on `/account`, never in chat), and running it on their own site adds what an external teardown cannot see: real Search Console clicks including AI Overviews and AI Mode, conversions by page type, AI assistant referral sign-ups, weekly AI share-of-voice tracking, monthly AI fact-checking, and the free [AEO readiness checker](/tools/aeo-readiness-checker) and [reverse-engineer tool](/tools/reverse-engineer-seo). No disclosure line: it's a product site, so readers can see we build the tools.

Rules that came from Ian's reviews:

- Pure AI search and SEO tied to revenue and conversions. No vanity traffic wins.
- Refer to pages by name ("their pricing page"), not bare paths, in prose.
- A strong claim stays when it is specific and the numbers sit next to it. Portable puffery goes.
- Name a fix the company can act on, with an example from their own site.
- Report AI answer counts by engine and by kind of question. Never add engines together into one "mentioned in X, cited in Y", and never blend database counts (`counts: true`) with live answers.
- Don't promise to close the gap between mentions and citations. Name the citations the company can win and the page or off-site placement that would win each one.
- Every recommendation must agree with `apps/web/POSITIONS.md`: pages serve the reader first; cover fan-out queries as sections on one topic page, never one page per fan-out query; never open an article with a stock "What is X?" definition added to rank (put follow-up questions in an FAQ at the end only when a buyer would ask them); treat visible dates and matching videos as heuristics; never sell `llms.txt`, Markdown copies, schema or WebMCP as ways to win AI citations (put them under what agents can read or Google rich results).
- Write every section so it makes sense if an AI answer quotes it alone (`seo lint` flags sections opening with "It" or "This is").
- The Day 30 check asks the exact same fixed AI questions again. Report a move only when it exceeds the sample's margin of error (about ±14 points at 10 questions, ±8 at 30) or when a specific new page is now cited.

## 4. Exhibits

Every exhibit must show something the prose can't: what AI answers actually say, which pages, who ranks, where traffic lands, what changes. Use `SummaryStats` once at the top for the four headline numbers (2×2 grid); never scatter extra stat cards or decoration through the post. All stay inside the prose column. Components (in `apps/web/src/components/blog`, available in posts without imports):

| Component | Use it for |
|---|---|
| `SummaryStats` | Four headline numbers in a 2×2 grid at the top of a teardown |
| `PromptCard` | One buyer AI prompt: prompt header over 2 columns (company today vs who AI cites today) with plain verdicts |
| `ActionCards` | Structured 1- or 2-column recommendation cards with metric pills and target outcomes |
| `TrafficMap` | Where a site's search traffic lands, by kind of page |
| `CompareBars` | Ranking sites or pages by one number |
| `VerticalBars` | A number over time, with markers for events |
| `TrafficCurve` | Several series over time |
| `KeywordTable` | Searches with volume, difficulty, who ranks and the company's position |
| `SerpLadder` | Who ranks for one search, and where the company would slot in |
| `PageGrid` | Every page on a site, grouped, with the ones that matter lit |
| `UrlMap` | A set of URLs and what to do with each (keep, 301, fix) |
| `SearchResult` | How one or more pages look in Google (`before`/`after` for one page, or `pages` toggle for several pages in one block) |
| `BrowserFrame` | What a visitor sees at an address: tab title, address bar, status and the page |
| `TitleSheet` | Title tags across many pages, with length, duplicates flagged and the fix; sortable |
| `BeforeAfter` | Code, redirects, headers or link markup before and after a fix |
| `PlanSteps` | The numbered action plan, and the Day 0 to Day 30 checks |
| `Callout`, `Exhibit` | Short summary ("The short version") or anything else wrapped in the same panel |

### Pick the exhibit for each finding

When a draft names a concrete thing a reader could look at, show it; don't only describe it. After writing each finding, ask which component lets the reader see the problem and the fix at a glance:

| The finding is about | Show it with |
|---|---|
| The four headline numbers at the top of the teardown | `SummaryStats` (2×2 grid) followed by a `Callout` ("The short version") |
| What ChatGPT, Gemini, AI Mode or AI Overviews answer on a buyer prompt | `PromptCard` (one card per prompt, company today vs who AI cites today; never invent an unmeasured after state) |
| Title tags and meta descriptions on one or more product pages | `SearchResult` (`pages` prop when rewriting 2+ pages so all rewrites live in one tabbed block) |
| Titles across many pages, duplicates or a template pattern | `TitleSheet` |
| Structured recommendations (comparison pages, off-site targets, original research plays) | `ActionCards` |
| What a visitor gets at an address (soft 404, wrong page, sign-in wall) | `BrowserFrame` |
| A redirect chain, status code, canonical, robots line or header | `BeforeAfter` with the request and response in a `<pre>` |
| Markup or a link that changes | `BeforeAfter` with `code` |
| Many URLs and what to do with each, or live link-gap outreach targets | `UrlMap` (use DR badges such as `DR 90` on outreach rows so readers see authority at a glance) |
| Which pages on a site matter, or how many are missing | `PageGrid` |
| Who ranks for a search, and where the company would fit | `SerpLadder` |
| Searches to target, or the second-wave ~20-idea content roadmap | `KeywordTable` (keep to 4 columns max and at most two names per rival cell so phones never overflow) |
| Traffic over time, or one number across sites | `VerticalBars`, `TrafficCurve`, `CompareBars` |

Write the exact current value from the live site and the exact proposed value, so the reader can copy the fix. If no component fits a finding that needs a visual, say so in the report back, and don't force a poor fit.

Multi-line HTML for `BeforeAfter` goes in an `export const` at the top of the post. JSX attribute strings can't hold `\"`; use `&quot;`. When an exhibit quotes the company's own copy and it trips `seo lint` (a dash in a real title), put `// seo-lint-ignore dash` on the line above that prop or row.

Data and layout limits in the components:

- **`KeywordTable`:** keep a "who ranks" cell to two names, or the table scrolls sideways on phones.
- **Two columns at most (`apps/web/AGENTS.md`):** never add custom 3-column grids (`grid-cols-3` or more) at any width, and keep sentence case everywhere (no uppercase eyebrows or labels).

Check every exhibit in the dev server (`amp orb service start blog-dev --command 'cd apps/web && pnpm exec astro dev --host 127.0.0.1 --port $PORT' --portal` if it isn't running; drafts render only there) at desktop and phone width, light and dark, with screenshots inspected. With agent-browser:

- `set viewport 1280 900 2` and `390 844 2` for the two widths, and `set media dark` for dark mode (the site follows the system setting).
- Scroll each exhibit into view and wait a second, because exhibits fill in on scroll. If it still captures empty, run `document.documentElement.classList.remove('motion')` first so every exhibit shows its final state.
- Capture the viewport, not the element: element captures below the fold come out blank.
- Click every page tab in a multi-page `SearchResult` and the second tab of each `BeforeAfter` and capture those too. `PlanSteps` renders as `ol.plan-steps`, not a figure.

## 5. Gates before Ian sees it

1. The post renders in the dev server with no errors (a broken JSX attribute passes lint but crashes the page) and screenshots at desktop (1280×900) and phone (390×844) in light and dark mode are inspected.
2. `node dist/cli.js lint apps/web/src/content/blog/<slug>.mdx` shows 0 errors and 0 warnings. Read every "to review" item (`absolute` and standalone-section items especially) and change any line that fails the question.
3. **Cut pass (~2,500 rendered words):** Count words on the rendered article content (not MDX props). Read every paragraph and ask whether it delivers a finding, a number or an action; cut anything that restates a card or table, background, hedges or filler.
4. Every number traces to `sources.md`, and no run or research dates appear in post prose or exhibit captions.
5. **Sceptical subagent review (`apps/web/AGENTS.md`):** Before publishing (and before Ian's review of a finished draft), hand a separate subagent that has not seen the drafting the draft, `apps/web/POSITIONS.md`, live posts on the same topic, and `sources.md`. Do not tell it the post is right. Ask it to flag any claim that contradicts `POSITIONS.md` or another live post, goes further than its source, gives a number without a source, recommends advice another post argues against, or singles out or dissects a working tactic whose public exposure could hurt the company (such as a list page carrying most of their traffic or an outsourced AI answers hub). Fix every finding or record why it stands before publishing.
6. `pnpm build`, `pnpm typecheck`, `pnpm test` and `pnpm lint` pass, and the post stays out of `dist` and the sitemap while `draft: true`.

## 6. Feed it back into SEO Skill

Every audit finds things the product could do for anyone. Before Ian's review, list them at the end of `.amp/in/research/<slug>-<date>/sources.md`:

- a check you ran by hand that every site would benefit from (it belongs in `seo crawl`, `seo page` or a report)
- a command that refused, broke or needed a workaround (log it in `docs/known-issues.md`)
- data you pulled from a provider directly that `seo research` should return

Then raise the list with Ian. Only changes any SEO Skill user would want go into the product; research helpers for these posts stay in this skill.

## 7. Ian's review

Turn the post into Markdown with `node .agents/skills/writing-how-id-grow-posts/scripts/mdx-to-markdown.mjs apps/web/src/content/blog/<slug>.mdx` and publish it as an Amp document artifact titled "Draft: How I'd grow <Company>" in the folder "How I'd grow". Include the proposed `@seoskilldev` X post text at the end of the draft document so Ian can review it alongside the post. Read the artifact's comments before each update, and reply to each comment you address.

## 8. Publish and launch

Only after Ian approves the post:

1. Before merging, re-pull the headline numbers and recheck that the issues are still live. Update anything that changed.
2. Ship on the weekly cadence: set `date` to the day it ships and `draft: false`, run all four repo gates, and ship through a PR to `main`.
3. Submit the post URL to Index My Site once it's live.
4. The company-tagging X post goes out from `@seoskilldev`, never from Ian's personal account, and nothing goes into Typefully for Ian. Keep the X post text in the Amp draft document, written to `@seoskilldev`'s rules (short bullets, no colons anywhere outside `https://`, standalone post, aiming for roughly 80 words or fewer): `How I'd grow @handle with SEO` (using `x.company`), a blank line, one short line stating the AI search and revenue upside with a number, a blank line, 2 to 4 short bullets (`- `) that each carry a specific number from the published post and lead with the AI search finding (no colon-led labels and no `What I found:` heading), a blank line, and a plain closing line with no colon followed by the bare link `https://seoskill.dev/blog/<slug>` (no utm parameters). Every number must appear in the published post. Lint the X post text as a `.md` file with `seo lint` (0 errors and 0 warnings; `.txt` flattens bullets). X builds the card from the post's cover. Only once the live post returns 200, send the approved X post text and live URL via `send_thread_message` to the `@seoskilldev` scheduling thread (`T-01a2417b-b65b-77b7-b998-8ffa593be80a`, https://ampcode.com/threads/T-01a2417b-b65b-77b7-b998-8ffa593be80a) so that thread schedules it.
