import {
  impactLines,
  NOINDEX_REASON,
  type NoindexCheck,
  noindexGone,
  REDIRECT_REASON,
  type RedirectTarget,
  SUBMISSION_USD,
  siteName,
  type TestimonialWin,
  testimonialEmail,
  type UpdateImpact,
  type WeekData,
  weekMarkdown,
  weekPreview,
  weekTitle,
} from '@seo/core/commands'

// Every kind of alert, in one place. A background job queues an alert of a
// type with its data (alerts/deliver.ts); this file says what the type is
// called, who may get it, whether it is on before the person chooses, and
// how its email reads, as Markdown (alerts/email.ts draws every email in
// the same plain layout). The webhook body is the same data as JSON, so a new
// type documents its data in apps/mcp/README.md.

export type Channel = 'email' | 'webhook'

export type AlertType<Data> = {
  title: string
  text: string
  // On or off before the person changes it.
  defaults: Record<Channel, boolean>
  // One alert per site, so its email can be turned off site by site.
  perSite?: boolean
  // null when the alert holds nothing worth an email. The webhook still
  // gets its data.
  email(
    data: Data,
    site: string,
  ): { subject: string; preview: string; markdown: string } | null
}

// index-changes: one roundup a day per site, once the Search Console day's
// checks are done (audit/index-roundup.ts), of the site's pages that
// dropped out of Google's index (a top page's drop is confirmed by a second
// check) or got into it since the last roundup. Only sites with changes.
// data.sites holds that one site; alerts queued before it went per site
// hold every site with changes.
type IndexPage = {
  url: string
  change: 'dropped' | 'returned'
  at: string
  verdict: string | null
  coverage: string | null
  // For a "Page with redirect" drop, up to 10 a roundup: where the
  // redirect ends now and whether Google indexes that page.
  redirect?: RedirectTarget
  // For an "Excluded by 'noindex' tag" drop, up to 10 a roundup: whether
  // the page has noindex now and at the last crawl.
  noindex?: NoindexCheck
}

export type IndexSiteChanges = {
  property: string
  dropped: number
  returned: number
  // Up to MAX_LISTED pages, drops first; listed < dropped + returned when
  // there were more.
  pages: IndexPage[]
}

export type IndexChanges = { sites: IndexSiteChanges[] }

