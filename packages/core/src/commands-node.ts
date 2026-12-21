import { join } from 'node:path'
import { z } from 'zod'
import type { InternalLinksDependencies } from './analyze/internal-links.js'
import { type BingCall, bingCall } from './bing/api.js'
import { readClickySiteKeys } from './clicky/credentials.js'
import {
  cloudAccount,
  cloudBing,
  cloudCredentials,
  cloudFeedback,
  cloudGoogleEmails,
  cloudGoogleToken,
  cloudHistory,
  cloudKeys,
  cloudLinked,
  cloudProgress,
  cloudTestimonialWin,
  cloudUsage,
  cloudWeek,
} from './cloud.js'
import type {
  Caller,
  CommandDeps,
  CommandErrorCode,
  ExampleEntry,
  GoogleAccount,
} from './commands/index.js'
import {
  CLICKY_KEY_PREFIX,
  CommandError,
  checkPages,
  indexStatusFrom,
  liveCheck,
  matchProperty,
  readable,
  SIMPLE_ANALYTICS_KEY,
} from './commands/index.js'
import type { ResearchStore } from './commands/research-cache.js'
import { type DecisionModel, typesafeDecisionModel } from './decision-model.js'
import { SeoError, type SeoErrorCode } from './errors.js'
import { extractMainMarkdown } from './extract/main-content.js'
import { fetchPage } from './fetch/page-fetcher.js'
import { bearerFetch, type GoogleFetch } from './google/api.js'
import {
  getAuthorized,
  googleFetchFor,
  LOCAL_SIGN_IN,
} from './gsc/client/fetch.js'
import { inspectUrl, urlInspectionQuota } from './gsc/client/inspection.js'
import {
  readSavedInspections,
  saveInspection,
} from './gsc/client/inspection-cache.js'
import { querySearchAnalytics } from './gsc/client/search-analytics.js'
import { listSites } from './gsc/client/sites.js'
import { localSubmitAccess } from './indexing/local.js'
import { getSeoCliPaths } from './paths.js'
import { readAhrefsApiKey } from './providers/ahrefs/credentials.js'
import { readBingApiKey } from './providers/bing/credentials.js'
import { readProviderCache, writeProviderCache } from './providers/cache.js'
import { readDataForSeoCredentials } from './providers/dataforseo/credentials.js'
import { readSimpleAnalyticsKey } from './simple-analytics/credentials.js'
import { linkedContext, localContext } from './storage/context.js'
import { readJsonFile, writeJsonAtomic } from './storage/files.js'
import { linkedIssues, localIssues } from './storage/issues.js'
import { linkedProgress, localProgress } from './storage/progress.js'

// The core commands' functions for the CLI and the local MCP: Search Console
// with the local Google sign-in and cache, and live page checks from this
// machine.

export function nodeCommandDeps(options: {
  call: Caller
  account?: string
  refresh?: boolean
}): CommandDeps {
  return {
    searchAnalytics: (site, body) =>
      querySearchAnalytics(site, body, {
        refresh: options.refresh,
        accountEmail: options.account,
      }),
    checkPages,
    liveCheck,
    inspect: async (site, url, signal) =>
      indexStatusFrom(
        await inspectUrl({
          siteUrl: site,
          inspectionUrl: url,
          accountEmail: options.account,
          signal,
        }),
      ),
    inspectionQuota: (site) =>
      urlInspectionQuota({ siteUrl: site, accountEmail: options.account }),
    savedInspections: {
      // --refresh asks Google again; the new results are still saved.
      read: (site, urls) =>
        options.refresh ? new Map() : readSavedInspections(site, urls),
      save: saveInspection,
    },
    examples: {
      read: (key) =>
        readJsonFile<ExampleEntry>(
          join(getSeoCliPaths().cacheDir, 'examples', 'v1', `${key}.json`),
        ),
      write: (key, entry) =>
        writeJsonAtomic(
          join(getSeoCliPaths().cacheDir, 'examples', 'v1', `${key}.json`),
          entry,
          0o600,
        ),
      fetch: (request) => fetch(request),
    },
    pageMarkdown: async (url, limit) =>
      extractMainMarkdown(
        await fetchPage(url, { refresh: options.refresh }),
        limit,
      ),
    call: options.call,
    cruxKey:
      process.env.SEO_CRUX_API_KEY?.trim() ||
      process.env.CRUX_API_KEY?.trim() ||
      undefined,
    bing: localBing,
    bingConnect: LOCAL_BING_CONNECT,
    analytics: {
      accounts: localAccounts,
      signIn: LOCAL_SIGN_IN.signIn,
      call: options.call,
      context: cloudLinked() ? linkedContext : localContext,
    },
    analyticsKeys: localResearchKeys,
    ...(cloudLinked()
      ? { issues: linkedIssues, context: linkedContext }
      : { issues: localIssues, context: localContext }),
    // A linked CLI keeps progress with the account; an unlinked one here.
    siteProgress: cloudLinked() ? linkedProgress(cloudProgress) : localProgress,
    // Published pages and redirects need the account: an unlinked machine
    // keeps none.
    ...(cloudLinked() ? { history: cloudHistory } : {}),
    submit: localSubmitAccess(),
    feedback: cloudFeedback,
    ...(cloudLinked()
      ? {
          week: cloudWeek,
          usage: cloudUsage,
          accountRemote: cloudAccount,
          testimonialWin: cloudTestimonialWin,
        }
      : {}),
  }
}

