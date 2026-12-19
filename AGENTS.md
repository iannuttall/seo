# Agent Notes

`seo` is a TypeScript SEO CLI, a local stdio MCP server, a hosted MCP server
(`https://seoskill.dev/mcp`, `apps/mcp`), one skill and the seoskill.dev site
(`apps/web`). The public repo is `iannuttall/seo`; the npm package is the
unscoped `seo`. `CLAUDE.md` is a symlink to this file.

This file holds only the rules you need for coding here that the code cannot
tell you. Product and privacy decisions are not rules for this file.

- Read `CONTENT.md` before you write copy a person reads: site, docs, help
  text, result text, README, metadata. Describe the product with the pitch
  in `PRODUCT.md`.
- Read `apps/web/AGENTS.md` before you touch `apps/web`.

## Code patterns

- Each shared command and MCP tool is defined once in
  `packages/core/src/commands` (`tools.ts`). The CLI, the local MCP server
  and the hosted server only supply a `ToolSurface`. Never put report logic
  in a surface.
- Core code must run in Node and in Cloudflare Workers.
- Bing calls run on the hosted server too. Bing's own failures there are
  reported (`hostedBing` in `apps/mcp/src/google.ts`), to show whether
  Bing has started blocking Cloudflare's network again.
- Provider packages (`seo/provider-sdk`) return normalized evidence only.
- Decision models sit behind `packages/core/src/decision-model.ts`.
- Edits to an agent's MCP config keep unrelated settings, make a backup and
  never replace an entry that `seo` did not write.
- The Clicky account password never leaves the server.
- An agent can do anything a person can do on the account page. Each new
  account action (a route in `apps/mcp/src/account.ts`) gets the matching
  `seo_account` option in the same PR, or a reason in `PAGE_ONLY` in
  `scripts/check-account-parity.mjs`; lint fails otherwise. Keys and
  passwords reach the server through a link the person opens, never the
  chat, and payments through a Stripe link.
- The setup prompts on seoskill.dev (`apps/web/src/content/setup-prompts.ts`)
  tell agents exactly what to run. A change to a command or tool they use
  (`seo login`, `seo skill install`, `seo sites`, `seo_next`), to sign-in, to
  the hosted MCP or to a client's MCP commands updates them in the same PR.

## Report truth

- Keep zero, missing, unavailable, filtered, partial and capped distinct. A
  capped or partial source cannot support a zero or an all-clear.
- Do not claim causation, ranking impact or indexing unless the evidence
  shows that exact thing. Label heuristics as heuristics.
- Keep each source's own metric names. A Clicky visit is not a Google
  Analytics session or user. Research data never replaces or blends with
  first-party data.
- Search Console dates use the `America/Los_Angeles` calendar through the
  shared final-data helper.
- Sort with stable tie-breakers so input order never changes output.
- Read every JSON API response with `readJson`, never `response.json()`.
- Bound every fetch, list and output before the work starts, not after.
  Peak memory follows the active work window, not the site size.

## Examples in code

Code, tests, fixtures and code comments use `example.com`, `example.org` or
`*.example`, never Ian's own sites or real account data. Site pages and
blog posts may name real companies and their domains.

## Tests and CI

Add a test only when Ian asks for it or it guards a real bug that hit a
user. Never test a switch, flag, message, copy, config or wiring. Keep a test
only when it proves real behaviour: correct numbers and states from
realistic input, parsing real payloads, security boundaries (OAuth, sealing,
token file permissions, provider package checks, safe MCP config edits), or
public contracts (CLI JSON, MCP tools, package exports, old seoskill.dev
URLs).

CI is one job, `checks` (build, typecheck, lint, test), about two minutes.
Tests make no network calls and do not sleep.

## Working in the repo

- Gates, all four before a change is done: `pnpm build`, `pnpm typecheck`,
  `pnpm test`, `pnpm lint`. Format with `pnpm exec biome format <files>
  --write`.
- The global `seo` on this machine is the published release. To try source
  changes run `pnpm build:package` then `node dist/cli.js <command>`. Do not
  link or shim the global command.
- Commits are focused conventional commits. Ship through a PR to `main`.
- `docs/` and `docs/plans/` are git-ignored local notes. Never depend on
  them for product behaviour. Log each reproducible product bug in the local
  `docs/known-issues.md`.
- Never commit secrets, tokens, `.dev.vars*`, local config, cache files or a
  populated generated credential module.

## Docs

A change a person would notice ships with its docs in the same PR, on
seoskill.dev under `apps/web/src/content/docs/`.

