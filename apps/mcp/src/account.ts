import {
  CLICKY_KEY_PREFIX,
  can,
  clickyLogin,
  clickySites,
  isClickySiteId,
  isSimpleAnalyticsKey,
  listBingSites,
  SIMPLE_ANALYTICS_KEY,
  SIMPLE_ANALYTICS_SITE_PREFIX,
  simpleAnalyticsHost,
  simpleAnalyticsSites,
  siteName,
} from '@seo/core/commands'
import { alertsOff, deleteAccount, removeLinked } from './account-lifecycle.ts'
import { ALERTS } from './alerts/registry.ts'
import {
  alertSettings,
  rotateSecret,
  saveAlertSettings,
  webhookUrlProblem,
} from './alerts/settings.ts'
import { forgetChoices, propertyChoices } from './audit/choices.ts'
import {
  addProperties,
  foldersSignInUrl,
  recordAdded,
} from './audit/properties.ts'
import {
  auditSites,
  competitorList,
  removeSite,
  setCompetitors,
  siteId,
  siteLimit,
} from './audit/schedule.ts'
import { auditData, orderPage, startOrder } from './audit-order.ts'
import { BETA, betaFlags, hasWeeklyAudit } from './beta.ts'
import {
  billingOf,
  billingOn,
  PRICE_PER_SITE_USD,
  plansOn,
  portalUrl,
  startAuditSite,
} from './billing.ts'
import { loginUrl, newToken } from './cli.ts'
import {
  removeClickyAccount,
  saveClickyAccount,
  saveClickySite,
} from './clicky.ts'
import { noteSignIn, turnstilePassed, turnstileSiteKey } from './credit.ts'
import { hostedBing } from './google.ts'
import {
  indexMySiteCallback,
  indexMySiteConnectedAt,
  indexMySiteReady,
  indexMySiteSignInUrl,
  removeIndexMySite,
} from './indexmysite.ts'
import { signInPerson } from './oauth.ts'
import * as first from './onboarding.ts'
import { view } from './page.ts'
import { planAction, planState } from './plan-page.ts'
import { bingSignedIn, bingSignInUrl, googleSignInUrl } from './providers.ts'
import { type Sealed, seal, unseal } from './seal.ts'
import { firstTouch, returnPath, sitePath, userAgentOf } from './signup.ts'
import {
  accountsOf,
  approveLogin,
  cliLinksOf,
  keysOf,
  linkAccount,
  pendingLogin,
  removeCliLink,
  revokeTokens,
  setKey,
  userExists,
} from './store.ts'
import { toolRoute } from './tool-pages.ts'

export { deleteAccount, removeLinked }

// The account page: the person's linked Google accounts, Bing, research
// keys, Clicky sites and machines linked with `seo login`, with add, remove
// and delete everything. Google sign-in only; a cookie holds the sealed person id for
// 30 days.

const SESSION_TTL = 30 * 24 * 60 * 60_000
const FORM_TTL = 60 * 60_000
// A bare hostname, as a site's Simple Analytics key is saved under.
export const SITE_HOST =
  /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const STATE_TTL = 10 * 60_000
const COOKIE = 'seo_session'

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

// The session, and a readable seo_in hint the static site shows by.
const cookie = (env: Env, value: string, age: number) => [
  `${COOKIE}=${value}; Path=${accountPath(env)}; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`,
  `seo_in=${value ? 1 : ''}; Path=/; Max-Age=${age}; Secure; SameSite=Lax`,
]

