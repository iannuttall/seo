import { Parser } from 'htmlparser2'
import { SEO_CRAWLER_USER_AGENT } from '../fetch/crawler-identity.js'
import { type StoredIssue, SUGGESTION_KIND } from './issues.js'
import { boundedText } from './page-facts.js'
import { scriptShell } from './page-text.js'
import { originOf } from './shared.js'
import type { Caller } from './types.js'

// Links won from outreach: a page the person pitched is kept in the issues
// list as a suggestion (its URL) marked started. Once a week the issues
// check and the weekly audit fetch each pitched page and say whether its
// HTML links to the site, and the day a link was first seen. A page that
// could not be read is never called "no link". Worker-safe.

// Pitched pages fetched in one run, and how often each is fetched again.
export const LINK_CHECKS_PER_RUN = 20
export const LINK_CHECK_DAYS = 6
const TIMEOUT_MS = 8000
const MAX_BYTES = 2_000_000
const DAY_MS = 86_400_000

// A pitch: a URL suggestion marked started.
export const isPitch = (issue: StoredIssue) =>
  issue.kind === SUGGESTION_KIND &&
  issue.mark === 'started' &&
  /^https?:\/\/\S+$/.test(issue.subject) &&
  !issue.subject.endsWith('…')

const bare = (host: string) => host.toLowerCase().replace(/^www\./, '')

// The first link in the HTML to the site's host or a subdomain of it,
// followed links first. rel nofollow, sponsored or ugc makes it not followed.
export function linkTo(
  html: string,
  pageUrl: string,
  siteHost: string,
): { url: string; followed: boolean } | null {
  const host = bare(siteHost)
  const found: { url: string; followed: boolean }[] = []
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name !== 'a' || !attrs.href) return
      let url: URL
      try {
        url = new URL(attrs.href, pageUrl)
      } catch {
        return
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return
      const to = bare(url.hostname)
      if (to !== host && !to.endsWith(`.${host}`)) return
      const rel = (attrs.rel ?? '').toLowerCase().split(/\s+/)
      found.push({
        url: url.href,
        followed: !rel.some((r) =>
          ['nofollow', 'sponsored', 'ugc'].includes(r),
        ),
      })
    },
  })
  parser.write(html)
  parser.end()
  return found.find((link) => link.followed) ?? found[0] ?? null
}

type Read = { html: string; capped: boolean } | { error: string }

