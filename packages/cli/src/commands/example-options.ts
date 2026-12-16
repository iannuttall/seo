import { SeoError } from '@seo/core'
import { stringArg } from '../args.js'

export const exampleArgs = {
  example: {
    type: 'string',
    description:
      'List examples with list or a sector like saas. Use saas/pricing-page for an outline or saas/pricing-page#7 for a worked example.',
  },
  detail: {
    type: 'string',
    description: 'Add --detail html for the page or section markup.',
  },
  output: {
    type: 'string',
    description:
      'Save an HTML example to a new .html file instead of printing it.',
  },
} as const

export function exampleOptions(
  args: Record<string, unknown>,
  hasOtherOutput: boolean,
) {
  const example = stringArg(args.example)
  const detail = stringArg(args.detail)
  const output = stringArg(args.output)
  if (detail !== undefined && (detail !== 'html' || !example))
    throw new SeoError(
      'INVALID_INPUT',
      'Use --detail html with --example and a page ID.',
    )
  if (
    output &&
    (!output.endsWith('.html') || detail !== 'html' || hasOtherOutput)
  )
    throw new SeoError(
      'INVALID_INPUT',
      'Use --output file.html with --example and --detail html alone.',
    )
  return { example, detail, output } as const
}