export const MAX_LISTED = 100

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`

// The emails list only what the person can act on. A page that got into
// the index, or that Google left out the way the site asked, needs nothing.
// The webhook keeps every page.
const NO_ACTION = new Set(['Alternate page with proper canonical tag'])

// A noindex drop whose page has no noindex now. Google's report is out of
// date, so it gets its own group that says to resubmit, not to remove a tag.
const NOINDEX_GONE = 'noindex gone'

// What to do about a group of dropped pages, by Google's reason: the action
// is the group's heading, and one short line says why. A redirect gets its
// own line per page instead. resubmit marks an action that sends the page
// to Google again, so the email says once how to do that.
type Reason = { act: string; why: string | null; resubmit?: true }
const REASONS: Record<string, Reason> = {
  'Crawled - currently not indexed': {
    act: 'Improve these pages, then resubmit them',
    why: 'Google crawled them and chose not to index them. Make each one more useful than what ranks for its topic now.',
    resubmit: true,
  },
  'Discovered - currently not indexed': {
    act: 'Link to these pages, then resubmit them',
    why: 'Google knows they exist but hasn’t crawled them yet.',
    resubmit: true,
  },
  'URL is unknown to Google': {
    act: 'Link to these pages, then resubmit them',
    why: 'Google has no record of them now.',
    resubmit: true,
  },
  'Not found (404)': {
    act: 'Redirect these pages or remove links to them',
    why: 'They return 404 now.',
  },
  'Soft 404': {
    act: 'Add content to these pages or return a 404',
    why: 'Google thinks they’re empty or missing.',
  },
  'Server error (5xx)': {
    act: 'Check these pages load, then resubmit them',
    why: 'Google got a server error on them.',
    resubmit: true,
  },
  'Redirect error': {
    act: 'Fix these redirects',
    why: 'Google couldn’t follow them. Point each one straight at a page that loads.',
  },
  [NOINDEX_REASON]: {
    act: 'Remove the noindex tag from pages you want in Google',
    why: 'Google found a noindex tag on them.',
  },
  [NOINDEX_GONE]: {
    act: 'Resubmit these pages',
    why: 'Google says they have a noindex tag, but they have none now. Google’s report looks out of date, so there’s nothing to remove.',
    resubmit: true,
  },
  'Blocked by robots.txt': {
    act: 'Unblock pages you want in Google in robots.txt',
    why: 'Your robots.txt stops Google crawling them.',
  },
  'Duplicate without user-selected canonical': {
    act: 'Add a canonical tag to these pages',
    why: 'Google sees them as copies of another page.',
  },
  'Duplicate, Google chose different canonical than user': {
    act: 'Make these pages different or change their canonical',
    why: 'Google picked another page as the main version.',
  },
  [REDIRECT_REASON]: { act: 'Check these redirects', why: null },
}

const reasonOf = (reason: string): Reason =>
  REASONS[reason] ??
  (reason.startsWith('Blocked due to')
    ? {
        act: 'Let Google load these pages',
        why: `Your server turned Google away. Google’s reason is “${reason}”.`,
      }
    : {
        act: 'Ask your agent why these pages dropped',
        why: `Google’s reason is “${reason}”.`,
      })

const relative = (url: string, origin: string | null) =>
  origin && url.startsWith(origin) ? url.slice(origin.length) || '/' : url

// What a "Page with redirect" drop does now and what to do, after its
// path. null when it reaches, in one hop, a live page Google indexes, which
// needs nothing. resubmit when the fix is to send a page to Google.
function redirectLine(
  target: RedirectTarget,
  origin: string | null,
): { text: string; resubmit: boolean } | null {
  const line = (text: string, resubmit = false) => ({ text, resubmit })
  if (target.outcome === 'loop') {
    return line('redirects in a loop. Fix the redirect.')
  }
  if (target.outcome === 'too_many') {
    return line(
      `still redirects after ${target.hops} hops. Point it at the page it should reach.`,
    )
  }
  if (target.outcome !== 'done') {
    return line('has a redirect we couldn’t follow. Check it works.')
  }
  if (!target.hops) {
    return target.status === 200
      ? line('no longer redirects and loads. Resubmit it.', true)
      : line(
          `no longer redirects and returns ${target.status}. Put the redirect back if the page moved.`,
        )
  }
  const to = relative(target.to, origin)
  const chain = target.hops > 1
  const via = chain
    ? `takes ${target.hops} redirects to reach ${to}`
    : `goes to ${to}`
  const straight = chain ? ' Point it straight there.' : ''
  if (target.status !== 200) {
    return line(`${via}, which returns ${target.status}. Fix one of them.`)
  }
  if (target.indexed === null) {
    return line(`${via}. We have no Google result for ${to} yet.${straight}`)
  }
  if (!target.indexed) {
    return line(
      `${via}, which Google hasn’t indexed yet. Resubmit ${to}.${straight}`,
      true,
    )
  }
  return chain ? line(`${via}, which Google indexes.${straight}`) : null
}

// One site's dropped pages that need work, one group per action, the
// biggest first: the action as a heading at level, why in one line, then
// a line per page. Empty when nothing needs doing.
function siteChanges(
  site: IndexSiteChanges,
  level: string,
): { lines: string[]; count: number; resubmit: boolean } {
  const groups = new Map<string, string[]>()
  const listed = site.pages.filter((page) => page.change === 'dropped')
  let unfollowed = 0
  let resubmit = false
  for (const page of listed) {
    let reason = page.coverage ?? page.verdict ?? 'No reason given'
    if (NO_ACTION.has(reason)) continue
    if (
      reason === NOINDEX_REASON &&
      page.noindex &&
      noindexGone(page.noindex)
    ) {
      reason = NOINDEX_GONE
    }
    let path = page.url
    let origin: string | null = null
    try {
      const url = new URL(page.url)
      path = `${url.pathname}${url.search}`
      origin = url.origin
    } catch {}
    let note = ''
    if (reason === REDIRECT_REASON) {
      // Redirects past the ones followed go in the closing count.
      if (!page.redirect) {
        unfollowed++
        continue
      }
      const redirect = redirectLine(page.redirect, origin)
      if (!redirect) continue
      note = ` ${redirect.text}`
      resubmit ||= redirect.resubmit
    } else {
      resubmit ||= Boolean(reasonOf(reason).resubmit)
    }
    // A one-click site: search, because search results can lag URL
    // Inspection by days.
    const check = ` ([check Google](https://www.google.com/search?q=${encodeURIComponent(`site:${page.url}`)}))`
    groups.set(reason, [
      ...(groups.get(reason) ?? []),
      `- [${path}](${page.url})${note}${check}`,
    ])
  }
  const more = site.dropped - listed.length + unfollowed
  const count = [...groups.values()].reduce((sum, g) => sum + g.length, more)
  if (!count) return { lines: [], count, resubmit }
  const lines: string[] = []
  const sorted = [...groups].sort(
    ([a, x], [b, y]) => y.length - x.length || a.localeCompare(b),
  )
  for (const [reason, items] of sorted) {
    const { act, why } = reasonOf(reason)
    lines.push('', `${level} ${act}`, '')
    if (why) lines.push(why, '')
    lines.push(...items)
  }
  if (more > 0) {
    lines.push(
      '',
      `${plural(more, 'more dropped page isn’t', 'more dropped pages aren’t')} listed. Ask your agent to check Google’s index on this site for all of them.`,
    )
  }
  return { lines, count, resubmit }
}

