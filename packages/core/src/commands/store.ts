import { headingLines, PLATFORM_HEADING } from './context.js'
import type { Caller } from './types.js'

// How a fix goes live on a Shopify store, from "## Platform" in the
// business context. A store has no repository, so the steps' pull requests
// become changes made through Shopify's own connector or CLI. SEO Skill
// never writes to a store itself.
export function storeSection(
  site: string,
  text: string,
  call: Caller,
): string | null {
  const platform = headingLines(text, PLATFORM_HEADING.toLowerCase())
  if (!platform.some((line) => /\bshopify\b/i.test(line))) return null
  return [
    '## Making changes on Shopify',
    `This site is a Shopify store, so it has no repository. Wherever these steps say to change the code or open a pull request, make the change in the store with Shopify's own tools instead. Show the person the exact change first and save it only once they agree. Record it with ${call('report', { site, mark: 'started', issues: '<id>', note: '<what changed, where>' })}, and mark it fixed once the live page shows it.`,
    [
      "- In Claude, ChatGPT or another chat app: Shopify's connector, with write access the person approves in their Shopify admin. It edits products, collections and theme files by name, and pages, blogs, menus and metafields through the Admin API, so check those in the admin afterwards. Add redirects with the CLI or in the admin.",
      "- In Claude Code, Codex or Cursor: Shopify's AI Toolkit, then `shopify store auth --store <store>.myshopify.com --scopes <scopes>` once and `shopify store execute --store <store>.myshopify.com --allow-mutations` for each change. Theme files go through `shopify theme pull` and `shopify theme push --unpublished`, and the person publishes the copy.",
      '- With neither connected, ask the person to connect one, as https://seoskill.dev/integrations/shopify explains, or give them the steps in their Shopify admin.',
    ].join('\n'),
    'Where each fix lives:',
    [
      "- Title tag and meta description: the item's search engine listing, stored in the global.title_tag and global.description_tag metafields (the seo field on products and collections).",
      '- Copy, the H1 and image alt text: the product, collection, page or post itself. Most themes use its title as the H1.',
      '- Keeping a page out of Google: the seo.hidden metafield set to 1, which adds noindex and nofollow and drops it from the sitemap. An Unlisted product is hidden too. Ask the person first.',
      '- Redirects: URL redirects under Online Store, Navigation (urlRedirectCreate). Changing a handle with redirectNewHandle true redirects the old URL.',
      "- robots.txt: the theme's robots.txt.liquid template. Keep Shopify's own rules for the cart, checkout, account and search pages.",
      '- Canonicals, structured data, headings set by templates, and links in product cards: theme files, mostly theme.liquid and the product and collection sections. Menus are under Online Store, Navigation.',
    ].join('\n'),
    'Shopify controls the server, its headers, domains, sitemap.xml, the canonical on /collections/<collection>/products/<product> and variant URLs, and Markdown copies of pages. Do not propose changing them, and dismiss a job that needs one with the note "Shopify controls this". Noindex with nofollow together is usually the seo.hidden setting, so ask whether the person meant it before treating it as a fault.',
  ].join('\n')
}
