import { readFileSync } from 'node:fs'
import { SeoError } from '@seo/core'
import { runNext, withTestimonialAsk } from '@seo/core/commands'
import { defineCommand } from 'citty'
import { booleanArg, strictNumberArg, stringArg } from '../args.js'
import { requireSite } from '../selection.js'
import { common, property, run } from './core-commands.js'

// seo next: the shared loop command, with the business context's save,
// read and restore options.

export const nextCommand = defineCommand({
  meta: {
    name: 'next',
    description:
      'Start here to work on a site: where it is in the SEO loop and the one step to do next',
  },
  args: {
    site: {
      type: 'string',
      description: 'Site, URL or Search Console property.',
      required: true,
    },
    context: {
      type: 'string',
      description:
        'Optional. The business context to save, as Markdown, replacing the old one.',
    },
    'context-file': {
      type: 'string',
      description: 'Optional instead of --context: a Markdown file to save.',
    },
    confirm: {
      type: 'boolean',
      description:
        'Optional, with --context: save a context much shorter than the saved one, or without a section it fills. Only after the person agreed.',
    },
    history: {
      type: 'string',
      description:
        'Optional. Only reads: alone, the saved business context and its earlier versions; with a version id, that version in full.',
    },
    restore: {
      type: 'string',
      description:
        'Optional. Puts back the earlier version with this id, keeping the saved one as a version.',
    },
    questions: {
      type: 'string',
      description:
        'Optional. The AI questions the person approved, one per line, saved under "## AI questions" after the ones already there.',
    },
    autopilot: {
      type: 'boolean',
      description:
        'Optional. The steps to put the site on autopilot, a scheduled run of your agent, instead of the due step.',
    },
    ...common,
  },
  run: async ({ args }) => {
    const file = stringArg(args['context-file'])
    if (file && stringArg(args.context) !== undefined) {
      throw new SeoError(
        'INVALID_INPUT',
        'Pass --context or --context-file, not both.',
      )
    }
    let context = stringArg(args.context)
    if (file) {
      try {
        context = readFileSync(file, 'utf8')
      } catch {
        throw new SeoError('INVALID_INPUT', `Could not read ${file}.`)
      }
    }
    const site = await property(args, requireSite(stringArg(args.site)))
    const autopilot = booleanArg(args.autopilot)
    const questions = stringArg(args.questions)?.split('\n')
    // A bare --history can reach here as true or an empty string.
    const asked: unknown = args.history
    const history =
      asked === true || asked === ''
        ? true
        : strictNumberArg(asked, '--history')
    const restore = strictNumberArg(args.restore, '--restore')
    const confirm = booleanArg(args.confirm)
    await run(args, async (deps) =>
      withTestimonialAsk(
        await runNext(
          { site, context, confirm, history, restore, questions, autopilot },
          deps,
        ),
        deps,
        true,
      ),
    )
  },
})
