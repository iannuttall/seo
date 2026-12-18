# Indexing and Google updates

## The weekly indexing check

`seo_index` inspects known URLs in a fixed order, starting with pages that lost their clicks, then Search Console pages by clicks, the sitemap and the rest. It checks 100 by default and labels each of Google's reasons fix, check, expected or indexed from a live check. In the CLI or the local MCP server, max_urls (`--max-urls`) asks for more, up to today's quota. Saved inspections up to 7 days old are reused, so paging or detail full costs no quota.

1. Run it once for a baseline and keep the full result (detail full).
2. Run it again each week with the same number of URLs.
3. Compare the two by URL and reason. A new reason, or a URL that moved to fix, is what to report.

The tool keeps no history, so you store the results. Once this runs each week, the person can turn off Search Console's indexing emails. For one URL from such an email, call `seo_page` with that URL.

404s in Search Console are normal and do not hurt rankings. Act only on the ones labelled fix. Never block removed URLs in robots.txt, and never redirect them to the home page.

## Whether a Google update hit the site

Call `seo_report` with section google-updates. It compares the days of the latest ranking update with the same number of days before it and says whether the change is outside the site's normal movement. end_date (`--end-date`) picks an earlier update. Report the result as timing only, because the dates alone can't show what caused a change. To see which pages and queries moved, call `seo_compare` with the day the change started.
