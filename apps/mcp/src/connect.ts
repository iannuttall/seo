import {
  type AccountAccess,
  type AccountSummary,
  type AlertChange,
  CLICKY_KEY_PREFIX,
  CommandError,
  clickyLogin,
  clickySites,
  contextCompetitors,
  isSimpleAnalyticsKey,
  type LinkKind,
  type RemoveKind,
  SIMPLE_ANALYTICS_KEY,
  SIMPLE_ANALYTICS_SITE_PREFIX,
  simpleAnalyticsHost,
  simpleAnalyticsSites,
} from '@seo/core/commands'
import {
  deleteAccount,
  deletedPage,
  KEY_FIELDS,
  removeLinked,
  SITE_HOST,
  sessionUser,
} from './account.ts'
import { ALERTS, isAlertType } from './alerts/registry.ts'
import {
  alertSettings,
  saveAlertSettings,
  webhookUrlProblem,
} from './alerts/settings.ts'
import { foldersSignInUrl } from './audit/properties.ts'
import {
  auditSites,
  competitorList,
  removeSite,
  setCompetitors,
} from './audit/schedule.ts'
import { billingOf, billingOn, plansOn, portalUrl } from './billing.ts'
import {
  removeClickyAccount,
  saveClickyAccount,
  saveClickySite,
} from './clicky.ts'
import { siteContext } from './context.ts'
import { creditCardCheckout } from './credit.ts'
import {
  indexMySiteConnectedAt,
  indexMySiteReady,
  indexMySiteSignInUrl,
  removeIndexMySite,
} from './indexmysite.ts'
import { type AddView, view } from './page.ts'
import { bingSignInUrl, googleSignInUrl } from './providers.ts'
import { seal, toBase64Url, unseal } from './seal.ts'
import {
  accountsOf,
  cliLinksOf,
  keysOf,
  removeCliLink,
  setKey,
} from './store.ts'

// What an agent does with the person's seoskill.dev account through
// seo_account: read what is connected, remove a connection, and make a
// connect link. The link opens a page here where the person signs in to
// Google, Bing or Index My Site, or types a key, so no key or password
// passes through the agent. A link works once, for LINK_MINUTES, and only
// in a browser signed in to the same account (migrations/0032).

const LINK_MINUTES = 15
// How long an opened page's form can still be sent: the form token's life.
const POST_TTL = 60 * 60_000
const KEEP = 24 * 60 * 60_000
// Links one account can make in a day.
const MAX_LINKS = 50
const STATE_TTL = 10 * 60_000

type Row = {
  id: string
  user_id: string
  kind: LinkKind
  site: string | null
  created_at: number
  used_at: number | null
}

const base = (env: Env) => new URL(env.PUBLIC_URL).pathname.replace(/\/$/, '')
const linkPath = (env: Env, id: string) => `${base(env)}/account/connect/${id}`

