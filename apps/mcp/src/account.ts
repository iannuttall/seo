import {
  bareDomain,
  bingCall,
  CLICKY_KEY_PREFIX,
  ClickyError,
  clickyDomain,
  clickyKeyValue,
  clickyLogin,
  clickySites,
  isClickySiteId,
  isClickySitekey,
  isSimpleAnalyticsKey,
  listBingSites,
  SIMPLE_ANALYTICS_KEY,
  SIMPLE_ANALYTICS_SITE_PREFIX,
  simpleAnalyticsHost,
  simpleAnalyticsSites,
  siteName,
} from '@seo/core/commands'
import { ALERTS, isAlertType } from './alerts/registry.ts'
import {
  alertSettings,
  rotateSecret,
  saveAlertSettings,
  turnOff,
  webhookUrlProblem,
} from './alerts/settings.ts'
import { forgetChoices, propertyChoices } from './audit/choices.ts'
import {
  addProperties,
  recordAdded,
  writeSignInUrl,
} from './audit/properties.ts'
import {
  addAuditSite,
  auditSites,
  removeAllAuditSites,
  removeAuditSite,
  setCompetitors,
  siteId,
  siteLimit,
} from './audit/schedule.ts'
import { BETA, betaFlags } from './beta.ts'
import {
  billingOf,
  billingOn,
  cancelBilling,
  PRICE_PER_SITE_USD,
  plansOn,
  portalUrl,
  setPaidSites,
  startAuditSite,
} from './billing.ts'
import { loginUrl, newToken } from './cli.ts'
import { importClicky, removeClickyAccount } from './clicky.ts'
import { noteSignIn, turnstilePassed, turnstileSiteKey } from './credit.ts'
import { directory } from './google.ts'
import {
  indexMySiteCallback,
  indexMySiteConnectedAt,
  indexMySiteReady,
  indexMySiteSignInUrl,
  removeIndexMySite,
} from './indexmysite.ts'
import { signInPerson } from './oauth.ts'
import { view } from './page.ts'
import { planAction, planState } from './plan-page.ts'
import {
  bingSignedIn,
  bingSignInUrl,
  googleSignInUrl,
  revokeGoogle,
} from './providers.ts'
import { type Sealed, seal, unseal } from './seal.ts'
import { firstTouch, userAgentOf } from './signup.ts'
import {
  accountsOf,
  approveLogin,
  claimStarAsk,
  cliLinksOf,
  deleteUser,
  keysOf,
  linkAccount,
  pendingLogin,
  removeAccount,
  removeCliLink,
  setKey,
  userExists,
} from './store.ts'
import { forgetInternalLinks } from './tool-internal-links.ts'
import { toolRoute } from './tool-pages.ts'

// The account page: the person's linked Google accounts, Bing, research
// keys, Clicky sites and machines linked with `seo login`, with add, remove
// and delete everything. Google sign-in only; a cookie holds the sealed person id for
// 30 days.

const SESSION_TTL = 30 * 24 * 60 * 60_000
const FORM_TTL = 60 * 60_000
// A bare hostname, as a site's Simple Analytics key is saved under.
const SITE_HOST =
  /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const STATE_TTL = 10 * 60_000
const COOKIE = 'seo_session'
// A bound on one form post, not a plan limit: the data budget decides how
// many competitors each weekly check covers.
const MAX_COMPETITORS = 100

export const KEY_FIELDS: { header: string; label: string; secret: boolean }[] =
  [
    {
      header: 'x-dataforseo-login',
      label: 'DataForSEO API login',
      secret: false,
    },
    {
      header: 'x-dataforseo-password',
      label: 'DataForSEO API password',
      secret: true,
    },
    { header: 'x-ahrefs-key', label: 'Ahrefs API key', secret: true },
    { header: 'x-typesafe-key', label: 'TypeSafe API key', secret: true },
  ]

const base = (env: Env) => new URL(env.PUBLIC_URL).pathname.replace(/\/$/, '')
const accountPath = (env: Env) => `${base(env)}/account`