async function read(url: string, fetcher: typeof fetch): Promise<Read> {
  try {
    const response = await fetcher(url, {
      headers: {
        'user-agent': SEO_CRAWLER_USER_AGENT,
        accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const type = response.headers.get('content-type') ?? ''
    if (response.status !== 200 || (type && !/html/i.test(type))) {
      await response.body?.cancel()
      return {
        error:
          response.status !== 200
            ? `the page answered ${response.status}`
            : 'not an HTML page',
      }
    }
    const html = await boundedText(response, MAX_BYTES)
    return {
      html,
      capped: new TextEncoder().encode(html).byteLength >= MAX_BYTES,
    }
  } catch {
    return { error: 'the page could not be fetched' }
  }
}

// Fetches the pitched pages that are due, oldest check first, at most limit,
// and records on each what it found. Returns the list, the fetches made and
// a status line, or null when nothing was due.
export async function checkPitches(
  issues: StoredIssue[],
  site: string,
  now: Date,
  limit = LINK_CHECKS_PER_RUN,
  fetcher: typeof fetch = fetch,
): Promise<{ issues: StoredIssue[]; calls: number; status: string | null }> {
  let siteHost: string
  try {
    siteHost = new URL(originOf(site)).hostname
  } catch {
    return { issues, calls: 0, status: null }
  }
  const at = now.toISOString()
  const pitches = issues.filter(isPitch)
  const due = pitches
    .filter(
      (issue) =>
        !issue.checked_at ||
        now.getTime() - Date.parse(issue.checked_at) >=
          LINK_CHECK_DAYS * DAY_MS,
    )
    .sort(
      (a, b) =>
        (a.checked_at ?? '').localeCompare(b.checked_at ?? '') ||
        a.id.localeCompare(b.id),
    )
  const batch = due.slice(0, Math.max(0, limit))
  if (!batch.length) return { issues, calls: 0, status: null }
  const updates = new Map<string, Partial<StoredIssue>>()
  await Promise.all(
    batch.map(async (issue) => {
      const page = await read(issue.subject, fetcher)
      if ('error' in page) {
        updates.set(issue.id, {
          seen: 'not-checked',
          evidence: `Not read: ${page.error}`,
        })
        return
      }
      const link = linkTo(page.html, issue.subject, siteHost)
      if (link) {
        updates.set(issue.id, {
          seen: 'found',
          checked_at: at,
          last_found: at,
          linked_at: issue.linked_at ?? at,
          evidence: `Links to ${link.url}${link.followed ? '' : ' (nofollow, sponsored or ugc)'}`,
        })
        return
      }
      const unknown = page.capped
        ? 'page too long to read in full'
        : scriptShell(page.html)
          ? 'page draws its content with JavaScript'
          : null
      updates.set(
        issue.id,
        unknown
          ? { seen: 'not-checked', evidence: `Not read: ${unknown}` }
          : {
              seen: 'not-found',
              checked_at: at,
              evidence: issue.linked_at
                ? `No link to the site now; it linked from ${issue.linked_at.slice(0, 10)}`
                : 'No link to the site in the page yet',
            },
      )
    }),
  )
  const next = issues.map((issue) => {
    const update = updates.get(issue.id)
    return update ? { ...issue, ...update } : issue
  })
  const checked = next.filter((issue) => updates.has(issue.id))
  const linked = checked.filter((issue) => issue.seen === 'found').length
  const unread = checked.filter((issue) => issue.seen === 'not-checked').length
  const later = due.length - batch.length
  return {
    issues: next,
    calls: batch.length,
    status: `pitched pages: ${batch.length} of ${pitches.length} read for a link to the site, ${linked} with a link${unread ? `, ${unread} could not be read and ${unread === 1 ? 'is' : 'are'} tried next time` : ''}${later > 0 ? `, ${later} more due next time` : ''}`,
  }
}

// Pitched pages and the links won from them, from the latest page reads.
export function linksWonText(
  issues: StoredIssue[],
  call: Caller,
  site: string,
): string | null {
  const pitches = issues.filter(isPitch)
  if (!pitches.length) return null
  const won = pitches.filter((i) => i.seen === 'found')
  const lost = pitches.filter((i) => i.seen !== 'found' && i.linked_at)
  return [
    `Pitched pages: ${pitches.length}, ${won.length} linking to the site at the last read${won.length ? ` (${won.map((i) => i.id).join(', ')})` : ''}.`,
    lost.length
      ? `Linked before but not at the last read: ${lost.map((i) => i.id).join(', ')}. A page that could not be read says so in its evidence.`
      : null,
    `Each pitched page is read about once a week for a link to the site. Tell the person about each link won, and whether it is followed or marked nofollow, sponsored or ugc. When the person gives up on a pitch, ${call('report', { site, mark: 'dismissed', suggestion: '<page URL>', note: '<reason>' })} stops the reads.`,
  ]
    .filter(Boolean)
    .join(' ')
}

// Links first seen from startMs to before endMs on pitched pages that still
// link, first max, and how many pages were pitched, for the weekly summary.
export function weekLinks(
  issues: StoredIssue[],
  startMs: number,
  endMs: number,
  max: number,
) {
  const pitches = issues.filter(isPitch)
  const won = pitches
    .filter((issue) => issue.linked_at && issue.seen === 'found')
    .filter((issue) => {
      const at = Date.parse(issue.linked_at as string)
      return at >= startMs && at < endMs
    })
    .map((issue) => ({
      subject: issue.subject,
      on: (issue.linked_at as string).slice(0, 10),
      note: issue.evidence || null,
    }))
    .sort(
      (a, b) => a.on.localeCompare(b.on) || a.subject.localeCompare(b.subject),
    )
  return {
    pitched: pitches.length,
    won: { total: won.length, items: won.slice(0, max) },
  }
}
