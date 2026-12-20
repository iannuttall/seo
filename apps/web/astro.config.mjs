// @ts-check
import mdx from '@astrojs/mdx'
import { unified } from '@astrojs/markdown-remark'
import { agentMarkdown } from '@iannuttall/seo-graph-astro'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'
import rehypeCodeFrame from './scripts/rehype-code-frame.mjs'
import rehypeRelativeLinks from './scripts/rehype-relative-links.mjs'
import { llmsTxt } from './llms.config.mjs'
import { ogImages } from './src/lib/og-images.ts'
import { setupPromptMarkdown } from './src/lib/setup-markdown.ts'

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://seoskill.dev',
  output: 'static',
  trailingSlash: 'never',
  markdown: {
    syntaxHighlight: false,
    processor: unified({ rehypePlugins: [rehypeRelativeLinks, rehypeCodeFrame] }),
  },
  integrations: [
    mdx(),
    ogImages(),
    agentMarkdown({
      llmsTxt,
      // One file with every page's Markdown, for agents that read it whole.
      llmsFullTxt: true,
      cloudflareHeaders: false,
      // Signed-in pages get no Markdown copy. The account page is drawn from
      // /account-shell, whose canonical is /account.
      // /examples/v1 holds the page example files and iframe previews.
      excludePaths: ['/account', '/examples/v1/*'],
      // Hidden parts fill in after an action, such as a tool's empty result,
      // and mean nothing in Markdown. Tab panels and reports a reader opens
      // with a button hold real text, so they stay.
      excludeSelectors: [
        '[hidden]:not([data-agent-markdown]):not([role="tabpanel"]):not([data-re-rest]):not([data-history-site]):not([data-currency-panel])',
      ],
    }),
    // After agentMarkdown: puts the setup prompt in every page's Markdown.
    setupPromptMarkdown(),
  ],
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '@': new URL('./src', import.meta.url).pathname,
      },
    },
  },
})
