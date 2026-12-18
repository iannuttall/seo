# Agent skills

This package ships one skill: `seo`. It teaches an agent how to use `seo`
without reading the whole repo.

`SKILL.md` opens with what the skill does, then sets up the CLI and the
hosted MCP the way the setup prompts on seoskill.dev do, picks the tool for
each request, runs the SEO loop through `seo_next` and sets the rules for
reporting. Detail an agent needs only sometimes lives in `references/`, one
file per job: setup, the loop, reports, research, site work (crawls, links,
copy and new sites), indexing, and the account. Together they map the whole
product, so an agent can build its own routines from the tools. Tool options
and prices stay in the tool descriptions, so the skill never repeats them.
A new tool, report section or research action updates the reference file
that owns its job in the same PR.

skills.sh search matches the skill's name and description, not its body, and
counts installs per repo and folder. Keep the name `seo`, the folder
`skills/seo` and the search phrases in the description.

The hosted MCP resource and `/.well-known/agent-skills/` publish `SKILL.md`
alone, so it must work without the reference files. It links their GitHub
copy for agents that don't have them.

## Install during setup

Install the CLI and run the guided setup when you are starting from scratch:

```bash
npm i -g seo
seo start
```

Setup offers to install both the skill and local MCP server. If the CLI is
already set up, install or reinstall the skill directly:

```bash
seo skill install
```

The skill can call the CLI directly when MCP tools are not available. The npm
package and repository contain the same skill.

Use `seo skill list` or `seo skill path seo` to inspect the copy bundled with
the npm package.

## The commands

The MCP tools and CLI commands are the same set: `seo_report` and
`seo report`, `seo_page` and `seo page`, and so on. They are defined once in
`packages/core/src/commands/tools.ts`, so the hosted server, the local server
and the CLI cannot drift apart. The local server adds `seo_crawl` and
`seo_internal_links`.

## Adding a report

A new Search Console analysis becomes a section of `seo report`, not a new
command: add it to `SECTIONS` in `packages/core/src/commands/report.ts` with
its core report function. Every surface then shows it. No new skill file is
needed. Add a command only when Ian changes the product contract.

Run `pnpm skills:validate` after changing the skill or the registry. The
validator checks the skill frontmatter and word count, that every command and
report id the skill names resolves, that the MCP tool names are real, and that
every `evals/*.json` is well formed.

## Evals

Behaviour tests for the skill live in the top-level `evals/` directory. See
[../evals/README.md](../evals/README.md) for the file shape and how to run them.