// Research results kept on this machine for a day, so paging through rows
// does not pay the provider again. The key already holds a hash of the
// provider key. With refresh, saved results are not read.
export function localResearchStore(refresh = false): ResearchStore {
  const at = (key: string) => ({
    provider: 'research',
    credentialScope: '-',
    operation: 'research',
    request: key,
  })
  return {
    get: async (key) => {
      if (refresh) return null
      try {
        return readProviderCache(at(key), z.string())?.data ?? null
      } catch {
        return null
      }
    },
    put: async (key, value, ttlSeconds) => {
      try {
        writeProviderCache(at(key), {
          data: value,
          ttlMs: ttlSeconds * 1000,
          rowCount: null,
          sourceCostMicros: null,
          taskIds: [],
        })
      } catch {
        // Not saved: the next page asks the provider again.
      }
    },
  }
}

export const LOCAL_BING_CONNECT =
  'Connect Bing on your seoskill.dev account and run `seo login`, or run `seo providers bing connect` with an API key from Bing Webmaster Tools (Settings, API access).'

let bing: Promise<BingCall | null> | undefined

// Bing Webmaster calls with the saved API key, else the seoskill.dev
// account's Bing sign-ins when this machine is linked, or null.
export function localBing(): Promise<BingCall | null> {
  bing ??= readBingApiKey()
    .catch(() => undefined)
    .then((key) =>
      key
        ? bingCall({ apiKey: key.apiKey }, { signIn: LOCAL_BING_CONNECT })
        : cloudLinked()
          ? cloudBing()
          : null,
    )
  return bing
}

// The Google sign-ins on this machine: the seoskill.dev account's when it is
// linked, else the local sign-in.
export async function localAccounts(): Promise<GoogleAccount[]> {
  if (!cloudLinked()) return [{ email: null, google: await localGoogleFetch() }]
  return (await cloudGoogleEmails()).map((email) => ({
    email,
    google: bearerFetch(() => cloudGoogleToken(email)),
  }))
}

// Provider keys, as header-style names: keys saved on this machine win over
// the seoskill.dev account's. Keys go only to their provider.
export async function localResearchKeys(): Promise<Headers> {
  const [dataForSeo, ahrefs, clicky, simpleAnalytics, saved] =
    await Promise.all([
      readDataForSeoCredentials().catch(() => undefined),
      readAhrefsApiKey().catch(() => undefined),
      readClickySiteKeys().catch(() => ({})),
      readSimpleAnalyticsKey().catch(() => undefined),
      cloudLinked() ? cloudKeys().catch(() => ({})) : {},
    ])
  const keys = new Headers(saved)
  // A Clicky site saved on the account also knows its domain, so it stays.
  for (const [siteId, sitekey] of Object.entries(clicky)) {
    const name = `${CLICKY_KEY_PREFIX}${siteId}`
    if (!keys.has(name)) keys.set(name, sitekey)
  }
  if (dataForSeo) {
    keys.set('x-dataforseo-login', dataForSeo.login)
    keys.set('x-dataforseo-password', dataForSeo.password)
  }
  if (ahrefs?.apiKey) keys.set('x-ahrefs-key', ahrefs.apiKey)
  if (simpleAnalytics) keys.set(SIMPLE_ANALYTICS_KEY, simpleAnalytics.key)
  return keys
}