// A prompt the person can paste into their agent, after one line that says
// what it does.
const agentPrompt = (intro: string, prompt: string) => [
  '',
  intro,
  '',
  '```',
  prompt,
  '```',
]

// Under every index roundup: how to resubmit, when a page needs it, then
// why search may still show a page.
const indexNote = (resubmit: boolean) => [
  ...(resubmit
    ? [
        'To resubmit a page, ask your agent to send it to Google through Index My Site, which uses credits. You can also request indexing with URL Inspection in Search Console.',
        '',
      ]
    : []),
  'Search results can lag these checks by a few days. We report a top page only after a second check agrees.',
]

const indexChanges: AlertType<IndexChanges> = {
  title: 'Google index changes',
  text: 'Once a day, one email for each site with pages that dropped out of Google’s index and what to do about them. No email when nothing needs doing.',
  defaults: { email: true, webhook: true },
  perSite: true,
  email(saved, site) {
    // Alerts queued before the daily roundup held one site's changes.
    const data =
      'sites' in saved
        ? saved
        : {
            sites: [
              {
                ...(saved as Omit<IndexSiteChanges, 'property'>),
                property: site,
              },
            ],
          }
    // One site's roundup, as each is now, needs no heading per site.
    const one = data.sites.length === 1
    const changed = data.sites
      .map((site) => ({
        name: siteName(site.property),
        ...siteChanges(site, one ? '##' : '###'),
      }))
      .filter((site) => site.count)
    if (!changed.length) return null
    const count = changed.reduce((sum, site) => sum + site.count, 0)
    const names = changed.map((site) => site.name)
    const pages = plural(count, 'dropped page', 'dropped pages')
    const need = count === 1 ? 'needs' : 'need'
    return {
      subject: one
        ? `${pages} on ${names[0]} ${need} work`
        : `${pages} on ${names.length} sites ${need} work`,
      preview: `What to do about pages that dropped out of Google on ${names.join(', ')}.`,
      markdown: [
        `${count === 1 ? 'This page' : `These ${count.toLocaleString('en')} pages`} on ${one ? names[0] : 'your sites'} dropped out of Google’s index since the last email. Each heading says what to do.`,
        ...changed.flatMap((site) =>
          one ? site.lines : ['', `## ${site.name}`, ...site.lines],
        ),
        '',
        ...agentPrompt(
          'To have your agent work through these, send it this prompt.',
          `Use SEO Skill to go through the pages that dropped out of Google’s index on ${names.join(' and ')}. Fix what needs fixing, and show me the cost before you resubmit any page.`,
        ),
        '',
        ...indexNote(changed.some((site) => site.resubmit)),
      ].join('\n'),
    }
  },
}

// How to hand the week to an agent instead of reading it, at the end of
// the summary email only. Tools already run inside an agent.
const autopilot = (account: string, site: string | null) =>
  [
    '',
    '',
    'For the detail behind any of this, send your agent this prompt.',
    '',
    '```',
    `Use SEO Skill to go through last week on ${site ?? 'my sites'}. Tell me what changed, what it means and what I should fix first.`,
    '```',
    '',
    '## Let your agent handle it',
    '',
    '- Ask your agent to put this site on autopilot with SEO Skill. It works through these jobs and opens a pull request for each change.',
    `- To start your agent when an alert lands, save its URL under Alerts at ${account}#alerts.`,
  ].join('\n')

