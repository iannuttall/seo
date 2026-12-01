import { LOCAL_SIGN_IN, localAccounts } from '@seo/core'
import { analyticsSignIn, runAnalyticsRows } from '@seo/core/commands'
import { defineCommand } from 'citty'
import { numberArg, stringArg } from '../../../args.js'
import { requireGoogleAnalyticsProperty } from '../../../selection.js'
import { dates, detail, detailArg, run } from '../../core-commands.js'

// The same Google Analytics rows as seo_data in the MCP servers.
export const googleAnalyticsReportCommand = defineCommand({
  meta: {
    name: 'report',
    description: 'Google Analytics landing pages for visits from search',
  },
  args: {
    property: {
      type: 'string',
      description:
        'Numeric Google Analytics property ID. Run `seo analytics google properties` to list them.',
    },
    'ai-referrals': {
      type: 'boolean',
      default: false,
      description:
        'Visits from AI assistants such as ChatGPT and Perplexity, by assistant and landing page, instead of search landing pages.',
    },
    ...dates,
    ...detail,
    json: {
      type: 'boolean',
      default: false,
      description: 'Print machine-readable JSON.',
    },
  },
  run: async ({ args }) => {
    const property = requireGoogleAnalyticsProperty(stringArg(args.property))
    await run(args, async () =>
      runAnalyticsRows(
        {
          property,
          source: args['ai-referrals']
            ? 'google_analytics_ai_referrals'
            : 'google_analytics',
          startDate: stringArg(args['start-date']),
          endDate: stringArg(args['end-date']),
          detail: detailArg(args),
          offset: numberArg(args.offset),
        },
        await analyticsSignIn(
          await localAccounts(),
          property,
          LOCAL_SIGN_IN.signIn,
        ),
        {
          signIn: LOCAL_SIGN_IN.signIn,
          call: (offset) =>
            `seo analytics google report --property ${property}${args['ai-referrals'] ? ' --ai-referrals' : ''} --detail rows --offset ${offset}`,
        },
      ),
    )
  },
})
