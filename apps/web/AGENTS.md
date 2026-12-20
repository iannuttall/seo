# Site agent notes

The Astro site for `https://seoskill.dev`. Pages are static. A small Hono
Worker serves the assets and only `/api/t`, `/api/stats`, `/api/founder`
and bounded `/api/tools/*` jobs. Read the root `CONTENT.md` in the same task before you
write any site copy, metadata included.

## Rules

- The hosted MCP Worker (`apps/mcp`) owns `/mcp`, `/mcp/*`, `/oauth/*`,
  `/account`, `/account/*` and `/.well-known/oauth-*`. Never publish site
  pages on those paths. The account page is drawn from this site's
  `/account-shell` page; its state and cookie belong to the MCP Worker.
- The site reads `seo_in`, the MCP Worker's signed-in hint, in
  `BaseLayout.astro`: `data-when="in"` and `data-when="out"` elements show
  for signed-in and signed-out visitors, with no request to the Worker.
- One site cookie, `seo_first`, set once by `BaseLayout.astro` on a first
  visit: the referring host, landing path and `utm_*` tags, for the hosted
  MCP to record where a new person came from.
- The design is copied from Ian's ilo web app: tokens in
  `src/styles/globals.css`, soft `bg-muted` panels, no borders or shadows.
  Do not bring back the old brutalist look. Never use uppercase text: no all-caps eyebrows,
  kickers, labels or headings, and no letter-spaced small caps. Use sentence
  case. Linked cards end with a label
  that says where they go. Reuse the components in
  `src/components` (and `docs-prose` for docs) before writing new markup.
  `src/components/ui` is ilo's Kiwa UI kit (checkbox, input, select,
  badge, card, accordion, toggle group, lucide icons); use it for new
  controls instead of hand-styled elements.
- Never build a form or tool without the site's own components: `FormInput`,
  `FormSelect`, `FormTextarea` and `SiteBox` (the rounded site box with its
  button) in `src/components`, and the checkbox and
  other controls in `src/components/ui`. Never hand-style a native input,
  select or checkbox, including one a script creates: render the component
  in a `<template>` and clone it.
- Docs order, index, breadcrumbs, sitemap and llms.txt all come from
  `src/content/docs-nav.mjs`. The `seo index` page is
  `/docs/indexing` because Cloudflare folds `/index` paths.
- When a URL changes, add a permanent redirect. Report ids in
  `src/content/telemetry/report-ids.mjs` are never removed: old clients
  still send them, and they drive redirects in `public/_redirects`.
- Sharing images are drawn at build time (`src/lib/og-images.ts`). No
  third-party image service.
- Privacy and terms render from the root Markdown files. No security or
  trademark page. Support goes to GitHub Issues; no email address on the
  site.
- `/.well-known/agent-skills/` is generated from `skills/`. Never hand-edit
  or commit it.
- No run or research dates in page copy or example output, such as
  "researched on 30 November 2026", "as of November 2026" or "data from
  this week". A dated page looks out of date the next month. Post and
  changelog dates and month labels in a chart's data are fine.
- People who aren't signed in get the sign-up box (`SetupPrompts` without
  `inline`): their site, then "Start free with Google". Signed-in visitors
  and agents get the prompt instead. Agents read it in the page's Markdown,
  where the box sits (`src/lib/setup-markdown.ts`). Use `inline`, the prompt
  for everyone, only where people come to set up or the prompt is the
  page's output: docs, integrations, agent guides, sample prompts, prompt
  builders and the account page's first run.
- The prompt (`src/content/setup-prompts.ts`) installs the CLI, adds the
  hosted MCP, signs them in and works through the MCP. Docs still teach `npm i -g seo`
  then `seo start` for people who run it themselves. Keep hosted facts in
  step with `apps/mcp/README.md`. Credit Domain Rating as
  Domain Rating by Ahrefs with a link.
