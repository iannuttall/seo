# Hosted MCP

A free remote MCP server at `https://seoskill.dev/mcp`. It reads your own
Search Console, Google Analytics and Clicky data, plus optional keyword
accounts, and returns facts with their dates and limits. It keeps your sign-ins,
saved keys and Clicky sites, encrypted, the issues list and business context
an agent saves for a site, and what the paid weekly site audit needs, plus
a daily count of each tool an account ran and how it ended. It keeps no
reports or request logs.

## Connect

Any MCP client that supports remote servers with OAuth:

```sh
claude mcp add --transport http seoskill https://seoskill.dev/mcp
codex mcp add seoskill --url https://seoskill.dev/mcp
```

Sign in with Google when the client asks. You need access to at least one
Search Console property. That first Google account is your account; there is
no password or separate signup.

The ChatGPT directory plugin connects to `https://seoskill.dev/mcp/chatgpt`
instead: the same tools and sign-in, but nothing that buys a plan, top-up or
card, because ChatGPT's directory rules ban selling them in chat. What needs
a plan names the pricing page. `/mcp` is unchanged for every client.

ChatGPT and Claude directory reviewers sign in first at `/review-login`,
which nothing links to, with username `reviewer` and the
`REVIEWER_PASSWORD` secret. That marks their browser for 7 days, and a
ChatGPT or Claude sign-in there skips Google and opens one shared demo
account (`src/demo.ts`). Its Search Console data and indexing states are
made up for seoskill.dev's real pages, and it has a small gifted plan.
Without the secret, `/review-login` is a 404.

## Your account page

Sign in with Google at `https://seoskill.dev/account` to:

- **Accounts:** see your linked Google accounts and Bing, and add another,
- **Keys:** save or remove DataForSEO, Ahrefs and TypeSafe keys, a Clicky
  account login, Clicky sites and a Simple Analytics key (never shown
  again),
- **Machines:** approve a `seo login`, remove a linked machine, or make a
  token for a cloud agent,
- **Sites:** with the weekly site audit, add a site by picking one of
  the Search Console properties your linked Google accounts can read, see
  what each audited site is doing now (its Google account, last and next
  crawl, today's index checks and coverage, this week's drops and returns,
  subfolder properties, alerts), and remove it. Without it, and once
  Stripe is set up, the tab offers the paid plan instead,
- **Alerts:** alert settings for an account with the weekly site audit.
  On an account granted a beta feature it is called **Beta** and also
  lists the features it can try,
- delete everything, which also revokes the Google sign-ins, or sign out.

An account in the weekly-audit beta also gets a `weekly-audit` section in
`seo_report` for the sites it audits, with what is new, back or resolved
since the crawl before. Its `seo_index` answers at once from the site's
stored URL Inspection results, which the server keeps up to date in the
background with each property's full 2,000 checks a day: its top pages
(lost clicks, then clicks, then impressions, up to 1,000) daily, the rest
as often as the quota allows, and a page the crawl saw change at once. It
lists the URLs that dropped out of or came back to Google's index this
week first, as does the weekly-audit section, and says how many URLs are
covered, how many are queued and the time left. A site it asks about that
is not audited yet is added, which starts its crawl and checks. `seo_page`
uses a stored result while it is current. Every other account sees the tools
unchanged.

`seo_report` with section `issues` keeps the issues list
(`packages/core/src/commands/issues.ts`) in D1's `site_issues`, one row per
account and property, for every site, audited or not. It stays when a site
leaves the audit and is deleted with the account. A list an agent saved
before can be passed once as `saved` to carry it over. An issue marked fixed whose
subject is a page, or a query on a page, gets Search Console clicks,
impressions and position for the 28 and 56 days from the day it was marked
fixed (Search Console's calendar) against the same days before, once final
data covers them: one call per issue, at most 20 a run, kept on the issue.
The Monday summary measures what is due first (at most 20 calls an
account) and lists the results whose days after ended in the latest 7 days
of final data.

`seo_next` keeps each site's business context (`src/context.ts`) in D1's
`site_context`, one row per account and property, for every site, audited
or not, and deleted with the account. It reads the issues list the same way
`seo_report` does, so an unaudited site's list still comes back as JSON.

A CLI or local MCP linked with `seo login` uses the same two rows, through
`GET` and `PUT /account/cli/issues` and `/account/cli/context` (`src/cli.ts`,
with `?property=` to read and `{property, issues}` or `{property, context}`
to replace). A write is checked as strictly as a `saved` list or a
`seo_next` context, and refused whole when it fails. The first time the
account has nothing for a site that the machine kept locally, the CLI moves
its local list or context up and removes it from `issues.json` or
`context.json`. An unlinked CLI keeps both files on its own machine.

`seo_next` and `seo_report` also save one progress point a week for any
site with a business context (`src/progress.ts`, D1's `site_progress`): Search
Console totals split by the context's brand names and category regex, weekly
clicks, conversion pages with Google's index status and tracked searches. The
first point is the baseline, and `seo_report` section `progress` compares the
latest numbers with it, reading weeks Search Console has dropped from the saved
points. `seo_research` `serp` or `ai_answers` with the site as target and no
keywords checks the context's tracked searches or AI questions for the site and
its competitors, and keeps each check in `progress_runs`. Both tables are
deleted with the account.

Each site's result for a Google ranking update (`src/update-log.ts`, D1's
`update_results`) is kept once final data covers the whole update, from
`seo_report` section `google-updates`, the impact email and the Monday
summary. The section lists the kept results for earlier updates, so they
outlast Search Console's 16 months. Deleted with the account.

A CLI linked with `seo login` or `SEO_TOKEN` keeps progress in the same tables
through `/account/cli/progress` (`GET` with `?property=`, `POST` with
`{property, point}` or `{property, run}`; a point is only ever added);
the first time the account has none for a site, the points saved on that
machine move to the account and leave the machine. An unlinked CLI keeps them
in `progress.json` on the machine.

Each site's history (`src/history.ts`, D1's `site_history`, `seo_report`
section `history`) keeps the day each page was published and each redirect
went live, so later checks can measure from those days. The agent records
what it ships with `seo_report` `published` or `redirects` and `live_on`,
each checked live first. After each weekly crawl (`src/audit/history.ts`),
the site object adds the published date each page states
(`article:published_time` or a top-level JSON-LD `datePublished`), and,
when the crawl before was complete, the pages and redirects it found for the
first time, with that crawl's day as `after`. At most 1,000 a crawl and
20,000 a site; the object's `history_sent` table keeps what D1 has taken so
each is sent once. A linked CLI reads and adds the agent's own through
`/account/cli/history`; an unlinked CLI keeps none. The day a fix went live
is kept on its issue in `site_issues` (`live_on`), and its 7, 28 and 56 day
measures count from it. Deleted with the account.

