import {
  impactLines,
  NOINDEX_REASON,
  type NoindexCheck,
  noindexGone,
  REDIRECT_REASON,
  type RedirectTarget,
  redirectNote,
  redirectUnindexed,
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
const NOINDEX_GONE = 'Excluded by ‘noindex’ tag (no noindex on the page now)'

// What to do about a group of dropped pages, by Google's reason. A
// redirect gets its own line per page instead.
const REASON_ACTIONS: Record<string, string> = {
  'Crawled - currently not indexed':
    'Google crawled these pages and chose not to index them. Make each one more useful than the pages that already rank for its topic and link to it from related pages. Then ask your agent to submit it to Google.',
  'Discovered - currently not indexed':
    'Google knows these pages exist but hasn’t crawled them yet. Link to them from pages Google already indexes, then ask your agent to submit them to Google.',
  'URL is unknown to Google':
    'Google has no record of these pages now. Link to them from pages Google already indexes, then ask your agent to submit them to Google.',
  'Not found (404)':
    'These pages return 404 now. Redirect each one to the page that replaced it, or remove the links to it if it’s gone for good.',
  'Soft 404':
    'Google thinks these pages are empty or missing. Give each one real content, or return a 404 if it’s gone for good.',
  'Server error (5xx)':
    'Google got a server error on these pages. Check they load, then ask your agent to submit them to Google.',
  'Redirect error':
    'Google couldn’t follow these redirects. Point each one straight at a page that loads.',
  'Excluded by ‘noindex’ tag':
    'These pages have a noindex tag. Remove it from any page you want in Google.',
  [NOINDEX_GONE]:
    'Google says these pages have a noindex tag, but they have none now, so Google’s report looks out of date. Nothing needs removing. Ask your agent to resubmit them to Google through Index My Site, which uses credits, or request indexing with URL Inspection in Search Console.',
  'Blocked by robots.txt':
    'Your robots.txt stops Google from crawling these pages. Remove the rule for any page you want in Google.',
  'Duplicate without user-selected canonical':
    'Google sees these pages as copies of another page. Add a canonical tag that points at the page you want in Google.',
  'Duplicate, Google chose different canonical than user':
    'Google chose another page as the main version. Make each page clearly different, or point its canonical tag at the page Google chose.',
}

const reasonAction = (reason: string) =>
  REASON_ACTIONS[reason] ??
  (reason.startsWith('Blocked due to')
    ? 'Your server turned Google away from these pages. Let Google load any page you want in search.'
    : 'Ask your agent to find out why Google dropped these pages and fix it.')

// What to do about a "Page with redirect" drop, after the line that says
// where it ends up: empty when that line already says what to do, and null
// when the redirect reaches, in one hop, a live page Google indexes.
function redirectAction(target: RedirectTarget): string | null {
  if (redirectUnindexed(target)) {
    return 'Ask your agent to submit that page to Google.'
  }
  if (target.outcome === 'timeout' || target.outcome === 'error') {
    return 'Ask your agent to check the redirect works.'
  }
  if (target.outcome !== 'done' || target.hops > 1) return ''
  if (!target.hops) {
    return target.status === 200
      ? 'Ask your agent to submit it to Google.'
      : 'Put the redirect back if the page moved.'
  }
  if (target.status !== 200) return ''
  return target.indexed
    ? null
    : 'Ask your agent to check whether Google indexes that page.'
}

// One site's dropped pages that need work, grouped by what Google says,
// the biggest group first, each with what to do. Links show the path.
// Empty when nothing needs doing. heading is the Markdown level of its
// heading, or null for none.
function siteChanges(
  site: IndexSiteChanges,
  heading: string | null,
): { lines: string[]; count: number } {
  const groups = new Map<string, string[]>()
  const listed = site.pages.filter((page) => page.change === 'dropped')
  let unfollowed = 0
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
      const action = redirectAction(page.redirect)
      if (action === null) continue
      note = ` ${redirectNote(page.redirect, origin)}${action ? ` ${action}` : ''}`
    }
    // A one-click site: search, because search results can lag URL
    // Inspection by days.
    const check = ` ([check Google](https://www.google.com/search?q=${encodeURIComponent(`site:${page.url}`)}))`
    groups.set(reason, [
      ...(groups.get(reason) ?? []),
      `- [${path}](${page.url})${check}${note}`,
    ])
  }
  const more = site.dropped - listed.length + unfollowed
  const count = [...groups.values()].reduce((sum, g) => sum + g.length, more)
  if (!count) return { lines: [], count }
  const lines = heading ? ['', `${heading} Dropped out of Google’s index`] : []
  const sorted = [...groups].sort(
    ([a, x], [b, y]) => y.length - x.length || a.localeCompare(b),
  )
  for (const [reason, items] of sorted) {
    lines.push('', `${reason}:`)
    if (reason !== REDIRECT_REASON) lines.push('', reasonAction(reason), '')
    lines.push(...items)
  }
  if (more > 0) {
    lines.push(
      '',
      `${plural(more, 'more dropped page', 'more dropped pages')} not listed here. Ask your agent to check Google’s index on this site to see them all and what to do about each.`,
    )
  }
  return { lines, count }
}

