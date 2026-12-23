<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/s-dark.svg">
    <img src="assets/brand/s.svg" alt="SEO Skill" width="120">
  </picture>
</p>

# Fix Your SEO And Win Customers From Google, ChatGPT And Claude

[![npm](https://img.shields.io/npm/v/seo?style=flat-square)](https://www.npmjs.com/package/seo)
[![GitHub stars](https://img.shields.io/github/stars/iannuttall/seo?style=flat-square)](https://github.com/iannuttall/seo/stargazers)

An SEO and AEO skill and Google Search Console MCP server for Claude Code,
Codex, ChatGPT and Cursor, for SaaS and B2B teams. Your agent finds where
Google and AI answers send your buyers to competitors, then fixes your pages,
builds the ones you're missing and finds the sites that link to them but not
to you.

Most AI SEO tools do one of two things. They hand your agent a checklist of
generic advice, or they feed it estimates from a keyword tool that has never
seen your site. Either way you end up with the same pages everyone else is
publishing. Pages written from a keyword list aren't SEO. They're slop.

This works the other way round. Your agent starts from what your business
sells and who buys it, then works one step at a time from real data: your
clicks, impressions and positions from Search Console, your visits from
Google Analytics, Clicky or Simple Analytics, your Bing data, the dates of
Google updates, a crawl of your site, and what ChatGPT, Gemini and Google's
AI answers say about you and your competitors. You decide what changes.

It's free to use. The skill is yours to change, so make it your own.

## Installation (30-second setup)

### 1. Connect it to your agent

<details>
<summary><strong>Claude Code</strong></summary>

```bash
claude mcp add --transport http seoskill https://seoskill.dev/mcp
```

</details>

<details>
<summary><strong>Codex</strong></summary>

```bash
codex mcp add seoskill --url https://seoskill.dev/mcp
```

</details>

<details>
<summary><strong>Any other agent</strong></summary>

Add `https://seoskill.dev/mcp` as a remote MCP server. Cursor, Claude
Desktop, VS Code and most other agents support it.

</details>

<details>
<summary><strong>The CLI</strong> (for crawls, which run on your machine)</summary>

```bash
npm i -g seo
seo start
```

`seo start` signs you in, connects your agents and installs the skill.

</details>

### 2. Sign in with Google

Your agent opens a Google sign-in. Pick the account that can see your Search
Console. That's your account. There's no password and no signup form.

### 3. Ask it something real

```text
Why did clicks drop on example.com last month?
```

That's it. You're ready to go.

## What you can ask it

- "Why did clicks drop last month? Was it the core update?"
- "Which pages are close to page one, and what do they rank for?"
- "Is this page indexed? If not, why not?"
- "Which searches does this page show up for that it never mentions?"
- "Can ChatGPT, Claude and Perplexity read my site?"
- "Who am I up against in search, and is there demand for a 'vs' or alternatives page?"

Your agent picks the commands, reads the results and shows you what it found.

## Why it exists

I built this because agents kept failing at SEO in the same few ways.

### #1: The agent makes things up

**The problem.** Ask an agent why your traffic dropped and you get a tidy
list of possible causes. Algorithm update, technical issues, content
quality. None of it comes from your site, so none of it helps.

**The fix** is to give it your numbers:

- [`seo report`](https://seoskill.dev/docs/report) shows your totals against the last period, the pages and queries that moved, and the places worth a look: quick wins, low click-through rates, pages stuck on page two, decay and cannibalization.
- [`seo compare`](https://seoskill.dev/docs/compare) lines up the weeks before and after a date, with the Google updates in between.

### #2: Keyword tools are guessing too

**The problem.** Ahrefs and Semrush estimate your traffic from a sample.
They miss most of the long tail, and they rarely agree with each other.

**The fix** is to start from your own data. Search Console is the source of
truth for Google. When you do need keyword volumes or competitor data,
[`seo research`](https://seoskill.dev/docs/research) uses your own
DataForSEO or Ahrefs key, or a [plan's usage](https://seoskill.dev/pricing)
on the hosted server, and it keeps those estimates apart from your real
numbers.

### #3: The agent says it's fixed when it isn't

**The problem.** Agents trust their own edits. Then you find the page is
still noindexed, still redirecting, or still not in Google.

**The fix** is to check the live site:

- [`seo page`](https://seoskill.dev/docs/page) loads one URL and asks Google whether it's indexed.
- [`seo index`](https://seoskill.dev/docs/indexing) checks every page that lost its clicks.
- [`seo crawl`](https://seoskill.dev/docs/crawl) checks the whole site, including what AI agents can read.

### #4: Too many reports

**The problem.** SEO tools love reports. The first version of this had about
70 of them, and almost nobody used most of them.

**The fix** was to cut it down to a handful of commands. Each one takes a
site or a URL, and dates if you want them. There are no settings to tune. Every result
ends with the command to run next, so your agent always knows where to go.

## Reference

| Command | What it returns |
| --- | --- |
| [`seo next`](https://seoskill.dev/docs/next) | Where a site is in the SEO loop and the one step to do now, with its first jobs |
| [`seo report`](https://seoskill.dev/docs/report) | Your Search Console overview for `--site`, then the top rows of each section |
| [`seo page`](https://seoskill.dev/docs/page) | One URL: the live page, its Google index status and its queries |
| [`seo compare`](https://seoskill.dev/docs/compare) | Before and after a date, with Google updates |
| [`seo index`](https://seoskill.dev/docs/indexing) | Google's indexing reasons for known URLs, labelled from live checks, and pages that lost their clicks |
| [`seo submit`](https://seoskill.dev/docs/submit) | Ask Bing and others to crawl pages with IndexNow (free), or send them to Google with Index My Site ($0.10 a page on a paid plan, or your own credits) |
| [`seo research`](https://seoskill.dev/docs/research) | Keywords, search results, competitors, backlinks and AI answer citations from your own key, or a plan's usage on the hosted server |
| [`seo data`](https://seoskill.dev/docs/data) | Raw Search Console or Bing rows, or Clicky and Simple Analytics landing pages |
| [`seo analytics`](https://seoskill.dev/docs/analytics) | Landing pages from Google Analytics, Clicky or Simple Analytics |
| [`seo crawl`](https://seoskill.dev/docs/crawl) | Technical issues and AI agent access across a site (CLI only) |
| [`seo internal-links`](https://seoskill.dev/docs/internal-links) | Internal links to add across a site or to one page (CLI only) |
| [`seo lint`](https://seoskill.dev/docs/lint) | Lines in a draft, title or description that read as AI-written, each with a fix |
| `seo feedback` | Send a bug or idea about SEO Skill, with a proposed fix, to the maintainer |

Every command is also an MCP tool, such as `seo_report`. Crawls and internal links are tools on the local MCP server only (`seo mcp serve`). Add `--json` to any
command when you're scripting it.

The same commands are in the `seo` package for TypeScript, with the CLI's
Google sign-in and saved keys on your machine:

```ts
import { mcpCall, nodeCommandDeps, runNext, runReport } from 'seo'

const deps = nodeCommandDeps({ call: mcpCall })
const next = await runNext({ site: 'sc-domain:example.com' }, deps)
console.log(next.text)

// Don't suggest this search again for this site.
await runReport(
  {
    site: 'sc-domain:example.com',
    mark: 'dismissed',
    suggestion: 'plumbing crm',
    note: "The client's rules don't allow comparison pages",
  },
  deps,
)
```

`SHARED_TOOLS` and `runSharedTool` run any MCP tool by name with its own
input checks.

## What it keeps

As little as possible. The hosted server encrypts and keeps your linked
Google accounts and any keys you save. It also keeps the issues list and
business context your agent saves for a site. It doesn't keep your reports, Search Console
rows or request logs, except what the paid
[weekly site audit](https://seoskill.dev/docs/weekly-site-audit) keeps. The CLI keeps your sign-in in your system
keychain. The [privacy policy](https://seoskill.dev/privacy) has the details.

## Links

- [Documentation](https://seoskill.dev/docs)
- [Cloud agents and CI](https://seoskill.dev/docs/cloud-agents)
- [Add your own analytics source](https://github.com/iannuttall/seo-provider-template)
- [Changelog](https://seoskill.dev/changelog)
- [Questions and bugs](https://github.com/iannuttall/seo/issues)

The skill uses Apache-2.0. The CLI and MCP server are free to use, for
commercial work too, but not to copy or resell: their licence comes with the
[npm package](https://www.npmjs.com/package/seo). The name and artwork are
covered by the [brand policy](TRADEMARKS.md).

The [free page examples](https://seoskill.dev/examples) are adapted from
[SEOFOMO Optimized Pages Examples](https://examples.seofomo.co/) by Aleyda Solis,
published by ORAINTI, S.L. under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We grouped the demo HTML by section, extracted layout CSS and reorganised the
annotations. Keep the credit, source and licence links and note your changes
when you redistribute the examples. The businesses and figures are fictional.