## Paid plan

Usage plans (`src/meter.ts`, `src/billing.ts`, `src/credit.ts`) are $10,
$20, $50, $100 or $200 a month per account, with unlimited sites and no
seats. $20 is the plan suggested first (`RECOMMENDED_PLAN`, with the plan
guide in core `commands/plans.ts`). Each includes its price in usage a
month and the weekly site
audit for every site the account adds. Usage pays only for DataForSEO calls
on SEO Skill's own account (keyword, competitor, backlink and AI answer
research, on demand or from the weekly audit), charged at what DataForSEO
reports the call cost plus `MARKUP`, and each site's weekly audit run
(`AUDIT_USAGE_USD`, charged when `src/audit/schedule.ts` starts it; with
nothing left the run waits). A plan with usage left also lifts the free
tools on seoskill.dev from the free account's 3 or 10 checks a day to 100,
and each DataForSEO run there is charged at what DataForSEO reports, with no
markup, when the site Worker sends it over its service binding
(`/account/tools/charge` in `src/tool-pages.ts`); a cached run costs
nothing. The `unlimited-tools` flag gives the same limits with no charge.
Search Console, Google Analytics, Bing and
index checks never use it, nor does a cached `seo_research` result. Spending takes the free credit first, then the
plan's usage (which resets with Stripe's period), then top-ups ($10, $25 or
$50, never expire, need an active plan). Auto-reload buys a top-up when
top-ups run low, up to a monthly cap. With the person's own DataForSEO key
saved, calls run on it and use none of this. People see a share left, a
reset date and a top-up balance, never the markup or the cost: on the
account page, in `seo_sites` and `seo sites` (`GET /account/cli/usage` for
a linked CLI), as a notice on the paid call that first passes 50, 80 and
100%, and as a `USAGE_LIMIT` error with next steps when nothing is left. A
new account gets a one-off $1 free credit once a Search Console site is
connected, once per group of sites, with the checks in `src/credit.ts`.
Agents do everything the Plan tab does through `seo_account`: `plan` picks
or changes a plan (`choosePlan` in `src/billing.ts`: the first plan is a
Checkout link for the person, later changes charge the saved card at
once), `top_up` charges the saved card off-session (a Checkout link when
there's no card or Stripe needs the person; with `payment_token`, a
Stripe shared payment token from the agent's wallet pays it instead, on the
preview API, granted to the `STRIPE_PROFILE_ID` that the top-up's
Checkout reply names), `auto_reload` sets the
reload amount and cap, and `cancel` sets or clears cancel at period end.
The usage notices and `USAGE_LIMIT` name the next plan up for the agent to
offer. Every on-demand tool stays free without a plan.
A maintainer can gift an account a plan, with no Stripe subscription
(`pnpm --filter @seo/hosted-mcp gift grant <google email> <10|20|50|100|200>
[--until YYYY-MM-DD]`, or `revoke`, or `list`; `src/gift.ts`). A gift gets
the plan's included usage each month from the day it starts, the weekly
audit and the plan's site limit, and shows on the Plan tab and in
`seo_account` as gifted. It has no card, so no top-ups, auto-reload or
plan changes; picking a plan opens Checkout, and an active paid plan
always comes first. An account that pays for a plan can't be gifted one.
Nothing on the account page or in the tools can gift a plan. The plans stay off, and
everything below stays as it is, until `STRIPE_PLAN_PRICES` holds the four
Stripe prices.

