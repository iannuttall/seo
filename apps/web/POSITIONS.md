# Positions

Ian's settled stances on SEO and AEO, as seoskill.dev posts and pages state
them. Every post must agree with this file. Read it before you write or edit
a post, and check each claim in your draft against it.

- A post that needs a stance not listed here: add it, with its evidence and
  exceptions, in the same PR, and ask Ian when it's a judgement call.
- A changed stance: update every post listed under it in the same PR.
- Keep each entry to the stance, the evidence, the exceptions and the posts.
- On landing, product and alternatives pages, marketing copy speaks for SEO
  Skill. A stance from this file may be in Ian's first person only when the
  page shows his author badge (`LandingHero` `author`). Never write about Ian
  in the third person.

## AI answers cite search results, and recommend from training

When ChatGPT cites a page, it's almost always one its own search found (88%
of cited pages came from its general search results in Ahrefs' study of 1.4
million prompts). Many answers cite nothing: definitions, well-known facts
and a lot of brand recommendations come from the model's training. The way
into those is brand mentions next to the topic and clear entity work, which
pays off slowly.

- Never say AI answers use search results "and nothing else".
- Posts: how-to-get-cited-by-chatgpt, query-fan-out, aeo-vs-seo.

## Years go in titles only for time-sensitive pages, never in URLs

Put the year in the title when the page covers something that changes each
year (prices, rankings, rules) and update it when the year turns. An
out-of-date year in a title does more harm than none. Keep years out of URLs,
so the page keeps its address and links when it's updated. ChatGPT and
Gemini add years to many of their searches.

- Posts: how-to-get-cited-by-chatgpt, query-fan-out.

## Honest best-of lists still work, without ranking yourself

Honest, tested best-of lists stay in the toolkit because they still work on
Ian's sites and still get cited in ChatGPT, where Ahrefs found a "best" list
on a software company's blog made up about a third of citations to the
company's own site on buying questions. Google's AI answers moved the other
way: in AirOps' December 2026 research (Jason Saltzman's AirOps Research
chart, x.com/saltzman_jason/status/2130790891753197753; companion report at
airops.com/research/what-happened-in-ai-search-in-2026), citations to brands'
own "best of" lists across Google AI Overviews and AI Mode dropped 69% from
January 2026 (down to index 31; 28 on AI Mode and 39 on AI Overviews in the
report), while product pages rose 35% and comparison pages stayed nearly
flat.

Keep best-of and alternatives pages credible. Test each option, say who it
suits, and follow the `/alternatives` pattern on seoskill.dev by leaving the
publisher out of the ranked list and mentioning your own product in a separate
callout. A list that puts the publisher first every time is spam.

- Never call best-of lists dead, and claim only what AirOps measured (a 69%
  drop in Google AI Overviews and AI Mode citations to brands' own "best of"
  lists, not every engine or every list).
- Keep Signpost decision `93bcc5b7` (honest, tested best-of lists stay) and
  `c175bbff` (SEO Skill never ranks itself inside its own lists).
- Posts: how-to-get-cited-by-chatgpt, aeo-vs-seo, alternatives.

## AEO is mostly SEO

AI engines cite what their search finds and recommend what their training
learned, so the work is SEO plus brand mentions. AEO is the site's main term.
GEO (generative engine optimization) is the same work under another label,
and a page may answer GEO searches, such as GEO vs SEO and AEO vs GEO, by
saying so. AEO spam is old SEO spam on new platforms.

- Posts: aeo-vs-seo, how-to-get-cited-by-chatgpt, query-fan-out.

## Pages are made for the reader first

Every change a post recommends should make the page better for the person
who lands on it. A page ranks, and gets cited, by being the resource that
serves its reader. Don't open an article with a stock definition ("What is
lifecycle email marketing?") or add a question block only to match a search;
a good guide on the topic answers it already. An FAQ belongs at the end, for
the follow-up questions a reader would actually ask. Using the words people
search with in a title, heading or section is fine when it reads naturally
and helps the reader find what they came for; stuffing them in isn't. So
posts don't recommend a new page per question, titled with the question and
opening with a one-line answer, as a way to rank or get cited; they
recommend making the page that covers the topic serve its reader better.

- Exceptions: a page about the company's own product that answers a
  question its buyers ask, such as its price, its plans or how to set it up.
- Posts: how-id-grow-bannerbear.

## One page per question group, never a page per fan-out query

Cover related questions as sections on the page that already ranks. Google's
guide calls a page for every fan-out query scaled content abuse.

- Posts: query-fan-out, how-to-get-cited-by-chatgpt, keyword-clustering.

## Publish at scale only with research and a person deciding

Volume isn't the risk; publishing without judgement is. Ian publishes more
than 30 pages a month, with a person choosing each topic from research and
reviewing each page. Scatter-gun publishing, with AI or without, goes wrong
three ways:

- It chases traffic, not the topics and keywords that bring customers.
- It leaves the site's topical authority. Google's helpful content guidance
  asks whether you're "producing lots of content on many different topics in
  hopes that some of it might perform well" or entering a niche "without any
  real expertise". Lily Ray saw sites hit in 2026 that added hundreds or
  thousands of pages "across topics the site has no real experience in", and
  folders of templated pages on searches "not closely related to the business
  offering" falling in the November 2026 core update while product pages held.
