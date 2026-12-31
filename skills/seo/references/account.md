# Account, usage and plans

`seo_account` does everything the account page on seoskill.dev does. With no options it shows what the account has connected, the sites in the weekly site audit, the alert settings and the usage left. Anything that charges money, removes something or deletes data needs the person's yes first.

## Connections

`seo_account` with connect returns a link where the person signs in or types a key on seoskill.dev, so no key or password passes through the chat. It connects Google accounts, Bing Webmaster Tools, Index My Site, DataForSEO, Ahrefs, Clicky and Simple Analytics, and it lists the machines linked with `seo login`. Give the person the link, wait until they say it is done, then call `seo_account` again to check. `references/setup.md` has the details for Bing, Clicky and research keys. remove disconnects one, and the first call only says what would go.

## The weekly site audit

A site in the weekly site audit gets a weekly crawl, daily Google index checks, a Monday email and webhook with what changed, and alerts when a page drops out of the index. A social profile gets the Monday email only, free on every plan.

- Add a site with `seo_account` and add, only when the person asks, because a site can need a plan. crawl_pages sets how many pages the weekly crawl reads, from 5,000 to 20,000. On a site that needs JavaScript, each crawl also uses browser time, charged at cost.
- remove_site takes a site out and deletes its crawls, index history and weekly summaries for good. The first call only says what would go.
- competitors replaces the site's competitor list after the person confirms it.
- alerts turns alert email or webhooks on or off.
- `seo_report` without a site sums up last week across these sites.

## Research usage

Research such as keywords, competitors, backlinks and AI answers works without the person's own key. It uses their plan's usage or their free credit. When they saved their own DataForSEO or Ahrefs key on seoskill.dev, research runs on that account instead. Tell the person before a call the tool gives a price for, such as AI answer checks.

## Sending pages to Google

- IndexNow is free and reaches Bing, Yandex, Seznam, Naver and Yep. Google doesn't take part in it. It needs a key file on the site, which `seo_submit` sets up and checks.
- A paid plan sends pages to Google at $0.10 a URL from its usage, with no Index My Site sign-up. If the person connected their own Index My Site account, its credits pay instead. The cost comes back for each page Google has not indexed by the final check.
- Show the person the quote and send only after they agree (confirm true, or `--yes` in the CLI).

## Limits

- When a tool says the person has used 50%, 80% or all of their usage, tell them in one line and offer the next step it gives, such as moving to the next plan.
- When a tool fails with USAGE_LIMIT, tell the person that paid actions are paused and keep going with the free tools.

## Plans and billing

If the person asks which plan to pick, or a tool says they need one, ask how many sites they want in the weekly site audit, how many AI questions they want tracked each week and how much research they expect. Then suggest the plan that covers it, using the guide in `seo_account`'s plan option.

You can pick or change the plan, buy a top-up, set auto-reload or cancel with `seo_account`, but only after the person says yes to that exact step and price. When it returns a Stripe link, give it to them to pay. billing returns a Stripe link to change the card or see invoices, and delete_account returns a link to the page where the person deletes their account, only when they ask.
