# SEO Skill

Fix your SEO and win customers from Google, ChatGPT and Claude.

Your AI agent finds where Google and ChatGPT send your buyers to competitors,
then fixes your pages to win them back and builds the ones you're missing. It
works from your own Search Console data, one step at a time, and you approve
each change. It's free to start.

## Set it up

You need a Google account that can see your site in Search Console.

### 1. Install the skill

```bash
npx skills add iannuttall/seo
```

### 2. Connect your account

The skill reads your data through your [seoskill.dev](https://seoskill.dev)
account. Add its MCP server to your agent.

Claude Code:

```bash
claude mcp add --transport http --scope user seoskill https://seoskill.dev/mcp
```

Codex:

```bash
codex mcp add seoskill --url https://seoskill.dev/mcp
```

In Cursor, Claude Desktop and other agents, add `https://seoskill.dev/mcp` as
a remote MCP server. The [setup guides](https://seoskill.dev/integrations)
show the steps for each one.

The first time your agent connects, it opens a Google sign-in. That creates
your free account, with read-only access to Search Console and Google
Analytics. You can add Bing, more Google accounts and research keys later on
your [account page](https://seoskill.dev/account).

### 3. Add the CLI for site crawls

Crawls run on your machine. Install the
[`seo` command](https://www.npmjs.com/package/seo) and link it to the same
account:

```bash
npm i -g seo
seo login
```

### 4. Ask for your first step

```text
What should I do first to win more customers from Google for example.com?
```

## What to ask next

- "Why did clicks drop last month? Was it the Google update?"
- "Which pages are close to page one, and how do we improve them?"
- "Does ChatGPT mention us when buyers ask for a tool like ours?"
- "Which searches do our competitors rank for that we don't?"
- "Crawl the site and fix what stops Google from indexing it."

## Links

- [Documentation](https://seoskill.dev/docs)
- [Pricing](https://seoskill.dev/pricing)
- [Changelog](https://seoskill.dev/changelog)
- [Questions and bugs](https://github.com/iannuttall/seo/issues)
- [Report a security problem privately](https://github.com/iannuttall/seo/security/advisories/new)

The skill uses the [Apache 2.0 licence](LICENSE).