The old per-site plan runs until then. The weekly site audit is $50 a month per site, with
nothing to set: the plan is the sites you audit. Without a plan, picking a
site on the Sites tab opens Stripe Checkout for that one site, and the
webhook adds it once the plan is active. With a plan, adding a site past
the limit raises the subscription by one site, charged at once for the
rest of the month (a card that fails refuses it), and removing one lowers
it from the next bill, never below one site. Manage billing opens Stripe's
customer portal for the card, invoices and cancelling. Agents get the same
path from `seo_account` with `add`: it starts the site, grows a paid plan by
one site, or returns the Checkout link for the person to open. Stripe posts
`customer.subscription.created`, `.updated` and `.deleted` to
`POST /account/billing/webhook`, which checks the `Stripe-Signature` and
keeps one `billing` row per account. An active, trialing or past-due plan
grants `weekly-audit` like the beta flag; the site limit is the sites paid
for (the beta flag's 5 free sites apply only without a plan), and over the
limit only the oldest
sites keep running. Each account has one open Checkout session at a time: a new link expires
the older one, and a paid one waiting for the webhook says the plan is
starting, so nobody pays twice. A maintainer's own account can get the `unlimited-sites` flag
(`pnpm --filter @seo/hosted-mcp beta grant <google email> unlimited-sites`),
which runs the audit on up to 100 sites with no plan. Delete everything expires an open Checkout
and cancels the subscription first.
Billing stays off until `STRIPE_PRICE_ID`, `STRIPE_SECRET_KEY` and
`STRIPE_WEBHOOK_SECRET` are all set.

## Competitor check

Paid sites (and `unlimited-sites` accounts) get a weekly competitor check
(`src/audit/competitors.ts`) on SEO Skill's own DataForSEO account, never
the person's saved keys. The site page lists the competitors: DataForSEO's
suggestions until the person saves their own, with no count limit. Each
week it refreshes the competitors whose keywords are older than 28 days,
stalest first, then names at most 3 keywords that pass every gate: two
competitors in the top 10, commercial or transactional intent with a CPC
(a free tool needs a competitor tool page ranking for three paying
keywords), no Search Console impressions on the site, a fit with the site
from a TypeSafe classification, and at least 3 of the live top 10 at or
below the site's Domain Rating plus 10. A keyword is named once unless it
grows 50% stronger. Spend is capped before each call at $1.50 a run and $5
a site a month, and metered as `included_dataforseo_microusd`. The result
goes to the weekly summary through `audit_sites.opportunities`. The check
stays off until `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD` are set, and
names nothing without `TYPESAFE_API_KEY`.

## AI answer check

The same sites get a weekly AI answer check (`src/audit/ai-answers.ts`),
also on SEO Skill's DataForSEO account. It runs `ai_answers` (the
`seo_research` action) for the site's top 10 askable questions from its
Search Console AI-shaped queries, in the country with the most clicks, on
ChatGPT search, Gemini, Google AI Mode and AI Overviews. The questions are fixed
at the first check that finds any, so each week asks the same ones. Each
question and engine keeps its latest result and the one before, and the
weekly summary lists the answers whose result changed when both are known
(cited, mentioned, neither or no answer), citations first, with the sites
cited instead. Answers still queued after two minutes are read back free
each hour for up to a day. Spend is capped before each run at $1 a site a
month (a run costs about $0.10), metered as `included_dataforseo_microusd`.
The result goes to the weekly summary through `audit_sites.ai_answers`.

## Internal links

`seo_internal_links` (`src/tool-internal-links.ts`) runs the internal links
report (the same core code as `seo internal-links`) in the cloud for a
Search Console property one of the person's linked Google accounts can read
(verified, not `siteUnverifiedUser`), so nobody can point the crawler at a
site they do not control. It needs a plan: up to 5,000 pages, 3 runs a day
per site, counted in the site's object. The free check on
`/tools/internal-linking-tool` runs in the site's Worker instead
(`apps/web/worker/tools/internal-links.ts`): 25 pages of any public site,
text matching only, nothing stored.

Each run is one `InternalLinks` SQLite Durable Object per person and
property (`src/internal-links/run.ts`). Alarm wakes of up to a minute
crawl as SEOSkillBot with the weekly audit's user agent, honouring
robots.txt and its crawl delay (as the CLI does, a delay cuts the crawl to
about 15 minutes), at most 4 requests at once and 4 a second, from the
sitemaps or by following links, inside the property's origin and path.
No JavaScript rendering. Each page's links, top terms and linkable
sentences are written to SQLite as it lands; then up to 150 linked URLs
are followed to see where they redirect, and the report runs with Jev on
SEO Skill's `TYPESAFE_API_KEY` (text matching without it) and up to 50,000
Search Console query rows for shared searches. The crawl tables are
dropped once the result is saved; the trimmed result (up to 300 links and
200 orphan and weak pages, with full counts) is kept 24 hours, then the
alarm deletes the object's storage. Pages crawled and the Jev spend go to
`usage` as `internal_links_pages` and `included_typesafe_microusd`.

## Alerts