- Put it on the page that owns the feature: a report section on
  `/docs/report`, a crawl rule on `/docs/crawl`, a research action on
  `/docs/research`, a loop step on `/docs/next`. When no page fits, add one
  and list it in `docs-nav.mjs`.
- Give it a heading of its own with what to ask the agent, what comes back
  and how to read it. A table row alone doesn't count.
- When the feature follows Google's guidance, or another primary source,
  link the page that says so, and claim only what that page says.

## Changelog

The thread that ships a PR writes its entry for seoskill.dev/changelog
(`apps/web/src/content/changelog/`, one file per month) in the same PR,
before it merges. Each entry gets its own page,
`/changelog/<date>-<title as a slug>`, and the list at `/changelog` and
`/changelog/page/<n>` is built from the entries, 30 to a page.
Entries are written by hand, never generated from commits.
Never submit any changelog page to Index My Site: not `/changelog`, a list
page or an entry page. They get no search traffic, so it wastes credits.
Other new live URLs still go.

- Add an entry only for a change a person would notice: something new they
  can do, something that works better, or a fix for a problem they could
  hit. Skip refactors, tests, CI, dependency updates, internal tooling,
  analytics, copy and layout polish, marketing and landing pages, blog
  posts, and anything security-sensitive. When nothing qualifies, say so in
  the PR description.
- Write for someone on the hosted MCP: what they ask their agent and what
  they get back, not command names such as `seo next`. Changes that reach
  only people running the CLI or library themselves (local-only fixes,
  library exports, install steps) stay in `CHANGELOG.md` and get no entry.
  Crawls and Bing run through the CLI the agent installs, so they count.
- Write it for that person in the site's voice (`CONTENT.md`): a short
  sentence-case title that names the outcome, one or two sentences of about
  220 characters, at most two points for separate things they notice, and a
  link to the page that explains it. No file names, field names, internals,
  PR numbers or version numbers.
- The link goes to the heading that explains the feature, such as
  `/docs/report#follow-progress-since-your-baseline`, or to the tool's own
  page for a free tool. Never link a page that doesn't explain it, and
  check the anchor is in the built page.
- `kind` is New, Improved or Fixed, and `date` is the day it merges.
  Several PRs for one feature share one entry: update it instead of adding
  another.
- The date and title make the entry page's address, so don't change them
  once the entry has shipped. Fix a typo in the text instead.
- `CHANGELOG.md` stays the npm release notes, so a release PR adds no entry
  of its own.
- Build the site and run `seo lint` on `apps/web/dist/changelog/index.html`
  and on the new entry's page under `apps/web/dist/changelog/`: 0 errors
  and 0 warnings.

## Release and deploy

- Merging to `main` deploys the site and the hosted server through
  Cloudflare's Git builds. The hosted deploy (`pnpm deploy:mcp`) applies new
  D1 migrations first. A new `SEAL_KEY` signs everyone out and makes stored
  keys unreadable.
- Release: bump the version with `npm version <version>
  --no-git-tag-version`, add a `CHANGELOG.md` entry, and merge the PR.
  `package.json` holds the only version: `npm version` writes the copy
  `gemini-extension.json` needs, `release.yml` stamps `server.json`, and the
  other manifests have none. `release.yml` publishes to npm
  with trusted publishing, tags the version and publishes `server.json` to
  the MCP Registry. Never add an `NPM_TOKEN`.
- CLI and local MCP users get a merged change only once it is released.
  After a thread merges a PR that touches `packages/` or `skills/`, it
  releases it right away without asking: it opens and merges a release PR
  for everything merged since the last version, or adds its PR to a release
  PR that is already open. Bump the minor version, or the patch when every
  change is a fix. Then confirm the version on npm and in the MCP Registry,
  and rerun `release.yml` by hand with `dryRun` false if the registry
  missed it.
- Before a release, install the packed tarball in an empty folder and check
  `seo --version`, `seo mcp serve --test`, the `seo` and `seo/mcp` imports
  and the packaged skill.
- Version 1.0.0 removes the old report names (`packages/cli/src/renames.ts`)
  and the 0.2 commands under "More commands" in `seo help all`. Do not add to
  them.

## Naming

The product is SEO Skill when prose needs a name; `seo` is the command and
package. Say "Google Analytics" everywhere outside `packages/core/src/ga4`.
Speak of the skill in the singular. Do not publish or teach `@seo/*`
workspace packages. The skill (`skills/seo/SKILL.md`) is one router file, with detail needed
only sometimes in `skills/seo/references/`; follow `skills/README.md`.
