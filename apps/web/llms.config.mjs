import { publishedBlogPaths } from './src/content/blog-posts.mjs'
import { docsSections } from './src/content/docs-nav.mjs'
import { tools } from './src/content/tools/manifest.mjs'
import { botPaths } from './src/content/bots/manifest.mjs'

const docsSection = (title) =>
  docsSections
    .find((section) => section.title === title)
    ?.items.map((item) => ({ path: item.path })) ?? []

/** @satisfies {import('@iannuttall/seo-graph-core').LlmsTxtConfig} */
export const llmsTxt = {
  title: 'SEO Skill',
  summary:
    "An AI SEO tool that helps you win customers from Google and AI search, such as ChatGPT and AI Overviews, using SEO best practice.",
  sections: [
    {
      heading: 'Start here',
      items: [
        { path: '/', label: 'SEO Skill' },
        { path: '/features' },
        { path: '/features/mcp' },
        { path: '/features/search-console' },
        { path: '/integrations' },
        { path: '/pricing' },
        {
          label: 'Account page',
          url: '/account',
          description:
            'Sign in with Google to link Search Console, save research keys and start the weekly site audit.',
        },
        { path: '/alternatives' },
        { path: '/about' },
        { path: '/changelog' },
        ...docsSection('Start'),
      ],
    },
    {
      heading: 'Developer guides',
      items: [
        { path: '/features/seo-for-developers' },
        { path: '/guides' },
        { path: '/guides/astro-seo' },
        { path: '/guides/nextjs-seo' },
      ],
    },
    // Only once a post is published; drafts never appear.
    ...(publishedBlogPaths().length > 0
      ? [
          {
            heading: 'Blog',
            items: publishedBlogPaths().map((path) => ({ path })),
          },
        ]
      : []),
    {
      heading: 'Commands',
      items: docsSection('Commands'),
    },
    {
      heading: 'Weekly site audit',
      items: docsSection('Weekly site audit'),
    },
    {
      heading: 'Free web tools',
      items: [
        { path: '/tools' },
        ...tools.map((tool) => ({ path: tool.path })),
      ],
    },
    {
      heading: 'Bot guides',
      items: botPaths.map((path) => ({ path })),
    },
    {
      heading: 'Glossary',
      items: [{ path: '/glossary' }],
    },
    {
      heading: 'Data and privacy',
      items: [
        ...docsSection('Reference'),
        { path: '/telemetry' },
        { path: '/stats' },
      ],
    },
    {
      heading: 'Machine-readable capability',
      items: [
        {
          label: 'Hosted MCP server',
          url: '/docs/mcp.md',
          description:
            'Add seoskill.dev/mcp to any remote MCP client. Sign in with Google. Your search data is never stored.',
        },
        {
          label: 'Agent Skills index',
          url: '/.well-known/agent-skills/index.json',
          description:
            'Discover the published SEO skill and verify its declared digest.',
        },
        {
          label: 'SEO SKILL.md',
          url: '/.well-known/agent-skills/seo/SKILL.md',
          description:
            'Read the instructions that teach an agent how to choose and run SEO reports.',
        },
      ],
    },
  ],
}