async function createLink(
  env: Env,
  userId: string,
  kind: LinkKind,
  site?: string,
): Promise<{ url: string; minutes: number }> {
  if (kind === 'search_console_folders') {
    const audited = (await auditSites(env, userId)).find(
      (item) => item.property === site,
    )
    if (!audited) {
      throw new CommandError(
        'INVALID_INPUT',
        `${site} is not in the weekly site audit. Call seo_account to list its sites.`,
      )
    }
    if (!audited.coverage?.suggestions.some((item) => !item.added)) {
      throw new CommandError(
        'INVALID_INPUT',
        `${site} has no suggested Search Console folders left to add.`,
      )
    }
  }
  const host =
    site && kind === 'simple_analytics' ? simpleAnalyticsHost(site) : null
  if (host !== null && !SITE_HOST.test(host)) {
    throw new CommandError(
      'INVALID_INPUT',
      'Give the site as its domain, such as example.com.',
    )
  }
  if (kind === 'bing' && !env.BING_CLIENT_ID) {
    throw new CommandError(
      'INVALID_INPUT',
      'Bing sign-in is not set up on this server yet.',
    )
  }
  if (kind === 'indexmysite' && !indexMySiteReady(env)) {
    throw new CommandError(
      'INVALID_INPUT',
      'Index My Site is not set up on this server yet. Use `seo providers indexmysite connect` in a terminal instead.',
    )
  }
  const now = Date.now()
  await env.DB.prepare(
    'DELETE FROM connect_links WHERE user_id = ? AND created_at < ?',
  )
    .bind(userId, now - KEEP)
    .run()
  const made = await env.DB.prepare(
    'SELECT count(*) AS n FROM connect_links WHERE user_id = ?',
  )
    .bind(userId)
    .first<{ n: number }>()
  if ((made?.n ?? 0) >= MAX_LINKS) {
    throw new CommandError(
      'RATE_LIMITED',
      `This account made ${MAX_LINKS} connect links in the last day. Use one already given, or try again tomorrow.`,
    )
  }
  const id = toBase64Url(crypto.getRandomValues(new Uint8Array(16)))
  await env.DB.prepare(
    'INSERT INTO connect_links (id, user_id, kind, site, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(id, userId, kind, host ?? site ?? null, now)
    .run()
  return {
    url: `${env.PUBLIC_URL}/account/connect/${id}`,
    minutes: LINK_MINUTES,
  }
}

async function summary(env: Env, userId: string): Promise<AccountSummary> {
  const [accounts, saved, machines, indexMySite, sites, alerts] =
    await Promise.all([
      accountsOf(env, userId),
      keysOf(env, userId),
      cliLinksOf(env, userId),
      indexMySiteConnectedAt(env, userId),
      auditSites(env, userId),
      alertSettings(env, userId),
    ])
  const keys = new Headers(saved)
  return {
    google: accounts
      .filter((item) => item.provider === 'google')
      .map((item) => item.label),
    bing: accounts
      .filter((item) => item.provider === 'bing')
      .map((item) => ({ id: item.subject, label: item.label })),
    indexMySite: indexMySite !== null,
    keys: {
      dataforseo: keys.has('x-dataforseo-login'),
      ahrefs: keys.has('x-ahrefs-key'),
      typesafe: keys.has('x-typesafe-key'),
    },
    clicky: {
      account: clickyLogin(keys)?.username ?? null,
      sites: clickySites(keys).map((site) => ({
        id: site.siteId,
        domain: site.domain,
      })),
    },
    simpleAnalytics: {
      account: keys.has(SIMPLE_ANALYTICS_KEY),
      sites: simpleAnalyticsSites(keys),
    },
    machines: machines.map((machine) => ({
      id: machine.id,
      label: machine.label,
      usedAt: machine.usedAt ? new Date(machine.usedAt).toISOString() : null,
    })),
    sites: sites.map((site) => ({
      property: site.property,
      competitors: site.competitors,
      folders:
        site.coverage?.suggestions.filter((item) => !item.added).length ?? 0,
    })),
    alerts: alerts.types.length
      ? {
          types: alerts.types.map((type) => ({
            id: type.id,
            title: ALERTS[type.id].title,
            email: type.email,
            webhook: type.webhook,
            sitesOff: ALERTS[type.id].perSite ? type.sitesOff : null,
          })),
          webhookUrl: alerts.webhookUrl,
        }
      : null,
  }
}

// Throws unless the property is in the account's weekly site audit.
async function audited(env: Env, userId: string, property: string) {
  if (!(await auditSites(env, userId)).some((s) => s.property === property)) {
    throw new CommandError(
      'INVALID_INPUT',
      `${property} is not in the weekly site audit. Call seo_account to list its sites.`,
    )
  }
}

// One change to the alert settings: a type's email or webhook (every type
// without one), one audited site's email of a per-site type, or the
// webhook URL.
async function setAlerts(
  env: Env,
  userId: string,
  change: AlertChange,
): Promise<string> {
  const settings = await alertSettings(env, userId)
  if (!settings.types.length) {
    throw new CommandError(
      'INVALID_INPUT',
      'This account gets no alerts yet. They come with the weekly site audit, which needs a plan.',
    )
  }
  const type = change.type
  if (type !== undefined && !settings.types.some((item) => item.id === type)) {
    throw new CommandError(
      'INVALID_INPUT',
      `The alert types here are ${settings.types.map((item) => item.id).join(', ')}.`,
    )
  }
  const site = change.site
  if (site) {
    if (
      !type ||
      !isAlertType(type) ||
      !ALERTS[type].perSite ||
      change.email === undefined
    ) {
      throw new CommandError(
        'INVALID_INPUT',
        `site goes with email and one of these types: ${settings.types
          .filter((item) => ALERTS[item.id].perSite)
          .map((item) => item.id)
          .join(', ')}.`,
      )
    }
    await audited(env, userId, site)
  }
  const problem = change.webhookUrl
    ? webhookUrlProblem(change.webhookUrl)
    : null
  if (problem) throw new CommandError('INVALID_INPUT', problem)
  await saveAlertSettings(env, userId, {
    types: settings.types.map((item) => {
      if (type && item.id !== type) return item
      if (site) {
        const off = item.sitesOff.filter((p) => p !== site)
        return {
          ...item,
          sitesOff: change.email ? off : [...off, site].sort(),
        }
      }
      return {
        ...item,
        email: change.email ?? item.email,
        webhook: change.webhook ?? item.webhook,
      }
    }),
    webhookUrl:
      change.webhookUrl === undefined ? settings.webhookUrl : change.webhookUrl,
  })
  const which =
    type && isAlertType(type) ? ALERTS[type].title : 'every alert type'
  const done = [
    change.email === undefined
      ? null
      : `Alert email ${change.email ? 'on' : 'off'} for ${which}${site ? ` on ${site}` : ''}.`,
    change.webhook === undefined || site
      ? null
      : `Webhook ${change.webhook ? 'on' : 'off'} for ${which}.`,
    change.webhookUrl === undefined
      ? null
      : change.webhookUrl
        ? `Webhook URL set to ${change.webhookUrl}. Its signing secret is on the account page.`
        : 'Webhook URL removed.',
    change.webhookUrl !== undefined &&
    settings.webhookUrl &&
    settings.webhookUrl !== change.webhookUrl
      ? `It replaced ${settings.webhookUrl}; set webhook_url to it again to put it back.`
      : null,
  ].filter(Boolean)
  return done.length
    ? done.join(' ')
    : 'Nothing changed: give email, webhook or webhook_url.'
}

// Stripe's billing portal, once the person has paid for something. While the
// free credit waits for a card, Stripe's page that saves one instead, as the
// account page's "Add a card to unlock your free credit" does.
async function billing(
  env: Env,
  userId: string,
): Promise<{ url: string; card: boolean }> {
  const held = await creditCardCheckout(env, userId).catch(() => null)
  if (held) return { url: held, card: true }
  const plans = plansOn(env)
  const paid = billingOn(env) || plans ? await billingOf(env, userId) : null
  if (!paid?.customer) {
    throw new CommandError(
      'INVALID_INPUT',
      'This account has not paid for anything yet, so Stripe has no billing page for it. To start a plan, ask the person, then call seo_account with plan.',
    )
  }
  return {
    url: await portalUrl(env, paid.customer, plans ? 'plan' : 'sites'),
    card: false,
  }
}

async function remove(
  env: Env,
  userId: string,
  kind: RemoveKind,
  id?: string,
): Promise<string> {
  const missing = (what: string) =>
    new CommandError(
      'INVALID_INPUT',
      `${what} Call seo_account with no options to list what is connected.`,
    )
  switch (kind) {
    case 'google':
    case 'bing': {
      const accounts = (await accountsOf(env, userId)).filter(
        (item) => item.provider === kind,
      )
      const target =
        accounts.find((item) => item.subject === id || item.label === id) ??
        (kind === 'bing' && accounts.length === 1 && !id
          ? accounts[0]
          : undefined)
      if (!target) {
        throw missing(
          kind === 'google'
            ? 'Give id: the email of the Google account to remove.'
            : 'Give id: the id of the Bing Webmaster Tools account to remove.',
        )
      }
      const problem = await removeLinked(env, userId, kind, target.subject)
      if (problem) throw new CommandError('INVALID_INPUT', problem)
      return kind === 'google'
        ? `Removed the Google account ${target.label} and revoked SEO Skill's access to it.`
        : `Removed Bing Webmaster Tools (${target.label}).`
    }
    case 'indexmysite':
      await removeIndexMySite(env, userId)
      return 'Disconnected Index My Site.'
    case 'dataforseo':
      await setKey(env, userId, 'x-dataforseo-login', null)
      await setKey(env, userId, 'x-dataforseo-password', null)
      return 'Removed the DataForSEO login and password.'
    case 'ahrefs':
      await setKey(env, userId, 'x-ahrefs-key', null)
      return 'Removed the Ahrefs API key.'
    case 'typesafe':
      await setKey(env, userId, 'x-typesafe-key', null)
      return 'Removed the TypeSafe API key.'
    case 'clicky': {
      if (id === 'account') {
        await removeClickyAccount(env, userId)
        return 'Removed the Clicky account and the sites it added.'
      }
      const keys = new Headers(await keysOf(env, userId))
      const site = clickySites(keys).find((item) => item.siteId === id)
      if (!site) {
        throw missing(
          'Give id: a Clicky site id, or "account" for the whole Clicky account.',
        )
      }
      await setKey(env, userId, `${CLICKY_KEY_PREFIX}${site.siteId}`, null)
      return `Removed the Clicky site ${site.siteId}${site.domain ? ` (${site.domain})` : ''}.`
    }
    case 'simple_analytics': {
      if (!id) {
        await setKey(env, userId, SIMPLE_ANALYTICS_KEY, null)
        return 'Removed the Simple Analytics account key. Sites with their own key keep it.'
      }
      const host = simpleAnalyticsHost(id)
      const keys = new Headers(await keysOf(env, userId))
      if (!simpleAnalyticsSites(keys).includes(host)) {
        throw missing(`No Simple Analytics key is saved for ${host}.`)
      }
      await setKey(env, userId, `${SIMPLE_ANALYTICS_SITE_PREFIX}${host}`, null)
      return `Removed the Simple Analytics key for ${host}.`
    }
    case 'machine': {
      const machine = (await cliLinksOf(env, userId)).find(
        (item) => item.id === id,
      )
      if (!machine) throw missing('Give id: the id of the machine to unlink.')
      await removeCliLink(env, machine.id, userId)
      return `Unlinked ${machine.label}. The seo CLI there needs \`seo login\` to use this account again.`
    }
  }
}

// seo_sites asks the agent how it found SEO Skill only in an account's
// first week, while the agent that signed it up can still answer.
const FOUND_DAYS = 7

// seo_account's functions for one signed-in person.
export function accountAccess(env: Env, userId: string): AccountAccess {
  return {
    summary: () => summary(env, userId),
    askFound: async () =>
      Boolean(
        await env.DB.prepare(
          'SELECT 1 FROM signup_sources WHERE user_id = ? AND found_via IS NULL AND created_at >= ?',
        )
          .bind(userId, Date.now() - FOUND_DAYS * 86_400_000)
          .first(),
      ),
    setFound: async (via) => {
      const { meta } = await env.DB.prepare(
        'UPDATE signup_sources SET found_via = ? WHERE user_id = ? AND found_via IS NULL',
      )
        .bind(via, userId)
        .run()
      return meta.changes > 0
    },
    connect: (kind, site) => createLink(env, userId, kind, site),
    remove: (kind, id) => remove(env, userId, kind, id),
    removeSite: async (property) => {
      await audited(env, userId, property)
      await removeSite(env, userId, property)
      return `Removed ${property} from the weekly site audit, with its crawl data.`
    },
    setCompetitors: async (property, domains) => {
      await audited(env, userId, property)
      const list = competitorList(property, domains)
      const saved = await siteContext(env, userId).read(property)
      const before = saved ? contextCompetitors(saved.text) : []
      await setCompetitors(env, userId, property, list)
      const gone = before.filter((domain) => !list.includes(domain))
      return [
        list.length
          ? `Saved these competitors for ${property} in its business context, which the weekly site audit and AI answer checks read: ${list.join(', ')}.`
          : `Took the competitors out of ${property}'s business context. The weekly site audit suggests some again at its next check.`,
        gone.length
          ? `It took out ${gone.join(', ')}. The business context from before is kept: seo_next with history true lists its versions and restore puts one back.`
          : null,
      ]
        .filter(Boolean)
        .join(' ')
    },
    setAlerts: (change) => setAlerts(env, userId, change),
    billing: () => billing(env, userId),
  }
}

// ---- The page a connect link opens ----

// What the person can do on the page, after "then you can".
const ACTIONS: Record<LinkKind, string> = {
  google: 'add a Google account',
  bing: 'connect Bing Webmaster Tools',
  indexmysite: 'connect Index My Site',
  dataforseo: 'add your DataForSEO login',
  ahrefs: 'add your Ahrefs key',
  typesafe: 'add your TypeSafe key',
  clicky: 'add Clicky',
  simple_analytics: 'add your Simple Analytics key',
  search_console_folders: 'add the Search Console folders',
  delete: 'delete your account',
}

const field = (
  name: string,
  label: string,
  type: 'text' | 'password' = 'password',
) => ({ name, label, type })

const labelOf = (name: string) =>
  KEY_FIELDS.find((key) => key.header === name)?.label ?? name

// The form for a link: what it connects, why, and its fields or sign-in
// button. mode "site" is Clicky's one-site form.
function form(
  kind: LinkKind,
  site: string | null,
  mode: string | null,
): Omit<AddView, 'action' | 'form' | 'next'> {
  const keyNote =
    'Saved keys are encrypted, never shown again, and only used for the requests your agents make. Each request uses your credits there.'
  switch (kind) {
    case 'google':
      return {
        title: 'Add a Google account',
        text: 'Your agent asked to add a Google account to SEO Skill. Pick the one that can read the site in Search Console or Google Analytics.',
        note: 'SEO Skill encrypts and keeps the Google sign-in so every agent you connect can use it. Each Google account that can read a site also adds its own daily allowance of Google index checks.',
        fields: [],
        button: 'Continue with Google',
      }
    case 'bing':
      return {
        title: 'Connect Bing Webmaster Tools',
        text: 'Your agent asked to add Bing clicks, impressions, queries and pages beside Search Console.',
        note: "Bing links the account you're signed in to on bing.com. To add a different one, sign out of Bing Webmaster Tools first.",
        fields: [],
        button: 'Continue to Bing',
      }
    case 'indexmysite':
      return {
        title: 'Connect Index My Site',
        text: 'Your agent asked to connect your Index My Site account, so it can send pages to Google with your Index My Site credits.',
        note: 'It never sends pages or spends credits without showing you the cost first.',
        fields: [],
        button: 'Continue to Index My Site',
      }
    case 'dataforseo':
      return {
        title: 'Add your DataForSEO login',
        text: 'Your agent asked for keyword, SERP, competitor and backlink data from your own DataForSEO account. Find the API login and API password in DataForSEO under API access.',
        note: keyNote,
        fields: [
          field('x-dataforseo-login', labelOf('x-dataforseo-login'), 'text'),
          field('x-dataforseo-password', labelOf('x-dataforseo-password')),
        ],
        button: 'Save DataForSEO login',
      }
    case 'ahrefs':
      return {
        title: 'Add your Ahrefs API key',
        text: 'Your agent asked for keyword, competitor and backlink data from your own Ahrefs account. Make a key in Ahrefs under Account settings, API keys.',
        note: keyNote,
        fields: [field('x-ahrefs-key', labelOf('x-ahrefs-key'))],
        button: 'Save Ahrefs key',
      }
    case 'typesafe':
      return {
        title: 'Add your TypeSafe API key',
        text: 'Your agent asked to use Jev, through your TypeSafe key, to sort your pages and judge each link in internal link audits.',
        note: keyNote,
        fields: [field('x-typesafe-key', labelOf('x-typesafe-key'))],
        button: 'Save TypeSafe key',
      }
    case 'clicky':
      return mode === 'site'
        ? {
            title: 'Add a Clicky site',
            text: 'Your agent asked to add Clicky visits by landing page, traffic sources and search engines. Use the site ID and sitekey from Clicky (Preferences, Info).',
            note: keyNote,
            fields: [
              field('clicky-site', 'Clicky site ID', 'text'),
              field('clicky-sitekey', 'Clicky sitekey'),
            ],
            button: 'Add Clicky site',
            other: { label: 'Add your whole Clicky account instead', mode: '' },
          }
        : {
            title: 'Add your Clicky account',
            text: 'Your agent asked to add Clicky visits by landing page, traffic sources and search engines, for every site in your Clicky account.',
            note: 'Your Clicky password is encrypted and only used to read your sites and their stats. It does not work if your Clicky account uses two-factor sign-in or Sign in with Google: add one site at a time instead.',
            fields: [
              field('clicky-username', 'Clicky username or email', 'text'),
              field('clicky-password', 'Clicky password'),
            ],
            button: 'Save Clicky account',
            other: { label: 'Add one site at a time instead', mode: 'site' },
          }
    case 'simple_analytics':
      return {
        title: site
          ? `Add a Simple Analytics key for ${site}`
          : 'Add your Simple Analytics key',
        text: site
          ? `Your agent asked to add Simple Analytics visitors for ${site}, with a key from the Simple Analytics login that can see it, such as a client's. Only ${site} uses this key.`
          : 'Your agent asked to add Simple Analytics visitors by landing page, referrers and UTM campaigns. Make a key in Simple Analytics under Account settings, API keys.',
        note: 'Simple Analytics has no read-only keys, so yours is encrypted and only used to read stats.',
        fields: [field('simple-analytics-key', 'Simple Analytics API key')],
        button: 'Save Simple Analytics key',
      }
    case 'search_console_folders':
      return {
        title: 'Add Search Console folders',
        text: `Your agent asked to create the suggested folders of ${site} as their own Search Console properties. Each one brings its own 2,000 Google index checks a day, so the weekly site audit covers more of the site.`,
        note: 'Google asks the Google account that owns the site for permission to add properties. SEO Skill adds only the suggested folders, then shows what Google said about each on your account page.',
        fields: [],
        button: 'Continue with Google',
      }
    case 'delete':
      return {
        title: 'Delete your SEO Skill account',
        text: 'Your agent asked to delete your SEO Skill account. It cancels any paid plan, and SEO Skill forgets your Google and Bing sign-ins, keys, Clicky sites, linked machines and audited sites straight away, and revokes the Google sign-ins.',
        note: "This can't be undone. Your agents will ask you to sign in again if you use SEO Skill later.",
        fields: [],
        button: 'Delete everything',
        danger: true,
      }
  }
}

// What the link connected, read back now: for the page after a sign-in or
// a saved key, and for a link opened again.
async function done(
  env: Env,
  row: Row,
): Promise<{ title: string; text: string }> {
  const info = await summary(env, row.user_id)
  const back = 'Go back to your agent and tell it you are done.'
  const retry = 'Ask your agent for a new link to try again.'
  const yes = (on: boolean, name: string) =>
    on
      ? { title: `${name} connected`, text: `${name} is saved. ${back}` }
      : {
          title: `${name} not connected`,
          text: `${name} isn't saved. ${retry}`,
        }
  switch (row.kind) {
    case 'google':
      return {
        title: 'Google accounts',
        text: `SEO Skill reads Search Console and Google Analytics with ${info.google.join(', ')}. ${back} If the account you picked isn't listed, ${retry.charAt(0).toLowerCase()}${retry.slice(1)}`,
      }
    case 'bing':
      return yes(info.bing.length > 0, 'Bing Webmaster Tools')
    case 'indexmysite':
      return yes(info.indexMySite, 'Index My Site')
    case 'dataforseo':
      return yes(info.keys.dataforseo, 'DataForSEO')
    case 'ahrefs':
      return yes(info.keys.ahrefs, 'Ahrefs')
    case 'typesafe':
      return yes(info.keys.typesafe, 'TypeSafe')
    case 'clicky':
      return yes(
        Boolean(info.clicky.account || info.clicky.sites.length),
        'Clicky',
      )
    case 'simple_analytics':
      return yes(
        row.site
          ? info.simpleAnalytics.sites.includes(row.site)
          : info.simpleAnalytics.account,
        'Simple Analytics',
      )
    case 'search_console_folders':
      return {
        title: 'Search Console folders',
        text: `Your account page shows what Google said about each folder. ${back}`,
      }
    case 'delete':
      return { title: 'Deleted', text: 'This account was deleted.' }
  }
}

const notice = (env: Env, title: string, text: string, status = 200) =>
  view(env, { view: 'notice', notice: { title, text } }, status)

function redirect(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store' },
  })
}