- A tool page's prompt to run the tool from an agent, such as the full
  check or the card under a free tool's result, is always the full setup
  box: `SetupPrompts` with `task`, so the prompt sets up SEO Skill first
  and then runs the task. Never a bare one-line `CodeBlock`. When the page
  has a URL or domain box, pass `site` and `siteFrom` so the prompt names
  what the person typed; otherwise the task says "my site", never
  example.com.
- Copy says what the product gives today. No "coming next", no earlier
  versions of the product, and no sections built on what other tools get
  wrong.
- Keep implementation terms (field names, limits, registry words) out of
  public copy.
- All internal links are relative.
- Two columns at most, in every grid, at every width: cards, panels, steps
  and lists alike. Never `grid-cols-3` or more, including `lg:grid-cols-3`.
  Three columns squash the text and make cards too tall. Inside a column
  that is already half the page, stack the cards in one column.
- After a visual change, look at the rendered page on desktop, phone width
  and dark mode. A passing build does not prove the layout.

## Blog posts

- Read `POSITIONS.md` before you write or edit a post. A post agrees with
  every stance in it; a new or changed stance goes into it in the same PR,
  and a changed stance updates every post it lists.
- Answer each `seo lint` review item, `absolute` especially: narrow the
  claim to what its source shows, or say it's Ian's view.
- Before a post is published, and before a published post's claims change,
  get a sceptical review from a separate reviewer (a subagent) that hasn't
  seen the drafting. Give it the draft, `POSITIONS.md`, the live posts on
  the same topic and the post's sources, and don't tell it the post is
  right. Ask it for each claim that contradicts a position or another live
  post, goes further than its source, gives a number without a source, or
  is advice one post gives and another post argues against. Fix each
  finding or record why it stands before publishing.

## Glossary

`/glossary` defines SEO and AI search terms, one anchored entry per term,
from `src/content/glossary.ts`. It covers SEO terms only. Questions about
SEO Skill as a company (price, refunds, security) belong on a FAQ, not here.

- Each entry is a plain definition built on the source that owns the term,
  such as Google's or Bing's own docs, the vendor's docs or the original
  paper, with those sources linked. Claim only what they say.
- Add an entry only when a page needs the term, not to grow the list.
- A post or page links a term's entry (`/glossary#<id>`) on the term's
  first use in running text, once per page. Never change an entry's id.
- A term gets its own article once Search Console shows the glossary page
  with at least 100 impressions in 28 days for searches that name the term.
  Search Console doesn't report anchors, so filter by the term in the query
  and `/glossary` as the page. The entry then keeps a short definition, its
  id and a link to the new article, and posts move their link to the
  article.

## Blog covers

Every post's cover (`public/blog/covers/<slug>.webp`, 1200 by 630) is an
illustrated scene in one house style, set by
`src/assets/og/pages/home.webp`; pass that file to Painter as the style
reference, and never draw another company's mascot or logo outside its own
teardown. The style is polished vector illustration with soft,
rounded shapes, smooth gradient shading and one warm light source, the whole
scene (buildings and people too) drawn as softly as the mascot. Use mostly
charcoal, warm grey and off-white with pops of bright blue, amber and green,
and no grain, noise, paper texture, engraving or hatching. Put the subject in
the right half and keep the left half and the top calm, because the sharing
card draws the logo and heading there on a blue fade. Draw it as if it were
real:

- Correct perspective: one consistent viewpoint, objects sized and
  foreshortened for where they sit, and light from one direction.
- Physical sense: hands grip objects the way a person would, and a
  magnifying glass sits between the eye and what it looks at, lens facing
  the page.
- Anything a person reads faces them. The printed side of a newspaper,
  leaflet, book or screen points at their eyes, never at the viewer.
- No legible text in the art.
- Before using a cover, look at it at full size and check hands, held
  objects, gaze and which way pages face. Regenerate it when any of them is
  wrong; don't publish a cover that only works at thumbnail size.

## Checks

```sh
pnpm build:web
pnpm --filter @seo/web typecheck
pnpm --filter @seo/web test
pnpm deploy:web:dry-run
```
