# The SEO loop in detail

`seo_next` returns full instructions for the step that is due, so follow those first. This file explains how the loop fits together, so you can explain it to the person, pick up where it left off and build routines around it. Each part uses the MCP tool names, with the CLI flag in brackets where it differs.

## The steps

- Business context. When a site has none, or it is more than 90 days old, the step researches the business from its site and reviews and writes the context with the person.
- Unblock pages. Crawl problems and Google index problems that stop pages from ranking or being found.
- Improve the pages that rank. Quick wins, low click-through rates and striking distance searches, with pages that bring Google Analytics key events from Organic Search first, then the conversion pages, then comparison searches such as vs and alternatives.
- New pages and links. Buying searches the site has no page for, comparison pages, a free tool the buyers search for, and sites to earn links from. This comes about once a month beside improving the pages that rank, and when the earlier steps are clear.

Above any step, `seo_next` warns when the site's clicks in the last 28 final days are at least 40% below the 28 days before. Tell the person before you start the step, and offer to look into the drop first.

Beside the due step, `seo_next` also brings the monthly check of what AI answers say about the business, internal links to add to new pages, approved pages still waiting to be built, and local search for a local business. Each step shows at most 5 jobs. The rest wait for the next call.

## The business context

The business context is one Markdown document per site that every step reads. Its sections are what it sells, one sentence, who buys it, why buyers choose it, what counts as a conversion, goals, conversion pages, brand names, competitors, category searches, tracked searches, AI questions, customer questions, buying words, markets, page types, local business, voice and notes. Steps add their own sections as the work goes on, such as pages to build and searches decided for this site.

- Show the person the context before you save it with `seo_next` and context. Saving replaces the whole document, so keep every section you did not mean to change word for word.
- Call `seo_next` with history true to read the saved context and its earlier versions without changing anything. Restore puts an earlier version back, only after the person agreed.
- Save AI questions with `seo_next` and questions, word for word, only after the person approved them.
- `seo_account` with competitors replaces the competitor list, which the weekly site audit, AI answer checks and cited pages all read.

## The issues list

`seo_report` with section issues checks the site again and keeps a list of what it found. Each issue has an id, the latest check and what the person marked it. `seo_next` runs these checks itself when the list is more than a day old.

- Record what the person decided with `seo_report` and mark started, fixed, dismissed or superseded, plus issues with the ids (`--mark`, `--issues <id>,<id>`). For an idea of your own with no id, such as a search for a new page or a site to pitch, pass suggestion with the search or URL instead.
- Started can carry the pull request URL as note. A page URL suggestion marked started is a page the person pitched for a link, and each check reads it about once a week to see whether it links to the site.
- Dismissed and superseded need the reason as note. The list does not suggest them again for that site.
- Fixed is the person's word. The list still says when the check finds the problem.
- When you mark fixed (or started, once it is live), pass live_on with the day the change went live, such as the day it deployed (`--live-on <day>`). A change marked started with live_on keeps it when you later mark it fixed.
- A fixed page gets its Search Console clicks and impressions for the 7, 28 and 56 days after the day it went live, or after the day it was marked fixed when no live_on was given, against the same days before. Treat 7 days as an early warning and judge the change at 28 days.
- An internal link marked fixed gets the 28 and 56 day results of the page it points at.
- The hosted server, and a CLI linked with `seo login`, keep the list with the account for every site. An unlinked CLI keeps it on this machine.
- If the person has a list saved from before, such as .seo/issues.json, pass its contents once as saved to carry its marks over.

## Changes made outside the loop

Record a change that went live outside the loop with `seo_report`, mark fixed, suggestion set to the page URL and live_on set to the day it went live (`--mark fixed --suggestion <page URL> --live-on <day>`). SEO Skill then judges it after 28 days like any other change.

When you publish a page, record it with `seo_report`, the site, published set to its URL and live_on set to the day it went live (`--published <URL> --live-on <day>`). When you set up a redirect, pass redirects as `<old URL> -> <new URL>` instead. Each is checked live first. Section history lists them, with the published dates pages state and the pages and redirects the weekly site audit found for the first time. This needs the account: the hosted server, or a CLI linked with `seo login`.

## Progress since the baseline

`seo_report` with section progress shows how far the site has come since its baseline, the first weekly point saved after the business context. It covers brand, non-brand and category searches, conversion pages and their index status, tracked searches, conversions from each connected analytics tool, and the tracked searches' Google positions and AI answers, first check against latest. Use it when the person asks whether the work is paying off.

## AI answers and the searches behind them

The AI questions in the business context are the ones `seo_research` with ai_answers asks ChatGPT, Gemini, AI Mode and AI Overviews. `seo_report` with section cited-pages then lists the pages those answers cite, which ones mention competitors and leave the site out, and the questions competitors win.

ChatGPT answers also show the searches ChatGPT ran before answering, called fan-out. The other engines do not report theirs. Judge a search by how often it comes back across checks and questions. Cover a search that keeps coming back with a section on an existing page, and give a group of related searches one page between them.

## Social profiles

For a social profile in Search Console, such as an X, YouTube, Instagram or TikTok account, `seo_next` returns the profile loop. It lists the posts Google shows in AI Overviews and AI Mode with their AI share and searches, posts with web demand and little AI reach, searches to post about next, AI reach that moved, and which kind of post AI shows.

## Autopilot

Autopilot runs the loop on a schedule in the person's own agent. Only after the person says yes, call `seo_next` with autopilot true (`--autopilot`). Agree the cadence and what may merge without them, then set up the scheduled run with the agent's own scheduler and the run prompt exactly as the tool gives it. A scheduled run never picks or changes the plan, buys a top-up or adds a site to the weekly site audit. It puts the question in its summary for the person to answer.
