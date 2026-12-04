// The integration pages: one page per data source, one per AI client, and
// one for each hosted source in each client (/integrations/{source}/{client}).
// Facts here must match apps/mcp/README.md and the docs pages they link to.

export type HostedTool =
  | 'seo_sites'
  | 'seo_report'
  | 'seo_page'
  | 'seo_compare'
  | 'seo_index'
  | 'seo_research'
  | 'seo_data'

export type Ask = { question: string; answer: string }
export type Faq = { question: string; answer: string }

export type Source = {
  id: string
  name: string
  /** H1 of the source page. */
  title: string
  /** Title tag of the source page. */
  metaTitle: string
  description: string
  lead: string
  /** The page's question answered in two to four sentences, shown at the top. */
  answer: string
  /**
   * Hosted sources only: the short answer on this source's page in each AI
   * client without its own pair copy, with {client} for the client's name.
   */
  pairAnswer?: string
  /** How the data reaches the hosted MCP. */
  connect: 'google' | 'key' | 'clicky' | 'bing'
  /** What a person needs before they start. */
  needs: string
  /** One sentence for cards and the hub. */
  card: string
  tools: { tool: HostedTool; text: string }[]
  asks: Ask[]
  /** The one limit that changes how the result should be read. */
  limit: string
  docs: { label: string; href: string }
  faq: Faq[]
}

export type Step = { text: string; code?: string; label?: string }

export type Client = {
  id: string
  name: string
  /** Where it runs, for the client page lead. */
  where: string
  card: string
  /** The client page's question answered in two to four sentences, shown at the top. */
  answer: string
  steps: Step[]
  /** What happens at the first request. */
  signIn: string
  note?: string
  docsUrl: string
}

export const mcpUrl = 'https://seoskill.dev/mcp'