function cookie(env: Env, value: string, maxAge: number): string {
  return `${COOKIE}=${value}; Path=${accountPath(env)}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
}

function redirect(location: string, setCookie?: string): Response {
  const headers = new Headers({ location, 'cache-control': 'no-store' })
  if (setCookie) headers.set('set-cookie', setCookie)
  return new Response(null, { status: 303, headers })
}

export async function sessionUser(
  request: Request,
  env: Env,
): Promise<string | null> {
  const value = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
  const session = await unseal(env.SEAL_KEY, value, 'session')
  if (!session || !(await userExists(env, session.userId))) return null
  return session.userId
}

function signInPage(env: Env, message = '', link?: string): Promise<Response> {
  return view(env, {
    view: 'signin',
    message: message || undefined,
    ...(link ? { link } : {}),
    turnstile: turnstileSiteKey(env),
  })
}

// A site tool page to come back to after signing in there.
const toolPage = (value: string | null) =>
  value && /^\/tools\/[a-z0-9-]{1,80}$/.test(value) ? value : undefined

// A `seo login` code from the link the CLI printed, if it looks like one.
const linkCode = (value: string | null) =>
  value && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(value) ? value : undefined

async function accountPage(
  env: Env,
  userId: string,
  message = '',
  extra: {
    link?: string
    token?: string
    tab?: string
    ok?: boolean
    // A site page: /account/sites/<id>.
    site?: string
  } = {},
): Promise<Response> {
  const [accounts, keys, machines, login, beta, paid, limit, indexmysite] =
    await Promise.all([
      accountsOf(env, userId),
      keysOf(env, userId),
      cliLinksOf(env, userId),
      extra.link ? pendingLogin(env, extra.link) : null,
      betaFlags(env, userId),
      billingOf(env, userId),
      siteLimit(env, userId),
      indexMySiteConnectedAt(env, userId),
    ])
  const audits = beta.has('weekly-audit')
    ? await Promise.all(
        (await auditSites(env, userId)).map(async (site) => ({
          ...site,
          id: await siteId(userId, site.property),
        })),
      )
    : []
  const site = extra.site
    ? audits.find((item) => item.id === extra.site)?.id
    : undefined
  const missing = extra.site && !site ? 'That site is not in your audit.' : ''
  const alerts = await alertSettings(env, userId)
  const plans = await planState(env, userId, paid, accounts, keys)
  const shownBeta = [...beta]
    .filter((id) => !(id === 'weekly-audit' && paid?.active))
    .sort()
  // The GitHub star card, once per account, on a plain visit: not beside a
  // message, a CLI link or a new token that needs the person's attention.
  const plain = !(message || extra.link || extra.token || extra.site)
  const star = plain && (await claimStarAsk(env, userId))
  const held = alerts.types.length
    ? await env.DB.prepare(
        "SELECT count(*) AS n FROM alerts WHERE user_id = ? AND email = 'held'",
      )
        .bind(userId)
        .first<{ n: number }>()
    : null
  return view(env, {
    view: 'account',
    message:
      (extra.link && !login
        ? 'This link expired or was already used. Run `seo login` again.'
        : missing || message) || undefined,
    // Every account page message is an error unless the caller says ok.
    error:
      Boolean(missing || message || (extra.link && !login)) &&
      !(extra.ok && !missing),
    account: {
      form: await seal(env.SEAL_KEY, {
        k: 'form',
        userId,
        exp: Date.now() + FORM_TTL,
      }),
      google: accounts
        .filter((account) => account.provider === 'google')
        .map((account) => ({ email: account.label, subject: account.subject })),
      bing: accounts
        .filter((account) => account.provider === 'bing')
        .map((account) => ({ label: account.label, subject: account.subject })),
      bingReady: Boolean(env.BING_CLIENT_ID),
      indexmysite: { connectedAt: indexmysite, ready: indexMySiteReady(env) },
      keys: KEY_FIELDS.map((field) => field.header).filter(
        (name) => keys[name],
      ),
      clicky: clickySites(new Headers(keys)).map(
        ({ siteId, domain, account }) => ({ siteId, domain, account }),
      ),
      clickyAccount: clickyLogin(new Headers(keys))?.username ?? null,
      simpleAnalytics: Boolean(keys[SIMPLE_ANALYTICS_KEY]),
      simpleAnalyticsSites: simpleAnalyticsSites(new Headers(keys)),
      machines: machines.map((machine) => ({
        id: machine.id,
        label: machine.label,
        usedAt: machine.usedAt,
      })),
      ...(login
        ? { login: { code: login.code ?? '', label: login.label } }
        : {}),
      // Only granted beta features; none for everyone else. A paid plan's
      // weekly audit is not a beta, so it is left out of the list.
      ...(shownBeta.length
        ? {
            beta: shownBeta.map((id) => ({
              id,
              title: BETA[id].title,
              text: BETA[id].text,
            })),
          }
        : {}),
      // Alert settings, for every account that gets alerts (paid or beta).
      ...(alerts.types.length
        ? {
            alerts: {
              email:
                accounts.find((item) => item.provider === 'google')?.label ??
                null,
              types: alerts.types.map(({ sitesOff, ...item }) => ({
                ...item,
                title: ALERTS[item.id].title,
                text: ALERTS[item.id].text,
                // A per-site type's email switch for each audited site.
                ...(ALERTS[item.id].perSite
                  ? {
                      sites: audits.map((site) => ({
                        property: site.property,
                        name: siteName(site.property),
                        email: !sitesOff.includes(site.property),
                      })),
                    }
                  : {}),
              })),
              webhookUrl: alerts.webhookUrl,
              webhookSecret: alerts.webhookSecret,
              webhookLast: alerts.webhookLast,
              held: held?.n ?? 0,
            },
          }
        : {}),
      // The Sites tab: with the weekly audit, or where it can be bought.
      ...(beta.has('weekly-audit') || billingOn(env) || plans
        ? {
            audit: {
              max: limit,
              // The weekly competitor check runs on paid sites only.
              competitorCheck:
                Boolean(paid?.active) || beta.has('unlimited-sites'),
              sites: audits.map((site) => ({
                id: site.id,
                property: site.property,
                lastFinishedAt: site.lastFinishedAt,
                lastStatus: site.lastStatus,
                pages: site.pagesFetched,
                open: site.openFindings,
                new: site.newFindings,
                error: site.lastError,
                coverage: site.coverage,
                nextRunAt: site.nextRunAt,
                monitor: site.monitor,
                competitors: site.competitors,
                competitorsChosen: site.competitorsChosen,
              })),
            },
          }
        : {}),
      // The per-site weekly audit, once billing is set up on this server.
      // With the usage plans on, only for an account still paying for it.
      ...(billingOn(env) && (!plans || (paid?.active && paid.plan === null))
        ? {
            billing: {
              price: PRICE_PER_SITE_USD,
              sites: paid?.active ? paid.sites : 0,
              status: paid?.status ?? null,
              // Stripe's portal needs a customer, which a payment makes.
              manage: Boolean(paid?.customer),
            },
          }
        : {}),
      // The usage plans' tab, once they are on.
      ...(plans ? { plans } : {}),
      ...(star ? { star: true } : {}),
      ...(extra.token ? { token: extra.token } : {}),
      ...(extra.tab ? { tab: extra.tab } : {}),
      ...(site ? { site } : {}),
    },
  })
}

// GET /account and every POST /account/* action.
export async function account(
  request: Request,
  env: Env,
  path: string,
): Promise<Response> {
  const home = `${env.PUBLIC_URL}/account`
  if (request.method === 'GET' && path === '/account') {
    const userId = await sessionUser(request, env)
    const link = linkCode(new URL(request.url).searchParams.get('link'))
    return userId
      ? accountPage(env, userId, '', { link })
      : signInPage(env, '', link)
  }
  // The end of Connect Index My Site (indexmysite.ts).
  if (request.method === 'GET' && path === '/account/indexmysite/done') {
    const signedIn = await sessionUser(request, env)
    const result = await indexMySiteCallback(request, env, signedIn)
    if (!result.userId) {
      return signedIn
        ? accountPage(env, signedIn, result.message ?? '', { tab: 'accounts' })
        : signInPage(env, result.message ?? '')
    }
    return result.message
      ? accountPage(env, result.userId, result.message, { tab: 'accounts' })
      : redirect(`${home}#indexmysite`)
  }
  // The link in an alert email, opened (GET) or one-click (POST, RFC 8058).
  if (path === '/account/alerts/off') {
    return alertsOff(request, env)
  }
  // The Sites tab's property picker: what the linked Google accounts can
  // read, fetched once when the picker opens.
  if (request.method === 'GET' && path === '/account/audit/choices') {
    const userId = await sessionUser(request, env)
    if (
      !userId ||
      !(billingOn(env) || (await betaFlags(env, userId)).has('weekly-audit'))
    ) {
      return Response.json({ error: 'not_signed_in' }, { status: 403 })
    }
    const [found, audited] = await Promise.all([
      propertyChoices(env, userId, await accountsOf(env, userId)),
      auditSites(env, userId),
    ])
    const added = new Set(audited.map((site) => site.property))
    return Response.json(
      {
        choices: found.choices.map((item) => ({
          ...item,
          audited: added.has(item.property),
        })),
        failed: found.failed,
      },
      { headers: { 'cache-control': 'no-store' } },
    )
  }
  // One audited site's page, by its opaque id.
  const sitePage = /^\/account\/sites\/([\w-]{16})$/.exec(path)
  if (request.method === 'GET' && sitePage) {
    const userId = await sessionUser(request, env)
    return userId
      ? accountPage(env, userId, '', { tab: 'sites', site: sitePage[1] })
      : signInPage(env)
  }
  // JSON for the site's tool pages, read with the account page's cookie.
  if (path.startsWith('/account/tools/')) {
    return toolRoute(request, env, path, await sessionUser(request, env))
  }
  if (request.method !== 'POST') {
    return new Response('Not found', { status: 404 })
  }
  const data = await request.formData().catch(() => null)
  if (path === '/account/signin') {
    const link = linkCode(String(data?.get('link') ?? ''))
    const next = toolPage(String(data?.get('next') ?? ''))
    // The site tool pages' sign-in buttons carry no Turnstile widget.
    const human = next ? undefined : await turnstilePassed(env, request, data)
    return redirect(
      googleSignInUrl(
        env,
        await seal(env.SEAL_KEY, {
          k: 'web',
          userId: null,
          ...(link ? { link } : {}),
          ...(next ? { next } : {}),
          ...(human === undefined ? {} : { human }),
          exp: Date.now() + STATE_TTL,
        }),
      ),
    )
  }
  const userId = await sessionUser(request, env)
  const form = await unseal(
    env.SEAL_KEY,
    String(data?.get('form') ?? ''),
    'form',
  )
  if (!userId || form?.userId !== userId) {
    return signInPage(env, 'Your session ended. Sign in again.')
  }
  const field = (name: string) => String(data?.get(name) ?? '').trim()
  switch (path) {
    case '/account/google':
      return redirect(
        googleSignInUrl(
          env,
          await seal(env.SEAL_KEY, {
            k: 'web',
            userId,
            exp: Date.now() + STATE_TTL,
          }),
        ),
      )
    case '/account/bing':
      if (!env.BING_CLIENT_ID) {
        return accountPage(env, userId, 'Bing sign-in is not set up yet.')
      }
      return redirect(
        bingSignInUrl(
          env,
          await seal(env.SEAL_KEY, {
            k: 'bing',
            userId,
            // Reconnect sends the account it replaces.
            ...(field('subject') ? { subject: field('subject') } : {}),
            exp: Date.now() + STATE_TTL,
          }),
        ),
      )
    case '/account/remove': {
      const provider = field('provider')
      if (provider !== 'google' && provider !== 'bing') break
      const accounts = await accountsOf(env, userId)
      const target = accounts.find(
        (item) =>
          item.provider === provider && item.subject === field('subject'),
      )
      if (!target) break
      if (
        provider === 'google' &&
        accounts.filter((item) => item.provider === 'google').length < 2
      ) {
        return accountPage(
          env,
          userId,
          'You need one Google account. To remove it, delete everything.',
        )
      }
      if (provider === 'google') {
        await forgetInternalLinks(env, userId).catch((error) =>
          console.error('internal links: forgetting results failed', error),
        )
      }
      await removeAccount(env, userId, provider, target.subject)
      forgetChoices(userId)
      if (provider === 'google') await revokeGoogle(target.refresh)
      return redirect(`${home}#${provider}`)
    }
    case '/account/indexmysite':
      if (!indexMySiteReady(env)) {
        return accountPage(env, userId, 'Index My Site is not set up yet.')
      }
      return redirect(await indexMySiteSignInUrl(env, userId))
    case '/account/indexmysite/remove':
      await removeIndexMySite(env, userId)
      return redirect(`${home}#indexmysite`)
    case '/account/link': {
      const code = linkCode(field('code'))
      if (code && (await approveLogin(env, code, userId))) {
        return accountPage(
          env,
          userId,
          'Linked. Go back to your terminal or agent: `seo login` finishes there.',
          { ok: true },
        )
      }
      return accountPage(
        env,
        userId,
        'This link expired or was already used. Run `seo login` again.',
      )
    }
    case '/account/cli/new':
      return accountPage(env, userId, '', {
        token: await newToken(env, userId),
      })
    case '/account/cli/remove':
      await removeCliLink(env, field('id'), userId)
      return redirect(`${home}#machines`)
    case '/account/keys':
      for (const key of KEY_FIELDS) {
        const value = field(key.header)
        if (value) await setKey(env, userId, key.header, value.slice(0, 500))
      }
      return redirect(`${home}#keys`)
    case '/account/keys/remove':
      for (const key of KEY_FIELDS) await setKey(env, userId, key.header, null)
      return redirect(`${home}#keys`)
    case '/account/clicky': {
      const siteId = field('clicky-site')
      const sitekey = field('clicky-sitekey')
      if (!isClickySiteId(siteId) || !isClickySitekey(sitekey)) {
        return accountPage(
          env,
          userId,
          'Clicky needs the numeric site ID and the sitekey from Clicky (Preferences, Info).',
          { tab: 'keys' },
        )
      }
      // Checks the key, and finds the site's domain so agents can name it.
      const domain = await clickyDomain({ siteId, sitekey }).catch(
        (failure: unknown) => failure as Error,
      )
      if (domain instanceof Error) {
        return accountPage(
          env,
          userId,
          domain instanceof ClickyError && domain.code === 'auth'
            ? 'Clicky did not accept that site ID and sitekey. Check them in Clicky (Preferences, Info).'
            : 'Could not check the key with Clicky. Try again in a minute.',
          { tab: 'keys' },
        )
      }
      await setKey(
        env,
        userId,
        `${CLICKY_KEY_PREFIX}${siteId}`,
        clickyKeyValue(sitekey, domain),
      )
      return redirect(`${home}#clicky`)
    }
    case '/account/clicky/account': {
      const username = field('clicky-username').slice(0, 200)
      const password = String(data?.get('clicky-password') ?? '').slice(0, 200)
      if (!username || !password) {
        return accountPage(
          env,
          userId,
          'Clicky needs your Clicky username or email and your Clicky password.',
          { tab: 'keys' },
        )
      }
      const change = await importClicky(env, userId, {
        username,
        password,
      }).catch((failure: unknown) => failure as Error)
      if (change instanceof Error) {
        return accountPage(
          env,
          userId,
          change instanceof ClickyError && change.code === 'auth'
            ? 'Clicky did not accept that username and password. This does not work if your Clicky account uses two-factor sign-in or Sign in with Google. Add each site below instead.'
            : 'Could not reach Clicky. Try again in a minute.',
          { tab: 'keys' },
        )
      }
      const count = Object.keys(change.set).length - 1
      return accountPage(
        env,
        userId,
        `Clicky account saved: ${count} site${count === 1 ? '' : 's'}. New Clicky sites appear when an agent asks for them.`,
        { tab: 'keys', ok: true },
      )
    }
    case '/account/simple-analytics': {
      // Not checked with Simple Analytics here: public websites answer any
      // key, and repeated failures lock a key out, so the first report
      // checks it.
      const key = field('simple-analytics-key').trim()
      if (!isSimpleAnalyticsKey(key)) {
        return accountPage(
          env,
          userId,
          'Simple Analytics needs an API key that starts with sa_api_key_ (Account settings, API keys).',
          { tab: 'keys' },
        )
      }
      await setKey(env, userId, SIMPLE_ANALYTICS_KEY, key)
      return redirect(`${home}#simple-analytics`)
    }
    case '/account/simple-analytics/remove':
      await setKey(env, userId, SIMPLE_ANALYTICS_KEY, null)
      return redirect(`${home}#simple-analytics`)
    case '/account/simple-analytics/site': {
      // A key for one site, for a client whose Simple Analytics login is
      // not the person's own. That site uses it instead of the account key.
      const host = simpleAnalyticsHost(field('simple-analytics-site'))
      const key = field('simple-analytics-site-key')
      if (!SITE_HOST.test(host)) {
        return accountPage(
          env,
          userId,
          'Enter the site as its domain, such as example.com.',
          { tab: 'keys' },
        )
      }
      if (!isSimpleAnalyticsKey(key)) {
        return accountPage(
          env,
          userId,
          'Simple Analytics needs an API key that starts with sa_api_key_ (Account settings, API keys).',
          { tab: 'keys' },
        )
      }
      await setKey(env, userId, `${SIMPLE_ANALYTICS_SITE_PREFIX}${host}`, key)
      return redirect(`${home}#simple-analytics`)
    }
    case '/account/simple-analytics/site/remove': {
      const host = simpleAnalyticsHost(field('host'))
      if (SITE_HOST.test(host)) {
        await setKey(
          env,
          userId,
          `${SIMPLE_ANALYTICS_SITE_PREFIX}${host}`,
          null,
        )
      }
      return redirect(`${home}#simple-analytics`)
    }
    case '/account/clicky/account/remove':
      await removeClickyAccount(env, userId)
      return redirect(`${home}#clicky`)
    case '/account/clicky/remove': {
      const siteId = field('id')
      if (isClickySiteId(siteId)) {
        await setKey(env, userId, `${CLICKY_KEY_PREFIX}${siteId}`, null)
      }
      return redirect(`${home}#clicky`)
    }
    case '/account/audit': {
      const audits = (await betaFlags(env, userId)).has('weekly-audit')
      if (!audits && !billingOn(env) && !plansOn(env)) break
      // Only a property from the picker's list: one the person's Google
      // accounts can read, from the same short-lived cache.
      const wanted = field('property')
      const property = (
        await propertyChoices(env, userId, await accountsOf(env, userId))
      ).choices.find((item) => item.property === wanted)?.property
      if (!property) {
        return accountPage(
          env,
          userId,
          'None of your linked Google accounts can read that property in Search Console. Pick one from the list.',
          { tab: 'sites' },
        )
      }
      const started = await startAuditSite(env, userId, property)
      if (started.status === 'checkout') return redirect(started.url)
      if (started.status === 'plan') {
        return accountPage(
          env,
          userId,
          `Pick a plan to audit ${property}. Every plan covers all your sites.`,
          { tab: 'plan' },
        )
      }
      return accountPage(
        env,
        userId,
        started.status === 'payment_failed'
          ? `Stripe could not take the payment for another site. Check your card in Manage billing, then add ${property} again.`
          : started.status === 'full'
            ? `Your weekly audit covers ${started.limit} sites. Remove one first.`
            : started.status === 'pending'
              ? 'Your payment went through and the plan is starting. Reload this page in a minute.'
              : started.status === 'exists'
                ? `${property} is already audited.`
                : `Added ${property}. The first crawl has started.`,
        {
          tab: 'sites',
          ok: started.status !== 'full' && started.status !== 'payment_failed',
        },
      )
    }
    // Create the suggested folders as Search Console properties: ask for the
    // write scope now, for the Google account that reads the site.
    case '/account/audit/properties': {
      if (!(await betaFlags(env, userId)).has('weekly-audit')) break
      const property = field('property')
      const site = (await auditSites(env, userId)).find(
        (item) => item.property === property,
      )
      const owner = site?.coverage?.suggestions.some((item) => !item.added)
        ? await directory(env, await accountsOf(env, userId))
            .owner(property)
            .catch(() => null)
        : null
      if (!owner) return redirect(`${home}#sites`)
      return redirect(
        writeSignInUrl(
          env,
          await seal(env.SEAL_KEY, {
            k: 'gsc-write',
            userId,
            property,
            exp: Date.now() + STATE_TTL,
          }),
          owner.email,
        ),
      )
    }
    case '/account/alerts': {
      const settings = await alertSettings(env, userId)
      if (!settings.types.length) break
      const url = field('webhook_url') || null
      const problem = url ? webhookUrlProblem(url) : null
      if (problem) {
        return accountPage(env, userId, problem, { tab: 'beta' })
      }
      // A per-site type's email: the form lists the sites it showed and
      // the ones left ticked, so a site added since the page loaded keeps
      // its email on.
      const audited = new Set(
        (await auditSites(env, userId)).map((site) => site.property),
      )
      const values = (name: string) =>
        (data?.getAll(name) ?? []).map(String).filter((p) => audited.has(p))
      await saveAlertSettings(env, userId, {
        types: settings.types.map((item) => {
          const shown = values(`email-sites:${item.id}`)
          const on = values(`email-site:${item.id}`)
          return {
            id: item.id,
            email: data?.get(`email:${item.id}`) === 'on',
            webhook: data?.get(`webhook:${item.id}`) === 'on',
            sitesOff: [
              ...item.sitesOff.filter(
                (p) => audited.has(p) && !shown.includes(p),
              ),
              ...shown.filter((p) => !on.includes(p)),
            ].sort(),
          }
        }),
        webhookUrl: url,
      })
      return accountPage(env, userId, 'Saved your alert settings.', {
        tab: 'beta',
        ok: true,
      })
    }
    case '/account/alerts/secret':
      await rotateSecret(env, userId)
      return accountPage(
        env,
        userId,
        'Made a new signing secret. Update it where you check webhook signatures.',
        { tab: 'beta', ok: true },
      )
    case '/account/audit/competitors': {
      const property = field('property')
      const own = bareDomain(property)
      const domains = [
        ...new Set(
          field('competitors')
            .split(/[\s,]+/)
            .map(bareDomain)
            .filter(
              (name) =>
                /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(name) && name !== own,
            ),
        ),
      ].slice(0, MAX_COMPETITORS)
      await setCompetitors(env, userId, property, domains)
      return redirect(`${home}/sites/${await siteId(userId, property)}`)
    }
    case '/account/audit/remove': {
      await removeAuditSite(env, userId, field('property'))
      // The plan follows the sites: one fewer from the next bill, never
      // below one site (cancel is in Manage billing).
      const paid = billingOn(env) ? await billingOf(env, userId) : null
      if (paid?.active && paid.plan === null) {
        const [limit, left] = await Promise.all([
          siteLimit(env, userId),
          auditSites(env, userId),
        ])
        const needed = left.length - (limit - paid.sites)
        if (needed < paid.sites) {
          await setPaidSites(env, userId, needed).catch((error) =>
            console.error('billing: lowering the plan failed', error),
          )
        }
      }
      return redirect(`${home}#sites`)
    }
    case '/account/delete': {
      // Stop charging first: a failure here keeps the account, so the
      // person can try again rather than pay for an account that is gone.
      if (billingOn(env) || plansOn(env)) await cancelBilling(env, userId)
      await removeAllAuditSites(env, userId)
      await forgetInternalLinks(env, userId)
      const accounts = await accountsOf(env, userId)
      await Promise.all(
        accounts
          .filter((item) => item.provider === 'google')
          .map((item) => revokeGoogle(item.refresh)),
      )
      await removeIndexMySite(env, userId).catch(() => undefined)
      await deleteUser(env, userId)
      return view(
        env,
        {
          view: 'notice',
          notice: {
            title: 'Deleted',
            text: 'SEO Skill no longer has your Google, Bing or Index My Site sign-ins, keys or linked machines. Your agents will ask you to sign in again if you use SEO Skill later.',
          },
        },
        200,
        cookie(env, '', 0),
      )
    }
    case '/account/billing/manage': {
      const plans = plansOn(env)
      const paid = billingOn(env) || plans ? await billingOf(env, userId) : null
      if (!paid?.customer) break
      return redirect(
        await portalUrl(env, paid.customer, plans ? 'plan' : 'sites'),
      )
    }
    // The Plan tab's forms (plan-page.ts).
    case '/account/plan':
    case '/account/topup':
    case '/account/reload':
    case '/account/credit/card': {
      const done = await planAction(env, userId, path, field, () =>
        billingOf(env, userId),
      )
      if (!done) break
      if ('url' in done) return redirect(done.url)
      return accountPage(env, userId, done.message, {
        tab: 'plan',
        ok: done.ok,
      })
    }
    case '/account/signout':
      return redirect(home, cookie(env, '', 0))
  }
  return redirect(home)
}

