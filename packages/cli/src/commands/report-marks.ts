import { MARK_NAMES } from '@seo/core/commands'

// seo report's flags that record instead of report: marks on the issues
// list, and pages and redirects for the history section.
export const markArgs = {
  mark: {
    type: 'string',
    description: `With --site and --issues or --suggestion: ${MARK_NAMES.join(', ')}. Records what happened to them; runs no checks. dismissed and superseded need --note and are not suggested again for the site.`,
  },
  issues: {
    type: 'string',
    description:
      'With --mark: issue ids from --section issues, comma-separated.',
  },
  suggestion: {
    type: 'string',
    description:
      'With --mark instead of --issues: an idea of your own with no issue id, such as a search for a new page, to track or dismiss for this site.',
  },
  note: {
    type: 'string',
    description:
      'With --mark dismissed or superseded: the reason. Optional with the other marks, or the pull request URL for started.',
  },
  'live-on': {
    type: 'string',
    alias: 'fixed-on',
    description:
      'Optional, with --mark fixed or started, --published or --redirects: the day the change went live, YYYY-MM-DD. Fix results are measured from it. --fixed-on is its old name.',
  },
  published: {
    type: 'string',
    description:
      'With --site and no --mark: page URLs you published, comma-separated, to record with --live-on in --section history. Needs `seo login`.',
  },
  redirects: {
    type: 'string',
    description:
      'With --site and no --mark: redirects you set up as "<old URL> -> <new URL>", comma-separated, to record with --live-on in --section history. Needs `seo login`.',
  },
} as const
