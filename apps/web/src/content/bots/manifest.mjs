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
]

export const botPaths = ['/bots', ...bots.map((bot) => bot.path)]