// weekly-summary: one audited site's last full week, Monday to Sunday,
// sent on Monday morning, one alert per site like Search Console's email
// per property (audit/week.ts). The same Markdown as seo report with no
// site, for that site alone, then its part of Monday's index roundup (pages
// that dropped out of or got into Google's index since Sunday's), then how
// to automate it. A site's first one goes out once its first results are
// in, for the 7 days to then, with first set and no index roundup.
// On Monday it also carries the site's Google submission results from the
// week (submissions.ts weekSubmissions): pages sent on the plan that got
// indexed, or were not indexed by the final check.
export type WeeklySummary = WeekData & {
  index_changes?: IndexSiteChanges[]
  submission_results?: WeekSubmissions | null
  // The account's one testimonial ask, on the first summary that claims it.
  testimonial?: TestimonialWin | null
}

export type WeekSubmissions = {
  indexed: number
  not_indexed: number
  // Up to MAX_WEEK_SUBMISSIONS pages, indexed first.
  pages: { url: string; result: 'indexed' | 'not_indexed' }[]
}

export const MAX_WEEK_SUBMISSIONS = 20

function submissionLines(week: WeekSubmissions): string {
  const total = week.indexed + week.not_indexed
  if (!total) return ''
  const more = total - week.pages.length
  return [
    '',
    '',
    '## Pages you sent to Google',
    '',
    [
      week.indexed
        ? `${plural(week.indexed, 'page', 'pages')} got indexed.`
        : '',
      week.not_indexed
        ? `${plural(week.not_indexed, 'page wasn’t', 'pages weren’t')} indexed by the final check, so $${SUBMISSION_USD.toFixed(2)} ${week.not_indexed === 1 ? 'went' : 'each went'} back to your plan’s usage.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    '',
    ...week.pages.map(
      (page) =>
        `- [${pathOf(page.url)}](${page.url})${page.result === 'indexed' ? '' : ' (not indexed)'}`,
    ),
    ...(more > 0
      ? [
          '',
          `${plural(more, 'more page isn’t', 'more pages aren’t')} listed. Ask your agent for your Google submission jobs.`,
        ]
      : []),
  ].join('\n')
}

const weeklySummary: AlertType<WeeklySummary> = {
  title: 'Weekly summary',
  text: 'Every Monday, one email for each site with what happened on it last week.',
  defaults: { email: true, webhook: true },
  perSite: true,
  email(data) {
    // A summary of one site, as each is now, needs no heading per site.
    const one = data.sites.length === 1
    const sites = (data.index_changes ?? []).map((site) => ({
      name: siteName(site.property),
      ...siteChanges(site, one ? '###' : '####'),
    }))
    const roundup = sites.flatMap((site) =>
      one || !site.lines.length
        ? site.lines
        : ['', `### ${site.name}`, ...site.lines],
    )
    const index = roundup.length
      ? [
          '',
          '',
          '## Pages that dropped out of Google’s index since the last index email',
          ...roundup,
          '',
          ...indexNote(sites.some((site) => site.resubmit)),
        ].join('\n')
      : ''
    const first = data.first
      ? '\n\nThis first report covers the 7 days to today. From now on it comes every Monday morning for the week before.'
      : ''
    const sent = data.submission_results
      ? submissionLines(data.submission_results)
      : ''
    const ask = data.testimonial
      ? `\n\n${testimonialEmail(data.testimonial)}`
      : ''
    const markdown = `${weekMarkdown(data, true)}${index}${sent}${first}${ask}${data.sites.length ? autopilot(data.account, one && data.sites[0] ? siteName(data.sites[0].property) : null) : ''}`
    // The site's numbers for the inbox preview, else the verdict line.
    const preview = weekPreview(data) ?? markdown.split('\n')[2] ?? ''
    const site = data.sites.length === 1 && data.sites[0]
    const subject = data.first
      ? `Your first weekly SEO report${site ? ` for ${siteName(site.property)}` : ''}`
      : weekTitle(data)
    return { subject, preview, markdown }
  },
}