An account in the weekly-audit beta gets alerts without asking: once a day,
one roundup of the pages on all its sites that dropped out of Google's index
(a top page's drop only after a second check agrees) or got into it. It goes
out after the Search Console day's checks are done, early morning UTC, and
only when something changed. Its email lists only drops that need work, each
with what to do, and is skipped when none do (`email_error` says so); the
webhook still gets every page. On Monday it goes in the weekly summary
instead. Under Alerts on the Alerts tab (Beta for an account granted a
beta feature), each
alert type has its own email and webhook switch; both are on by default, and
the webhook only once a URL is saved. Email goes to the first linked Google
account from `alerts@e.seoskill.dev`, through PostShiba, at most 550 a day
for all accounts; the rest wait for the next day and say so. The weekly
summary also has an email switch per audited site (`sitesOff` in the type's
prefs; the webhook is not affected). Every email has a link that turns that
type's email off; in a weekly summary it turns off that site's email only.

Every new account also gets one welcome email an hour after sign-up
(`src/welcome.ts`), in the same layout and daily limit. It names a Search
Console site the account can see and the seo_next message to send the
agent, or, when it sees none, how to fix the Google account. Replies go to
`ALERT_REPLY_TO`. Accounts from before it was added never get it.

Three days or more after sign-up, an account that has run no hosted tool
beyond setup (`seo_sites`, `seo_account`, `seo_feedback`), used no linked
CLI more than two hours after linking it, and has no progress points,
issues list, business context or plan, gets one win-back email
(`src/win-back.ts`), in the same layout and daily limit. It says where and
when the person signed up, the site the account can see and the seo_next
message to send, or how to fix an account that sees none. Half the
accounts get each of two subjects, and the weekly sign-up report counts how
many used SEO Skill within 7 days of it. An account whose Google sign-in
no longer answers is skipped.

### Alert webhooks

A webhook URL must be `https://` on a public host name. Each alert is one
`POST` with a JSON body, signed the
[Standard Webhooks](https://www.standardwebhooks.com/) way:

- `webhook-id`: the alert id, the same on every retry, so you can drop
  repeats,
- `webhook-timestamp`: seconds since 1970,
- `webhook-signature`: `v1,` and the base64 HMAC-SHA256 of
  `<id>.<timestamp>.<body>`, keyed with the bytes of the signing secret
  after its `whsec_` prefix (base64). The secret is on the Alerts tab.

Answer with any 2xx within 10 seconds. A timeout, 408, 429 or 5xx is tried
again up to 6 times over about a day. Redirects are not followed, and any
other answer stops that alert. The Alerts tab shows the last call's result.

```json
{
  "id": "alt_0f4c2a9e8b7d4c1fa3e5b6c7d8e9f001",
  "type": "index-changes",
  "site": "sc-domain:example.com",
  "created_at": "2026-10-22T08:17:03.000Z",
  "prompt": "SEO Skill sent this index-changes alert for sc-domain:example.com, with its facts in this alert's data.\n\nRun SEO Skill's autopilot for sc-domain:example.com.\n1. Run seo_next ...",
  "data": {
    "sites": [
      {
        "property": "sc-domain:example.com",
        "dropped": 1,
        "returned": 1,
        "pages": [
          {
            "url": "https://example.com/pricing",
            "change": "dropped",
            "at": "2026-10-21T14:16:58.000Z",
            "verdict": "NEUTRAL",
            "coverage": "Crawled - currently not indexed"
          },
          {
            "url": "https://example.com/blog/guide",
            "change": "returned",
            "at": "2026-10-21T19:17:01.000Z",
            "verdict": "PASS",
            "coverage": "Submitted and indexed"
          }
        ]
      }
    ]
  }
}
```

`prompt` is the text that starts an autopilot run on `site`
(`autopilotRunPrompt` in `packages/core/src/commands/autopilot.ts`), after
one line that names the alert, so a receiver can hand the alert straight to
the person's agent. It is `null` for an alert about the whole account, such
as a Google update.

`type` says what `data` holds. `index-changes` is the daily roundup. Each
site with changes gets its own, like the weekly summary, so `site` is the
property and `data.sites` holds that one site. It lists
up to 100 pages, drops first; `dropped` and `returned` count them all. A
`returned` page is indexed now and was not on its last check, which
includes a new page indexed for the first time. `verdict` and `coverage`
are Google's own words. A dropped page whose `coverage` is "Page with
redirect" has a `redirect`, for up to 10 a roundup: where the redirect ends
now (`to`, `hops`, `status`, and `outcome`, which is `done`, `loop`,
`too_many`, `timeout` or `error`) and whether Google indexes that page
(`indexed`, `null` when there is no result yet, and its `coverage`). A
dropped page whose `coverage` is "Excluded by ‘noindex’ tag" has a
`noindex`, for up to 10 a roundup: the live fetch's HTTP `status` (`null`
when it got no answer), whether that fetch found a noindex for Google in
the robots or googlebot meta tags or the X-Robots-Tag header (`live`,
`null` unless it returned 200), and whether the last weekly crawl did
(`crawl`, `null` when it has not seen the page).

`weekly-summary` goes out on Monday morning (07:17 UTC in summer, 08:17 in
winter, once the Pacific Sunday is over) for the week from the
Monday before to Sunday. Each audited site gets its own, like Search
Console's email per property, so `site` is the property and `data.sites`
holds that one site. `data` is in the shape `seo report` and `seo_report`
summarise with no site: `start` and `end`, and per site `property`, `link`, `crawl` (the last finished crawl, with `new_issues`
first seen or back that week), `index` (the week's `checked`, `dropped` and
`returned`, with up to 5 `dropped_pages`) and `clicks` (clicks and
`impressions` in the latest 7 days of final Search Console data, against
`previous` and `previous_impressions` for the 7 before). Each is `null` when it
is not known yet. A site's `google_updates` lists Google ranking updates
that ran that week or whose result became ready in the last 7 days, each
with `ready` and a `result` (`verdict`, `clicks`, `previous`, `days`) for
up to 20 sites once final data covers it, else `null`. `index_changes` is the site's part of Monday's daily roundup, in the shape of
`index-changes` `data.sites`, empty when nothing changed. A site's
`work` is its agent's work from the issues list: `live`, the jobs marked
fixed during the week, and `waiting`, the jobs marked started that wait for
review now. Each has a `total` and up to 5 `items`, oldest first, each with
`subject`, `on` (the day it was marked) and `note`, such as the pull request.
A site's first `weekly-summary` does not wait for Monday: it goes out
within the hour once its first crawl and competitor check are done
(at most a day after the site was added), for the 7 days to then, with
`first: true` and an empty `index_changes`. Its Monday summaries start after it.
A Monday summary's `submission_results` holds the week's results for pages
the account sent to Google on its plan whose URLs are in the site's
property: `indexed`, `not_indexed` and up to 20 `pages` (`url` and
`result`), or `null` when there were none.

`google-update` goes out within the hour of Google's
[Search Status Dashboard](https://status.search.google.com/) posting that a
ranking update (a core, spam or similar update) started rolling out, and
again when it says the update finished: once per phase and account,
covering every audited site, so `site` is `null`. Only updates that started,
or finished, in the last 7 days are sent; an account first alerted after an
update finished gets only `finished`. Once final Search Console data covers an
update that finished in the last 14 days, a third `google-update` alert has
`phase` `impact` and `data.impacts`: one result per audited site, the same
data as `seo_report` section `google-updates` (`before`, `after`,
`normal_range`, `verdict`, `folders`, `pages`, `queries`, `capped` and
`window`), with `data.unread` listing sites Search Console could not be
read for. `data.update` has Google's `id` and
`name`, `phase` (`started`, `finished` or `impact`), `start`, `end` (`null` while it
rolls out) and `url` (Google's notice); `data.sites` lists the account's
audited properties.

`submission-results` (email off by default) goes out once a day from 08:17 UTC to an account
with new results for pages it sent to Google on its plan
(`src/submissions.ts`), so `site` is `null`. Index My Site emails only the
owner of SEO Skill's shared account, so this is how the person who sent a
job hears how it went; every row it reads is keyed by the account that
sent the job, and each result goes once. `data.jobs` has one entry per job
with new results: `job_id`, `name`, `sent_at`, `urls`, `indexed` and
`not_indexed` (new results, all counted), `checking` (URLs still being
sent or checked) and `pages` (up to 100 across the alert, each `url` and
`result`). `data.in_progress` counts the account's other jobs still being
checked, and `data.usd_back_per_page` is what came back for each page not
indexed.

More types may come; ignore one you do not know.

Each tool call uses the linked Google account that can read the site, the one
with the most access. `seo_sites` lists properties from every linked account
with an account column. A `NO_ACCESS` error names the linked accounts and
links to the account page.

## Keys

Ahrefs uses your own key. DataForSEO uses your own key when one is saved, and
otherwise SEO Skill's account with the plan's usage (Paid plan). A TypeSafe key
(`x-typesafe-key`) is never used by this server: a linked CLI gets it with
the other keys, and `seo internal-links` uses it on that machine to have Jev
classify pages and judge links. Clicky uses each site's site ID and
sitekey; saving one checks it with Clicky and records the site's domain from
one recent page, so `seo_data` can match the site by domain or site ID. Each
Clicky site is one key, `x-clicky-<site id>`. A saved Clicky account login
(`x-clicky-account`, `src/clicky.ts`) adds every site in the account, marked
as from the account. When `seo_data` asks for a Clicky site that is not
saved, the server reads the account's site list again (a linked CLI asks for
this with `/account/cli/credentials?clicky=refresh`). The login never leaves
the server. Simple Analytics is one key, `x-simpleanalytics-key`, which
reads every website its Simple Analytics user can see; the website is the
site's hostname, bare or with `www.`. A site in another Simple Analytics
login can have its own key, `x-simpleanalytics-site-<bare hostname>`, which
that site uses instead of the account key; the two are never tried one
after the other. Saving it checks only its shape:
public websites answer any key and repeated failures lock a key out, so the
first read checks it. Other analytics tools run on your own machine with
the `seo` CLI and a provider package.

There are two ways to give a key, and neither puts it in a chat:

1. **On your account page.** Save the keys at `https://seoskill.dev/account`.
   They are encrypted and work in every client.
2. **As headers** in the client config. A header wins over a saved key and is
   used for that request only, which suits cloud agents and CI.

| Provider | Headers |
| --- | --- |
| DataForSEO | `X-DataForSEO-Login`, `X-DataForSEO-Password` |
| Ahrefs | `X-Ahrefs-Key` |
| Clicky | `X-Clicky-<site id>` with the sitekey |
| Simple Analytics | `X-SimpleAnalytics-Key` |

```sh
claude mcp add --transport http seoskill https://seoskill.dev/mcp \
  --header "X-Ahrefs-Key: ${AHREFS_API_KEY}"
```

Keep header values in your shell environment or keychain, not in a file in a
repository.

## Tools

| Tool | What it returns |
| --- | --- |
| `seo_sites` | Search Console and Google Analytics properties from every linked Google account, which keys are set, the saved Clicky sites and the plan's usage left. Read-only: adding sites and plans are on `seo_account`. |
| `seo_account` | What the account has connected: Google accounts, Bing, Index My Site, which keys are saved (never their values), Clicky and Simple Analytics, and machines linked with `seo login`. With `connect`, a link for the person (`src/connect.ts`, `/account/connect/<id>`): it works once, for 15 minutes, only in a browser signed in to the same account, and opens a sign-in or a form where the person types the key. With `remove`, disconnects one. It also does the rest of the account page: `add` and `remove_site` for the weekly site audit (`add` says when a plan is needed; the old per-site plan returns a Stripe Checkout link), `competitors` for an audited site, `alerts` (email and webhook switches and the webhook URL, never the signing secret), `connect` `search_console_folders` (Google's write consent for an audited site's suggested folders), `billing` (a Stripe customer portal link, or while free credit waits for a card, a Stripe Checkout that saves one), `delete_account` (a link to a confirm page), and the plan options. A CLI or local MCP linked with `seo login` runs the same tool through `POST /account/cli/account` (`src/cli.ts`), which checks the input against the tool's schema first; `seo account` is its command. `scripts/check-account-parity.mjs` fails lint when an account page route has no `seo_account` option and no reason it stays on the page. Not read-only. |
| `seo_next` | Where the site is in the SEO loop and the one step that is due, with its first jobs; with `context`, saves the site's business context |
| `seo_report` | The main report. Without a section: the overview plus each section's count and top rows. Sections: overview, quick-wins, low-ctr, high-ctr, striking-distance, second-page, content-decay, cannibalization, traffic-drop, ai-queries, image-search, bing, issues and google-updates, plus weekly-audit for audited sites. Section teardown returns the brief and data for the agent to write a full teardown of a site, for any domain. With `mark` and `issues` (or one `suggestion` of the agent's own), records what the person decided: started, fixed, or dismissed or superseded with the reason, which are never suggested again for the site. Page sections check their top 20 URLs live and merge same-site redirects. |
| `seo_page` | One URL: live page facts, Google index status, its queries against the previous period, and Core Web Vitals from Chrome UX Report (phones, the URL or else its origin) once `CRUX_API_KEY` is set. With detail `full`, the page's main content as Markdown, read here with a lighter extraction (`readPageMarkdown` in core's `page-text.ts`) than the CLI's Defuddle. |
| `seo_compare` | Equal periods before and after a date, for the site or URLs that contain some text, with Google updates |
| `seo_index` | Google's indexing reasons for 100 known URLs a run, checked live and labelled, and pages that lost most of their clicks |
| `seo_submit` | Sends URLs to Google through the person's own Index My Site account when connected, otherwise on a usage plan (paid or gifted) through SEO Skill's own (`INDEXMYSITE_API_KEY`, `src/submissions.ts`) at $0.10 a URL sent from the plan's usage, like research, standard Google submissions only (Fast and the Bing option are refused on a plan); skipped, failed and unapproved URLs are given back when the job is read or by the hourly cron, and so is a page Google has not indexed by the final check (Index My Site's `refunded` status), once, when Index My Site returns its credit. With the person's own account, Bing is an option. Index My Site calls return the cost and send nothing until `confirm` is true. It makes and checks IndexNow keys, but IndexNow limits requests from Cloudflare's network, so sending to IndexNow points to `seo submit` in the CLI. Not read-only. |
| `seo_research` | Keyword metrics and ideas, ranked keywords, top pages, SERPs and SERP overlap, index checks, competitors, backlinks, pages by backlinks, link gaps, unlinked mentions and AI answer citations for a site, subfolder or page, from whichever DataForSEO or Ahrefs key is saved (DataForSEO when both are), with a free Ahrefs Domain Rating column |
| `seo_data` | Raw Search Console rows (web, image, video, news, Discover or Google News), search landing pages or site search terms from Google Analytics, Clicky visits by landing page with traffic sources and search engines, or Simple Analytics visitors by landing page with referrers and AI tools. |
| `seo_feedback` | Sends a bug or idea about SEO Skill, with the agent's proposed fix, to the maintainer, with the account's email. Up to 10 a day per account. Keys and tokens are removed first. Not read-only. |