// Google sends account page sign-ins to /oauth/callback with a "web" state.
export async function accountCallback(
  request: Request,
  env: Env,
  state: Extract<Sealed, { k: 'web' }>,
): Promise<Response> {
  const code = new URL(request.url).searchParams.get('code')
  const next = toolPage(state.next ?? null)
  const back = next
    ? `${new URL(env.PUBLIC_URL).origin}${next}`
    : `${env.PUBLIC_URL}/account`
  if (!code) return redirect(back)
  if (state.userId && !(await userExists(env, state.userId))) {
    return signInPage(env, 'Your session ended. Sign in again.')
  }
  const userId = await signInPerson(env, code, state.userId, async () => {
    // A sign-in from a `seo login` link counts as the CLI's.
    const login = state.link ? await pendingLogin(env, state.link) : null
    return {
      entry: state.link ? 'cli' : 'web',
      client: login?.agent ?? null,
      clientName: null,
      userAgent: state.link ? (login?.userAgent ?? null) : userAgentOf(request),
      ...firstTouch(request),
    }
  })
  if (!userId) {
    return signInPage(env, 'Google did not return a sign-in. Try again.')
  }
  // A sign-in, not a Google account added to a signed-in person. A state
  // that skipped the sign-in page's form has no Turnstile result; one from
  // a site tool page (no widget there) is not held against the person.
  if (!state.userId) {
    await noteSignIn(env, userId, request, next ? true : state.human === true)
  }
  // A newly linked Google account can read more properties.
  forgetChoices(userId)
  const session = await seal(env.SEAL_KEY, {
    k: 'session',
    userId,
    exp: Date.now() + SESSION_TTL,
  })
  return redirect(
    state.link ? loginUrl(env, state.link) : back,
    cookie(env, session, SESSION_TTL / 1000),
  )
}