// google-update: Google posted that a ranking update started rolling out,
// or that it finished (audit/google-updates.ts), within the hour, once per
// phase and account, covering every audited site.
export type GoogleUpdate = {
  id: string
  // Google's own name for it, such as "November 2026 core update".
  name: string
  // impact: what moved on each site, once final data covers the update.
  phase: 'started' | 'finished' | 'impact'
  // ISO times from Google's feed; end is null while it rolls out.
  start: string
  end: string | null
  // The notice on Google's Search Status Dashboard.
  url: string
  // When Google preannounced it, for an update posted ahead of release.
  announced?: string
}

export type GoogleUpdateAlert = {
  update: GoogleUpdate
  sites: string[]
  // impact only: each site's result, and the sites Search Console could
  // not be read for.
  impacts?: UpdateImpact[]
  unread?: string[]
}

const VERDICT_ORDER = {
  'outside-normal': 0,
  'within-normal': 1,
  'not-enough-data': 2,
} as const

// "4 Nov 2026" in UTC.
const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

const googleUpdate: AlertType<GoogleUpdateAlert> = {
  title: 'Google updates',
  text: 'When Google starts or finishes a ranking update, such as a core or spam update, then what moved on your sites.',
  defaults: { email: true, webhook: true },
  email({ update, sites, impacts, unread }) {
    const names = sites.map(siteName)
    if (update.phase === 'impact') {
      const sorted = [...(impacts ?? [])].sort(
        (a, b) =>
          VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict] ||
          siteName(a.site).localeCompare(siteName(b.site)),
      )
      const outside = sorted.filter((i) => i.verdict === 'outside-normal')
      const summary = outside.length
        ? `${outside.length} of ${sorted.length} ${sorted.length === 1 ? 'site' : 'sites'} moved more than usual`
        : `No site moved more than usual`
      return {
        subject: `What moved during the ${update.name}`,
        preview: `${summary}.`,
        markdown: [
          `Search Console’s data now covers the ${update.name}. ${summary}.`,
          ...sorted.flatMap((impact) => [
            '',
            `## ${siteName(impact.site)}`,
            '',
            ...impactLines(impact).map((line) => `- ${line}`),
          ]),
          ...(unread?.length
            ? [
                '',
                `We couldn’t read Search Console for ${unread.map(siteName).join(', ')}. Ask your agent what the update changed there.`,
              ]
            : []),
          ...agentPrompt(
            'For what to do about it, send your agent this prompt.',
            `Use SEO Skill to look at what the ${update.name} changed on ${names.length ? names.join(', ') : 'my sites'}. Tell me which pages and searches lost the most and what I should do about them.`,
          ),
          '',
          '“More than usual” compares each site with its own movement in the weeks before, so it’s a heuristic. It shows timing, not proof the update caused it.',
        ].join('\n'),
      }
    }
    const yours = names.length ? names.join(', ') : 'your sites'
    const notice = `[Google’s notice](${update.url})`
    if (update.phase === 'started' || !update.end) {
      return {
        subject: `Google started the ${update.name}`,
        preview: `It began rolling out on ${dayOf(update.start)}.`,
        markdown: [
          `Google started rolling out the ${update.name} on ${dayOf(update.start)}. ${notice}`,
          '',
          `Rankings can move on ${yours} while it rolls out. A change in clicks these days lines up with it in time, which doesn’t show it caused the change.`,
          '',
          'We’ll email again when Google says it has finished.',
        ].join('\n'),
      }
    }
    const days = Math.round(
      (Date.parse(update.end) - Date.parse(update.start)) / 86_400_000,
    )
    return {
      subject: `Google finished the ${update.name}`,
      preview: `It ran from ${dayOf(update.start)} to ${dayOf(update.end)}.`,
      markdown: [
        `Google finished the ${update.name} on ${dayOf(update.end)}, ${days} ${days === 1 ? 'day' : 'days'} after it began. ${notice}`,
        '',
        `Search Console’s data runs a few days behind. Once it covers the update, we’ll email what moved on ${yours}.`,
        ...agentPrompt(
          'To check sooner, send your agent this prompt.',
          `Use SEO Skill to check what the ${update.name} changed on ${yours}.`,
        ),
      ].join('\n'),
    }
  },
}