// Under every index roundup.
const INDEX_NOTE = [
  'Google’s search results can take a few days to catch up, so a page that dropped out may still show in search for a while, and Google sometimes puts it back. Check Google shows what search has now.',
  '',
  'We only report a top page as dropped once a second check agrees.',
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
        `Google’s URL Inspection checks since the last roundup found these pages on ${one ? names[0] : 'your sites'} dropped out of Google’s index. Each one says what to do.`,
        ...changed.flatMap((site) =>
          one ? site.lines : ['', `## ${site.name}`, ...site.lines],
        ),
        '',
        ...INDEX_NOTE,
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
    'For the detail behind any of this, send your agent this prompt:',
    '',
    '```',
    `Use SEO Skill to go through last week on ${site ?? 'my sites'}: what changed, what it means and what I should fix first.`,
    '```',
    '',
    '## Let your agent handle it',
    '',
    '- Ask your agent to put this site on autopilot with SEO Skill. It works through these jobs on a schedule and opens a pull request for each change, for you to review.',
    `- To start your agent as soon as an alert lands, such as a page dropping out of Google, save a URL that starts it under Alerts: ${account}#alerts.`,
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
        ? `${plural(week.indexed, 'page', 'pages')} got indexed`
        : '',
      week.not_indexed
        ? `${plural(week.not_indexed, 'page was', 'pages were')} not indexed by the final check, each $${SUBMISSION_USD.toFixed(2)} back to your plan’s usage`
        : '',
    ]
      .filter(Boolean)
      .join(', ')
      .replace(/^./, (c) => c.toUpperCase())
      .concat('.'),
    '',
    ...week.pages.map(
      (page) =>
        `- [${pathOf(page.url)}](${page.url})${page.result === 'indexed' ? '' : ' (not indexed)'}`,
    ),
    ...(more > 0
      ? [
          '',
          `${plural(more, 'more page', 'more pages')} not listed. Ask your agent for your Google submission jobs to see them all.`,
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
    const roundup = (data.index_changes ?? []).flatMap((site) => {
      const { lines } = siteChanges(site, null)
      return one || !lines.length
        ? lines
        : ['', `### ${siteName(site.property)}`, ...lines]
    })
    const index = roundup.length
      ? [
          '',
          '',
          '## Pages that dropped out of Google’s index since the last index email',
          ...roundup,
          '',
          ...INDEX_NOTE,
        ].join('\n')
      : ''
    const first = data.first
      ? '\n\nThis first report covers the 7 days to today, so you see your results straight away. From now on it comes every Monday morning, for the week before.'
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
          `Search Console’s final data now covers the ${update.name}. ${summary}, judged against each site’s own movement in the weeks before (a heuristic).`,
          ...sorted.flatMap((impact) => [
            '',
            `## ${siteName(impact.site)}`,
            '',
            ...impactLines(impact).map((line) => `- ${line}`),
          ]),
          ...(unread?.length
            ? [
                '',
                `Search Console could not be read for ${unread.map(siteName).join(', ')}. Ask your agent for seo_report with section google-updates on ${unread.length === 1 ? 'it' : 'them'}.`,
              ]
            : []),
        ].join('\n'),
      }
    }
    const yours = names.length
      ? `Your audited ${names.length === 1 ? 'site' : 'sites'}: ${names.join(', ')}.`
      : ''
    const notice = `[Google’s notice](${update.url})`
    if (update.phase === 'started' || !update.end) {
      return {
        subject: `Google started the ${update.name}`,
        preview: `It began rolling out on ${dayOf(update.start)}.`,
        markdown: [
          `Google’s Search Status Dashboard says the ${update.name} began rolling out on ${dayOf(update.start)} (UTC). ${notice}`,
          '',
          `Rankings can move while an update rolls out, so a change in your Search Console clicks in these days may line up with it. Lining up is timing only: it does not show the update caused the change. ${yours}`,
          '',
          'You get one more email when Google says it has finished.',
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
        `Google’s Search Status Dashboard says the ${update.name} finished rolling out on ${dayOf(update.end)}, ${days} ${days === 1 ? 'day' : 'days'} after it began on ${dayOf(update.start)} (UTC). ${notice}`,
        '',
        `Search Console’s final data runs a few days behind. Once it covers the update, you get one more email with what moved on each audited site. Your agent can ask sooner with seo_report and section google-updates. A change that lines up with the update is timing only, not proof it caused it. ${yours}`,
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
        'Index My Site’s checks since the last email found these results for pages you sent to Google with SEO Skill on your plan.',
        ...data.jobs.flatMap((job) => {
          const lines = [
            '',
            `## ${job.name || `Job ${job.job_id}`}`,
            '',
            `Sent ${dayOf(job.sent_at)}, ${plural(job.urls, 'URL', 'URLs')}${job.name ? ` (job ${job.job_id})` : ''}. ${job.checking ? `${plural(job.checking, 'page is', 'pages are')} still being checked.` : 'Every page has its final result.'}`,
          ]
          const sections = [
            ['indexed', `Indexed (${job.indexed.toLocaleString('en')})`],
            [
              'not_indexed',
              `Not indexed by the final check (${job.not_indexed.toLocaleString('en')}), ${back} each back to your plan’s usage`,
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
              `${plural(more, 'more result', 'more results')} not listed here. Ask your agent for the job’s status with seo_submit to see every page.`,
            ]
          : []),
        '',
        open
          ? `${plural(open, 'job is', 'jobs are')} still being checked. Index My Site checks each page after 24 hours and again until about 14 days after it’s sent, and new results come in a later email.`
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