function redirect(location: string, setCookie?: string[]): Response {
  const headers = new Headers({ location, 'cache-control': 'no-store' })
  for (const value of setCookie ?? []) headers.append('set-cookie', value)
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

// An agent's connect link (connect.ts), after any base path.
export const isConnectPath = (value: string) =>
  /^(?:\/[a-z0-9-]+)*\/account\/connect\/[A-Za-z0-9_-]{22}$/.test(value)

// A site tool page, or an agent's connect link (connect.ts), to come back
// to after signing in there.
const toolPage = (value: string | null) =>
  value &&
  (/^\/tools\/[a-z0-9-]{1,80}$/.test(value) ||
    isConnectPath(value) ||
    value === '/account/audit/order')
    ? value
    : undefined

// Any page on the site to come back to after signing in.
const backPath = (v: string | null) => toolPage(v) ?? sitePath(v) ?? undefined

// A `seo login` code from the link the CLI printed, if it looks like one.
const linkCode = (value: string | null) =>
  value && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(value) ? value : undefined

// The sealed form value every signed-in POST carries.
const formToken = (env: Env, userId: string) =>
  seal(env.SEAL_KEY, { k: 'form', userId, exp: Date.now() + FORM_TTL })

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
  const auditAccess = hasWeeklyAudit(env, userId)
  const [
    accounts,
    keys,
    machines,
    login,
    beta,
    paid,
    limit,
    indexmysite,
    weeklyAudit,
    alerts,
  ] = await Promise.all([
    accountsOf(env, userId),
    keysOf(env, userId),
    cliLinksOf(env, userId),
    extra.link ? pendingLogin(env, extra.link) : null,
    betaFlags(env, userId),
    billingOf(env, userId),
    siteLimit(env, userId),
    indexMySiteConnectedAt(env, userId),
    auditAccess,
    alertSettings(env, userId, auditAccess),
  ])
  const audits = weeklyAudit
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
  const [plans, onboarding] = await Promise.all([
    planState(env, userId, paid, accounts, keys),
    first.onboardingOf(env, userId, Boolean(paid?.active)),
  ])
  const shownBeta = [...beta]
    .filter((id) => !(id === 'weekly-audit' && paid?.active))
    .sort()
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
      form: await formToken(env, userId),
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
      ...(weeklyAudit || billingOn(env) || plans
        ? {
            audit: {
              max: limit,
              // The weekly competitor check runs on paid sites only.
              competitorCheck:
                Boolean(paid?.active) || beta.has('unlimited-sites'),
              sites: audits.map((site) => ({
                id: site.id,
                property: site.property,
                name: siteName(site.property),
                // A social profile: no crawl, index checks or coverage.
                profile: !can(site.property, 'crawl'),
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
      ...first.onboardingView(onboarding, Boolean(paid?.active)),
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
  waitUntil: (promise: Promise<unknown>) => void = () => {},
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
      : redirect(
          result.next && isConnectPath(result.next)
            ? `${new URL(env.PUBLIC_URL).origin}${result.next}`
            : `${home}#indexmysite`,
        )
  }
  // Account-linking and write-scope OAuth handoffs land under Path=/account
  // so the browser sends seo_session and we can verify who started the flow.
  if (request.method === 'GET' && path === '/account/google/done') {
    const state = await unseal(
      env.SEAL_KEY,
      new URL(request.url).searchParams.get('state'),
      'web',
    )
    if (!state?.userId) {
      return signInPage(
        env,
        'This Google sign-in expired. Sign in and try again.',
      )
    }
    return accountCallback(request, env, state)
  }
  if (request.method === 'GET' && path === '/account/bing/done') {
    return bingCallback(request, env)
  }
  if (request.method === 'GET' && path === '/account/properties/done') {
    const write = await unseal(
      env.SEAL_KEY,
      new URL(request.url).searchParams.get('state'),
      'gsc-write',
    )
    if (!write) {
      return signInPage(env, 'This sign-in expired. Sign in and try again.')
    }
    return propertiesCallback(request, env, write)
  }
  // The link in an alert email, opened (GET) or one-click (POST, RFC 8058).
  if (path === '/account/alerts/off') {
    return alertsOff(request, env)
  }
  // The Sites tab's property picker: what the linked Google accounts can
  // read, fetched once when the picker opens.
  if (request.method === 'GET' && path === '/account/audit/choices') {
    const userId = await sessionUser(request, env)
    if (!userId || !(billingOn(env) || (await hasWeeklyAudit(env, userId)))) {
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
  // The one-off audit's order page (audit-order.ts), signed in or not.
  if (request.method === 'GET' && path === '/account/audit/order') {
    const userId = await sessionUser(request, env)
    return orderPage(
      env,
      userId,
      userId ? await formToken(env, userId) : '',
      '',
      new URL(request.url).searchParams.has('paid'),
    )
  }
  // The audit's order and Search Console data, for the drafting agent.
  if (request.method === 'GET' && path === '/account/audit/data') {
    return auditData(request, env)
  }
  // One audited site's page, by its opaque id.
  const sitePage = /^\/account\/sites\/([\w-]{16})$/.exec(path)
  if (request.method === 'GET' && sitePage) {
    const userId = await sessionUser(request, env)
    return userId
      ? accountPage(env, userId, '', { tab: 'sites', site: sitePage[1] })
      : signInPage(env)
  }
  // The first run's live parts (onboarding.ts).
  if (request.method === 'GET' && path === '/account/onboarding/status') {
    return first.onboardingStatus(request, env, await sessionUser(request, env))
  }
  // JSON for the site's tool pages, read with the account page's cookie.
  if (path.startsWith('/account/tools/')) {
    return toolRoute(
      request,
      env,
      path,
      await sessionUser(request, env),
      waitUntil,
    )
  }
  if (request.method !== 'POST') {
    return new Response('Not found', { status: 404 })
  }
  const data = await request.formData().catch(() => null)
  if (path === '/account/signin') {
    const link = linkCode(String(data?.get('link') ?? ''))
    const next = backPath(String(data?.get('next') ?? ''))
    // The site tool pages' sign-in buttons carry no Turnstile widget; the
    // free tools' sign-in gate (cta tool-gate, web ToolGate.astro) uses the
    // sign-up form, which does.
    const human =
      toolPage(next ?? null) && data?.get('cta') !== 'tool-gate'
        ? undefined
        : await turnstilePassed(env, request, data)
    return redirect(
      googleSignInUrl(
        env,
        await seal(env.SEAL_KEY, {
          k: 'web',
          userId: null,
          ...(link ? { link } : {}),
          ...(next ? { next } : {}),
          ...first.signupFields(data),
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
    case '/account/audit/order': {
      const started = await startOrder(env, userId, data)
      return 'url' in started
        ? redirect(started.url)
        : orderPage(env, userId, await formToken(env, userId), started.error)
    }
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
      const problem = await removeLinked(
        env,
        userId,
        provider,
        field('subject'),
      )
      if (problem === undefined) break
      if (problem) return accountPage(env, userId, problem)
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
      const problem = await saveClickySite(
        env,
        userId,
        field('clicky-site'),
        field('clicky-sitekey'),
      )
      if (problem) return accountPage(env, userId, problem, { tab: 'keys' })
      return redirect(`${home}#clicky`)
    }
    case '/account/clicky/account': {
      const saved = await saveClickyAccount(
        env,
        userId,
        field('clicky-username'),
        String(data?.get('clicky-password') ?? ''),
      )
      if ('error' in saved) {
        return accountPage(env, userId, saved.error, { tab: 'keys' })
      }
      const count = saved.sites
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
      const audits = await hasWeeklyAudit(env, userId)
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
      const url = await foldersSignInUrl(env, userId, field('property'))
      return redirect(url ?? `${home}#sites`)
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
      await setCompetitors(
        env,
        userId,
        property,
        competitorList(property, field('competitors').split(/[\s,]+/)),
      )
      return redirect(`${home}/sites/${await siteId(userId, property)}`)
    }
    case '/account/audit/remove': {
      await removeSite(env, userId, field('property'))
      return redirect(`${home}#sites`)
    }
    case '/account/delete': {
      await deleteAccount(env, userId)
      return deletedPage(env)
    }
    case '/account/billing/manage': {
      const plans = plansOn(env)
      const paid = billingOn(env) || plans ? await billingOf(env, userId) : null
      if (!paid?.customer) break
      return redirect(
        await portalUrl(env, paid.customer, plans ? 'plan' : 'sites'),
      )
    }
    // One step of the first run (onboarding.ts); a plan opens Checkout.
    case '/account/onboarding': {
      await first.onboardingSave(env, userId, field)
      if (field('plan')) {
        const done = await planAction(env, userId, '/account/plan', field, () =>
          billingOf(env, userId),
        )
        if (done && 'url' in done) return redirect(done.url)
        if (done) return accountPage(env, userId, done.message, { ok: done.ok })
      }
      return redirect(home)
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
    case '/account/agents/revoke':
      await revokeTokens(env, userId)
      return accountPage(
        env,
        userId,
        'Signed out your connected agents. Reconnect any agent you still want to use.',
        { tab: 'accounts', ok: true },
      )
    case '/account/signout':
      return redirect(home, cookie(env, '', 0))
  }
  return redirect(home)
}

// The page after deleting, which also ends the session.
export function deletedPage(env: Env): Promise<Response> {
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

// Google sends account page sign-ins to /oauth/callback with a "web" state;
// account-linking (state.userId set) bounces to /account/google/done so the
// browser sends seo_session and we can verify who started the flow.
export async function accountCallback(
  request: Request,
  env: Env,
  state: Extract<Sealed, { k: 'web' }>,
): Promise<Response> {
  const code = new URL(request.url).searchParams.get('code')
  const next = backPath(state.next ?? null)
  const back = next
    ? `${new URL(env.PUBLIC_URL).origin}${next}`
    : `${env.PUBLIC_URL}/account`
  if (state.userId) {
    const signedIn = await sessionUser(request, env)
    if (signedIn !== state.userId || !(await userExists(env, state.userId))) {
      return signedIn
        ? accountPage(
            env,
            signedIn,
            'That Google sign-in belongs to another session. Choose Add a Google account again.',
            { tab: 'accounts' },
          )
        : signInPage(env, 'Your session ended. Sign in again.')
    }
  }
  if (!code) return redirect(back)
  let created = false
  const userId = await signInPerson(env, code, state.userId, async () => {
    created = true
    // A sign-in from a `seo login` link counts as the CLI's.
    const login = state.link ? await pendingLogin(env, state.link) : null
    return {
      entry: state.link ? 'cli' : 'web',
      client: login?.agent ?? null,
      clientName: null,
      userAgent: state.link ? (login?.userAgent ?? null) : userAgentOf(request),
      ...firstTouch(request),
      signupPath: state.link ? null : sitePath(state.from ?? state.next),
      signupCta: state.link ? null : (state.cta ?? null),
    }
  })
  if (userId === 'conflict') {
    return accountPage(
      env,
      state.userId as string,
      'That Google account is already used by another SEO Skill account. Sign in to that account or delete it first.',
      { tab: 'accounts' },
    )
  }
  if (!userId) {
    return signInPage(env, 'Google did not return a sign-in. Try again.')
  }
  // A sign-in, not a Google account added to a signed-in person. Only a
  // sign-in that actually passed Turnstile counts as human-verified for the
  // free credit (tool-page sign-ins with no widget must not bypass it).
  if (!state.userId) {
    await noteSignIn(env, userId, request, state.human === true)
  }
  // A newly linked Google account can read more properties.
  forgetChoices(userId)
  const session = await seal(env.SEAL_KEY, {
    k: 'session',
    userId,
    exp: Date.now() + SESSION_TTL,
  })
  // A new web account starts its first run, there now or, from a tool page,
  // after it goes back to the tool's result; from the free tools' sign-in
  // gate, now (the page links back). Others go back where they were.
  const firstRun = created && !state.link && !isConnectPath(next ?? '')
  if (firstRun) await first.startOnboarding(env, userId, state.site ?? null)
  // A returning person goes back to the page they signed in from.
  const from = created || next ? null : returnPath(state.from)
  const page = from ? `${new URL(env.PUBLIC_URL).origin}${from}` : back
  return redirect(
    state.link
      ? loginUrl(env, state.link)
      : firstRun && (!toolPage(next ?? null) || state.cta === 'tool-gate')
        ? `${env.PUBLIC_URL}/account`
        : page,
    cookie(env, session, SESSION_TTL / 1000),
  )
}

// Bing sends its sign-in back to /oauth/bing/callback, which hands off to
// /account/bing/done so seo_session is verified against state.userId.
export async function bingCallback(
  request: Request,
  env: Env,
): Promise<Response> {
  const params = new URL(request.url).searchParams
  const state = await unseal(env.SEAL_KEY, params.get('state'), 'bing')
  const code = params.get('code')
  const signedIn = await sessionUser(request, env)
  if (
    !state ||
    signedIn !== state.userId ||
    !(await userExists(env, state.userId))
  ) {
    return signedIn
      ? accountPage(
          env,
          signedIn,
          'This Bing sign-in expired or belongs to another session. Try again.',
          { tab: 'accounts' },
        )
      : signInPage(env, 'This Bing sign-in expired. Sign in and try again.')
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
  const sitesLabel = await bingLabel(env, tokens.access)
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
  return redirect(
    state.next && isConnectPath(state.next)
      ? `${new URL(env.PUBLIC_URL).origin}${state.next}`
      : `${env.PUBLIC_URL}/account`,
  )
}

// "example.com and 31 more", from the account's verified sites.
async function bingLabel(env: Env, access: string): Promise<string | null> {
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
  if (!code || !site?.coverage || !(await hasWeeklyAudit(env, userId))) {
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