When a tool fails on our side or a provider's (`INTERNAL`, `GOOGLE_ERROR` or
`PROVIDER_ERROR`), the server sends the report itself through the same
webhook (`reportFailure` in `src/feedback.ts`), and the error the agent sees
says it was reported, so the agent does not call `seo_feedback`. It sends
the tool, the error code, the version, the client and the account, never the
error message, input or site, and only the first one a day for each tool,
code and version. The weekly message lists every account it hit.

A failure outside a tool call goes the same way (`reportProblem` in
`src/feedback.ts`): a request or cron job that threw, a failed background
run, an Index My Site settle, a billing step or an audit order handoff.
It sends where it failed, the error's fixed reason, the version and, when
there is one, the account with its plan and what it was charged. The
first of each kind and reason a day is sent and later ones are counted in
`problems`, without any account. A payment that may have charged a card
without adding the usage is sent every time, up to 20 a day per kind.
Errors in a person's setup are left out. The Monday message (`0 8 * * MON`)
goes to Telegram and to the same webhook, with each counted failure and
every account charged for a failed run, with its plan.
| `seo_lint` | Checks copy sent as text (up to 200,000 characters) or a live page's main content from `url` for patterns common in AI-written text, weak copy and title and description length, with a fix for each finding and a list of lines to judge. Reads no account data. |