// Bing sends its sign-in back to /oauth/bing/callback.
export async function bingCallback(
  request: Request,
  env: Env,
): Promise<Response> {
  const params = new URL(request.url).searchParams
  const state = await unseal(env.SEAL_KEY, params.get('state'), 'bing')
  const code = params.get('code')
  if (!state || !(await userExists(env, state.userId))) {
    return signInPage(env, 'This Bing sign-in expired. Sign in and try again.')
  }
  if (!code) return redirect(`${env.PUBLIC_URL}/account`)
  const tokens = await bingSignedIn(env, code).catch(() => null)
  if (!tokens?.refresh) {
    return accountPage(
      env,
      state.userId,
      'Bing did not return a sign-in. Try again.',
    )
  }
  // Bing's sign-in names no account: each link gets its own id, named by its
  // sites, or numbered when Bing blocks the site list here. Reconnect, or
  // the same sites again, replaces that link.
  const sitesLabel = await bingLabel(tokens.access)
  const bing = (await accountsOf(env, state.userId)).filter(
    (item) => item.provider === 'bing',
  )
  const existing =
    bing.find((item) => item.subject === state.subject) ??
    bing.find((item) => sitesLabel && item.label === sitesLabel)
  const label =
    sitesLabel ?? existing?.label ?? `Bing Webmaster account ${bing.length + 1}`
  await linkAccount(env, state.userId, {
    provider: 'bing',
    subject: existing?.subject ?? crypto.randomUUID(),
    label,
    refresh: tokens.refresh,
    access: tokens.access,
    accessExp: tokens.accessExp,
  })
  return redirect(`${env.PUBLIC_URL}/account`)
}