export const sources: Source[] = [
  {
    id: 'google-search-console',
    name: 'Google Search Console',
    title: 'Connect Google Search Console to your AI agent',
    metaTitle: 'Connect Google Search Console to Claude, ChatGPT or Codex',
    description:
      'Connect Google Search Console to Claude, ChatGPT, Codex or Cursor with a free hosted MCP server. Sign in with Google, with no Cloud project.',
    lead: 'Ask your agent about your own search performance. It reads your clicks, impressions, CTR, positions, queries, pages and index status straight from Search Console.',
    answer:
      "Add the SEO Skill MCP server to your agent and sign in with Google. You don't need a Google Cloud project or API key, and the access is read only. Your agent then reads clicks, impressions, CTR, positions, queries, pages and URL Inspection results from the official Search Console API, so the numbers match Search Console. Every tool it calls on demand is free.",
    pairAnswer:
      'Add the SEO Skill server to {client} and sign in with Google, with read-only access and no Google Cloud project. {client} can then read your clicks, impressions, CTR, positions, queries, pages and URL Inspection results from your own Search Console on each request. Every tool it calls on demand is free.',
    connect: 'google',
    needs:
      'A Google account that can see at least one Search Console property.',
    card: 'Clicks, impressions, CTR, positions, queries, pages and URL Inspection.',
    tools: [
      {
        tool: 'seo_sites',
        text: 'The Search Console properties your linked Google accounts can read.',
      },
      {
        tool: 'seo_report',
        text: 'The overview against the previous period, then one section: quick wins, low CTR, striking distance, content decay, cannibalization or traffic drops.',
      },
      {
        tool: 'seo_page',
        text: 'One URL: live page facts, Google index status and the queries it gets clicks for.',
      },
      {
        tool: 'seo_compare',
        text: 'Equal periods before and after a date, with the Google updates that fall in the window.',
      },
      {
        tool: 'seo_index',
        text: 'Pages that lost their clicks, checked live and with URL Inspection.',
      },
      {
        tool: 'seo_data',
        text: 'Raw rows by query, page, date, country, device or search appearance.',
      },
    ],
    asks: [
      {
        question: 'What changed in search last week?',
        answer:
          'The report overview: totals against the previous period by device, with the pages and queries that moved most.',
      },
      {
        question: 'Which queries am I on page two for?',
        answer:
          'The striking distance and second page sections, with the page that ranks for each query.',
      },
      {
        question: 'Why did this page lose its clicks?',
        answer:
          'seo_page with the page facts, its index status from URL Inspection and its queries before and after.',
      },
      {
        question: 'Did the March core update hit us?',
        answer:
          'seo_compare around the update date, so you see timing next to the change, not a verdict.',
      },
      {
        question: 'Are two of my pages fighting for the same query?',
        answer:
          'The cannibalization section: queries where more than one of your pages gets impressions.',
      },
    ],
    limit:
      'Search Console hides some rare queries and its last few days are not final. The reports use the latest final days and say when a section is empty or capped, rather than turning missing rows into a zero.',
    docs: { label: 'SEO report docs', href: '/docs/report' },
    faq: [
      {
        question: 'Is this an official Google Search Console MCP server?',
        answer:
          'No. Google does not publish a Search Console MCP server. SEO Skill reads the official Search Console API with your own Google sign-in, so the numbers are the same ones you see in Search Console.',
      },
      {
        question: 'Is the Search Console MCP free?',
        answer:
          'Yes. Every tool your agent calls on demand is free without a plan. Plans from $10 a month add the weekly site audit for unlimited sites and usage for keyword, competitor, backlink and AI answer research on our DataForSEO account.',
      },
      {
        question: 'Does it store my Search Console data?',
        answer:
          "Not for on-demand requests. The server fetches what your agent asks for and returns it, and it encrypts and keeps only your linked Google accounts and any keys you save. For sites in the paid weekly audit it keeps what the audit needs: index check results with each page's clicks and impressions, the last two crawls and the issues list.",
      },
      {
        question: 'Can it change anything in Search Console?',
        answer:
          'The Google sign-in asks for read-only access. Your agent can read performance data and inspect URLs, and nothing it does changes your Search Console settings. The one exception is a button on your account page for weekly audit sites that adds folder properties to Search Console. It asks for write access only when you click it, and drops that access straight after.',
      },
      {
        question: 'Do I need a Google Cloud project or API key?',
        answer:
          'No. You add one URL to your agent and sign in with Google. Open source servers usually ask you to create your own Google Cloud project and OAuth client first.',
      },
      {
        question: 'Is there a GitHub version I can run myself?',
        answer:
          'Yes. The same tools ship in the open source seo CLI and local MCP server on GitHub and npm. Install it with npm i -g seo, then run seo start.',
      },
    ],
  },
  {
    id: 'google-analytics',
    name: 'Google Analytics',
    title: 'Connect Google Analytics to your AI agent',
    metaTitle: 'Connect Google Analytics to Claude, ChatGPT or Codex',
    description:
      'Connect Google Analytics to Claude, ChatGPT or Codex with a free hosted MCP server. Sign in with Google and ask about your search sessions.',
    lead: 'Your agent sees what happens after the click: sessions from search, the pages people land on, and visits from AI assistants, for the same dates as your Search Console data.',
    answer:
      "Add the SEO Skill MCP server to your agent and sign in with a Google account that has Viewer access to the property. Your agent then reads sessions from search, landing pages and visits from AI assistants, beside your Search Console clicks for the same dates. You don't pick the property, because the server finds the one whose web stream matches the site. Access is read only and free.",
    pairAnswer:
      'Add the SEO Skill server to {client} and sign in with a Google account that has Viewer access to your Google Analytics property. {client} can then read sessions from search, landing pages with engaged sessions and key events, and visits from AI assistants, beside your Search Console clicks. Access is read only and free.',
    connect: 'google',
    needs:
      'Viewer access to a Google Analytics property for the site, on the same Google account you sign in with.',
    card: 'Search sessions beside your clicks, landing pages and visits from AI assistants.',
    tools: [
      {
        tool: 'seo_report',
        text: "Organic Search sessions from Google, from every search engine and from all channels, beside the site's clicks.",
      },
      {
        tool: 'seo_compare',
        text: 'Sessions before and after a date, including visits from AI assistants.',
      },
      {
        tool: 'seo_data',
        text: 'Landing pages from search with sessions, users, engaged sessions and key events.',
      },
    ],
    asks: [
      {
        question: 'Did search traffic drop, or all traffic?',
        answer:
          'The report puts Organic Search sessions next to sessions from all channels, so a sitewide drop looks different from a search drop.',
      },
      {
        question: 'Which landing pages does search send people to?',
        answer:
          'seo_data with Google Analytics as the source: each landing page with sessions, users, engaged sessions and key events.',
      },
      {
        question: 'How many visits come from ChatGPT and Perplexity?',
        answer:
          'The AI assistants rows: visits from ChatGPT, Perplexity, Claude, Gemini and Copilot, and the pages they land on.',
      },
      {
        question: 'Do clicks and sessions agree for my blog?',
        answer:
          'Clicks from Search Console beside Organic Search sessions for the same dates. They count different things, so expect a gap.',
      },
    ],
    limit:
      'Only visits that pass a referrer or tag count as coming from an AI assistant. An AI app that sends neither shows up as Direct.',
    docs: { label: 'Analytics docs', href: '/docs/analytics' },
    faq: [
      {
        question: 'Is this the official Google Analytics MCP server?',
        answer:
          'No. Google publishes its own Google Analytics MCP server, which you run on your own machine with a Google Cloud project. SEO Skill is a hosted server built for SEO questions: it sets Google Analytics sessions beside your Search Console clicks with one Google sign-in.',
      },
      {
        question: 'Do I have to pick the property?',
        answer:
          'No. It finds the property whose web stream matches the site and names it in the result.',
      },
      {
        question: 'Is the Google Analytics MCP free?',
        answer: 'Yes, with no usage cap. Your sign-in gives read-only access.',
      },
      {
        question: 'Does it work with other analytics tools?',
        answer:
          'Clicky and Simple Analytics work in the hosted MCP too. Fathom, Plausible and others work on your own machine through a small provider package for the CLI.',
      },
    ],
  },
  {
    id: 'dataforseo',
    name: 'DataForSEO',
    title: 'DataForSEO MCP for keyword research',
    metaTitle: 'DataForSEO MCP for keyword and SERP research',
    description:
      'Use your own DataForSEO account in Claude, ChatGPT, Codex or Cursor through a free hosted MCP. Keyword metrics, SERPs, backlinks and AI answer checks.',
    lead: 'Bring your DataForSEO login and your agent can pull search volume, rankings, SERPs, competitors and backlinks next to your own Search Console data.',
    answer:
      'SEO Skill is a free hosted MCP server that uses your own DataForSEO login for keyword research in your AI agent. Save the login under Keys on your account page, and your agent can pull search volume, keyword difficulty, ranked keywords, SERPs, competitors, backlinks and AI answer checks. DataForSEO bills your account for each request, and its estimates stay separate from your Search Console data.',
    pairAnswer:
      'Add the SEO Skill server to {client}, sign in with Google and save your DataForSEO login under Keys on your account page. {client} can then pull search volume, SERPs, ranked keywords, competitors, backlinks and AI answer checks from your own DataForSEO account, next to your Search Console data. SEO Skill is free, and DataForSEO bills your account for each request.',
    connect: 'key',
    needs:
      'A DataForSEO account with API credit. DataForSEO bills you directly for each request.',
    card: 'Keyword metrics, SERPs, competitors, backlinks and AI answer checks with your own login.',
    tools: [
      {
        tool: 'seo_research',
        text: 'Keyword metrics, ranked keywords, SERPs, competitors, backlinks, and whether AI answers cite your site.',
      },
    ],
    asks: [
      {
        question: 'What is the search volume for these 40 keywords?',
        answer:
          'Keyword metrics: volume, keyword difficulty and cost per click for up to 100 keywords at once.',
      },
      {
        question: 'What does example.org rank for in the UK?',
        answer: 'Ranked keywords for that domain, in the country you name.',
      },
      {
        question: 'Who ranks for "seo audit tool" right now?',
        answer:
          'The SERP for up to five keywords, with the pages in each result.',
      },
      {
        question: 'Do AI answers cite my site?',
        answer:
          'Your top AI-style questions from Search Console, checked in ChatGPT search, Gemini, Google AI Mode and AI Overviews. A full run costs about 10 cents of credit.',
      },
    ],
    limit:
      'DataForSEO numbers are estimates from its own index. They are kept apart from your Search Console data and never mixed into it.',
    docs: { label: 'Research docs', href: '/docs/research' },
    faq: [
      {
        question: 'Is this the official DataForSEO MCP server?',
        answer:
          'No. DataForSEO has its own MCP server that exposes its API. SEO Skill uses your DataForSEO login for a smaller set of SEO questions and puts the answers next to your own Search Console and Google Analytics data.',
      },
      {
        question: 'What does it cost?',
        answer:
          "SEO Skill is free. DataForSEO charges your account for each request, and every result says what it cost from DataForSEO's own numbers.",
      },
      {
        question: 'Where do I put my DataForSEO login?',
        answer:
          'Save it encrypted on your account page, or send it as headers from clients that support them, so nothing is saved.',
      },
    ],
  },
  {
    id: 'ahrefs',
    name: 'Ahrefs',
    title: 'Ahrefs MCP for keyword research',
    metaTitle: 'Ahrefs MCP for keyword and competitor research',
    description:
      'Use your own Ahrefs API key in Claude, ChatGPT, Codex or Cursor through a free hosted MCP. Keywords, SERPs, competitors and backlinks.',
    lead: 'Add your Ahrefs API key and your agent can check keywords, competitors and backlinks next to your own clicks and impressions.',
    answer:
      'SEO Skill is a free hosted MCP server that uses your own Ahrefs API key for keyword and competitor research in your AI agent. Save the key under Keys on your account page, and your agent can check keyword metrics, ranked keywords, SERPs, competitors and backlinks next to your own clicks and impressions. You need an Ahrefs plan with API access, and Ahrefs counts each request against your units.',
    pairAnswer:
      'Add the SEO Skill server to {client}, sign in with Google and save your Ahrefs API key under Keys on your account page. {client} can then check keyword metrics, ranked keywords, SERPs, competitors and backlinks next to your own Search Console data. SEO Skill is free, and Ahrefs counts each request against your units.',
    connect: 'key',
    needs:
      'An Ahrefs API key from a plan that includes API access. Ahrefs counts each request against your units.',
    card: 'Keyword metrics, ranked keywords, SERPs, competitors and backlinks with your own key.',
    tools: [
      {
        tool: 'seo_research',
        text: 'Keyword metrics, ranked keywords, SERPs, competitors and backlinks.',
      },
    ],
    asks: [
      {
        question: "What keywords does example.org rank for that I don't?",
        answer:
          'Ranked keywords for the competitor, which your agent can set against your own Search Console queries.',
      },
      {
        question: 'Which sites compete with mine?',
        answer:
          'Competitors: domains that rank for the same keywords, each with its Domain Rating.',
      },
      {
        question: 'Who links to this competitor?',
        answer: 'Backlinks: the referring domains for a domain or URL.',
      },
      {
        question: 'How hard is this keyword?',
        answer:
          'Keyword metrics with volume, keyword difficulty and cost per click.',
      },
    ],
    limit:
      'Ahrefs numbers are estimates from its own index. They stay separate from your first-party data.',
    docs: { label: 'Research docs', href: '/docs/research' },
    faq: [
      {
        question: 'Is this the official Ahrefs MCP server?',
        answer:
          'No. Ahrefs has its own MCP server for its API. SEO Skill uses your Ahrefs key for keyword and competitor questions and puts the answers next to your Search Console and Google Analytics data in the same chat.',
      },
      {
        question: 'Do I need an Ahrefs key for Domain Rating?',
        answer:
          'No. Research rows get a free Domain Rating column, Domain Rating by Ahrefs, with no key needed.',
      },
      {
        question: 'Where do I put my Ahrefs key?',
        answer:
          'Save it encrypted on your account page, or send it as a header from clients that support headers.',
      },
    ],
  },
  {
    id: 'clicky',
    name: 'Clicky',
    title: 'Clicky MCP server',
    metaTitle: 'Clicky analytics MCP server',
    description:
      'Connect Clicky web analytics to Claude, ChatGPT, Codex or any AI agent with a free hosted MCP. Visits by landing page, traffic sources and search engines.',
    lead: 'Ask your agent which pages people land on and where they came from, straight from your Clicky account.',
    answer:
      'SEO Skill is a free hosted MCP server that lets your AI agent read your Clicky visits by landing page, with the traffic sources and search engines that sent them. Add your whole Clicky account, or one site with its site ID and sitekey, under Keys on your account page. It has no usage cap, and Clicky reads at most 31 days at a time.',
    pairAnswer:
      'Add the SEO Skill server to {client}, sign in with Google and add your Clicky account, or one site with its site ID and sitekey, under Keys on your account page. {client} can then read visits by landing page, with the traffic sources and search engines that sent them. It is free with no usage cap, and Clicky reads at most 31 days at a time.',
    connect: 'clicky',
    needs: 'A Clicky account, or a Clicky site ID and sitekey.',
    card: 'Visits by landing page, with the traffic sources and search engines that sent them.',
    tools: [
      { tool: 'seo_sites', text: 'The Clicky sites saved on your account.' },
      {
        tool: 'seo_data',
        text: 'Visits by landing page, with traffic sources and search engines, for the last 28 days unless you ask for other dates.',
      },
    ],
    asks: [
      {
        question: 'Show the Clicky landing pages for example.com',
        answer: 'Visits by landing page for the last 28 days.',
      },
      {
        question: 'Which search engines sent visits this month?',
        answer: 'The search engines Clicky recorded, with visits from each.',
      },
      {
        question: 'Do Clicky visits match my Search Console clicks?',
        answer:
          'Both side by side for the same dates. A Clicky visit is not a click, so expect them to differ.',
      },
    ],
    limit: 'Clicky reads at most 31 days at a time.',
    docs: { label: 'Analytics docs', href: '/docs/analytics#clicky' },
    faq: [
      {
        question: 'How do I add Clicky?',
        answer:
          'On your account page, under Keys, add your whole Clicky account with its login, or one site at a time with its site ID and sitekey.',
      },
      {
        question: 'Does it work with two-factor sign-in on Clicky?',
        answer:
          'Not with the account login. Add each site with its site ID and sitekey instead, which works with two-factor sign-in.',
      },
      {
        question: 'Is the Clicky MCP free?',
        answer: 'Yes, with no usage cap.',
      },
    ],
  },
  {
    id: 'bing-webmaster-tools',
    name: 'Bing Webmaster Tools',
    title: 'Bing Webmaster Tools MCP',
    metaTitle: 'Bing Webmaster Tools MCP server',
    description:
      'Put Bing Webmaster Tools clicks, queries and pages beside Search Console in Claude, ChatGPT, Codex or Cursor with the free SEO Skill MCP server.',
    lead: "See Bing's clicks, impressions, queries and pages next to Google's for the same site and dates.",
    answer:
      "The Bing Webmaster Tools MCP in SEO Skill works in the free hosted MCP server, the CLI and the local MCP server. Choose Connect Bing on your account page, or ask your agent for the link, and sign in with the Bing account that has your site verified. Your agent then sees Bing's clicks, impressions, queries and pages beside Google's for the same site and dates.",
    connect: 'bing',
    needs: 'A site verified in Bing Webmaster Tools.',
    card: 'Bing clicks, impressions, queries and pages beside Google, for the same dates.',
    tools: [],
    asks: [
      {
        question: 'How much of my search traffic comes from Bing?',
        answer: "Each engine's share of clicks for the same dates.",
      },
      {
        question: 'Which queries do well on Bing but not Google?',
        answer: 'Bing queries beside Google queries for the same site.',
      },
    ],
    limit:
      "Bing lists only its top queries and pages, grouped by week, so a row missing from Bing's list is unknown, not zero.",
    docs: { label: 'Bing docs', href: '/docs/bing' },
    faq: [
      {
        question: 'Can I connect more than one Bing account?',
        answer:
          'Yes. Sign out of Bing Webmaster Tools, then choose Add a Bing account on your account page and sign in with the other one. Each report uses the Bing account that can read the site.',
      },
      {
        question: 'Is the Bing data free?',
        answer:
          'Yes. Bing Webmaster Tools data is free in every SEO Skill tool.',
      },
    ],
  },
]

