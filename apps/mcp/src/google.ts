import {
  type BingCall,
  bingCall,
  CLI_LINK,
  CommandError,
  commandErrorFrom,
  LinkedAccounts,
  listBingSites,
} from '@seo/core/commands'
import { DEMO_SUBJECT, demoGoogleFetch } from './demo.ts'
import { reportProblem } from './feedback.ts'
import {
  BingGrantError,
  BingTokenError,
  refreshBing,
  refreshGoogle,
} from './providers.ts'
import { type Account, markBingRejected, saveAccess } from './store.ts'

// One person's linked accounts for one request. Access tokens refresh here
// when they expire; the routing of sites to accounts is shared in core.
// Nothing about the sites is kept.

export function accountUrl(env: Env): string {
  return `${env.PUBLIC_URL}/account`
}

// What an agent should do with an account page link: open it for the person,
// wait for them, then try the call again.
export function openForPerson(url: string, task: string): string {
  return `Open ${url} in the person's browser (with \`open <url>\`, \`xdg-open <url>\` or \`start <url>\` when you have a shell, otherwise show them the link), ask them to ${task}, then run the same call again.`
}

// What an agent should do when something needs connecting: ask
// seo_account for a link to give the person (connect.ts).
export function connectHint(kind: string, task: string): string {
  return `Call seo_account with connect "${kind}": it returns a link for the person to open and ${task}. When they say it's done, run the same call again.`
}

export function signInHint(_env?: Env): string {
  return connectHint('google', 'add or reconnect the Google account')
}

export function bingSignInHint(_env?: Env): string {
  return connectHint('bing', 'sign in to Bing Webmaster Tools again')
}

// A current access token for a linked account, refreshed and saved when it
// has expired.
export async function freshAccess(
  env: Env,
  account: Account,
): Promise<{ token: string; expiresAt: number }> {
  // The demo account has no Google token; its reads go through demoGoogleFetch.
  if (account.subject === DEMO_SUBJECT) {
    throw new CommandError(
      'NOT_CONNECTED',
      'The demo account has no Google sign-in for this.',
    )
  }
  if (account.access && account.accessExp > Date.now()) {
    return { token: account.access, expiresAt: account.accessExp }
  }
  let fresh: { access: string; accessExp: number; refresh?: string }
  try {
    fresh =
      account.provider === 'google'
        ? await refreshGoogle(env, account.refresh)
        : await refreshBing(env, account.refresh)
  } catch (error) {
    console.error(`${account.provider} refresh failed`, String(error))
    if (account.provider === 'bing') {
      if (!(error instanceof BingGrantError)) {
        throw new CommandError(
          'PROVIDER_ERROR',
          'SEO Skill could not refresh Bing access. Try again later.',
          error instanceof BingTokenError
            ? `Bing refresh ${error.why}`
            : 'Bing refresh failed',
        )
      }
      await markBingRejected(env, account)
      throw new CommandError(
        'NOT_CONNECTED',
        `Bing rejected the saved sign-in for ${account.label}. ${bingSignInHint(env)}`,
      )
    }
    throw new CommandError(
      'NOT_CONNECTED',
      `The Google sign-in for ${account.label} expired or was removed. ${signInHint(env)}`,
    )
  }
  await saveAccess(env, account, fresh.access, fresh.accessExp, fresh.refresh)
  return { token: fresh.access, expiresAt: fresh.accessExp }
}

function tokenFor(env: Env, account: Account): () => Promise<string> {
  let token: Promise<string> | undefined
  return () => {
    token ??= freshAccess(env, account).then((fresh) => fresh.token)
    return token
  }
}

// "example.com and 31 more", from the account's verified sites.
export async function bingLabel(
  env: Env,
  access: string,
): Promise<string | null> {
  const sites = await listBingSites(hostedBing(env, () => access)).catch(
    () => null,
  )
  const verified = (sites ?? [])
    .filter((site) => site.verified)
    .map((site) => site.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))
  const first = verified[0]
  if (!first) return null
  const more = verified.length - 1
  return more ? `${first} and ${more} more` : first
}

// Bing calls from this server, with Bing's own failures (ThrottleIP,
// throttling, a 5xx or no answer) reported like other provider errors, so
// the daily and weekly reports show whether Bing has started blocking
// Cloudflare's network again. The report overview catches Bing errors, so
// a failed tool run alone would miss most of them. Sign-in and access
// errors are the person's setup and are not reported. A 5xx or no answer
// after the retry, or from the token refresh, is usually a passing blip, as
// is Bing's per-user or per-host throttle, which lifts within minutes. These
// are sent only on the BING_BLIPS-th of a day; fewer are counted for the
// weekly message. ThrottleIP is not a blip. userId names the account in the
// report.
const BING_BLIPS = 3
export const isBingBlip = (reason: string | undefined): boolean =>
  Boolean(
    reason &&
      /^Bing (?:refresh )?(?:HTTP 5\d\d|no response|throttled)$/.test(reason),
  )

export function hostedBing(
  env: Env,
  token: () => Promise<string> | string,
  userId?: string,
): BingCall {
  const call = bingCall({ accessToken: token }, { signIn: bingSignInHint(env) })
  return async (method, params) => {
    try {
      return await call(method, params)
    } catch (thrown) {
      const error = commandErrorFrom(thrown)
      if (
        error instanceof CommandError &&
        (error.code === 'RATE_LIMITED' || error.code === 'PROVIDER_ERROR')
      ) {
        await reportProblem(env, {
          kind: 'Bing Webmaster',
          error: new CommandError(
            'PROVIDER_ERROR',
            error.message,
            error.reason,
          ),
          after: isBingBlip(error.reason) ? BING_BLIPS : 1,
          userId,
        })
      }
      // The core message says to use the CLI; an agent here also needs
      // the commands that link it to this account.
      if (error instanceof CommandError && error.reason === 'Bing ThrottleIP') {
        throw new CommandError(
          'RATE_LIMITED',
          `Bing Webmaster is blocking requests from this server's network (ThrottleIP), so Bing data comes from the CLI on a machine. ${CLI_LINK} Then run \`npx -y seo report --site <site> --section bing --json\`.`,
          error.reason,
        )
      }
      throw thrown
    }
  }
}

// The person's linked accounts for one request, with tokens from D1.
export function directory(env: Env, accounts: Account[]): LinkedAccounts {
  return new LinkedAccounts(
    {
      google: accounts
        .filter((account) => account.provider === 'google')
        .map((account) =>
          account.subject === DEMO_SUBJECT
            ? { email: account.label, fetch: demoGoogleFetch }
            : { email: account.label, token: tokenFor(env, account) },
        ),
      bing: accounts
        .filter((account) => account.provider === 'bing')
        .map((account) =>
          hostedBing(env, tokenFor(env, account), account.userId),
        ),
    },
    {
      signIn: signInHint(env),
      addGoogle: connectHint(
        'google',
        'add the Google account that can read it',
      ),
    },
  )
}
