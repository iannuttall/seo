import { defineConfig } from 'tsdown'

// The HTML parsers are bundled because npm users don't get the overrides and
// patches in pnpm-workspace.yaml: installed on their own, these packages pull
// in a domutils with known vulnerabilities.
const bundledPackages = [
  /^@seo\//,
  /^@modelcontextprotocol\/sdk(?:\/|$)/,
  /^cheerio(?:\/|$)/,
  /^defuddle(?:\/|$)/,
  /^htmlparser2(?:\/|$)/,
  /^linkedom(?:\/|$)/,
]

export default defineConfig([
  {
    entry: {
      index: 'packages/core/src/index.ts',
      mcp: 'packages/mcp/src/index.ts',
      'provider-sdk': 'packages/core/src/provider-extensions/sdk.ts',
    },
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    fixedExtension: false,
    hash: 'content',
    dts: true,
    sourcemap: true,
    clean: true,
    deps: {
      alwaysBundle: bundledPackages,
      neverBundle: ['playwright-core'],
      onlyBundle: false,
    },
    banner: {
      js: "import { createRequire as __seoCreateRequire } from 'node:module'; const require = __seoCreateRequire(import.meta.url);",
    },
  },
  {
    entry: { cli: 'packages/cli/src/index.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    fixedExtension: false,
    hash: 'content',
    dts: false,
    sourcemap: true,
    clean: false,
    minify: true,
    deps: {
      alwaysBundle: bundledPackages,
      neverBundle: ['playwright-core'],
      onlyBundle: false,
    },
    banner: {
      js: "#!/usr/bin/env node\nimport { createRequire as __seoCreateRequire } from 'node:module'; const require = __seoCreateRequire(import.meta.url);",
    },
  },
])