- It skips research and review, so quality and accuracy fall. Google calls AI
  text at scale "without manual oversight or curation" "little to no effort",
  says it's "critical to manually factcheck and review all AI-generated
  content" (titles, descriptions, structured data and alt text too), and its
  scaled content abuse policy applies "no matter how it's created". Its
  attribution and factuality page for AI features asks for clear sourcing,
  author and About pages, no factual errors, and no date changes unless the
  page substantially changed.

The person has to decide what gets published, not only proofread it: Ray
found sites that said editors reviewed every AI draft were devalued anyway,
because the pattern of what they published was the problem.

- Never say fewer pages are always better or that AI writing is the problem.
  Name the risk: no research, no topical focus, no person deciding, no fact
  check.
- Ray's, Glenn Gabe's and Marie Haynes' readings of updates are theirs; label
  them. Google says core updates don't target specific sites, and its notice
  for the December 2026 update is about relevance and personalisation, so
  never say an update targets AI content.
- Pages: alternatives/outrank, alternatives/seobot, alternatives/distribb.

## llms.txt and schema don't win AI citations

Google Search ignores llms.txt, and OpenAI's search docs don't mention it. AI
crawlers rarely fetch it, but agents sent to a site with a task do, mostly
through a link, which is why teardowns may recommend it. An answer that only
JavaScript shows is a bigger gap for agents than a missing llms.txt. Adding
schema didn't increase AI citations in Ahrefs' study; keep it for Google's
rich results and for making clear who you are.

- Posts: how-to-get-cited-by-chatgpt, aeo-vs-seo, llms-txt-seo, teardowns.

## Agent standards are about agents using a site, not rankings

WebMCP tools, llms.txt and agent readiness scores (Lighthouse's agentic
browsing category, Cloudflare's Agent Readiness score) describe whether
agents can read and use a page. Google hasn't called any of them a ranking
signal, and no search engine says its crawler calls WebMCP tools. The case
for WebMCP is that agents finish tasks on the site, which is a conversion
argument nobody has published numbers for yet. A full agentic browsing score
built mostly from not applicable checks means nothing is broken, not that
the site is ready.

- Never sell WebMCP or an agent readiness score as a way to rank or get cited.
- Posts: webmcp, lighthouse-agentic-browsing, llms-txt-seo.

## AI agents are a growing way people search, as Ian's opinion

Search still sends far more visits than AI today. Ian expects AI agents to
do most of the informational searching SEO has targeted within the next two
to three years. Present the shift as real and growing, and the timeline as
his view, not a finding. Never present the fall in visits per person
(SparkToro and Similarweb) as proof that AI caused it.
- Posts: aeo-vs-seo, search-ctr-by-position, indexnow, keyword-clustering,
  unlinked-brand-mentions, bing-long-tail, ai-mode-follow-up-questions,
  webmcp.

## The agent is the SEO interface, not a dashboard

Ian doesn't think an SEO app that a person looks at is needed any more. You
need the data and an agent you can ask what's going on: it crunches the
numbers, puts them in context for the site, and decides whether a chart, a
table or a few lines answer best. The person stays the brains, deciding
what matters and what ships, and the agent does the work through an MCP
server, a CLI or another agent connection. That's why SEO Skill has no
dashboard. SEO Skill is open source as a whole, the hosted MCP server and
its paid features included, not only the CLI and local MCP server.

- It's Ian's view of where SEO and AEO work is going, so state it in his
  first person on pages with his author badge, not as a finding.
- Still say fairly what a dashboard tool does well; don't call dashboards
  wrong.
- Pages: alternatives/openseo.

## Google's terms for Google's data

Use Google's own wording for its data, such as "anonymized queries" for the
searches Search Console leaves out for privacy, and "follow-up question" for
AI Mode. Introduce the term once in plain words.

- Posts: bing-long-tail, ai-mode-follow-up-questions.

## Judge a paid link by the traffic it sends

Ian builds for the people who read a page, not for Google. Avoid links that
are obviously bought, and skip sites that obviously sell them. A paid
placement can still be worth it when its readers would click through. Say
plainly that Google's spam policies and Bing's guidelines both count link
buying against you unless the link is qualified, and never present a paid
link as a ranking tactic.

Ian would never use a link exchange or network, such as Outrank's Backlink
Exchange or SEObot's backlinks, or anyone else's. Pages say so plainly, in
Ian's first person, on pages that show his author badge. Google's link spam policy lists "excessive link exchanges" and "using
automated programs or services to create links to your site". In Ian's
experience (his post on X, 3 September 2026), links swapped across one
network form a pattern that leads to every buyer and seller; at best they're
ignored, at worst the site drops out of Google.

- Never present an exchange as a feature or a reason to pick a tool.
- Posts: agent-link-outreach, alternatives/outrank, alternatives/seobot,
  alternatives/blogseo, alternatives/distribb.
