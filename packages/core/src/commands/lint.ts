import { z } from 'zod'
import {
  defaultPreset,
  formatFromPath,
  LINT_CATEGORIES,
  LINT_FORMATS,
  LINT_MAX_CHARS,
  LINT_META_KINDS,
  LINT_PRESETS,
  LINT_READ_FOR,
  LINT_RULES,
  type LintCategory,
  type LintFileResult,
  type LintFormat,
  type LintMetaKind,
  type LintPreset,
  lintReportText,
  lintRulesText,
  lintText,
} from '../lint/index.js'
import { type ExampleStore, pageExample } from './page-example.js'
import { CommandError, type CommandResult, type PageMarkdown } from './types.js'

// The public examples server only accepts this part of seo_lint.
export const exampleInput = {
  example: z
    .string()
    .min(1)
    .max(120)
    .describe(
      'Use a sector (saas, ecommerce, publisher, marketplace, service, local) or list for page IDs. An ID like saas/pricing-page returns the outline and original URL. Append #7 for the worked example and sources for label 7.',
    ),
  detail: z
    .literal('html')
    .optional()
    .describe(
      'Only with example, when building from markup. Returns the selected section or the full page with layout CSS.',
    ),
}

export const lintInput = {
  example: exampleInput.example.optional(),
  detail: exampleInput.detail,
  text: z
    .string()
    .max(LINT_MAX_CHARS)
    .optional()
    .describe(
      `The copy to check: a page, post, title or description, up to ${LINT_MAX_CHARS.toLocaleString('en-US')} characters. Markdown, MDX or HTML as written, so line numbers match.`,
    ),
  url: z
    .url()
    .optional()
    .describe(
      'Optional instead of text: a live page. Its main content is extracted as Markdown (as seo_page with detail full shows it) and checked with the blog preset.',
    ),
  format: z
    .enum(LINT_FORMATS)
    .optional()
    .describe(
      'Optional. md (default for text), mdx, html, astro or text. Code, tags and URLs are skipped; captions and titles are checked.',
    ),
  preset: z
    .enum(LINT_PRESETS)
    .optional()
    .describe(
      'Optional. blog (default for Markdown), landing (default for HTML: stricter on buzzwords, weak links and claims with no number), docs, or meta (one title or description per line; start a line with "title:" or "description:" to say which).',
    ),
  meta_kind: z
    .enum(LINT_META_KINDS)
    .optional()
    .describe(
      'Optional, with the meta preset: title or description, what a line with no "title:" or "description:" label is. Default: a line up to 70 characters is a title, a longer one a description.',
    ),
  ignore_rules: z
    .array(z.string().min(1).max(60))
    .max(50)
    .optional()
    .describe('Optional rule ids or review lenses to skip.'),
  only: z
    .array(z.enum(LINT_CATEGORIES))
    .max(LINT_CATEGORIES.length)
    .optional()
    .describe(
      'Optional categories to check: ai (patterns common in AI-written text), copy (weak copy and house style, such as dashes) or seo (titles, descriptions, headings). Default: all.',
    ),
  ignore_phrases: z
    .array(z.string().min(1).max(200))
    .max(50)
    .optional()
    .describe(
      'Optional phrases to allow, such as a product name a rule keeps matching.',
    ),
  rules: z
    .boolean()
    .optional()
    .describe(
      'Optional. true lists every rule with its id, category, level and description instead of checking text; only limits the list, such as only ["ai"].',
    ),
}

// seo lint: checks copy for patterns common in AI-written text, weak copy and
// SEO length rules. Runs offline on text; the CLI and the local MCP also read
// files from paths and the main content of a live page from a URL.

// note says where the text came from; partial says what part of it was not
// read, so the result is not an all-clear.
export type LintSource =
  | { path: string; text: string; note?: string; partial?: string }
  | { path: string; skipped: string }

export type LintInput = {
  example?: string
  detail?: 'html'
  text?: string
  paths?: string[]
  // A live page: its main content, extracted as Markdown, is checked.
  url?: string
  format?: LintFormat
  preset?: LintPreset
  ignoreRules?: string[]
  ignorePhrases?: string[]
  // Check only these categories, such as ai for AI writing patterns.
  only?: LintCategory[]
  // With the meta preset: what a line with no "title:" or "description:"
  // label is.
  metaKind?: LintMetaKind
  // List the rules instead of checking text; only limits the list.
  rules?: boolean
}

// One live page's main content as a lint source. A page that cannot be read
// is not checked; Markdown cut short is partly checked.
async function pageSource(
  url: string,
  readPage: (url: string) => Promise<PageMarkdown>,
): Promise<LintSource> {
  const page = await readPage(url).catch(
    (error: unknown): PageMarkdown => ({
      error: error instanceof Error ? error.message : String(error),
    }),
  )
  if ('error' in page) {
    return { path: url, skipped: `The page could not be read (${page.error}).` }
  }
  if (!page.markdown) {
    return { path: url, skipped: 'The page has no main content to read.' }
  }
  return {
    path: url,
    text: page.markdown,
    note: 'Checked the main content extracted from the live page (the Markdown `seo page --detail full` shows), not the whole HTML.',
    ...(page.truncated
      ? {
          partial: `the main content has ${page.characters.toLocaleString('en-US')} characters; the first ${page.markdown.length.toLocaleString('en-US')} were checked.`,
        }
      : {}),
  }
}

