# Crawls, links, copy and new sites

## Technical crawls

Crawls run with the CLI on the person's machine and need no sign-in, so they work on any public site and on local and staging sites too. The hosted server has no crawl tool.

- Run `seo crawl --url <url>` for a site crawl of up to 500 pages by default. `--max-pages` reads up to 10,000.
- For a large site, start with `seo crawl --sitemap-url <url> --health`, a fast pass over the sitemap's status codes and redirects.
- `--mode page` checks one page, `--mode list` with `--urls` checks a list, and `--mode sites` checks robots.txt, the home page and llms.txt for up to 1,000 sites.
- Add `--site` with the Search Console property to join each page's clicks, and `--json` to read the result. `--format csv`, html, markdown or junit write it in other shapes, and `--fail-on` makes a crawl fail a build.
- `seo crawl --help` lists the rest, such as include and exclude patterns, JavaScript rendering and fetch rate limits.

An audited site also gets a weekly crawl on the hosted server, which `seo_next` and the issues list read.

## Internal links

`seo_internal_links` finds links to add across a site, or to one page with url, each placed in a real sentence. On the hosted server it crawls the site in the cloud, needs a plan, and asks how many pages to read before a big run. Call it again a minute or two later for the result, which costs nothing. The result starts with the conversion pages in the business context and how many pages link to each, then the links to add, then the pages nothing links to. In the CLI, `seo internal-links --site <site>` crawls on the person's machine.

## Checking copy

Run `seo_lint` on every draft, title and description before you show it. It flags lines that read as AI-written, weak copy and SEO limits such as title and description length, each with a fix.

- The format comes from the file name. A preset picks the rules for blog, landing, docs or meta copy.
- only ["ai"] limits it to AI writing patterns and leaves out house style such as dashes.
- Review items are judgement calls. Change a line only when it fails the question the item asks.
- url checks the main content of a live page.
- example with a site and page type returns a free annotated page to plan or review against.

## Sending pages to search engines

`seo_submit` asks search engines to crawl pages after a change goes live. IndexNow is free and reaches Bing, Yandex, Seznam, Naver and Yep. Google doesn't take part in it, so pages for Google go through Index My Site, which costs money. `references/account.md` covers the costs. Submitting asks for a crawl and can't make Google index a page, so fix redirects, noindex, errors and canonicals first.

## Building a new site

The CLI builds a new data-driven site on Astro and Cloudflare, one step at a time.

1. Run `seo site new <folder>` to copy the starter.
2. Run `seo site guide <step>` for each step in order, which are setup, market, data, plan, build, golden-page, writing, scale, launch and grow.
3. The build runs `seo site check`, which fails on any rule the site breaks.
