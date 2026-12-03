// Where a site's crawl starts and what it may fetch, shared by the weekly
// audit (site-audit.ts) and the internal linking tool.

// Where a property's crawl starts: the URL prefix itself, or the home page
// of a domain property's host.
export function startOf(property: string): URL {
  const domain = /^sc-domain:(.+)$/.exec(property)?.[1]
  const url = new URL(domain ? `https://${domain}/` : property)
  url.hash = ''
  url.search = ''
  return url
}

// The crawl's origin and path scope once the start URL's redirects are
// followed: a domain property may live on www or another subdomain, never
// outside the domain; a URL-prefix property keeps its own origin and path.
export function scopeOf(
  property: string,
  finalUrl: string,
): { origin: string; scope: string } | null {
  const final = URL.parse(finalUrl)
  if (!final) return null
  const domain = /^sc-domain:(.+)$/.exec(property)?.[1]
  if (domain) {
    const host = final.hostname
    return host === domain || host.endsWith(`.${domain}`)
      ? { origin: final.origin, scope: '/' }
      : null
  }
  const start = startOf(property)
  return { origin: start.origin, scope: start.pathname }
}
