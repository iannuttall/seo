# Reports and the person's own data

Use this file to pick the report or data call that answers a question. The tool descriptions list every option.

## The main report

`seo_report` with a site returns the overview and each section's count and top rows. Ask for one section with section, page through rows with detail rows and offset, and ask for detail full only when you need every field. Without a site it sums up last week across the sites in the weekly site audit and names the site to ask about next.

The overview compares the site's clicks, impressions, CTR and position with the previous period, by device, with the top pages and queries. It adds Google Analytics sessions, image, video, News, Discover and Google Lens clicks, Google's own clicks and impressions from AI Overviews and AI Mode, brand against non-brand, and each market saved in the business context. Devices and countries whose impressions look automated are named and left out of the page sections.

## Which section answers which question

- Traffic fell or rose suddenly. Use traffic-drop, which finds the day a lasting change started and the Google updates within 3 days of it, and compares the last 24 finished hours with the same hours a week earlier, for a drop today or yesterday.
- A Google update may have hit the site. Use google-updates. `references/indexing.md` explains how to report it.
- Pages that could get more clicks soon. Use quick-wins for positions 4 to 10 with a CTR below the site's own curve, and striking-distance for searches just outside the top positions.
- Titles and snippets to rewrite. Use low-ctr for positions 1 to 4 with a CTR below the site's curve, and high-ctr for the site's own examples that beat it.
- Pages stuck on page two. Use second-page for pages at positions 11 to 20 and their searches.
- Pages losing clicks over time. Use content-decay.
- Two pages competing for one search. Use cannibalization, which gives each page's share of the impressions.
- Searches shaped like AI conversations and agent searches. Use ai-queries, a heuristic grouping of long, chat-like and follow-up queries.
- Images. Use image-search, which checks the top 20 image pages live for alt text, file names and `og:image`.
- Bing beside Google. Use bing, which needs Bing Webmaster Tools connected.
- What to fix, kept between sessions. Use issues. `references/loop.md` covers marking them.
- Whether the work is paying off. Use progress.
- Which pages AI answers cite, and where competitors are cited and the site is missing. Use cited-pages after an AI answer check.
- Pages to merge, improve, cut or keep. Use prune, which lists pages with no Google clicks in 90 days. Change no page until the person approves that URL.
- A teardown of any site, such as a competitor. Use teardown only when the person asks to reverse-engineer a site or write a full review of one. It returns the brief and the research calls to make.

## One page, one date, raw rows

- `seo_page` gives everything for one URL, with live status, title, description, H1, canonical and robots, Google's index status, the page's queries against the previous period and Core Web Vitals from real Chrome users. For a URL outside the person's Search Console, such as a competitor's, it gives the live facts and Core Web Vitals only. Use it to check every change once it is live.
- `seo_compare` compares equal periods before and after a date, such as a release or a Google update. It gives a verdict on when the level changed and whether the change is beyond normal swings, with the pages and queries that moved, analytics beside it and the Google updates in the window. pages narrows it to URLs that contain some text, such as /blog/.
- `seo_data` gives raw rows for questions the report does not answer. It reads Search Console with any dimensions, filters and regexes, Google's own AI Overviews and AI Mode numbers, branded and non-branded searches, Google Analytics landing pages, the terms people search for on the site itself, sessions sent by AI assistants such as ChatGPT and Perplexity, Bing rows, Clicky and Simple Analytics.

## Reading the numbers

- Search Console dates follow the Pacific time zone and stop at the last day of final data, so the newest few days are left out on purpose. For those days, use `seo_data` with the hour dimension: the last 10 days, each hour beside the same hour a week earlier. Never read an hour marked unfinished as a drop.
- Keep each source's own metric names. A Clicky visit, a Simple Analytics visitor and a Google Analytics session are different counts.
- A section with few rows can mean little data. Say how much data a finding rests on.
