---
name: seo
description: Autonomous SEO and AI search (SEO, AEO and AI SEO) for SaaS and B2B teams, run by their AI agent. A free Google Search Console MCP server and CLI that reads your real Search Console, Google Analytics, Bing Webmaster Tools, Clicky and Simple Analytics data, plus DataForSEO and Ahrefs keyword research and AI answer checks across ChatGPT, Gemini, AI Mode and AI Overviews. Use it for any SEO, AEO or AI SEO question, such as getting found in Google and mentioned in AI answers, buying searches, why Google traffic or clicks dropped, quick wins, low CTR, striking distance keywords, content decay, keyword cannibalization, indexing and URL inspection, one page's queries, Google update impact, the questions people ask AI that show in Search Console, competitor keywords, backlinks and link gaps, technical SEO crawls, redirects, internal links, client SEO reports and building a new programmatic SEO site. Returns facts from your own data, never guesses.
---

# seo

`seo` reads Search Console, Google Analytics, Bing Webmaster Tools, Clicky and
Simple Analytics data, crawls sites, checks live pages, and gets keyword and
backlink data from DataForSEO or Ahrefs.

Use the MCP tools when they are connected (hosted at
`https://seoskill.dev/mcp`, or local with `seo mcp serve`). Otherwise use the
CLI: `seo`, or `npx -y seo`. Add `--json` for JSON.

`seo crawl --url <url>` needs no sign-in and works on any site, local and
staging too. The other commands need the person's data: `seo login` prints a
link for them to approve, then run it again.

| CLI | MCP tool | Returns |
|---|---|---|
| `seo next --site <site>` | `seo_next` | The next step in the SEO loop for the site, with its jobs; start here when asked to work on a site's SEO |
| `seo report --site <site>` | `seo_report` | Search Console overview and sections; with no site, last week across the sites in the weekly site audit; `--section teardown` when asked to reverse-engineer a site or write a teardown of any site |
| `seo page --url <url>` | `seo_page` | One URL: live page, index status, queries, Core Web Vitals from real Chrome users |
| `seo compare --site <site> --date <date>` | `seo_compare` | Before and after a date, with Google updates |
| `seo index --site <site>` | `seo_index` | Google's indexing reasons, labelled, and pages that lost their clicks |
| `seo submit <url...>`, `--indexmysite` | `seo_submit` | Ask Bing and others to crawl pages (IndexNow, free, after `seo submit key <site>`), or send them to Google with Index My Site (the plan's usage at $0.10 a URL, or the person's own credits once connected; quote first, send with `--yes` or `confirm: true` only after they agree) |
| `seo research <action>` | `seo_research` | Keywords, keyword ideas, SERP (organic position, mobile), SERP overlap and keyword clusters for a page plan (`serp_overlap` with 11 to 1,000 keywords), whether Google indexed any URL (`index_check`), top pages, competitors, backlinks, pages by backlinks, link gaps, AI answer citations, link and listicle targets (`--pages`, or `ai_answers` with competitors), local search from a city (`--location`) with the local pack, Google Maps rank grids (`maps_grid`) and Google Business Profile comparisons (`business_profile`), for a site, subfolder (`example.com/blog/`) or page; provider optional; next pages are free for a day |
| `seo data --site <site>` | `seo_data` | Raw Search Console, Bing, Clicky, Simple Analytics or Google Analytics rows, including the site's own search terms |
| `seo crawl --url <url>` | `seo_crawl` | Technical issues across a site |
| `seo internal-links --site <site>` or `--url <url>` | `seo_internal_links` | Links to add across a site, or to one page |
| `seo lint <files>` or `--url <url>` | `seo_lint` | Lines in a draft, title, description or live page that read as AI-written, each with a fix; `--only ai` for AI patterns alone; no sign-in |
| `seo feedback` | `seo_feedback` | Send a bug or idea about these tools, with your proposed fix, to the maintainer; show the person the text and send only if they agree |
| `seo sites` | `seo_sites` | The properties the person can read, and their plan's usage left |
| `seo account` | `seo_account` | Everything the account page does: connections, audited sites, alerts, plan and billing. `connect` returns a link where the person signs in or types a key. Never ask for a key, password or token in the chat |
| `seo site new <folder>`, then `seo site guide <step>` | CLI only | Build a new data-driven site on Astro and Cloudflare, one step at a time. Its build runs `seo site check` |