export async function runLint(
  input: LintInput,
  // Reads files on this machine. Only the CLI and the local MCP have it.
  readFiles?: (paths: string[]) => Promise<LintSource[]>,
  // Reads a live page's main content.
  readPage?: (url: string) => Promise<PageMarkdown>,
  store?: ExampleStore,
): Promise<CommandResult> {
  if (input.detail && !input.example)
    throw new CommandError(
      'INVALID_INPUT',
      'Use detail html with a page example.',
    )
  if (input.example && input.rules) {
    throw new CommandError(
      'INVALID_INPUT',
      'Request the rules or a page example separately.',
    )
  }
  if (
    input.example &&
    input.text === undefined &&
    !input.paths?.length &&
    !input.url
  )
    return pageExample(input.example, input.detail, store)
  if (input.example && !input.example.includes('/')) {
    throw new CommandError(
      'INVALID_INPUT',
      'Choose one example to review alongside the copy.',
    )
  }
  if (input.rules) {
    const only = input.only?.length ? input.only : undefined
    return {
      text: lintRulesText(only),
      data: {
        rules: LINT_RULES.filter(
          (rule) => !only || only.includes(rule.family),
        ).map(({ id, family, level, presets, description }) => ({
          id,
          category: family,
          level,
          ...(presets ? { presets } : {}),
          description,
        })),
      },
    }
  }
  const hasText = typeof input.text === 'string' && input.text.length > 0
  const hasPaths = Boolean(input.paths?.length)
  const hasUrl = typeof input.url === 'string' && input.url.length > 0
  if ([hasText, hasPaths, hasUrl].filter(Boolean).length !== 1) {
    throw new CommandError(
      'INVALID_INPUT',
      readFiles
        ? 'Send one of text, paths to files on this machine, or a url.'
        : 'Send the copy to check as text, or a url.',
    )
  }
  if (hasPaths && !readFiles) {
    throw new CommandError(
      'INVALID_INPUT',
      'This server cannot read files. Send the copy as text, or run `seo lint <files>` in the CLI.',
    )
  }
  if (hasUrl) {
    if (!/^https?:\/\/[^\s/]+/i.test(input.url as string)) {
      throw new CommandError(
        'INVALID_INPUT',
        'url is a full http or https address, such as https://example.com/page.',
      )
    }
    if (!readPage) {
      throw new CommandError(
        'INVALID_INPUT',
        `This server cannot read live pages. Run \`seo lint --url ${input.url}\` in the CLI or the local MCP server, or send the page copy as text.`,
      )
    }
    if (input.format && input.format !== 'md') {
      throw new CommandError(
        'INVALID_INPUT',
        'A url is checked as the Markdown of its main content, so format is md or left out.',
      )
    }
  }
  if (hasText && (input.text as string).length > LINT_MAX_CHARS) {
    throw new CommandError(
      'INVALID_INPUT',
      `text is ${(input.text as string).length.toLocaleString('en-US')} characters; the most one check reads is ${LINT_MAX_CHARS.toLocaleString('en-US')}. Send one page at a time.`,
    )
  }
  const example = input.example
    ? await pageExample(input.example, input.detail, store)
    : undefined
  const only = input.only?.length
    ? LINT_CATEGORIES.filter((category) => input.only?.includes(category))
    : undefined
  const sources: LintSource[] = hasText
    ? [{ path: 'text', text: input.text as string }]
    : hasUrl
      ? [
          await pageSource(
            input.url as string,
            readPage as NonNullable<typeof readPage>,
          ),
        ]
      : await (readFiles as NonNullable<typeof readFiles>)(input.paths ?? [])
  const files: LintFileResult[] = sources.map((source) => {
    if ('skipped' in source) return source
    // Text given with the meta preset is one title or description a line.
    const format =
      input.format ??
      (hasPaths
        ? formatFromPath(source.path)
        : hasText && input.preset === 'meta'
          ? 'text'
          : 'md')
    return {
      path: source.path,
      ...(source.note ? { note: source.note } : {}),
      ...(source.partial ? { partial: source.partial } : {}),
      result: lintText(source.text, {
        format,
        // A page's main content reads as an article, so it gets the blog
        // preset, as Markdown does.
        preset: input.preset ?? defaultPreset(format),
        ignoreRules: input.ignoreRules,
        ignorePhrases: input.ignorePhrases,
        only,
        metaKind: input.metaKind,
      }),
    }
  })
  const checked = files.flatMap((file) => ('result' in file ? [file] : []))
  const total = (count: (file: (typeof checked)[number]) => number) =>
    checked.reduce((sum, file) => sum + count(file), 0)
  return {
    text: [lintReportText(files), example?.text].filter(Boolean).join('\n\n'),
    data: {
      ...(example ? { example: example.data } : {}),
      files: files.map((file) =>
        'skipped' in file
          ? file
          : {
              path: file.path,
              ...(file.note ? { note: file.note } : {}),
              ...(file.partial ? { partial: file.partial } : {}),
              ...file.result,
            },
      ),
      errors: total((file) => file.result.errors),
      warnings: total((file) => file.result.warnings),
      review: total((file) => file.result.review.length),
      checked: checked.length,
      skipped: files.length - checked.length,
      partial: checked.filter((file) => file.partial).length,
      categories: Object.fromEntries(
        LINT_CATEGORIES.map((category) => [
          category,
          total((file) => file.result.categories[category]),
        ]),
      ),
      ...(only ? { only } : {}),
      // What patterns can't judge, for the agent to read the copy for.
      ...(checked.some((file) => file.result.preset !== 'meta')
        ? { read_for: LINT_READ_FOR }
        : {}),
    },
  }
}
