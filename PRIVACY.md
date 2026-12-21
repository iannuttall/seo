# Privacy policy

Last updated: 19 December 2026

This policy covers SEO Skill: the `seo` command-line tool and library, the
local and hosted MCP servers, your account at seoskill.dev, its paid plans
and weekly site audit, and the seoskill.dev website and its free tools.

## In short

- The command-line tool runs on your machine. Your tokens, settings and
  cache stay there. We only receive anonymous usage counts, and feedback
  you choose to send.
- The hosted server encrypts and keeps your sign-ins and keys so it can
  fetch your own data when you ask. It does not keep your Search Console or
  analytics data, your reports or what you asked for. It counts which tools
  you run and whether they worked, so we can spot failures and make them
  good.
- The paid weekly site audit is the exception. For the sites you add, it
  keeps what the audit needs, listed below, until you remove the site.
- The one-off paid audit is the other exception. For the site you order it
  for, we keep a copy of its Search Console data and one crawl for 90 days.
- We do not sell data or use it for advertising.
- **Delete everything** on the [account page](https://seoskill.dev/account)
  removes everything the hosted server keeps about you.

## What the hosted server keeps

Everything is stored in Cloudflare D1. Tokens, keys and passwords are
encrypted before they are written.

- **Your account.** A random id, made when you first sign in with Google.
  There is no password.
- **Google accounts you link.** Each one's email address and tokens, with
  read-only access to Search Console and Google Analytics.
- **Bing, if you link it.** Each linked Bing account's tokens, with
  read-only access to Bing Webmaster Tools, and a name made from its sites,
  or a numbered name when Bing doesn't list them.
- **Keys you save.** DataForSEO, Ahrefs and TypeSafe keys.
- **Clicky, if you save it.** Each site's ID, sitekey and domain. If you save
  your Clicky login, we keep your username and password encrypted and use
  them only to read your list of Clicky sites. The password never leaves
  the server.
- **Simple Analytics, if you save it.** Your encrypted API key.
- **Machines you link with `seo login`.** A name made from the machine's
  host name, and when it was last used.
- **How you signed up.** Written once: whether you came from an AI agent,
  the account page or `seo login`, the agent or browser name, and, if you
  visited the website first, the site that sent you, your first page and any
  `utm_` tags. In your account's first week, your agent may add how it
  found SEO Skill, picked from a fixed list such as a web search, skills.sh
  or the Cursor Marketplace. No IP address or email. We look at it only
  as totals, in a weekly message to the maintainer and on the public
  [stats page](https://seoskill.dev/stats), where any value shared by fewer
  than three sign-ups shows as Other.
- **Testimonial, if you're asked for one.** When SEO Skill asked, once,
  after one of your sites had a measured win, and the win it named. If you
  send a testimonial, your words, the name to show and only the site URL,
  revenue or Search Console screenshot you agreed to show. A no keeps only
  that you said no, and withdrawing deletes what you sent. Nothing goes on
  seoskill.dev until the maintainer approves it. Kept until you delete
  your account.
- **Issues lists.** For any site you ask about, the issues the checks
  found, with what you marked each one, the day a change went live when
  your agent gives it, and the before and after Search Console numbers for
  fixed ones. Kept until you delete your account.
- **Site history.** For any site, the pages your agent says it published
  and the redirects it set up, with the day each went live. For an audited
  site, also the published date each page states and the pages and
  redirects the weekly crawl found for the first time, with their days.
  Kept until you delete your account.
- **Business context.** The notes your agent saves for a site with
  `seo next`: what the business sells, who buys it, its conversion pages and
  competitors, and when they were saved. Kept for any site, audited or
  not, until you delete your account. When your agent replaces them, the
  last 20 earlier versions are kept too, so a save made by mistake can be
  put back.
- **Google update results.** For any site you ask about, and each audited
  site, what moved in Search Console during each Google ranking update:
  clicks and impressions before and after, brand and not brand, and the
  pages and searches that moved most. Kept until you delete your account,
  so they stay after Search Console drops those days.
- **Usage totals.** One number a day for each kind of paid-for work we do
  for you, such as browser time, Google index checks and research calls. No
  URLs or results.
- **Tool runs.** For each day, how many times you ran each tool and how
  each run ended: worked, or the fixed error code it failed with. No site,
  URL, input or result. We use it to find failures, tell the people they
  hit and make it good, such as with extra credit. Kept for 400 days.
- **Failed runs.** For a run that failed on our side or a provider's: the
  time, tool, error code and fixed reason, the shape of what was asked
  (see [Feedback](#feedback)) and what it took from your usage, so we can
  credit it. The same for a weekly crawl, competitor check, AI answer
  check or internal links run paid from your usage that failed, stopped
  partway or stopped at a URL, page, budget or usage limit, with how many
  pages it read. No site, URL, keyword or result. At most 50 a day; kept
  for 400 days.
- **Beta features** the maintainer turned on for your account.
- **Research results for a day.** What `seo_research` got from DataForSEO
  or Ahrefs, with your key or on our DataForSEO account, and the AI answer
  tasks it queued, so the next
  page of rows and the same questions asked again that day cost you
  nothing more. Each is filed under a hash of your provider key and the
  request, and deleted after 24 hours.

We keep nothing else. Your Search Console, Google Analytics, Clicky and
Simple Analytics data is fetched for each request, returned to your agent
and not kept. Request logs are turned off.

Keys sent as request headers instead of saved are used for that request
only.

The account page sets one essential cookie, `seo_session`, which holds your
encrypted account id for up to 30 days. Beside it sits `seo_in`, which holds
only the number 1 while you are signed in, so the site's pages can show you
your account link in place of the sign-up form.

## Plans, top-ups and auto-reload

If you pick a plan, buy a top-up or turn on auto-reload, Stripe takes the
payment and keeps your card. We keep your Stripe ids, your plan, its status
and the date its usage resets, your auto-reload setting and its monthly cap,
and your balances: how much of the plan's usage, your top-ups and your free
credit is left.

## The free credit

A new account can get a one-off $1 of free usage once it connects a Search
Console site. To give it only once for each group of sites, we keep:

- salted hashes of the Search Console properties of each account that asks
  for it, kept after the account is deleted, so the same sites can't claim
  it again;
- a salted hash of the network block your sign-in came from, for 30 days;
- whether that sign-in passed Cloudflare Turnstile;
- if you add a card to get the credit, a salted hash of the card's Stripe
  fingerprint, or of your Link email when you save the card through Link.

We never keep the sites, your IP address, the card or the email themselves
for this.

## The weekly site audit

For each site you add, we crawl it once a week as `SEOSkillBot`, up to 5,000
pages, following its `robots.txt`. Some pages are loaded in Cloudflare's
browser so we can read what JavaScript builds. For each site we keep:

- the last two crawls: each page's URL, status, title, description, first
  heading, canonical, robots settings, word count and internal links;
- the problems found in them, with when each was found and fixed (fixed
  ones are removed after 90 days), and a one-line count for each of the last
  52 crawls;
- Google's index status for each known page, checked in the background
  each day, with when it dropped out of or came back to the index;
- each page's Search Console clicks and impressions for the last 28 days,
  replaced daily;
- which parts of the site need a browser to read, for 28 days.

**Alerts.** Your alert settings, webhook address and signing secret, and the
alerts sent in the last 30 days. Alert and weekly emails go to your first
Google account's address through our email provider, PostShiba. So does one
welcome email, an hour after you create an account, which says which Search
Console site we can see and what to ask your agent first. If we can't
see SEO Skill in use three days or more after you created your account,
one more email says the same again. We record when each was sent so each goes once.

**Competitor check.** Each paid site gets a weekly check for keywords its
competitors rank for and it does not. It runs on our own provider accounts,
not your keys. We keep the site's competitors, up to 500 of each
competitor's keywords (removed 90 days after they were last fetched), the
keywords ruled out in the last 28 days, and the keywords we suggested. To
run it we send:

- DataForSEO: the site's and its competitors' domains, its main country and
  the candidate keywords;
- TypeSafe: the site's domain, its top 25 Search Console queries and the
  candidate keywords with the competitor pages that rank for them, so its
  Jev model can judge whether each keyword fits the site;
- Ahrefs: the domains in the top 10 results, for their Domain Rating.

**AI answer check.** Each paid site also gets a weekly check of whether
ChatGPT search, Google AI Mode and AI Overviews cite it. It runs on our own
DataForSEO account, not your key. We send DataForSEO the site's domain, its
main country and up to 10 questions from its Search Console queries. We keep
those questions and, for each one and each engine, whether this week's and
last week's answer cited or named the site, which page it cited and the
other sites the answer cited.

**Search Console folders.** If you click Create these in Search Console,
Google asks for permission to add properties. We use it once, to add the
listed folders, and do not keep it.

Remove a site and all of its data is deleted at once.

## The one-off audit

If you buy the one-off SEO and AI search audit, Stripe takes the payment.
We keep your order. That is the Search Console property you chose, the
brief you wrote, your name and email from Stripe, the amount, and when it
was paid, sent on and delivered. The brief, your name and email go to Ian Nuttall,
who writes the audit.

When you pay, we save a copy of the property's Search Console data. It
holds daily clicks and impressions for the last 16 months, and the last 3
months by search, by page, and by search and page. We also crawl the site once, as
`SEOSkillBot`, the way the weekly site audit does, and keep what that
section lists for one crawl. Both are deleted 90 days after you pay, or at
once if you delete your account. The order itself stays as a record of the
purchase until you delete your account.

## The free tools on the website

Most tools run in your browser and send nothing to us: the log file
analyzer, word combiner, pasted or uploaded validators, and the tools that
read a Search Console export.

- **Signed-in tools.** The Google algorithm update checker can read your
  daily clicks through your SEO Skill account. The clicks are fetched for
  that request and not kept. Remove the Google account on the account page
  to stop it.
- **Internal linking tool.** When you sign in and run it, `SEOSkillBot`
  crawls a site from your Search Console (up to 100 pages, or 5,000 for a
  site in the weekly audit), following its `robots.txt`. Each page's URL,
  title, description, headings, opening text and the sentences that could
  hold a link go to TypeSafe on our key, so Jev can judge the links. Your
  Search Console queries are read to count shared searches and not kept.
  The crawl is deleted when the run ends. The result is kept for 24 hours,
  then deleted. We keep a daily count of runs and pages for the limits.
- **Tools that fetch a page.** Checks of a live page, sitemap, robots.txt,
  llms.txt, favicon, Open Graph or search preview send the URL to our
  Cloudflare Worker, which fetches it. The domain age checker asks the
  domain's registry.
- **Tools that use a provider.** Spam Score, website traffic, backlinks,
  competitor keywords and the SERP checker send your input to DataForSEO.
  Domain Rating and the Domain Rating column send domains to Ahrefs. We do
  not keep your input or the results.
- **Limits.** These forms use Cloudflare Turnstile to stop bots. To apply
  daily limits we keep a code made from your IP address that changes each
  day, with a count, and delete it after 48 hours. When you're signed in,
  the code is made from your account instead. We never store the IP
  address itself.
- **One free run a month.** Without an account, each tool runs free once a
  month. To count that we keep a code made from your IP address that
  changes each month, with the tools you used and when, and delete it two
  days after the month ends. Your browser keeps the same list, and you can
  clear it with its site data.
- The update checker loads Google's public Search Status feed straight
  from your browser.

## The website

- **Analytics.** We use [Clicky](https://clicky.com/terms/privacy) to count
  visits, with its cookies turned off. Clicky receives normal request data
  such as the page, referrer, device and IP address. Visit totals are on the
  [stats page](https://seoskill.dev/stats).
- **First-visit cookie.** On your first visit we set one cookie,
  `seo_first`, for 30 days. It holds the site that sent you (the host name
  only), your first page and any `utm_` tags. It is never changed, never
  sent to anyone else, read only if you sign up, and not set if your browser
  sends Global Privacy Control.
- **Hosting.** Cloudflare hosts the website and the hosted server and sees
  normal request data.
- **Payments.** Stripe Checkout and the billing portal are on Stripe's own
  site, under Stripe's policies.

## The command-line tool

The `seo` command and the local MCP server run on your machine and do not
send your reports or data to us.

- **Stored on your machine.** Settings, Google tokens, provider keys, logs
  and a cache, in your user folders with private file permissions. Tokens
  and keys use your system keychain when it is available. Reports and crawls
  are not saved, except the issues list you ask for and the business
  context `seo next` saves, in `context.json`.
- **Cache.** Google and Clicky answers are reused for up to 24 hours, and
  Google index checks for up to 7 days. Old cache rows are removed after 30
  days.
- **Direct requests.** Commands talk straight to Google, Bing, Clicky, Simple Analytics, the
  research providers and the sites you crawl. Each receives only what that
  command needs, plus normal network data.
- **`seo login`.** A linked machine gets short-lived Google and Bing tokens
  and your saved keys from your account, and makes the requests itself.
  Nothing it fetches is sent back.
- **TypeSafe.** With a TypeSafe key, `seo internal-links` sends page titles,
  descriptions, headings, opening sentences and candidate sentences to
  TypeSafe so its Jev model can judge links.
- **Updates.** Once a day the tool asks npm for the latest version number.
  Set `NO_UPDATE_NOTIFIER=1` to stop it.

To remove things:

- `seo auth logout` removes your Google tokens.
- `seo providers <provider> disconnect` removes a saved key.
- `seo cache clear --provider <provider>` clears a provider's cache.
- `seo reset --yes` removes every token, key, setting, cache and log.
- `seo privacy` shows where everything is stored.

## Google data

Connecting Google is optional. We ask for read-only access to your email
address, Search Console and Google Analytics. We use that data only to run
the reports and checks you ask for. We do not use it for advertising or to
train general AI models, and we do not sell it.

Our use of data from Google APIs follows the [Google API Services User Data
Policy](https://developers.google.com/terms/api-services-user-data-policy),
including its Limited Use requirements.

You can remove our access at any time in your
[Google Account connections](https://myaccount.google.com/connections).

## Other services

When you use a provider, it handles your request under its own policy:
[DataForSEO](https://dataforseo.com/privacy-policy) (which says it keeps
API task data for 365 days), [Ahrefs](https://ahrefs.com/legal/privacy-policy),
[TypeSafe](https://typesafe.ai/legal/privacy-policy), Clicky, Simple Analytics, Bing and
Google.

Your AI agent sends tool results to its model provider. That is up to your
agent and its settings, not us.

## Anonymous usage counts

The tool and the hosted server send anonymous events, such as "a report
ran", so we can see what is used and fix what breaks. An event can hold
only:

- the event, report or command name;
- the version, agent type, operating system, chip type and Node version;
- the week the tool was first run;
- for a failure, a fixed reason code, never the error text.

It never holds a site, URL, query, key, account, file path, IP address or
any report data. We store only the day it arrived, not the time. Every field is listed
on the [telemetry page](https://seoskill.dev/telemetry), and totals are on
the [stats page](https://seoskill.dev/stats). Failure and retention counts
stay private and reach the maintainer in a weekly message.

Turn it off with `seo telemetry disable`, `DO_NOT_TRACK=1` or
`SEO_TELEMETRY_DISABLED=1`. It is off in CI.

## Feedback

`seo feedback` and the `seo_feedback` tool send a bug report or idea about
SEO Skill to the maintainer. Your agent writes it and should show it to you
before it sends. A report holds:

- the summary and details your agent wrote, and the tool it is about;
- the version, and the agent or MCP client name;
- your account id and its Google email address, when you use the hosted
  server or a machine linked with `seo login`. Otherwise it is anonymous.

Anything in the text shaped like a key, token or password is removed
before it is sent, but the details can still name a site or URL, so read
them first. The hosted server forwards each report to the maintainer's
workspace in [Amp](https://ampcode.com), where he and an AI agent read it,
and keeps only a daily count per sender, as a one-way hash, to limit how
many it accepts. It is sent even with usage counts turned off, because you
send it on purpose.

When a tool on the hosted server fails because of a bug on our side or a
problem at Google or another provider, the server sends a short report to
the maintainer itself, the same way, so your agent does not need to. It
holds the tool, the error code, a short fixed reason such as the HTTP status
Google answered with or a timeout, the version, the MCP client name, and
your account id and Google email address, which plan the account is on
(free, a usage plan or the per-site plan), the shape of what you asked
for (the tool's options, such as dimensions, dates, row cap and search
type, and how many keywords or filters, never the site, URL, keywords,
queries or filters themselves) and what the run took from your usage. It
does not hold the error message or any site. A first Google timeout is not
sent: your agent is asked to try again, and only a second one within 15
minutes is sent. Only the first such failure each day for each tool and
error code is sent.

The server also keeps each such failed run, with the same shape, reason
and amount taken from your usage, so we can find it and credit you. It
does the same for a weekly crawl, competitor check, AI answer check or
internal links run paid from your usage that failed, whose link judging
failed partway, or that stopped at a URL, page, budget or usage limit.
For each it keeps the kind of run, a fixed reason such as a timeout, a
robots.txt status or which limit, how many pages it read and what it took
from your usage, never the site or a URL. The weekly message lists them.

When a background job fails on our side, such as a weekly crawl, a check,
an internal links run, an Index My Site submission, a payment step or an
audit order handoff, the server sends the same kind of report: where it
failed, a fixed reason such as the error's type or the HTTP status Stripe
answered with, the version, and, when it was for your account, your
account id, Google email address, plan and what it took from your usage.
Only the first of each a day is sent; later ones are counted without any
account. A payment that may have taken your money without adding it to
your usage is sent each time, so we can check and credit you.

The failed runs above are kept, at most 50 a day for an account. They
are deleted with your account and after
400 days.

## Delete your data

- **Hosted account.** **Delete everything** on the
  [account page](https://seoskill.dev/account) deletes your account, linked
  accounts, keys, Clicky sites, machines, audited sites and their data, alert
  history, balances and how you signed up. It cancels a paid plan and
  revokes the Google sign-ins. The salted hashes kept for the free credit
  stay, so it isn't given twice.
- **Your machine.** Run `seo reset --yes`.

Deleting with us does not delete data already held by Google, a provider,
your AI agent or your own backups.

## Changes

When this policy changes, the date at the top changes. Earlier versions are
in the public Git history.

## Questions

Open an issue on [GitHub](https://github.com/iannuttall/seo/issues). Do not
put tokens, keys or private data in a public issue.
