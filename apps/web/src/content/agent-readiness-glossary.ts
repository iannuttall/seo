// What each agent readiness check means, how to fix it and where the rule
// comes from. The checker's result links each row here, the page lists every
// entry at the bottom, and the agent prompt quotes the fix and sources. Rows
// find their entry by title, so the first entry whose pattern matches wins.
// Claim only what each source says.

export type GlossaryStep =
  | 'in'
  | 'find'
  | 'read'
  | 'fill'
  | 'pay'
  | 'self'
  | 'steer'

export type GlossaryEntry = {
  id: string
  step: GlossaryStep
  term: string
  what: string
  fix: string
  sources: Array<{ label: string; url: string }>
  match: RegExp
}

export const GLOSSARY_STEPS: Record<GlossaryStep, string> = {
  in: 'Agents can get in',
  find: 'Agents can find the job',
  read: 'Agents can read what they compare',
  fill: 'Agents can fill the form',
  pay: 'Agents can pay',
  self: 'Agents can sign up and pay on their own',
  steer: 'Nothing on the page steers the agent',
}

export const GLOSSARY: GlossaryEntry[] = [
  {
    id: 'robots-assets',
    step: 'in',
    term: 'Scripts and styles blocked by robots.txt',
    what: 'A Disallow rule that covers the scripts or stylesheets your pages load. An agent that respects robots.txt loads the page without them, so it may see a broken page.',
    fix: 'Remove or narrow the Disallow rules that match your own script and stylesheet paths, then test those paths against each AI agent.',
    sources: [
      {
        label: 'Google robots.txt specification',
        url: 'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
      },
    ],
    match: /scripts? (?:and|or) (?:styles|stylesheets?)/i,
  },
  {
    id: 'sitemap-robots',
    step: 'in',
    term: 'Sitemap pages blocked for AI agents',
    what: 'We take up to 20 pages from your sitemap, spread across its sections, and test each against the robots.txt rules for every AI agent. A home page that is open can still hide a blocked /products/ or /docs/ section.',
    fix: 'Find the rule that blocks the section and narrow it so the agents you want can reach those pages.',
    sources: [
      {
        label: 'Google robots.txt specification',
        url: 'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
      },
    ],
    match: /rest of your site|in your sitemap/i,
  },
  {
    id: 'robots-agents',
    step: 'in',
    term: 'robots.txt rules for AI agents',
    what: 'ChatGPT-User, Claude-User and Perplexity-User fetch a page when a person asks their assistant to. OAI-SearchBot, Claude-SearchBot and PerplexityBot index pages for AI search. Each company documents the name it uses and says it follows robots.txt.',
    fix: 'Allow the agents that act for a person. Decide separately about the AI search bots and the training crawlers.',
    sources: [
      {
        label: 'OpenAI crawlers',
        url: 'https://platform.openai.com/docs/bots',
      },
      {
        label: 'Anthropic crawlers',
        url: 'https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler',
      },
      {
        label: 'Perplexity crawlers',
        url: 'https://docs.perplexity.ai/guides/bots',
      },
    ],
    match: /robots\.txt (?:blocks|lets in)/i,
  },
  {
    id: 'content-signals',
    step: 'in',
    term: 'Content-Signal',
    what: 'A line in robots.txt that says whether AI may use your pages for search, for answers or for training. It states a preference and blocks nothing.',
    fix: 'Optional. Add a Content-Signal line if you want to state how AI may use your content.',
    sources: [
      { label: 'contentsignals.org', url: 'https://contentsignals.org/' },
    ],
    match: /Content-Signal/i,
  },
  {
    id: 'bot-blocks',
    step: 'in',
    term: 'Firewalls and bot blocks',
    what: 'Personal agents such as Muse, dots and Grok Bot drive an ordinary Chrome browser on a cloud computer. A firewall or CDN rule that blocks data centre traffic, or bot names, turns them away even when robots.txt lets them in.',
    fix: 'Check your firewall, CDN and bot rules for blocks on data centre addresses and AI agent names. Allow verified bots and signed agents instead of blocking all automated traffic.',
    sources: [
      {
        label: 'Cloudflare verified bots',
        url: 'https://developers.cloudflare.com/bots/concepts/bot/verified-bots/',
      },
    ],
    match:
      /real browser|data centre|turned away|same home page as a browser|Chrome didn't load/i,
  },
  {
    id: 'https',
    step: 'in',
    term: 'HTTPS',
    what: 'Whether the plain http address sends visitors to the secure https one.',
    fix: 'Redirect every http address to its https twin with a permanent redirect.',
    sources: [
      {
        label: 'Why HTTPS matters',
        url: 'https://web.dev/articles/why-https-matters',
      },
    ],
    match: /HTTPS|http address/i,
  },
  {
    id: 'sitemap',
    step: 'find',
    term: 'Sitemap in robots.txt',
    what: 'A Sitemap line in robots.txt lets crawlers and agents find pages your links miss.',
    fix: 'Add a Sitemap line with the full address of your sitemap to robots.txt.',
    sources: [
      {
        label: 'Google on building a sitemap',
        url: 'https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap',
      },
    ],
    match: /lists (?:a|no) sitemap/i,
  },
  {
    id: 'job-pages',
    step: 'find',
    term: 'Job pages linked in the HTML',
    what: 'Your pricing, sign-up, contact or booking, product and cart pages, linked from your home page with ordinary links in the HTML your server sends. Agents that fetch pages without running scripts only see those links.',
    fix: 'Link your main job pages from the home page with a plain a element and an href, in the HTML the server sends.',
    sources: [
      {
        label: 'Google on crawlable links',
        url: 'https://developers.google.com/search/docs/crawling-indexing/links-crawlable',
      },
    ],
    match: /job page|sent us to|didn't load|slow down|No pricing, sign-up/i,
  },
  {
    id: 'noindex',
    step: 'find',
    term: 'noindex',
    what: 'A robots meta tag or header that keeps a page out of search results. Agents can still open it, but AI search has less reason to send them there.',
    fix: 'Remove noindex from pages you want agents and AI search to reach, such as pricing and product pages.',
    sources: [
      {
        label: 'Google on blocking indexing',
        url: 'https://developers.google.com/search/docs/crawling-indexing/block-indexing',
      },
    ],
    match: /noindex/i,
  },
  {
    id: 'soft-404',
    step: 'find',
    term: 'Soft 404',
    what: 'A page that does not exist but answers HTTP 200. An agent may take the empty page for real content.',
    fix: 'Answer HTTP 404 or 410 for addresses that do not exist.',
    sources: [
      {
        label: 'Google on soft 404 errors',
        url: 'https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors#soft-404-errors',
      },
    ],
    match: /does not exist|answer 404/i,
  },
  {
    id: 'canonical',
    step: 'find',
    term: 'Canonical link',
    what: 'A link rel="canonical" tag that names the address you want used when a page can be reached several ways.',
    fix: 'Add a canonical link to each page that points to its own preferred address.',
    sources: [
      {
        label: 'Google on canonical URLs',
        url: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
      },
    ],
    match: /canonical/i,
  },
  {
    id: 'agent-guide',
    step: 'self',
    term: 'A start guide for agents',
    what: 'A short part of llms.txt, or of the Markdown copy of your home page, that links to sign-up and to your plans and says what each plan costs. An agent reading it knows where to start without clicking around.',
    fix: 'Add a section for agents to llms.txt with links to sign-up, pricing and upgrading, the price of each plan and how to connect over MCP or the API.',
    sources: [{ label: 'The llms.txt proposal', url: 'https://llmstxt.org/' }],
    match: /llms\.txt (?:links|doesn't link)|Markdown copy shows/i,
  },
  {
    id: 'markdown',
    step: 'find',
    term: 'Markdown copy',
    what: 'A clean Markdown version of a page, linked from it or sent when an agent asks for text/markdown. Agents read the text without the layout.',
    fix: 'Optional. Serve a Markdown copy of key pages, linked with a rel="alternate" tag of type text/markdown or sent for an Accept text/markdown request.',
    sources: [{ label: 'The llms.txt proposal', url: 'https://llmstxt.org/' }],
    match: /Markdown copy/i,
  },
  {
    id: 'agent-files',
    step: 'find',
    term: 'Agent files',
    what: 'Files under your site root that describe it to agents, such as llms.txt, an MCP server card, an agent skills index, an API catalog and OAuth metadata. They help agents that connect through an API more than agents that browse.',
    fix: 'Optional. Publish the ones that match what you offer, such as an MCP server card if you run an MCP server.',
    sources: [
      { label: 'The llms.txt proposal', url: 'https://llmstxt.org/' },
      {
        label: 'API catalog (RFC 9727)',
        url: 'https://www.rfc-editor.org/rfc/rfc9727',
      },
    ],
    match: /^(?:Found|No) .*(?:llms\.txt|catalog|card|OAuth|UCP|ACP)/i,
  },
  {
    id: 'server-html',
    step: 'read',
    term: 'Text in the server HTML',
    what: 'Whether a page has its text in the HTML the server sends. Agents that fetch pages, such as ChatGPT-User, do not run scripts, so a page built by scripts looks almost empty to them.',
    fix: 'Render the main text, prices and links on the server, with server-side rendering or static generation.',
    sources: [
      {
        label: 'Google on JavaScript SEO basics',
        url: 'https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics',
      },
    ],
    match: /built by scripts|Text is in the HTML/i,
  },
  {
    id: 'product-ids',
    step: 'read',
    term: 'GTIN, SKU, brand and image',
    what: 'Identifiers in Product structured data that let agents and shopping feeds match the same product across shops.',
    fix: 'Add gtin, sku or mpn, brand and image to the Product structured data on every product page.',
    sources: [
      {
        label: 'Google product structured data',
        url: 'https://developers.google.com/search/docs/appearance/structured-data/product',
      },
    ],
    match: /GTIN|SKU|has (?:no )?(?:a )?brand|has (?:no )?(?:an )?image/i,
  },
  {
    id: 'product-data',
    step: 'read',
    term: 'Product structured data',
    what: 'Product and Offer structured data with the price, currency and stock, matching what the page shows. An agent reads what you sell without guessing from the layout.',
    fix: 'Add Product structured data with an Offer that has price, priceCurrency and availability, and keep it the same as the visible price.',
    sources: [
      {
        label: 'Google product structured data',
        url: 'https://developers.google.com/search/docs/appearance/structured-data/product',
      },
      {
        label: 'Google merchant listing structured data',
        url: 'https://developers.google.com/search/docs/appearance/structured-data/merchant-listing',
      },
    ],
    match:
      /product structured data|structured price|product pages?|Sampled|sample more/i,
  },
  {
    id: 'plan-data',
    step: 'read',
    term: 'Structured data for plans',
    what: 'An Offer for each plan, with its price and currency, on a SoftwareApplication, Service or Product. An agent can compare plans without guessing from the page.',
    fix: 'Add SoftwareApplication or Product structured data with one Offer per plan, each with price and priceCurrency.',
    sources: [
      {
        label: 'schema.org SoftwareApplication',
        url: 'https://schema.org/SoftwareApplication',
      },
      { label: 'schema.org Offer', url: 'https://schema.org/Offer' },
    ],
    match: /Plan structured data|plans have no structured data/i,
  },
  {
    id: 'shipping-returns',
    step: 'read',
    term: 'Shipping and returns',
    what: 'Shipping costs and the returns policy, in structured data or linked from product pages. Agents check these before they buy.',
    fix: 'Add shipping details and a return policy to your Offer structured data, or link both policies from every product page.',
    sources: [
      {
        label: 'Google merchant listing structured data',
        url: 'https://developers.google.com/search/docs/appearance/structured-data/merchant-listing',
      },
    ],
    match: /shipping or returns/i,
  },
  {
    id: 'organization',
    step: 'read',
    term: 'Organization and sameAs',
    what: 'Organization structured data on the home page names who runs the site, and sameAs links point to your profiles elsewhere. An agent can tell the official site from a reseller or a copy.',
    fix: 'Add Organization structured data to the home page with your name, logo, url and sameAs links to your official profiles.',
    sources: [
      {
        label: 'Google organization structured data',
        url: 'https://developers.google.com/search/docs/appearance/structured-data/organization',
      },
    ],
    match: /Organization|other profiles/i,
  },
  {
    id: 'structured-data',
    step: 'read',
    term: 'Structured data that parses',
    what: 'JSON-LD blocks that are valid JSON. A block that fails to parse is lost, with every fact in it.',
    fix: 'Validate each JSON-LD block and fix the syntax errors.',
    sources: [
      {
        label: 'Schema Markup Validator',
        url: 'https://validator.schema.org/',
      },
      {
        label: 'Google intro to structured data',
        url: 'https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data',
      },
    ],
    match: /structured data (?:doesn't )?parses?/i,
  },
  {
    id: 'title-description',
    step: 'read',
    term: 'Title and meta description',
    what: 'The title element and meta description, which agents read first to tell what a page is about.',
    fix: 'Give each page a unique title and a meta description that says what it offers.',
    sources: [
      {
        label: 'Google on title links',
        url: 'https://developers.google.com/search/docs/appearance/title-link',
      },
      {
        label: 'Google on snippets',
        url: 'https://developers.google.com/search/docs/appearance/snippet',
      },
    ],
    match: /title (?:and|or) (?:meta )?description|meta description/i,
  },
  {
    id: 'lang',
    step: 'read',
    term: 'Page language',
    what: 'The lang attribute on the html element, which tells software the language of the page.',
    fix: 'Set lang on the html element, such as lang="en".',
    sources: [
      {
        label: 'W3C on declaring language',
        url: 'https://www.w3.org/International/questions/qa-html-language-declarations',
      },
    ],
    match: /page language/i,
  },
  {
    id: 'headings',
    step: 'read',
    term: 'Headings',
    what: 'One main H1 heading and headings in order, without skipping levels. Agents use them to tell what a page and each part of it is about.',
    fix: 'Give each page one H1 and nest the other headings in order.',
    sources: [
      {
        label: 'W3C headings tutorial',
        url: 'https://www.w3.org/WAI/tutorials/page-structure/headings/',
      },
    ],
    match: /heading/i,
  },
  {
    id: 'landmarks',
    step: 'read',
    term: 'Landmarks',
    what: 'The main and nav elements, which mark the content and the menu so software can skip to either.',
    fix: 'Wrap the main content in a main element and the menus in nav elements.',
    sources: [
      {
        label: 'W3C landmark regions',
        url: 'https://www.w3.org/WAI/ARIA/apg/practices/landmark-regions/',
      },
    ],
    match: /menu and main content|<main>|<nav>/i,
  },
  {
    id: 'open-graph',
    step: 'read',
    term: 'Open Graph',
    what: 'Meta tags that give a shared link its title, description and image.',
    fix: 'Add og:title, og:description, og:image and og:url to each page.',
    sources: [{ label: 'The Open Graph protocol', url: 'https://ogp.me/' }],
    match: /Open Graph/i,
  },
  {
    id: 'freshness',
    step: 'read',
    term: 'Updated date',
    what: 'A dateModified value in structured data that says when the facts on a page last changed.',
    fix: 'Add dateModified to the structured data of pages with prices and facts, and update it when they change.',
    sources: [
      {
        label: 'schema.org dateModified',
        url: 'https://schema.org/dateModified',
      },
    ],
    match: /updated date|last updated|pages are recent/i,
  },
  {
    id: 'snippet-limits',
    step: 'read',
    term: 'Snippet limits',
    what: 'nosnippet and max-snippet rules in robots meta tags. Google says they also control how a page appears in AI Overviews and AI Mode, and can stop it being used as a direct input for them.',
    fix: 'Remove nosnippet and max-snippet from pages you want quoted, unless you mean to limit them.',
    sources: [
      {
        label: 'Google on generative AI controls',
        url: 'https://developers.google.com/search/docs/fundamentals/gen-ai-controls',
      },
      {
        label: 'Google on snippet controls',
        url: 'https://developers.google.com/search/docs/appearance/snippet',
      },
    ],
    match: /snippet/i,
  },
  {
    id: 'alt-text',
    step: 'read',
    term: 'Alt text',
    what: 'The alt attribute that says what an image shows. Without it an agent cannot tell what a product photo or chart shows.',
    fix: 'Add alt text that describes each meaningful image, and alt="" on images that are only decoration.',
    sources: [
      {
        label: 'W3C images tutorial',
        url: 'https://www.w3.org/WAI/tutorials/images/',
      },
    ],
    match: /alt text/i,
  },
  {
    id: 'autocomplete',
    step: 'fill',
    term: 'autocomplete',
    what: 'An attribute that says what a form field holds, such as email or cc-number. Browsers and agents fill saved details from it.',
    fix: 'Add the matching autocomplete value to every field that asks for personal or payment details.',
    sources: [
      {
        label: 'HTML standard on autofill',
        url: 'https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill',
      },
    ],
    match: /autocomplete/i,
  },
  {
    id: 'captcha',
    step: 'fill',
    term: 'Captchas',
    what: 'A test that a visitor is human. It can stop an agent finishing a form, and it is often the right call against spam.',
    fix: 'Weigh the spam it stops against the visitors who now send an agent. Where you can, use a check that runs in the background and only challenges traffic that looks risky.',
    sources: [
      {
        label: 'W3C on the inaccessibility of CAPTCHA',
        url: 'https://www.w3.org/TR/turingtest/',
      },
    ],
    match: /captcha|Turnstile|reCAPTCHA|hCaptcha/i,
  },
  {
    id: 'forms',
    step: 'fill',
    term: 'Form labels and named buttons',
    what: 'A label tied to every form field and a name on the button that sends the form. Agents find fields by their label, the same way screen readers do.',
    fix: 'Tie a label element to every field with for and id, and give each submit button visible text or an aria-label.',
    sources: [
      {
        label: 'W3C forms tutorial',
        url: 'https://www.w3.org/WAI/tutorials/forms/labels/',
      },
    ],
    match: /\bforms?\b|label/i,
  },
  {
    id: 'control-names',
    step: 'fill',
    term: 'Names on links and buttons',
    what: 'The text or label software reads for a link or button. An icon with no text or label looks like an empty control.',
    fix: 'Give icon links and buttons an aria-label or visually hidden text that says what they do.',
    sources: [
      {
        label: 'MDN on accessible names',
        url: 'https://developer.mozilla.org/en-US/docs/Glossary/Accessible_name',
      },
    ],
    match: /no name|have names|has a name|get their names|without names/i,
  },
  {
    id: 'link-text',
    step: 'fill',
    term: 'Link text',
    what: 'Words in a link that say where it goes. An agent picks links by their words, so "click here" and "learn more" tell it nothing.',
    fix: 'Rewrite vague links so each says where it goes, such as "See pricing".',
    sources: [
      {
        label: 'WCAG on link purpose',
        url: 'https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html',
      },
    ],
    match: /say where they go|say nothing about/i,
  },
  {
    id: 'accessibility-tree',
    step: 'fill',
    term: 'Accessibility tree',
    what: 'The tree of names, roles and states a browser builds from the page. Agents that run a browser use it to find and press things.',
    fix: 'Use native HTML elements where you can, and fix the problems Chrome lists for your page in Lighthouse.',
    sources: [
      {
        label: 'MDN on the accessibility tree',
        url: 'https://developer.mozilla.org/en-US/docs/Glossary/Accessibility_tree',
      },
    ],
    match: /accessibility tree/i,
  },
  {
    id: 'target-size',
    step: 'fill',
    term: 'Target size',
    what: 'Buttons and links big enough, and far enough apart, to press without hitting the one next to them.',
    fix: 'Make controls at least 24 by 24 CSS pixels, or leave that much space around them.',
    sources: [
      {
        label: 'WCAG on target size',
        url: 'https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html',
      },
    ],
    match: /big enough|too small/i,
  },
  {
    id: 'hidden-focus',
    step: 'fill',
    term: 'Hidden elements that take focus',
    what: 'Links or buttons inside an aria-hidden area that can still take focus. Software is told they are not there, yet they can be pressed.',
    fix: 'Remove aria-hidden from parts people can use, or take their controls out of the tab order.',
    sources: [
      {
        label: 'axe rule aria-hidden-focus',
        url: 'https://dequeuniversity.com/rules/axe/4.10/aria-hidden-focus',
      },
    ],
    match: /take focus/i,
  },
  {
    id: 'layout-shift',
    step: 'fill',
    term: 'Layout shift',
    what: 'Content that moves while the page loads. An agent can press the wrong thing when a button moves under it.',
    fix: 'Reserve space for images, ads and late content, and avoid adding content above what is already on screen.',
    sources: [{ label: 'web.dev on CLS', url: 'https://web.dev/articles/cls' }],
    match: /jump/i,
  },
  {
    id: 'load-speed',
    step: 'fill',
    term: 'Largest Contentful Paint',
    what: 'How long the main content takes to show. web.dev counts 2.5 seconds or less as good.',
    fix: 'Speed up the main image or text block, such as by serving smaller images and cutting scripts that block it.',
    sources: [{ label: 'web.dev on LCP', url: 'https://web.dev/articles/lcp' }],
    match: /load quickly|slow to load/i,
  },
  {
    id: 'webmcp',
    step: 'fill',
    term: 'WebMCP',
    what: 'A proposed browser API that lets a page offer its actions, such as search or add to cart, as tools an agent can call instead of clicking. Few agents use it yet.',
    fix: 'Optional. Register your main actions as WebMCP tools once your users’ agents support it.',
    sources: [
      {
        label: 'WebMCP proposal',
        url: 'https://github.com/webmachinelearning/webmcp',
      },
    ],
    match: /WebMCP/i,
  },
  {
    id: 'prices-text',
    step: 'pay',
    term: 'Prices as text',
    what: 'Prices written in the page text, not drawn in images or added by scripts. An agent tells the person what it will cost before it pays.',
    fix: 'Show every price and plan in the HTML text of your pricing and product pages.',
    sources: [
      {
        label: 'Google on JavaScript SEO basics',
        url: 'https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics',
      },
    ],
    match: /prices/i,
  },
  {
    id: 'agent-payments',
    step: 'self',
    term: 'Paying without your pages',
    what: 'A way for an agent to start paying without clicking through your site. That can be an MCP tool that returns a checkout link, a hosted checkout, an agent checkout protocol such as ACP or UCP, or payment over HTTP 402 with x402.',
    fix: 'For plans, add an MCP tool or API call that returns a Stripe Checkout link the person approves. For stores, look at UCP through Google Merchant Center or ACP. For pay per call, look at x402.',
    sources: [
      {
        label: 'Stripe agentic commerce',
        url: 'https://docs.stripe.com/agentic-commerce',
      },
      { label: 'Universal Commerce Protocol', url: 'https://ucp.dev/' },
      { label: 'x402', url: 'https://docs.x402.org/introduction' },
    ],
    match: /your site's pages/i,
  },
  {
    id: 'hosted-checkout',
    step: 'pay',
    term: 'Hosted checkout',
    what: 'A checkout page your payment provider runs, such as Stripe Checkout or Paddle, that a link can open without an account on your site. Most agents stop at a sign-in and hand back to the person.',
    fix: 'Let people pay before they make an account, with a hosted checkout link, and create the account after payment.',
    sources: [
      {
        label: 'Stripe Checkout',
        url: 'https://docs.stripe.com/payments/checkout',
      },
      {
        label: 'Stripe Payment Links',
        url: 'https://docs.stripe.com/payment-links',
      },
    ],
    match: /paying|add to cart|Paying opens/i,
  },
  {
    id: 'wallets',
    step: 'pay',
    term: 'Wallets agents carry',
    what: 'Payment methods a person has already saved, such as Link by Stripe, Shop Pay, Google Pay and Apple Pay. An agent pays with them without typing card details.',
    fix: 'Turn on Link, Shop Pay, Google Pay or Apple Pay in your checkout.',
    sources: [
      { label: 'Link by Stripe', url: 'https://docs.stripe.com/payments/link' },
      {
        label: 'Shop Pay',
        url: 'https://help.shopify.com/en/manual/payments/shop-pay',
      },
    ],
    match: /wallet|Shop Pay|Link by Stripe|Apple Pay|Google Pay|PayPal/i,
  },
  {
    id: 'commerce-protocols',
    step: 'pay',
    term: 'Agent checkout protocols',
    what: 'Open standards that let an agent search a catalogue, fill a cart and check out. UCP is Google’s, built with Shopify and large retailers. ACP is from OpenAI and Stripe. A store publishes a profile at /.well-known/ucp or /.well-known/acp.json.',
    fix: 'Stores can join UCP through Google Merchant Center. Shopify stores should check what their platform already turns on.',
    sources: [
      {
        label: 'Google UCP guide',
        url: 'https://developers.google.com/merchant/ucp',
      },
      {
        label: 'Agentic Commerce Protocol',
        url: 'https://github.com/agentic-commerce-protocol/agentic-commerce-protocol',
      },
    ],
    match: /Built on/i,
  },
  {
    id: 'mcp-auth',
    step: 'self',
    term: 'MCP sign-in and client registration',
    what: 'How an MCP client connects on its own. The server answers 401 and points to its protected resource metadata, which names the sign-in server. That server lets a new client register with dynamic client registration or a client metadata document, so no developer has to set it up.',
    fix: 'Answer unauthenticated MCP requests with 401 and a WWW-Authenticate header that points to /.well-known/oauth-protected-resource, and support dynamic client registration or client metadata documents.',
    sources: [
      {
        label: 'MCP authorization specification',
        url: 'https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization',
      },
      {
        label: 'OAuth protected resource metadata (RFC 9728)',
        url: 'https://www.rfc-editor.org/rfc/rfc9728',
      },
      {
        label: 'OAuth dynamic client registration (RFC 7591)',
        url: 'https://www.rfc-editor.org/rfc/rfc7591',
      },
    ],
    match: /MCP/i,
  },
  {
    id: 'prompt-create',
    step: 'self',
    term: 'prompt=create',
    what: 'An OpenID Connect value a client adds to the sign-in request to ask for the sign-up screen instead of sign-in. The sign-in server lists create in prompt_values_supported in its metadata so clients know it works. With it, an agent connecting for a new user sends them straight to creating an account.',
    fix: 'Handle prompt=create on your authorize endpoint by showing sign-up, then continue the normal OAuth flow. Add "prompt_values_supported": ["none", "login", "consent", "create"] to your authorization server metadata.',
    sources: [
      {
        label: 'OpenID Connect prompt=create',
        url: 'https://openid.net/specs/openid-connect-prompt-create-1_0.html',
      },
    ],
    match: /Connecting (?:can create|needs an existing)/i,
  },
  {
    id: 'hidden-instructions',
    step: 'steer',
    term: 'Hidden instructions to AI',
    what: 'Text hidden from visitors that tells an AI what to say or do, also called prompt injection. An agent about to spend someone’s money is the one most at risk.',
    fix: 'Remove the hidden text. If nobody on your team wrote it, treat it as a hack and check how it got there.',
    sources: [
      {
        label: 'OWASP on prompt injection',
        url: 'https://genai.owasp.org/llmrisk/llm01-prompt-injection/',
      },
      {
        label: 'Google spam policies on hidden text',
        url: 'https://developers.google.com/search/docs/essentials/spam-policies#hidden-text-and-link-abuse',
      },
    ],
    match: /hidden instruction/i,
  },
]

export function glossaryFor(title: string): GlossaryEntry | undefined {
  return GLOSSARY.find((entry) => entry.match.test(title))
}