Bing Webmaster Tools runs here with each linked Bing account's sign-in. In
October 2026 Bing answered this server with ThrottleIP (a block on the
caller's network, which Workers share), so every Bing failure on Bing's side
(ThrottleIP, throttling, a 5xx or no answer) goes to `reportProblem` as
"Bing Webmaster" (`hostedBing` in `src/google.ts`). If those reports come
back, the next step is a relay with its own address. A CLI linked to the
account with `seo login` gets short-lived Bing and Google tokens and the
saved keys from `/account/cli/credentials` and calls Bing and Google from
its own machine (`src/cli.ts`). When an agent asks for crawls, the server
tells it to run `npx -y seo login` and then the CLI command.

Reports run the same `@seo/core` code as the CLI, through
`@seo/core/hosted`. Advice fields are removed before the agent sees them.
Most tools take a target and optional dates. Start with the
summary; ask for `rows` or `full` only when you need more. Each result names
the tool to run next.

Domain Rating comes from the free Ahrefs endpoint with the server's key
(`AHREFS_DR_KEY`), or the caller's Ahrefs key when they send one. It appears
only as a column next to other research data, with "Domain Rating by Ahrefs".

## What is stored

A small Cloudflare D1 database (`migrations/`) keeps only:

- a random person id, created at your first Google sign-in,
- each linked Google account's email and refresh and access tokens,
- each linked Bing account's tokens and a name made from its sites (or a
  numbered name when Bing blocks the site list),
- your DataForSEO, Ahrefs and TypeSafe keys, if you save them,
- your Clicky sites, if you save them: site ID, sitekey and domain,
- your Clicky account login, if you save it: username and password, used
  only to read your Clicky site list,
- your Simple Analytics API keys, if you save them: the account's and any
  saved for one site, with that site's hostname,
