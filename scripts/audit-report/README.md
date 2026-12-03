# Writing an audit playbook

This is the brief for the agent that drafts a buyer's playbook for the
$500 audit on seoskill.dev/audit. Every playbook uses the same design and
the same sections, so follow it exactly. `sample.html` is a finished
example: read it before you start.

## What you get from an order

The intake message for an order (site `seoskill-audit`) has the buyer's
site, their brief and a `curl` line. Run that line to read the order and the
saved copy of their Search Console data. SEO Skill has already started the
crawl. Run the AI answer check with SEO Skill on the 30 buyer questions in
their business context, on all four engines.

## Files

Work in `scripts/audit-report/orders/<order id>/`. The folder is git-ignored,
so buyer data never reaches the repo.

1. Copy `template.html` to `orders/<order id>/playbook.html` and change its
   stylesheet link to `../../report.css`. Never edit `report.css` for one
   buyer.
2. Replace every `{{PLACEHOLDER}}`. Repeat a marked row or block as many
   times as the comment above it allows, and delete optional blocks you
   don't need. Keep the 13 pages, their order and their headings.
3. Write `orders/<order id>/seo-playbook.md` (format below).
4. Lint, render and check (below).

## Rules for the content

- Every number comes from the buyer's own data or the AI answer check. Say
  which source a number comes from when it isn't obvious.
- Keep Search Console's metric names: clicks, impressions (write "shown"),
  click-through rate, average position.
- AI answers "mention" or "cite" a site. Never "name".
- Highlight with `<mark>` one sentence per finding at most, and only the
  sentence a reader should remember. No more than four marks a page.
- Tags: `fix` (red) for work to do, `check` (amber) for a decision,
  `ok` (green) for good or leave alone, `g` (blue) for Google, AI or Both.
- Only findings that survived the human review go in. Leave crawl flags that
  need no work in the crawl table with an `ok` tag, so the buyer sees they
  were checked.
- No dates in the copy. Plain sentences. No "X, not Y" lines and no titles
  split by a comma ("The changes, in order").
- Each change has Why (with numbers), What to do (the exact edit) and How to
  check (a number and a time).

## The Markdown playbook

`seo-playbook.md` is for the buyer's agent. Use this shape:

```markdown
# SEO playbook for example.com

Built from example.com's Search Console, a crawl and 30 AI questions.
Work through the changes in order. Tick each one when it ships.

## Changes

### 1. [ ] Answer "how much traffic does this website get" on the traffic checker
- Page: /tools/website-traffic-checker
- Time: An hour
- Helps: Google and AI
- Why: ...
- What to do: ...
- How to check: ...

## The 30 AI questions

1. ...

## Each month

Check what changed in Search Console for the pages above, ask the same 30
AI questions again with SEO Skill, and pick the next unticked change.
```

List every change from the at-a-glance page, not only the first six.

## Lint, render and check

```sh
node dist/cli.js lint scripts/audit-report/orders/<order id>/playbook.html
node scripts/audit-report/render.mjs scripts/audit-report/orders/<order id>/playbook.html scripts/audit-report/orders/<order id> playbook
```

- `seo lint` must report 0 errors and 0 warnings. Read the review items too.
- The renderer numbers the pages and stops if a `{{PLACEHOLDER}}` is left.
- Open the PDF and look at every page: nothing runs past the footer, no
  table is cut, and each highlight sits on one sentence.
- Send Ian `playbook.pdf` and `seo-playbook.md` for his review. Never send
  anything to the buyer yourself.
