import { cloudLinked } from '../../cloud.js'
import { SeoError } from '../../errors.js'
import { authStatus } from '../../gsc/auth/authorized-client.js'
import { recommendationForRule } from '../../rules.js'
import type { CrawlReport } from './report.js'

// Whether this machine has no sign-in at all: no seoskill.dev account
// link, no local Google sign-in and no service account.
export async function signedOutHere(): Promise<boolean> {
  if (cloudLinked()) return false
  const auth = await authStatus().catch(() => undefined)
  return auth?.activeMode === 'none'
}

// The Search Console property for one page check, or null for the live
// page only: on a machine with no sign-in, or for a URL outside every
// property this login can read, such as a competitor's page.
export async function pageProperty(
  resolve: () => Promise<string>,
): Promise<{ site: string | null; signedOut: boolean }> {
  if (await signedOutHere()) return { site: null, signedOut: true }
  const site = await resolve().catch((error: unknown) =>
    error instanceof SeoError && error.code === 'PROPERTY_NOT_FOUND'
      ? null
      : Promise.reject(error),
  )
  return { site, signedOut: false }
}

// A crawl reads live pages only. When this machine has no sign-in, the
// crawl ends by saying what it could not see and the free step that adds
// it, so the agent can tell the person why signing in is worth it.
export async function crawlSignInStep(
  report: CrawlReport,
): Promise<string | undefined> {
  if (report.dataSources?.searchConsole.status !== 'skipped') return undefined
  if (report.status === 'failed' || report.summary.totalPages === 0) {
    return undefined
  }
  if (!(await signedOutHere())) return undefined
  const host = new URL(report.config.url).host
  // Pages only: site-level issues, such as robots.txt's, have URLs of
  // their own.
  const crawled = new Set(report.pages.map((page) => page.url))
  const withFixes = new Set(
    report.issues
      .filter(
        (issue) =>
          crawled.has(issue.url) &&
          recommendationForRule(issue.ruleId) === 'fix',
      )
      .map((issue) => issue.url),
  ).size
  const pages = crawled.size
  const read = `This crawl read ${pages} live ${pages === 1 ? 'page' : 'pages'}`
  const found = withFixes
    ? `${read} and found fixes on ${withFixes} of them`
    : read
  return `${found}. It can't see which searches these pages show for, their clicks and impressions, or Google's own reason a page isn't indexed: those come from Search Console. A free seoskill.dev account adds them with a Google sign-in. Run \`seo login\` and ask the person to approve the link it prints, then rerun \`seo crawl ${host} --site ${host}\`${withFixes ? ' to rank these fixes by the clicks and impressions of the pages they affect' : ''}, and \`seo page --url <url>\` for one page's index status.`
}
