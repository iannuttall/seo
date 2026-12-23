// What a Search Console property is and what SEO Skill can do with it.
// Every command asks this module, never the property name, whether a
// property is a website or a profile on another platform, so websites and
// profiles run through the same code with the website-only parts skipped.

// Google's platform properties: an X, YouTube, Instagram or TikTok account
// added to Search Console, named sc-creator-profile:<host>/<path>.
export const PLATFORM_PREFIX = 'sc-creator-profile:'

export const PLATFORMS = ['x', 'youtube', 'instagram', 'tiktok'] as const
export type Platform = (typeof PLATFORMS)[number]

export const PLATFORM_NAMES: Record<Platform, string> = {
  x: 'X',
  youtube: 'YouTube',
  instagram: 'Instagram',
  tiktok: 'TikTok',
}

// Where each platform serves its pages. A profile's rows link here, not to
// the host in its Search Console name (twitter.com for X).
const ORIGINS: Record<Platform, string> = {
  x: 'https://x.com',
  youtube: 'https://www.youtube.com',
  instagram: 'https://www.instagram.com',
  tiktok: 'https://www.tiktok.com',
}

export type Capability =
  // Search Console rows: every property.
  | 'search-console'
  // Google's branded query classification.
  | 'brand-split'
  // Fetching the property's pages live: page facts, redirects, Markdown.
  | 'live-pages'
  // A crawl of the site: sitemaps, robots.txt, internal links.
  | 'crawl'
  // URL Inspection. Google rejects it for platform properties.
  | 'index-status'
  // Google Analytics, Clicky and Simple Analytics, which measure a website.
  | 'analytics'
  | 'bing'

const WEBSITE: ReadonlySet<Capability> = new Set<Capability>([
  'search-console',
  'brand-split',
  'live-pages',
  'crawl',
  'index-status',
  'analytics',
  'bing',
])
const PROFILE: ReadonlySet<Capability> = new Set<Capability>([
  'search-console',
  'brand-split',
])

export type Property = {
  // The Search Console siteUrl.
  name: string
  kind: 'website' | 'platform'
  platform?: Platform
  // The account's handle, such as @example, when Google or the name gives
  // one. A YouTube channel ID is not a handle.
  handle?: string
  // Where the property's pages live, such as https://example.com or
  // https://x.com, or null for a platform SEO Skill does not know.
  origin: string | null
  can: ReadonlySet<Capability>
}

// Google's platformProperty object on a sites.list entry.
export type PlatformEntry = { platform?: string; handle?: string }

const HOSTS: Record<string, Platform> = {
  'twitter.com': 'x',
  'x.com': 'x',
  'youtube.com': 'youtube',
  'instagram.com': 'instagram',
  'tiktok.com': 'tiktok',
}

function platformOf(rest: string, entry?: PlatformEntry): Platform | undefined {
  const given = entry?.platform?.toLowerCase()
  if (given && (PLATFORMS as readonly string[]).includes(given)) {
    return given as Platform
  }
  const host =
    rest
      .split('/')[0]
      ?.toLowerCase()
      .replace(/^www\./, '') ?? ''
  return HOSTS[host]
}

function handleOf(rest: string, platform: Platform | undefined) {
  // TikTok's name is tiktok.com/user/<account>, the others' <host>/<account>.
  const parts = rest.split('/')
  const at = platform === 'tiktok' && parts[1] === 'user' ? 2 : 1
  const first = parts[at]?.trim()
  if (!first || platform === 'youtube') {
    return first?.startsWith('@') ? first : undefined
  }
  return first.startsWith('@') ? first : `@${first}`
}

// Google's platformProperty for each profile a sites.list returned, so a
// command given only the property name, such as a report, still names a
// YouTube channel by its handle. Handles are public account names. Bounded:
// the oldest is dropped first.
const KNOWN = new Map<string, PlatformEntry>()
const MAX_KNOWN = 1000

export function rememberPlatform(name: string, entry?: PlatformEntry): void {
  if (!entry?.handle || !isPlatformProperty(name)) return
  KNOWN.delete(name)
  if (KNOWN.size >= MAX_KNOWN) {
    const oldest = KNOWN.keys().next().value
    if (oldest !== undefined) KNOWN.delete(oldest)
  }
  KNOWN.set(name, entry)
}

export function isPlatformProperty(name: string): boolean {
  return name.startsWith(PLATFORM_PREFIX)
}

// The property for a Search Console name, with Google's platformProperty
// when the caller has it from sites.list.
export function propertyOf(
  name: string,
  entry: PlatformEntry | undefined = KNOWN.get(name),
): Property {
  if (!isPlatformProperty(name)) {
    return {
      name,
      kind: 'website',
      origin: name.startsWith('sc-domain:')
        ? `https://${name.slice('sc-domain:'.length)}`
        : name.replace(/\/$/, ''),
      can: WEBSITE,
    }
  }
  const rest = name.slice(PLATFORM_PREFIX.length)
  const platform = platformOf(rest, entry)
  const given = entry?.handle?.trim()
  const handle = given
    ? given.startsWith('@')
      ? given
      : `@${given}`
    : handleOf(rest, platform)
  return {
    name,
    kind: 'platform',
    ...(platform ? { platform } : {}),
    ...(handle ? { handle } : {}),
    origin: platform ? ORIGINS[platform] : null,
    can: PROFILE,
  }
}

export function can(name: string, capability: Capability): boolean {
  return propertyOf(name).can.has(capability)
}

// How a person names the property, such as "X @example" or "example.com".
export function propertyLabel(property: Property): string {
  if (property.kind === 'website') return property.name
  const platform = property.platform
    ? PLATFORM_NAMES[property.platform]
    : 'Platform'
  return property.handle
    ? `${platform} ${property.handle}`
    : `${platform} profile`
}

// One line for an agent on why a website-only check does not run here.
export function notForProfile(property: Property, what: string): string {
  return `${propertyLabel(property)} is a social profile in Search Console (a platform property), not a website, so it has no ${what}. Search Console rows, including AI Overviews and AI Mode, work as for a website.`
}

// The platform property a page URL belongs to: same platform and the same
// first path segment, such as x.com/example/status/1 for
// sc-creator-profile:twitter.com/example, or the account's handle, such as
// tiktok.com/@example/video/1 for sc-creator-profile:tiktok.com/user/example.
// URLs that do not name the account, such as a YouTube video, match no
// profile.
export function profileFor(names: string[], url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '')
  const platform = HOSTS[host]
  const first = url.pathname.split('/')[1]?.toLowerCase()
  if (!platform || !first) return null
  return (
    names.filter(isPlatformProperty).find((name) => {
      const rest = name.slice(PLATFORM_PREFIX.length)
      return (
        platformOf(rest) === platform &&
        (rest.split('/')[1]?.toLowerCase() === first ||
          propertyOf(name).handle?.toLowerCase() ===
            (first.startsWith('@') ? first : `@${first}`))
      )
    }) ?? null
  )
}