- your Index My Site connection, if you connect it: its OAuth refresh and
  access tokens (`indexmysite`), refreshed here and rotated on each refresh.
  A linked machine gets only a short-lived access token. Disconnect revokes
  the grant at Index My Site,
- a daily count of each tool you ran, with its usage-stats report id and
  the fixed error code when it failed (`tool_runs`, `src/runs.ts`); no site,
  URL, input or result, deleted after 400 days,
- the Index My Site jobs `seo_submit` sent on your plan through SEO Skill's
  account (`included_submissions`): the job id, the URL count, the credits
  it used and what your usage was charged; no URL,
- IndexNow keys that `seo_submit` made, by host (`indexnow_keys`); a key is
  public once the site serves it,
- each site's issues list (`site_issues`) and business context
  (`site_context`), for any site the person or a linked CLI uses them on,
  until they are replaced or the account is deleted,
- each site's result for each Google ranking update (`update_results`),
  until the account is deleted,
- each site's published pages and redirects with their days
  (`site_history`), from the agent and the weekly crawl, until the account
  is deleted,
- machines linked with `seo login` (a name from the host name and the date
  last used).
- a plan gifted to the account, its start and end (`gifts`), written only
  by a maintainer with the `gift` script.
- beta features granted to the account, and when (`beta_flags`). Only a
  maintainer grants or revokes one, with
  `pnpm --filter @seo/hosted-mcp beta grant <google email> <flag>` (or
  `revoke`, or `list`); nothing on the account page or in the tools can.
  `src/beta.ts` names the flags, and `betaFlags()` is the one check.
- for the weekly-audit beta only: the properties an account audits and
  their schedule and last summary (`audit_sites`), and, in one SQLite
  Durable Object per account and property (`SiteAudit`, `src/audit`), the
  last two crawls' pages, findings with their first-seen and resolved dates,
  52 run summaries, and the site's one store of URL Inspection results
  (`src/audit/checks.ts`) with each page's Search Console clicks and
  impressions and today's inspection count per property. Once a day the
  object pushes the site's coverage to D1 (`audit_sites.coverage`): checks
  a day, its properties and the folders worth adding as URL-prefix
  properties. Removing the site, or Delete everything, deletes the object's
  storage. Pages whose titles, canonicals or links need JavaScript are
  rendered with Cloudflare Browser Run (`src/audit/render.ts`), decided
  per section (first folder, or / for top-level pages): two pages of each
  section are compared raw and rendered, and if they differ every HTML
  page of that section is rendered, keeping the raw values that changed.
  The answer is kept for 28 days (`render_sections`); until then a section
  that reads the same raw renders only pages with warning signs (no title,
  under 50 words, no internal links, or 100 KB of mostly script).
- metered use (`usage`, `src/usage.ts`): one amount per account, UTC day
  and kind: Browser Run time and pages, URL Inspection checks and
  `seo_research` calls by provider. No URLs or content. A site object
  holds its share in its `unmetered` table until it reaches D1. Metering
  only; nothing limits or charges an account from it.
- for the paid plan: the Stripe customer and subscription ids, the open
  Checkout session's id, the subscription status and number of sites, the
  plan, its period end and the auto-reload setting and cap (`billing`), and
  the plan's used usage, top-ups and free credit left (`balances`). Card
  details stay with Stripe.
- for the free credit (`src/credit.ts`): its state and whether the sign-in
  passed Turnstile (`credits`), a salted hash of the sign-in's network block
  for 30 days, and salted hashes of the account's Search Console properties
  (`credit_sites`, kept after the account is deleted) and of a Stripe card
  fingerprint added to get it, or of the Link email for a card saved
  through Link (`credit_cards`). Never the sites, IP address, card or email.
- for alerts (`src/alerts`): each alert type's email and webhook switches,
  the webhook URL and its sealed signing secret (`alert_settings`), each
  alert with its site, changed URLs and delivery state for 30 days
  (`alerts`), and alert emails sent and held per day (`alert_email_days`).
  Every alert email uses one plain layout (`src/alerts/email.ts`), HTML and
  text drawn from the same Markdown, with no tracking. The Monday weekly
  summary (`src/audit/week.ts`) records each account's week for 90 days
  (`weekly_summaries`) so it is sent once, and keeps a `first` row for the
  account's first report. `users.welcomed_at` records when the welcome
  email went, so it goes once, and `users.win_back_at` and
  `win_back_subject` when the win-back email went and with which subject.
- for the Sites tab: after each run of a site's index checks, its object
  pushes counts to D1 (`audit_sites.monitor`): checks used today, pages
  known, covered, indexed and waiting, the newest and oldest check, and
  this week's drops and returns. A site's page, `/account/sites/<id>`, uses
  a short hash of the person and the property as its id, so the link never
  shows the domain. The picker's property list comes from one bounded
  `sites.list` call per linked Google account and is held only in the
  Worker's memory for 5 minutes (`src/audit/choices.ts`).
- for "Create these in Search Console" on the Sites tab
  (`src/audit/properties.ts`): only when clicked, an incremental Google
  sign-in for the Search Console write scope with online access, so no
  refresh token is issued; the access token adds each folder with
  `sites.add`, reads back whether it is verified, and is dropped. A folder
  under a domain property the person owns is verified by the parent's
  method; one that is not shows "added, not verified".
- how you signed up, written once when your person id is created: the path
  (MCP client, account page or `seo login`), the MCP client's name and user
  agent or the agent running the CLI, and, if you visited seoskill.dev first
  in that browser, the referring site's host name, the first page's path and
  any `utm_*` tags. These come from the site's `seo_first` cookie. Once,
  within a day of sign-up, the first hosted tool result or `seo login`
  output asks the agent to say through `seo_account` with `found` (or
  `seo account --found`) how it came to SEO Skill, as one answer from a
  fixed list (`FOUND_VIA` in `packages/core/src/commands/account.ts`,
  `migrations/0042_signup_found.sql`, `0047_signup_found_asked.sql`). No
  IP address, country or email
  (`migrations/0003_signup_sources.sql`, `src/signup.ts`).