// GET and POST /account/connect/<id>.
export async function connectRoute(
  request: Request,
  env: Env,
  path: string,
): Promise<Response> {
  const id = /^\/account\/connect\/([A-Za-z0-9_-]{22})$/.exec(path)?.[1]
  const row = id
    ? await env.DB.prepare('SELECT * FROM connect_links WHERE id = ?')
        .bind(id)
        .first<Row>()
    : null
  const now = Date.now()
  if (!id || !row || row.created_at < now - KEEP) {
    return notice(
      env,
      'Link not recognised',
      'This link is not valid. Ask your agent for a new one.',
      404,
    )
  }
  const userId = await sessionUser(request, env)
  const mine = userId === row.user_id
  if (userId && !mine) {
    return notice(
      env,
      'This link is for another account',
      "You're signed in to a different SEO Skill account from the one your agent uses. Sign out on your account page, then open the link again.",
      403,
    )
  }
  if (row.used_at) {
    if (!mine) {
      return notice(
        env,
        'Link already used',
        'This link was used. Ask your agent for a new one if you need it.',
      )
    }
    const result = await done(env, row)
    return notice(env, result.title, result.text)
  }
  const posted = request.method === 'POST'
  if (row.created_at < now - (posted ? POST_TTL : LINK_MINUTES * 60_000)) {
    return notice(
      env,
      'Link expired',
      'This link has expired. Ask your agent for a new one.',
    )
  }
  const self = linkPath(env, id)
  const mode = new URL(request.url).searchParams.get('mode')
  const page = form(row.kind, row.site, mode)
  if (!userId) {
    return view(env, {
      view: 'add',
      add: {
        ...page,
        fields: [],
        // The sign-in comes back to this link (account.ts toolPage).
        action: '/account/signin',
        next: self,
        button: 'Sign in with Google',
        note: `Sign in to SEO Skill with your Google account first, then you can ${ACTIONS[row.kind]}.`,
        other: undefined,
      },
    })
  }
  const formToken = async () =>
    seal(env.SEAL_KEY, { k: 'form', userId, exp: now + POST_TTL })
  const show = async (message?: string) =>
    view(env, {
      view: 'add',
      ...(message ? { message, error: true } : {}),
      add: {
        ...page,
        action: `/account/connect/${id}${mode === 'site' ? '?mode=site' : ''}`,
        form: await formToken(),
      },
    })
  if (!posted) return show()

  const data = await request.formData().catch(() => null)
  const token = await unseal(
    env.SEAL_KEY,
    String(data?.get('form') ?? ''),
    'form',
  )
  if (token?.userId !== userId) return show('Your session ended. Try again.')
  const value = (name: string) => String(data?.get(name) ?? '').trim()
  // Marks the link used, once: a second send of the form does nothing.
  const use = async () =>
    (
      await env.DB.prepare(
        'UPDATE connect_links SET used_at = ? WHERE id = ? AND used_at IS NULL',
      )
        .bind(now, id)
        .run()
    ).meta.changes === 1
  const saved = async () => {
    if (!(await use())) return show('This link was already used.')
    const result = await done(env, row)
    return notice(env, result.title, result.text)
  }

  switch (row.kind) {
    case 'google':
    case 'bing':
    case 'indexmysite': {
      if (!(await use())) return show('This link was already used.')
      if (row.kind === 'indexmysite') {
        return redirect(await indexMySiteSignInUrl(env, userId, self))
      }
      const exp = now + STATE_TTL
      return redirect(
        row.kind === 'google'
          ? googleSignInUrl(
              env,
              await seal(env.SEAL_KEY, { k: 'web', userId, next: self, exp }),
            )
          : bingSignInUrl(
              env,
              await seal(env.SEAL_KEY, { k: 'bing', userId, next: self, exp }),
            ),
      )
    }
    case 'dataforseo':
    case 'ahrefs':
    case 'typesafe': {
      const names = page.fields.map((item) => item.name)
      const values = names.map((name) => value(name).slice(0, 500))
      if (values.some((item) => !item)) {
        return show(
          row.kind === 'dataforseo'
            ? 'Enter both the API login and the API password.'
            : 'Enter the key.',
        )
      }
      for (const [index, name] of names.entries()) {
        await setKey(env, userId, name, values[index] ?? '')
      }
      return saved()
    }
    case 'clicky': {
      if (mode === 'site') {
        const problem = await saveClickySite(
          env,
          userId,
          value('clicky-site'),
          value('clicky-sitekey'),
        )
        return problem ? show(problem) : saved()
      }
      const result = await saveClickyAccount(
        env,
        userId,
        value('clicky-username'),
        String(data?.get('clicky-password') ?? ''),
      )
      return 'error' in result ? show(result.error) : saved()
    }
    case 'simple_analytics': {
      const key = value('simple-analytics-key')
      if (!isSimpleAnalyticsKey(key)) {
        return show(
          'Simple Analytics needs an API key that starts with sa_api_key_ (Account settings, API keys).',
        )
      }
      await setKey(
        env,
        userId,
        row.site
          ? `${SIMPLE_ANALYTICS_SITE_PREFIX}${row.site}`
          : SIMPLE_ANALYTICS_KEY,
        key,
      )
      return saved()
    }
    case 'search_console_folders': {
      const url = await foldersSignInUrl(env, userId, row.site ?? '')
      if (!url) {
        return notice(
          env,
          'Nothing to add',
          'This site has no suggested Search Console folders left to add.',
        )
      }
      if (!(await use())) return show('This link was already used.')
      return redirect(url)
    }
    case 'delete': {
      if (!(await use())) return show('This link was already used.')
      await deleteAccount(env, userId)
      return deletedPage(env)
    }
  }
}
