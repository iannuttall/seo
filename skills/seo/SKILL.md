---
name: seo
description: Fix your SEO and win customers from Google, ChatGPT and AI search (SEO, AEO and AI SEO), run by your AI agent for SaaS and B2B teams. A free SEO and Google Search Console MCP server and CLI that reads your real Search Console, Google Analytics, Bing Webmaster Tools, Clicky and Simple Analytics data, plus DataForSEO and Ahrefs keyword research and AI answer checks across ChatGPT, Gemini, AI Mode and AI Overviews. Use it for any SEO, AEO or AI SEO question, such as getting found in Google and mentioned in AI answers, buying searches, why Google traffic or clicks dropped, quick wins, low CTR, striking distance keywords, content decay, keyword cannibalization, indexing and URL inspection, one page's queries, Google update impact, the questions people ask AI that show in Search Console, competitor keywords, backlinks and link gaps, technical SEO crawls, redirects, internal links, client SEO reports and building a new programmatic SEO site. Every answer shows the data and dates behind it.
---

# SEO Skill

Fix your SEO and win customers from Google, ChatGPT and Claude.

With this skill you find where Google and AI answers send the person's buyers to competitors, then fix their pages to win those buyers back, build the pages they're missing and find the sites that link to competitors but not to them.

You work from the person's own Search Console, Google Analytics and Bing data, a crawl of their site, keyword and backlink research, and what ChatGPT, Gemini and Google's AI answers say about the business. SEO Skill supplies that data, a loop of steps, a list of what to fix and checks on whether each change paid off. You do the work, on a schedule if the person wants it on autopilot, and they decide what goes live.

It runs on the `seo` CLI and the hosted MCP server at https://seoskill.dev/mcp, with a free account the person creates by signing in with Google.

## Set up SEO Skill

Skip this when tools such as `seo_sites` and `seo_next` are in your tool list. Otherwise do each step yourself and stop only when you need the person.

1. If `seo --version` fails, install the CLI with `npm i -g seo`. Install Node.js LTS first if it is missing, and ask the person only when it needs their password.
2. Add https://seoskill.dev/mcp to this agent as a remote HTTP MCP server named seoskill, for every project, keeping its other servers. `references/setup.md` has each agent's command.
3. Start the agent's MCP sign-in for seoskill. The person signs in with Google, which creates their free account. Wait until it finishes.
4. Run `seo login` and show the person its link and code. They open the link, sign in with the same Google account and click "Link this machine". Then run `seo login` again.
5. Check that the agent lists seoskill as connected, and fix any error it shows.
6. Run `seo sites` and ask which site to start with. If it lists none, the Google account needs access to a Search Console property. Tell the person their plan and usage left from its last line.
7. Tell the person what to restart so the tools load, and give them a message to send afterwards that asks you to run `seo_next` for their site.

## Pick the tool for the request

- To work on a site's SEO, or when the person asks what to do next, call `seo_next` and follow the SEO loop below.
- For a question about search traffic, call `seo_report` with the site, then ask for the one section that answers it, such as traffic-drop, quick-wins, content-decay or cannibalization.
- Call `seo_page` for one URL, `seo_compare` for what changed after a date, and `seo_index` for Google's indexing reasons and pages that lost their clicks.
- Call `seo_research` for keywords, competitors, backlinks, link gaps, local rankings and whether AI answers cite or mention the site.
- Call `seo_lint` on every draft, title and description you write before you show it.
- Run `seo crawl --url <url>` for a technical crawl. It needs no sign-in and works on local and staging sites.
- Call `seo_internal_links` for links to add, `seo_submit` to ask Bing or Google to crawl pages, and `seo_data` for raw rows.
- Call `seo_account` for anything on the account page, such as connections, alerts, plan and billing.
- Run `seo site new <folder>` to build a new data-driven site with the CLI.

## Work through the SEO loop

`seo_next` returns the one step that is due, with its jobs and the call that marks each one done. The first step writes the business context with the person (what the site sells, who buys, its conversion pages and competitors). Later steps unblock pages, improve the pages that rank, find new pages for buying searches and earn links.

1. Do the step's jobs. The project's own rules come first, so dismiss a job that breaks one and give the rule as the reason.
2. Ask the person before anything goes live.
3. Once a change is live, check it with `seo_page` before you mark it fixed.
4. Mark each job with the call the step gives, then call `seo_next` again.

SEO Skill judges a page change after 28 days, so jobs on a page changed in that time come last. Do the others first unless you have a good reason, and give it in the pull request.

## Put the loop on autopilot

When the person wants the work to run without them, call `seo_next` with autopilot true and set up the run it returns with your own scheduler, such as a cron job or scheduled task. Build other routines from the same tools, such as the weekly indexing check.

## Report what the data shows

- Give the dates behind every number. Name missing, partial or capped data first, and never present it as a zero or an all-clear.
- Report a Google update that overlaps a drop as timing only, because the dates alone can't show what caused it.
- Never promise rankings, traffic, citations or revenue.
- Keep each source's own terms, and label research numbers as the provider's estimates.
- Start small. Ask for a site, then one section, and for more rows only when you need them.
- Never ask for a key, password or token in the chat. `seo_account` with connect returns a link where the person signs in or types it.
- Ask before any step that costs money, with the price the tool gives.

## Get help from the tools

- Each tool's description lists its options, and each result ends with the call to make next. Read them instead of guessing an option.
- Every tool is also a CLI command, such as `seo next --site <site>` for `seo_next`. Use the CLI when the MCP tools are not loaded, with `--json` for JSON and `seo <command> --help` for its options. Run `seo doctor` when the CLI or its sign-in misbehaves.
- When a tool fails, its error says what to do next, such as connecting an account or telling the person about a usage limit. Fix the input and try once more, and never invent the result.

## Report bugs and gaps

When a tool errors without saying why, contradicts another tool or the live page, or lacks something the task needs, draft a `seo_feedback` report with what you called, what happened, what you expected and the fix you propose. Show the person the text, leave out keys and site data they did not agree to share, and send it only if they agree. Then carry on another way.

## Reference files

Read one only when the task needs it. They sit next to this file, or at https://github.com/iannuttall/seo/tree/main/skills/seo/references.

- `references/setup.md` for each agent's setup commands and connecting more data.
- `references/loop.md` for the steps, business context, issues list, progress, social profiles and autopilot.
- `references/reports.md` to pick the report section or data call for a question.
- `references/research.md` for keyword research, content briefs, competitors, links, AI answers and local search.
- `references/site-work.md` for crawls, internal links, copy checks, submitting pages and new sites.
- `references/indexing.md` for the weekly indexing check, 404s and Google updates.
- `references/account.md` for connections, the weekly site audit, usage, limits and plans.