- one testimonial row per account (`migrations/0048_testimonials.sql`,
  `src/testimonial.ts`): once a site has a measured win, read from the
  progress points, issues lists and AI answer checks above, the result of
  `seo_next` or `seo_report` (or the Monday summary, whichever comes first)
  asks once, with 180 days before it can ask again without a reply. The
  agent answers through `seo_account` with `testimonial` (or `seo account
  --testimonial`): the person's words, the name to show and only the site
  URL, revenue or screenshot they agreed to show, or a no, or a withdrawal
  that clears it. Each answer goes to the maintainer's feedback thread.
  `pnpm --filter @seo/hosted-mcp run testimonials` lists them to approve;
  nothing reaches seoskill.dev until one is added to
  `apps/web/src/content/testimonials.ts` by hand.

Tokens and keys are sealed with AES-GCM under `SEAL_KEY` before they are
written. They are used only to fetch your own data when you ask. The token
your MCP client keeps, and the account page cookie, hold only your sealed
person id.

Outside the weekly-audit beta there are no reports, Search Console or
analytics rows, site lists or request logs. Workers Logs are off. Read sign-ups as totals only with
`pnpm --filter @seo/hosted-mcp run signups` (by day, path, client, referring
site, landing page and `utm_*`). A weekly cron sends the same kind of
totals for the last 7 days to the maintainer's Telegram chat when
`TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set (`src/signup-report.ts`);
it never sends a row for one person. The site's public `/api/stats` shows
the same groupings for every sign-up so far, with any value held by fewer
than three sign-ups counted as Other (`apps/web/worker/discovery.ts`). The same cron reads the site's
anonymous usage events (the `seo-telemetry` D1, SELECT only) and sends the
week's failed runs as totals by version, split into expected states, network
or provider trouble and errors, plus the week's installs and first audits
and day 7 retention by install week (`src/failure-report.ts`). From
`tool_runs` it adds how many hosted accounts hit errors on our side or a
provider's, and the ten most hit by their Google email, so they can be told
and made good. It also
sends a cost report: SEO Skill's DataForSEO balance and spend, the week's
metered use as totals, the paid weekly audit's accounts and sites, and the
Cloudflare account's month-to-date cost estimate when
`CLOUDFLARE_ANALYTICS_TOKEN` is set. An hourly check sends an alert when
the DataForSEO balance is under $100 or the Cloudflare estimate is over $25,
at most once a day each (`src/cost-report.ts`). **Delete everything** on the account page
removes every row for you and revokes the Google sign-ins, so your agents
ask you to sign in again. You can also remove access in your
[Google account](https://myaccount.google.com/connections).

## Develop

```sh
cp .dev.vars.example .dev.vars   # fill in a Google web client and a SEAL_KEY
pnpm --filter @seo/hosted-mcp exec wrangler d1 migrations apply seo-mcp --local
pnpm --filter @seo/hosted-mcp dev
pnpm --filter @seo/hosted-mcp typecheck
```

The `seo-mcp` Worker deploys from `main` through Cloudflare's Git builds, like
the site. Merging a PR deploys it. Its build settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | Repository root (leave blank) |
| Build command | `pnpm build:mcp` |
| Deploy command | `pnpm deploy:mcp` |
| Non-production branch builds | Off |

`pnpm deploy:mcp` applies new D1 migrations before it deploys, so a merged
migration reaches the database first. A deploy keeps the Worker's secrets
(`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SEAL_KEY`, `AHREFS_DR_KEY`,
`BING_CLIENT_ID`, `BING_CLIENT_SECRET`, `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_CHAT_ID`, `INDEXMYSITE_CLIENT_SECRET`, `CRUX_API_KEY`). `CRUX_API_KEY` is a Google
API key with the Chrome UX Report API on; without it `seo_page` says Core
Web Vitals were not checked. Connect Index My Site
uses SEO Skill's confidential client at Index My Site, `seo-skill` (the
`INDEXMYSITE_CLIENT_ID` var in `wrangler.jsonc`), with the redirect
`<PUBLIC_URL>/oauth/indexmysite/callback`; it stays off until
`INDEXMYSITE_CLIENT_SECRET` is set. Google submissions on a plan through
SEO Skill's own Index My Site account stay off until `INDEXMYSITE_API_KEY`
(an API key from that account) is set. When it moves to another Index My
Site account, set `INDEXMYSITE_LEGACY_API_KEY` to the earlier key: each job
keeps a fingerprint of the key that sent it, so earlier jobs are still read,
settled and reported with it, and without it they are left alone. Set
`INDEXMYSITE_SHARED_ACCOUNT` to `true` once Index My Site lists the account
as shared; each job then carries an opaque per-account `onBehalfOf` id (an
HMAC of the account id under `SEAL_KEY`), so Index My Site compares
duplicates only within one person's jobs. Set or change one with
`pnpm --filter @seo/hosted-mcp exec wrangler secret put <NAME>`. A new
`SEAL_KEY` signs everyone out and makes every stored token and key
unreadable. Set `PUBLIC_URL` in `wrangler.jsonc` to move the server,
for example to `https://example.com/seo`, and add `<PUBLIC_URL>/oauth/callback` to
the Google client's redirect URIs and `<PUBLIC_URL>/oauth/bing/callback` to
the Bing client's.