Each result ends with the command to run next. Start small and ask for more:
a site, then a `--section` (`section`), then `--detail rows` or `full`.
`seo <command> --help` shows the options.

## The SEO loop

When the person asks you to use `seo` or improve a site's SEO without a
narrower question, run `seo next`. It keeps the site's business context
(what it sells, who buys, conversion pages) and its issues list, and returns one
step, such as research the business context, unblock pages, improve pages that rank,
or plan new pages and earn links. `--history` (`history`) reads the
saved context and its earlier versions without changing anything;
`--context` only saves. Do the step's jobs, ask the person before anything goes
live, check each live change with `seo page --url <url>` before you mark it
fixed, mark each job, then run `seo next` again. The project's own rules come first, so a job that breaks one is
dismissed with the rule as the reason.

SEO Skill judges a page change after 28 days, so `seo next` lists jobs on a
page changed in the last 28 days last, with the day it changed. Do the
others first unless you have a good reason, and give it in the pull request.
Record a change made outside the loop with
`--mark fixed --suggestion <page URL> --fixed-on <day>`. To run on a
schedule, use the run prompt from `seo next --autopilot` (`autopilot`) as
written.

AI answers to the site's questions also show the searches ChatGPT ran
before answering (fan-out); the other engines do not report theirs. Judge
a search by how often it comes back across checks and questions, never
by one answer, and cover it with a section or a page for a group of
them, never one page per search.

## Issues kept between sessions

`seo report --site <site> --section issues` (`section "issues"`) checks the
site again and keeps a list of what it found, each with an id, the latest
check and what the person marked it. Record what the person decided with
`--mark` `started`, `fixed`, `dismissed` or `superseded` with `--issues
<id>,<id>`, or `--suggestion "<search or URL>"` for your own idea (`mark`,
`issues`, `suggestion`, `note`). Dismissed and superseded need the reason as
`note` and are not suggested again for that site. "Fixed" is the person's
word; the list says when the check still finds it. The hosted server, and a CLI linked with
`seo login`, keep the list with the account, for every site; an unlinked CLI
keeps it on this machine.
If the person has a list saved from before, such as `.seo/issues.json`,
pass its contents once as `saved` to carry its marks over.

## Google updates

When the person asks whether a Google update hit the site, run
`seo report --site <site> --section google-updates` (`section
"google-updates"`). It compares the latest ranking update's days with the
same days before and says whether that is outside the site's normal
movement. `--end-date` (`end_date`) picks an earlier update. Report it as
timing, never as the cause.

## Indexing reasons each week

`seo index` inspects known URLs in a fixed order (lost-click pages, Search
Console pages by clicks, the sitemap, the rest), 100 by default, and labels
each Google reason fix, check, expected or indexed from a live check. In the
CLI or local MCP, `--max-urls` (`max_urls`) asks for more, up to today's
quota, and reuses saved inspections up to 7 days old, so paging or `--detail
full` costs no quota. Run it once for a baseline and keep the full result (`--detail full`).
Run it again each week with the same number and compare by URL and reason. A
new reason, or a URL that moved to fix, is what to report.
404s in Search Console are normal and don't hurt rankings, so act only on the
ones labelled fix, and never block removed URLs in robots.txt or redirect them
to the home page.
`seo` keeps no history, so you store the results. Once this runs weekly, the
person can turn off Search Console's indexing emails. For one URL from such an
email, run `seo page --url <url>`.
