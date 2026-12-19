// The bot guides at /bots: one page per crawler, plus the hub. The sitemap,
// llms.txt and the hub's cards read this list.
export const bots = [
  {
    id: 'googlebot',
    path: '/bots/googlebot',
    name: 'Googlebot',
    owner: 'Google',
    job: 'Search crawler',
    description:
      'Its user agents, the IP ranges Google publishes, how to verify it, and how often it gets faked in real logs.',
  },
  {
    id: 'claudebot',
    path: '/bots/claudebot',
    name: 'ClaudeBot',
    owner: 'Anthropic',
    job: 'Training crawler',
    description:
      'Anthropic’s three bots, what blocking each one costs, and how hard ClaudeBot crawls in real logs.',
  },
  {
    id: 'gptbot',
    path: '/bots/gptbot',
    name: 'GPTBot',
    owner: 'OpenAI',
    job: 'Training crawler',
    description:
      'GPTBot, OAI-SearchBot and ChatGPT-User, and how to block training while staying in ChatGPT search.',
  },
  {
    id: 'ahrefsbot',
    path: '/bots/ahrefsbot',
    name: 'AhrefsBot',
    owner: 'Ahrefs',
    job: 'SEO tool crawler',
    description:
      'What AhrefsBot feeds, including the Yep search engine, and how to block it, slow it or leave it alone.',
  },
  {
    id: 'bingbot',
    path: '/bots/bingbot',
    name: 'Bingbot',
    owner: 'Microsoft',
    job: 'Search crawler',
    description:
      'Why blocking Bingbot can also keep you out of Copilot, how to verify it, and what it really sends in its user agent.',
  },
  {
    id: 'amazonbot',
    path: '/bots/amazonbot',
    name: 'Amazonbot',
    owner: 'Amazon',
    job: 'Training crawler',
    description:
      'Amazonbot, Amzn-SearchBot and Amzn-User, how to keep pages out of Amazon’s AI training, and its IP lists.',
  },
  {
    id: 'semrushbot',
    path: '/bots/semrushbot',
    name: 'SemrushBot',
    owner: 'Semrush',
    job: 'SEO tool crawler',
    description:
      'Semrush’s ten robots.txt tokens, the addresses its crawler really uses, and how to block or slow it.',
  },
]

export const botPaths = ['/bots', ...bots.map((bot) => bot.path)]