// "example.com and 31 more", from the account's verified sites.
async function bingLabel(access: string): Promise<string | null> {
  const sites = await listBingSites(
    bingCall({ accessToken: () => access }, { signIn: '' }),
  ).catch(() => null)
  const verified = (sites ?? [])
    .filter((site) => site.verified)
    .map((site) => site.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))
  const first = verified[0]
  if (!first) return null
  const more = verified.length - 1
  return more ? `${first} and ${more} more` : first
}

// Google sends the write-scope sign-in back here: add each folder still to
// add, then show what Google says about each.
export async function propertiesCallback(
  request: Request,
  env: Env,
  state: Extract<Sealed, { k: 'gsc-write' }>,
): Promise<Response> {
  const home = `${env.PUBLIC_URL}/account`
  const userId = await sessionUser(request, env)
  if (userId !== state.userId) {
    return signInPage(env, 'Your session ended. Sign in again.')
  }
  const code = new URL(request.url).searchParams.get('code')
  const site = (await auditSites(env, userId)).find(
    (item) => item.property === state.property,
  )
  if (
    !code ||
    !site?.coverage ||
    !(await betaFlags(env, userId)).has('weekly-audit')
  ) {
    return redirect(`${home}#sites`)
  }
  const wanted = site.coverage.suggestions
    .filter((item) => !item.added)
    .map((item) => item.property)
  const added = await addProperties(env, code, wanted)
  if (added === 'no-scope') {
    return accountPage(
      env,
      userId,
      'Google did not give permission to add properties, so nothing was added.',
      { tab: 'sites' },
    )
  }
  await recordAdded(env, userId, state.property, site.coverage, added)
  const lines = added.map((item) =>
    item.state === 'verified'
      ? `${item.property}: added and verified.`
      : item.state === 'unverified'
        ? `${item.property}: added, not verified. Verify it in Search Console before it can check URLs.`
        : `${item.property}: not added (${item.error}).`,
  )
  return accountPage(env, userId, lines.join(' '), {
    tab: 'sites',
    site: await siteId(userId, state.property),
    ok: added.every((item) => item.state === 'verified'),
  })
}

// Turns off one alert type's email from the link in that email. The sealed
// token names the person and the type, so no sign-in is needed.
async function alertsOff(request: Request, env: Env): Promise<Response> {
  const off = await unseal(
    env.SEAL_KEY,
    new URL(request.url).searchParams.get('t'),
    'alert-off',
  )
  if (
    !off ||
    !isAlertType(off.type) ||
    !(request.method === 'GET' || request.method === 'POST') ||
    !(await userExists(env, off.userId))
  ) {
    return view(
      env,
      {
        view: 'notice',
        notice: {
          title: 'Link not recognised',
          text: 'Sign in to your account page to change your alerts.',
        },
      },
      404,
    )
  }
  await turnOff(env, off.userId, off.type, 'email', off.site)
  if (request.method === 'POST') return new Response(null, { status: 204 })
  return view(env, {
    view: 'notice',
    notice: {
      title: 'Alert emails off',
      text: `You will get no more ${ALERTS[off.type].title.toLowerCase()} emails${off.site ? ` for ${siteName(off.site)}` : ''}. Turn them back on under Alerts on your account page.`,
    },
  })
}