export const TYPESAFE_API_KEY_ENV = 'TYPESAFE_API_KEY'

// What `seo internal-links` uses on this machine: the Search Console
// property for the site when this Google login has one, and Jev when a
// TypeSafe key is set here (it never leaves the machine) or saved on the
// seoskill.dev account. Without either, the report says why.
export async function localInternalLinksDependencies(options: {
  site: string
  refresh?: boolean
}): Promise<
  Pick<InternalLinksDependencies, 'searchConsole' | 'decisionModel'>
> {
  const searchConsole: InternalLinksDependencies['searchConsole'] =
    await resolveLocalSite(options.site, { refresh: options.refresh }).then(
      (property) => ({
        property,
        query: (request) =>
          querySearchAnalytics(property, request, {
            refresh: options.refresh,
          }),
      }),
      (error: unknown) => ({
        unavailable: `no Search Console property was found for this site (${error instanceof Error ? error.message : String(error)})`,
      }),
    )
  const local = process.env[TYPESAFE_API_KEY_ENV]?.trim()
  const saved = local
    ? undefined
    : (await localResearchKeys().catch(() => new Headers())).get(
        'x-typesafe-key',
      )
  const decisionModel: InternalLinksDependencies['decisionModel'] = local
    ? {
        model: typesafeDecisionModel({ apiKey: local }),
        keySource: 'environment',
      }
    : saved
      ? {
          model: typesafeDecisionModel({ apiKey: saved }),
          keySource: 'account',
        }
      : { unavailable: 'no TypeSafe key is set' }
  return { searchConsole, decisionModel }
}

// Asks the seoskill.dev account to read its saved Clicky account's sites
// again, then returns this machine's keys. Null when not linked.
export async function localRefreshClicky(): Promise<Headers | null> {
  if (!cloudLinked()) return null
  await cloudCredentials({ refreshClicky: true })
  return localResearchKeys()
}

// The Search Console property this Google login can read that covers a site
// or URL.
export async function resolveLocalSite(
  site: string,
  options: { account?: string; refresh?: boolean } = {},
): Promise<string> {
  const names = (await listSites(options.refresh, options.account)).map(
    (entry) => entry.siteUrl,
  )
  const found = matchProperty(names, site)
  if (!found) {
    throw new CommandError(
      'NO_ACCESS',
      `This Google login has no Search Console property for ${site}. ${readable(names)}`,
    )
  }
  return found
}

const ERROR_CODES: Record<CommandErrorCode, SeoErrorCode> = {
  INVALID_INPUT: 'INVALID_INPUT',
  NOT_CONNECTED: 'AUTH_REQUIRED',
  NO_ACCESS: 'PROPERTY_NOT_FOUND',
  NO_KEY: 'AUTH_CONFIG_REQUIRED',
  NO_DATA: 'INSUFFICIENT_DATA',
  RATE_LIMITED: 'RATE_LIMITED',
  GOOGLE_ERROR: 'PROVIDER_UNAVAILABLE',
  USAGE_LIMIT: 'RATE_LIMITED',
  PROVIDER_ERROR: 'PROVIDER_UNAVAILABLE',
}

// A command error as the CLI and local MCP report errors; other errors pass
// through unchanged.
export function localError(error: unknown): unknown {
  return error instanceof CommandError
    ? new SeoError(ERROR_CODES[error.code], error.message)
    : error
}

// The shared Google API calls with this machine's Google sign-in.
export async function localGoogleFetch(account?: string): Promise<GoogleFetch> {
  const { client } = await getAuthorized(account)
  return googleFetchFor(client)
}

export { LOCAL_SIGN_IN }

// Jev on this machine, from TYPESAFE_API_KEY or the key saved on the
// account, or null when neither is set.
export async function localDecisionModel(): Promise<DecisionModel | null> {
  const local = process.env[TYPESAFE_API_KEY_ENV]?.trim()
  const key =
    local ||
    (await localResearchKeys().catch(() => new Headers())).get('x-typesafe-key')
  return key ? typesafeDecisionModel({ apiKey: key }) : null
}
