// The CMS publishing guides (/integrations/wordpress and the rest).
import type { Ask, Faq } from './integrations.ts'

/**
 * A CMS whose own MCP server lets the agent make the fixes SEO Skill finds.
 * SEO Skill never writes to the site: these pages pair it with the CMS's
 * official MCP. Facts come from the vendor pages in `sources`, read on
 * `checked`.
 */
export type Cms = {
  id: string
  name: string
  title: string
  metaTitle: string
  description: string
  lead: string
  /** The page's question answered in two to four sentences, shown at the top. */
  answer: string
  /** The vendor's MCP server or connector, by its own name. */
  mcp: string
  /** How a person adds it, in order. */
  /** What the setup prompt adds on this page, after SEO Skill's own steps. */
  setupSteps: string[]
  /** Who can use it, from the vendor's pages. */
  needs: string
  /** SEO fixes it can make. */
  canChange: { title: string; text: string }[]
  /** What it cannot change, or where results vary. */
  limit: string
  /** The MCP servers a person can choose between, when there is more than one. */
  options?: { title: string; text: string }[]
  /** The line under the options heading, when hosting is not what decides. */
  optionsText?: string
  asks: Ask[]
  faq: Faq[]
  checked: string
  sources: { fact: string; url: string }[]
}

export const cmsList: Cms[] = [
  {
    id: 'wordpress',
    name: 'WordPress',
    title: 'WordPress MCP server for SEO',
    metaTitle: 'WordPress MCP server for SEO, with Search Console data',
    description:
      'Which WordPress MCP server to use, how to connect it, and how SEO Skill finds the fixes in your Search Console for it to make as drafts.',
    lead: 'Choose a WordPress MCP server and connect it so your agent can make the fixes SEO Skill finds.',
    answer:
      'There are two official WordPress MCP servers: the WordPress.com MCP server for WordPress.com and Jetpack sites, and the free MCP Adapter plugin for self-hosted sites. With either, SEO Skill finds the posts that need work in your own Search Console, and the WordPress MCP rewrites their titles, content or a single section, as drafts if you ask for them. It works on WordPress.com sites on any plan, and on self-hosted sites through Jetpack with Jetpack AI or the free MCP Adapter plugin. SEO Skill itself never changes your site.',
    mcp: 'WordPress.com MCP server',
    options: [
      {
        title: 'WordPress.com MCP server',
        text: 'For WordPress.com sites on any plan, and self-hosted sites through Jetpack on a plan with Jetpack AI. You sign in with OAuth, so it works in Claude and ChatGPT on the web as well as coding agents. This is the one the setup prompt adds.',
      },
      {
        title: 'MCP Adapter plugin',
        text: 'Free from WordPress.org, for self-hosted sites on WordPress 6.9 or newer. Desktop and coding agents connect with an Application Password. It offers only the abilities your plugins make public, such as Yoast SEO Abilities.',
      },
      {
        title: "Automattic's wordpress-mcp plugin",
        text: 'Archived and no longer maintained. Its own page says not to use it for new sites, so pick one of the two above.',
      },
    ],
    setupSteps: [
      'If my site is self-hosted, check with me that it runs Jetpack, connected to WordPress.com, on a Jetpack plan that includes Jetpack AI. Without that plan, stop and tell me the free route is the MCP Adapter plugin from WordPress.org.',
      'Add the WordPress.com MCP server, https://public-api.wordpress.com/wpcom/v2/mcp/v1, next to seoskill, and wait while I sign in to WordPress.com and choose Full access. If you cannot add servers yourself, such as in Claude or ChatGPT on the web, tell me to add the WordPress.com connector from its directory instead.',
      'Save every WordPress change as a draft for me to read, unless I say otherwise.',
    ],
    needs:
      'A WordPress.com site, on any plan including free. A self-hosted site connects through Jetpack, on a Jetpack plan that includes Jetpack AI. Without one, the free route is the official MCP Adapter plugin.',
    canChange: [
      {
        title: 'Post and page titles and content',
        text: 'Create, read, update and delete posts and pages. New posts start as drafts.',
      },
      {
        title: 'One section at a time',
        text: 'Change a single block of a post in place, so a weak introduction gets rewritten without touching the rest.',
      },
      {
        title: 'Categories, tags and custom post types',
        text: 'Including WooCommerce products and types added by themes or plugins.',
      },
      {
        title: 'The homepage meta description',
        text: 'On Premium, Business and Commerce plans, and only while no other SEO plugin is active.',
      },
    ],
    limit:
      "WordPress.com lists no tool for a single post's SEO title or meta description. With Yoast SEO, its Abilities can read those fields, but its update Ability covers canonical URLs, key content flags and robots settings. An update with status publish goes live at once, so ask for drafts.",
    asks: [
      {
        question:
          'Which posts are on page two for a query, and rewrite their intros as drafts.',
        answer:
          'SEO Skill lists the striking distance queries and pages. The WordPress MCP saves a draft of each intro for you to review.',
      },
      {
        question:
          'Find posts with a low click-through rate and suggest new titles.',
        answer:
          'The low CTR section gives the pages and their queries. Ask for the titles first, then tell the agent which to apply.',
      },
      {
        question:
          'Which pages lost their clicks this month, and are they still indexed?',
        answer:
          'SEO Skill checks each one with URL Inspection before your agent opens the post to edit.',
      },
    ],
    faq: [
      {
        question: 'What is the WordPress MCP server?',
        answer:
          'A connection that lets an AI agent work on a WordPress site, such as reading posts and saving drafts. WordPress.com runs one for WordPress.com and Jetpack sites, and the MCP Adapter plugin adds one to a self-hosted site.',
      },
      {
        question: 'Does SEO Skill change my WordPress site?',
        answer:
          'No. SEO Skill only reads Search Console, Google Analytics and your keyword data. The WordPress.com MCP makes the edits, with the access you grant it.',
      },
      {
        question: 'Can I give the WordPress MCP read-only access?',
        answer:
          'Yes. When you connect Claude or ChatGPT, WordPress.com offers Full access or Read only, and you can turn single tools off in your MCP settings.',
      },
      {
        question: 'Does it work with self-hosted WordPress?',
        answer:
          "Yes. Through Jetpack it gets the same WordPress.com MCP tools, on a Jetpack plan that includes Jetpack AI. Without a plan, the free route is the official MCP Adapter plugin. It connects desktop and coding agents with an Application Password, not Claude or ChatGPT on the web, and it only offers the abilities your plugins make public. WordPress core's own abilities read site details and don't edit posts.",
      },
    ],
    checked: '2026-11-28',
    sources: [
      {
        fact: 'Server URL, plans, Claude Code setup',
        url: 'https://developer.wordpress.com/docs/mcp',
      },
      {
        fact: 'Tools',
        url: 'https://wordpress.com/support/mcp/mcp-capabilities/',
      },
      {
        fact: 'Jetpack sites and plans',
        url: 'https://jetpack.com/support/create-better-content-with-jetpack-ai/mcp/',
      },
      {
        fact: 'Enable MCP, read and write tools',
        url: 'https://wordpress.com/support/mcp',
      },
      {
        fact: 'Yoast SEO Abilities',
        url: 'https://yoast.com/help/how-to-setup-yoast-seo-abilities',
      },
      {
        fact: 'wordpress-mcp archived',
        url: 'https://github.com/Automattic/wordpress-mcp',
      },
      {
        fact: 'MCP Adapter setup',
        url: 'https://github.com/WordPress/mcp-adapter/blob/trunk/docs/getting-started/site-owners.md',
      },
      {
        fact: 'Core abilities',
        url: 'https://developer.wordpress.org/news/2026/02/from-abilities-to-ai-agents-introducing-the-wordpress-mcp-adapter/',
      },
    ],
  },
  {
    id: 'shopify',
    name: 'Shopify',
    title: 'Shopify MCP for SEO fixes',
    metaTitle: 'Shopify MCP for SEO, with Search Console data',
    description:
      "Find SEO fixes for your Shopify store in Search Console with SEO Skill, then make them with Shopify's own connector or CLI, with each change shown to you first.",
    lead: "Connect Shopify's own tools so your agent can make the fixes SEO Skill finds on your product and collection pages.",
    answer:
      "Use SEO Skill with Shopify's own tools. SEO Skill finds the product and collection pages to fix in your Search Console and tells your agent where each fix lives in Shopify. Shopify's connector makes the change in Claude or ChatGPT, and Shopify's AI Toolkit and CLI make it in Claude Code, Codex or Cursor. Your agent shows you each change before it saves, and SEO Skill itself never changes your store.",
    mcp: 'Shopify connector or CLI',
    setupSteps: [
      'When you write the business context for my site, put Shopify under "## Platform", so the next steps say how to make each fix in Shopify.',
      "If you are a chat app such as Claude or ChatGPT, tell me to install Shopify's own connector, such as the Shopify connector in Claude's directory or the Shopify plugin in ChatGPT, and to approve write access in my Shopify admin. Without write access it can only read. If you are a coding agent such as Claude Code, Codex or Cursor, install Shopify's AI Toolkit, ask me for my store's myshopify.com address, and run `shopify store auth` with only the scopes a change needs when the first change comes. Wait until I say it is done.",
      'Show me each product, collection or theme change before you save it.',
    ],
    needs:
      'A Shopify store you own, on any Shopify plan. Shopify charges nothing extra for the connector or the CLI, and your AI tool bills its own subscription.',
    optionsText:
      'The one that matches the AI tool you use. SEO Skill gives both the same fixes.',
    options: [
      {
        title: 'Shopify connector, for chat apps',
        text: 'For Claude, ChatGPT and other chat apps. You install it from the app and approve access in your Shopify admin. It edits products, collections and theme files by name, and reaches pages, blogs and metafields through the Admin API.',
      },
      {
        title: 'AI Toolkit and Shopify CLI, for coding agents',
        text: 'For Claude Code, Codex and Cursor. The toolkit teaches the agent Shopify, and the CLI runs Admin API changes on your store after you sign in with the access a change needs. It suits bulk changes, such as many titles at once.',
      },
    ],
    canChange: [
      {
        title: 'SEO titles and meta descriptions',
        text: 'Each product, collection and page has its own search engine listing. Both routes can change it. The connector has no named action for it, so check the result in your admin.',
      },
      {
        title: 'Product and collection copy',
        text: 'Titles, descriptions and image alt text. The connector changes one item at a time, and the CLI can change many in one go.',
      },
      {
        title: 'Redirects',
        text: 'The URL redirects under Online Store, Navigation. The CLI adds them, and changing a handle can redirect the old URL for you.',
      },
      {
        title: 'Keeping a page out of Google',
        text: "Shopify's hidden setting on a product, page or post adds noindex and drops it from your sitemap. Your agent asks before it hides anything.",
      },
      {
        title: 'Theme fixes',
        text: 'Canonicals, structured data, headings, robots.txt and links in product cards live in your theme. The connector asks before it publishes a theme, and the CLI pushes an unpublished copy for you to publish.',
      },
    ],
    limit:
      'Shopify runs your sitemap, server, domains and checkout itself, so SEO Skill does not suggest changes there. The connector changes items one at a time, so a large batch can stop partway, and it cannot change payments, taxes or domains.',
    asks: [
      {
        question: 'Which pages bring the most sales from Google?',
        answer:
          "Your agent reads sales by landing page from Shopify and lists the best sellers in SEO Skill's business context, so their fixes come first.",
      },
      {
        question:
          'Which collection pages rank on page two, and rewrite their descriptions.',
        answer:
          'SEO Skill lists the queries and pages close to page one. Your agent updates each collection description after you agree.',
      },
      {
        question: 'Which products get impressions but almost no clicks?',
        answer:
          'The low CTR section gives the product URLs and their queries, so the agent can suggest better SEO titles.',
      },
      {
        question: 'Did our new collection pages get indexed?',
        answer:
          'SEO Skill checks each URL with URL Inspection and reports what Google says.',
      },
    ],
    faq: [
      {
        question: 'Does SEO Skill change my Shopify store?',
        answer:
          "No. SEO Skill only reads Search Console, Google Analytics and your keyword data. Shopify's connector or CLI makes the edits, with the access you approve.",
      },
      {
        question: 'Do I need a developer?',
        answer:
          'No. In a chat app you approve the connector and ask for the change. A coding agent runs the CLI for you and asks before each change.',
      },
      {
        question: 'Is the Shopify Dev MCP the same thing?',
        answer:
          'No. The Dev MCP gives coding agents Shopify docs and API schemas and never touches a store. The AI Toolkit adds the CLI commands that make store changes.',
      },
    ],
    checked: '2026-12-23',
    sources: [
      {
        fact: 'Connector actions, limits, install',
        url: 'https://help.shopify.com/en/manual/ai-powered-tools/connecting-ai-tools/shopify-connector-for-claude',
      },
      {
        fact: 'Supported AI tools',
        url: 'https://help.shopify.com/en/manual/ai-powered-tools/connecting-ai-tools',
      },
      {
        fact: 'AI Toolkit',
        url: 'https://shopify.dev/docs/apps/build/ai-toolkit',
      },
      {
        fact: 'CLI store commands',
        url: 'https://shopify.dev/docs/api/shopify-cli/store/store-execute',
      },
      {
        fact: 'SEO titles and hidden pages',
        url: 'https://shopify.dev/docs/apps/build/marketing/optimize-storefront-seo',
      },
    ],
  },
  {
    id: 'webflow',
    name: 'Webflow',
    title: 'Webflow MCP for SEO fixes',
    metaTitle: 'Webflow MCP for SEO, with Search Console data',
    description:
      'Find SEO fixes in your Search Console data with SEO Skill, then let the official Webflow MCP server update page metadata and CMS items.',
    lead: 'Set up the Webflow MCP server next to SEO Skill and your agent can edit the pages it flags.',
    answer:
      'Use SEO Skill with the official Webflow MCP server. SEO Skill finds the pages and CMS items that need work in your own Search Console, and the Webflow server updates meta titles, descriptions and Open Graph tags, or edits CMS items such as blog posts. It works on every Site plan, including the free Starter plan, and SEO Skill itself never changes your site.',
    mcp: 'Webflow MCP server',
    setupSteps: [
      'Add the Webflow MCP server, https://mcp.webflow.com/mcp, next to seoskill, and wait while I sign in to Webflow and pick the sites to authorize. If this client has a Webflow connector, such as Claude, tell me to install that instead.',
      'Show me each metadata or CMS item change before you publish it.',
    ],
    needs:
      "A Webflow site on any Site plan, including the free Starter plan. Every site role except Reviewer can connect, and the server keeps your role's permissions.",
    canChange: [
      {
        title: 'Meta titles, descriptions and Open Graph tags',
        text: 'Update them across pages, along with page settings and schema markup, with no need to open Webflow.',
      },
      {
        title: 'CMS items',
        text: 'Create, read, update and delete items in your collections, such as blog posts.',
      },
      {
        title: 'Elements on the canvas',
        text: 'Edit text, headings and attributes through the Designer API, with the Webflow MCP Bridge App open in the Designer.',
      },
      {
        title: 'Secondary locales',
        text: 'Read and update existing localized content. It cannot create new localized CMS items.',
      },
    ],
    limit:
      'Each authorization covers one Workspace, and not every Webflow API is available as a tool. Designer changes need the Designer open in your browser.',
    asks: [
      {
        question:
          'Which blog posts lost the most clicks, and refresh the weakest one.',
        answer:
          'SEO Skill finds the decaying pages from Search Console. The Webflow MCP updates the CMS item as you direct.',
      },
      {
        question:
          'Find pages with a low click-through rate and rewrite their meta descriptions.',
        answer:
          'The low CTR section gives the pages and their queries for the agent to work from.',
      },
      {
        question: 'Are all our CMS template pages indexed?',
        answer:
          'SEO Skill checks the URLs with URL Inspection and says which ones Google has not indexed.',
      },
    ],
    faq: [
      {
        question: 'Does SEO Skill change my Webflow site?',
        answer:
          'No. SEO Skill only reads Search Console, Google Analytics and your keyword data. The Webflow MCP server makes the edits, within your Webflow role.',
      },
      {
        question: 'Do I need a paid Webflow plan?',
        answer:
          'No. Webflow says its MCP server works on all Site plans, including the free Starter plan.',
      },
      {
        question: 'Does Webflow need to be open?',
        answer:
          'Only for Designer changes on the canvas. Page metadata and CMS items work without it.',
      },
    ],
    checked: '2026-11-03',
    sources: [
      {
        fact: 'Plans, roles, what it does',
        url: 'https://help.webflow.com/hc/en-us/articles/52536562285203-Webflow-MCP-server-overview',
      },
      {
        fact: 'Server URL, connecting',
        url: 'https://help.webflow.com/hc/en-us/articles/52536616701971-Connect-your-AI-tools-to-the-Webflow-MCP-server',
      },
      {
        fact: 'Tools, limits, Bridge App',
        url: 'https://developers.webflow.com/mcp/reference/overview',
      },
    ],
  },
]

export const cmsPaths = cmsList.map((cms) => `/integrations/${cms.id}`)
