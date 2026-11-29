// Hosts that link to every site because they list or redirect links, not
// because they chose to: URL shorteners, free app hosting used for login
// and link pages, and domain, coupon and site-stats directories. A heuristic
// by name; the note lists every host it left out.
const SHORTENERS = [
  'bit.ly',
  'tinyurl.com',
  't.co',
  'ow.ly',
  'buff.ly',
  'is.gd',
  'cutt.ly',
  'rebrand.ly',
  'shorturl.at',
  'rb.gy',
  'lnkd.in',
]
const FREE_APP_HOSTS = ['web.app', 'firebaseapp.com', 'pages.dev']
const LINK_LIST_NAME =
  /(subdomain|whois|login|signin|coupon|promo|voucher|discount|sitelike|similarsite|sitesimilar|siteprice|sitevalue|siteworth|websiteworth|hypestat|statshow|websiteoutlook|siteinfo|domaininfo|domainstat|domaintools|ipaddress|dnslookup|linkdirectory|webdirectory|alternativeto-)/

export function isLinkList(domain: string): boolean {
  const within = (name: string) =>
    domain === name || domain.endsWith(`.${name}`)
  if (SHORTENERS.some(within)) return true
  if (FREE_APP_HOSTS.some((name) => domain.endsWith(`.${name}`))) return true
  return LINK_LIST_NAME.test(domain.replace(/[-.]/g, ''))
}