// submission-results: once a day, the results Index My Site found since
// the last one for pages the account sent to Google on its plan
// (submissions.ts), grouped by job, like Index My Site's own daily email.
// SEO Skill's shared Index My Site account cannot email the person who
// sent a job, so this does. One alert per account, never across accounts,
// so site is ''. Its own type, not index-changes: those come from the
// weekly audit's URL Inspection checks of a site, these from jobs the
// person sent, which can span sites.
export type SubmissionJobResults = {
  job_id: string
  name: string | null
  sent_at: string
  urls: number
  // New results in this alert, all counted.
  indexed: number
  not_indexed: number
  // URLs still being sent or checked at the job's last read.
  checking: number
  // Up to MAX_LISTED pages across all jobs, indexed first.
  pages: { url: string; result: 'indexed' | 'not_indexed' }[]
}

export type SubmissionResults = {
  jobs: SubmissionJobResults[]
  // The account's other jobs still being checked, with nothing new.
  in_progress: number
  // What came back to the plan's usage for each page not indexed.
  usd_back_per_page: number
}

const pathOf = (value: string) => {
  try {
    const url = new URL(value)
    return `${url.hostname}${url.pathname}${url.search}`
  } catch {
    return value
  }
}

const submissionResults: AlertType<SubmissionResults> = {
  title: 'Google submission results',
  text: 'Once a day, which pages you sent to Google on your plan got indexed, and which were not by the final check. Email is off unless you turn it on; the Monday summary lists each site’s results, and your agent can show them any time.',
  // Email off: the Monday summary and the agent carry the results.
  defaults: { email: false, webhook: true },
  email(data) {
    const indexed = data.jobs.reduce((sum, job) => sum + job.indexed, 0)
    const missed = data.jobs.reduce((sum, job) => sum + job.not_indexed, 0)
    const summary = [
      indexed ? `${plural(indexed, 'page', 'pages')} indexed` : '',
      missed ? `${plural(missed, 'page', 'pages')} not indexed` : '',
    ]
      .filter(Boolean)
      .join(', ')
    const listed = data.jobs.reduce((sum, job) => sum + job.pages.length, 0)
    const more = indexed + missed - listed
    const back = `$${data.usd_back_per_page.toFixed(2)}`
    const checking = data.jobs.filter((job) => job.checking > 0).length
    const open = checking + data.in_progress
    return {
      subject: `Google submissions: ${summary}`,
      preview: `New results for ${plural(data.jobs.length, 'job', 'jobs')} you sent to Google with SEO Skill.`,
      markdown: [
        'New results for pages you sent to Google on your plan.',
        ...data.jobs.flatMap((job) => {
          const lines = [
            '',
            `## ${job.name || `Job ${job.job_id}`}`,
            '',
            `Sent ${dayOf(job.sent_at)} with ${plural(job.urls, 'URL', 'URLs')}. ${job.checking ? `${plural(job.checking, 'page is', 'pages are')} still being checked.` : 'Every page has its final result.'}`,
          ]
          const sections = [
            ['indexed', `Indexed (${job.indexed.toLocaleString('en')})`],
            [
              'not_indexed',
              `Not indexed (${job.not_indexed.toLocaleString('en')}), ${back} each back to your plan`,
            ],
          ] as const
          for (const [result, heading] of sections) {
            const pages = job.pages.filter((page) => page.result === result)
            if (!pages.length) continue
            lines.push('', `### ${heading}`, '')
            for (const page of pages) {
              lines.push(`- [${pathOf(page.url)}](${page.url})`)
            }
          }
          return lines
        }),
        ...(more > 0
          ? [
              '',
              `${plural(more, 'more result isn’t', 'more results aren’t')} listed. Ask your agent for the job’s status.`,
            ]
          : []),
        '',
        open
          ? `${plural(open, 'job is', 'jobs are')} still being checked. Their results come in a later email.`
          : 'Every job you sent has its final results.',
      ].join('\n'),
    }
  },
}

export const ALERTS = {
  'google-update': googleUpdate,
  'index-changes': indexChanges,
  'submission-results': submissionResults,
  'weekly-summary': weeklySummary,
} as const

export type AlertTypeId = keyof typeof ALERTS
export type AlertData = {
  'google-update': GoogleUpdateAlert
  'index-changes': IndexChanges
  'submission-results': SubmissionResults
  'weekly-summary': WeeklySummary
}

export const isAlertType = (value: string): value is AlertTypeId =>
  Object.hasOwn(ALERTS, value)