// The sources with a page for each AI client. Bing has its one page.
export const hostedSources = sources.filter(
  (source) => source.connect !== 'bing',
)

export const clients: Client[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    where: "Anthropic's coding agent in your terminal",
    card: 'One prompt, and Claude Code sets it up for every project.',
    answer:
      'SEO Skill is a free hosted MCP server that gives Claude Code your Search Console, Google Analytics and keyword data. Add it with one command at user scope so it works in every project. Then type /mcp in Claude Code, choose seoskill and sign in with Google. Claude Code keeps the token, so you sign in once.',
    steps: [
      {
        text: 'Run this in a terminal. The user scope makes it available in every project:',
        code: `claude mcp add --transport http --scope user seoskill ${mcpUrl}`,
      },
      {
        text: 'Start Claude Code, type /mcp, choose seoskill and sign in. Or run claude mcp login seoskill from the shell.',
      },
    ],
    signIn:
      'A browser tab opens for Google sign-in. Claude Code keeps the token, so you sign in once.',
    docsUrl: 'https://code.claude.com/docs/en/mcp',
  },
  {
    id: 'claude',
    name: 'Claude',
    where: 'claude.ai, the Claude desktop app and Claude on your phone',
    card: 'A custom connector, added once for web, desktop and mobile.',
    answer:
      'SEO Skill is a free hosted MCP server you add to Claude as a custom connector, under Customize, then Connectors. Enter the server URL, sign in with Google, and turn it on in a chat from the + menu. The connector belongs to your Claude account, so it also works in the desktop and mobile apps. Every Claude plan can add custom connectors, and the free plan allows one.',
    steps: [
      {
        text: 'Open Customize, then Connectors. Choose Add, then Add custom connector.',
      },
      {
        text: 'Name it seoskill, enter the server URL and choose Continue:',
        code: mcpUrl,
      },
      {
        text: 'If Claude asks how to register the OAuth client, choose Register automatically. Then choose Add and sign in with Google.',
      },
      { text: 'In a chat, turn it on from the + menu under Connectors.' },
    ],
    signIn:
      'Claude opens the Google sign-in when you connect. The connector belongs to your Claude account, so it also shows up in the desktop and mobile apps.',
    note: 'Every Claude plan can add custom connectors, and the free plan allows one. On Team and Enterprise plans an owner adds the connector under Organization settings first, then each member connects their own Google account.',
    docsUrl:
      'https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    where: 'ChatGPT on the web',
    card: 'A custom MCP server added from Plugins.',
    answer:
      'SEO Skill is a free hosted MCP server you add to ChatGPT from Plugins as a custom MCP server, with OAuth. Sign in with Google while ChatGPT creates the plugin, then type @ in a chat and pick seoskill to ask about your Search Console, Google Analytics and keyword data. Custom MCP servers depend on your plan: OpenAI lists Business, Enterprise and Edu workspaces, and Pro accounts for read-only servers like this one.',
    steps: [
      { text: 'Open Plugins, choose +, then Add custom MCP server.' },
      {
        text: 'Name it seoskill and enter the server URL under Connection:',
        code: mcpUrl,
      },
      {
        text: 'Choose OAuth for authentication, confirm, and choose Create as a plugin. Sign in with Google when ChatGPT asks.',
      },
      { text: 'In a chat, type @ and pick seoskill.' },
    ],
    signIn:
      'ChatGPT opens the Google sign-in while it sets up the plugin, and refreshes the token after that.',
    note: 'Custom MCP servers depend on your ChatGPT plan. OpenAI lists Business, Enterprise and Edu workspaces, where an admin may need to create the plugin, and Pro accounts for read-only servers like this one.',
    docsUrl:
      'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt',
  },
  {
    id: 'codex',
    name: 'Codex',
    where:
      "OpenAI's coding agent in the terminal, the IDE extension and the desktop app",
    card: 'One prompt, and Codex sets it up in the CLI, IDE extension and app.',
    answer:
      'SEO Skill is a free hosted MCP server that gives Codex your Search Console, Google Analytics and keyword data. Add it with codex mcp add, then run codex mcp login to sign in with Google. The CLI, IDE extension and desktop app share that config, so one setup covers all three, and Codex keeps the token for later sessions.',
    steps: [
      {
        text: 'Add the server, then sign in. The CLI, IDE extension and desktop app share this config:',
        code: `codex mcp add seoskill --url ${mcpUrl}\ncodex mcp login seoskill`,
      },
      { text: 'Check it with /mcp in Codex, or codex mcp list.' },
    ],
    signIn:
      'codex mcp login opens the Google sign-in in your browser. Codex keeps the token for later sessions.',
    docsUrl: 'https://developers.openai.com/codex/mcp',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    where: 'the Cursor editor and its agent',
    card: 'One prompt, and Cursor sets it up for every project.',
    answer:
      "SEO Skill is a free hosted MCP server that gives Cursor's agent your Search Console, Google Analytics and keyword data. Add the server URL to Cursor's MCP config, for every project or just one. Then open the MCP section of Cursor's settings and sign in with Google, and Cursor keeps the token. On Enterprise teams an admin can limit which MCP servers are allowed.",
    steps: [
      {
        text: 'Add the server to ~/.cursor/mcp.json for every project, or .cursor/mcp.json for one:',
        code: `{\n  "mcpServers": {\n    "seoskill": { "url": "${mcpUrl}" }\n  }\n}`,
      },
      {
        text: "Open the MCP section of Cursor's settings and sign in when seoskill asks for it.",
      },
    ],
    signIn:
      'Cursor opens the Google sign-in in your browser and keeps the token.',
    note: 'On Enterprise teams an admin can limit which MCP servers are allowed.',
    docsUrl: 'https://cursor.com/docs/context/mcp',
  },
  {
    id: 'vs-code',
    name: 'VS Code',
    where: 'VS Code with GitHub Copilot',
    card: 'One prompt, and Copilot walks you through adding it.',
    answer:
      'SEO Skill is a free hosted MCP server that gives GitHub Copilot in VS Code your Search Console, Google Analytics and keyword data. Run MCP: Add Server from the Command Palette, choose HTTP and enter the server URL, then sign in with Google when VS Code opens the browser. You need a Copilot plan, and on Business and Enterprise an admin has to turn on MCP servers in Copilot policy first.',
    steps: [
      {
        text: 'Open the Command Palette, run MCP: Add Server and choose HTTP. Enter the server URL and the name seoskill:',
        code: mcpUrl,
      },
      {
        text: 'Or add it to .mcp.json at the root of your workspace:',
        code: `{\n  "mcpServers": {\n    "seoskill": { "type": "http", "url": "${mcpUrl}" }\n  }\n}`,
      },
      { text: 'Sign in with Google when VS Code opens the browser.' },
    ],
    signIn:
      'VS Code opens the Google sign-in the first time the server connects, then keeps the token.',
    note: 'You need a Copilot plan. On Copilot Business and Enterprise, an admin has to turn on the MCP servers in Copilot policy first.',
    docsUrl:
      'https://code.visualstudio.com/docs/agent-customization/mcp-servers',
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    where: "Google's coding agent in your terminal",
    card: 'One prompt, and Gemini CLI sets it up for every project.',
    answer:
      'SEO Skill is a free hosted MCP server that gives Gemini CLI your Search Console, Google Analytics and keyword data. Add it with one command at user scope so it works in every project. Then start Gemini CLI and sign in with Google when it asks, or run /mcp auth seoskill if it does not. Gemini CLI keeps the token.',
    steps: [
      {
        text: 'Run this in a terminal. The user scope makes it available in every project:',
        code: `gemini mcp add --transport http --scope user seoskill ${mcpUrl}`,
      },
      {
        text: 'Start Gemini CLI and sign in when it asks. If it does not ask, run /mcp auth seoskill.',
      },
    ],
    signIn:
      'Gemini CLI opens the Google sign-in in your browser and keeps the token.',
    docsUrl: 'https://geminicli.com/docs/tools/mcp-server/',
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    where: 'Devin Desktop, the editor that was called Windsurf',
    card: 'One prompt, and Devin Desktop sets it up for every project.',
    answer:
      'SEO Skill is a free hosted MCP server that gives Devin Desktop, the editor that was called Windsurf, your Search Console, Google Analytics and keyword data. Add it for Devin Local with one command and sign in with Google, or add the server URL to the Cascade MCP config file. When the sign-in expires, the app shows a button to sign in again. On Enterprise teams MCP has to be turned on, and an admin allowlist blocks servers that are not on it.',
    steps: [
      {
        text: 'Add the server for Devin Local, the default agent, then sign in:',
        code: `devin mcp add -s user seoskill ${mcpUrl}\ndevin mcp login seoskill`,
      },
      {
        text: 'Still on Cascade? Open its MCP menu, choose Open MCP config file, add this and press refresh:',
        code: `{\n  "mcpServers": {\n    "seoskill": { "serverUrl": "${mcpUrl}" }\n  }\n}`,
      },
    ],
    signIn:
      'The Google sign-in opens in your browser. When it expires, the app shows Needs authentication with a button to sign in again.',
    note: 'Windsurf became Devin Desktop in June 2026. On Enterprise teams MCP has to be turned on, and an admin allowlist blocks servers that are not on it.',
    docsUrl: 'https://docs.devin.ai/cli/extensibility/mcp/configuration',
  },
  {
    id: 'le-chat',
    name: 'Le Chat',
    where: "Mistral's assistant on the web",
    card: 'A custom MCP connector.',
    answer:
      'SEO Skill is a free hosted MCP server you add to Le Chat as a custom MCP connector. Open Connectors, choose Add Connector and switch to Custom MCP Connector, then enter the server URL, choose Connect and sign in with Google. Only an administrator can add connectors, and on Free, Pro and Student plans that is the account owner.',
    steps: [
      {
        text: 'Open Connectors, choose Add Connector and switch to Custom MCP Connector.',
      },
      { text: 'Name it seoskill and enter the server URL:', code: mcpUrl },
      { text: 'Choose Connect and sign in with Google.' },
    ],
    signIn:
      'Le Chat finds the sign-in on its own and opens the Google consent screen.',
    note: 'Only an administrator can add connectors. On Free, Pro and Student plans that is the account owner.',
    docsUrl:
      'https://docs.mistral.ai/le-chat/knowledge-integrations/connectors/mcp-connectors',
  },
]

export const sourceById = (id: string) =>
  sources.find((source) => source.id === id)
export const clientById = (id: string) =>
  clients.find((client) => client.id === id)

export const integrationPaths = [
  '/integrations',
  ...sources.map((source) => `/integrations/${source.id}`),
  ...clients.map((client) => `/integrations/${client.id}`),
  ...hostedSources.flatMap((source) =>
    clients.map((client) => `/integrations/${source.id}/${client.id}`),
  ),
]
