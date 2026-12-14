import { readFileSync } from 'node:fs'

// Agent and human parity: every action on the account page (a POST route in
// apps/mcp/src/account.ts) maps to the seo_account option that does the same
// thing, or sits in PAGE_ONLY with the reason an agent must not do it. A new
// route with neither fails lint, so each new account action decides.

const AGENT = {
  '/account/google': 'connect google',
  '/account/bing': 'connect bing',
  '/account/remove': 'remove google|bing',
  '/account/indexmysite': 'connect indexmysite',
  '/account/indexmysite/remove': 'remove indexmysite',
  '/account/link': 'seo login (prints the approval link)',
  '/account/cli/remove': 'remove machine',
  '/account/keys': 'connect dataforseo|ahrefs|typesafe',
  '/account/keys/remove': 'remove dataforseo|ahrefs|typesafe',
  '/account/clicky': 'connect clicky',
  '/account/clicky/account': 'connect clicky',
  '/account/clicky/remove': 'remove clicky',
  '/account/clicky/account/remove': 'remove clicky (id account)',
  '/account/simple-analytics': 'connect simple_analytics',
  '/account/simple-analytics/remove': 'remove simple_analytics',
  '/account/simple-analytics/site': 'connect simple_analytics with site',
  '/account/simple-analytics/site/remove': 'remove simple_analytics with site',
  '/account/audit': 'add',
  '/account/audit/remove': 'remove_site',
  '/account/audit/competitors': 'competitors',
  '/account/audit/properties': 'connect search_console_folders',
  '/account/alerts': 'alerts',
  '/account/billing/manage': 'billing',
  '/account/plan': 'plan',
  '/account/topup': 'top_up',
  '/account/reload': 'auto_reload',
  '/account/credit/card': 'billing (while the free credit waits for a card)',
  '/account/delete': 'delete_account',
}

const PAGE_ONLY = {
  '/account/onboarding':
    'saves the account page’s first-run steps for a new person; an agent does the same work through seo_next and seo_account',
  '/account/audit/order':
    'orders the one-off $500 audit: the person writes the brief and pays for it themselves; an agent gives them the seoskill.dev/audit link',
  '/account/alerts/secret':
    'shows a new webhook signing secret, which must not pass through a chat',
  '/account/cli/new':
    'shows a new token for a cloud agent, which must not pass through a chat',
  '/account/agents/revoke':
    'revokes every connected MCP agent token; an agent must not silently cut off the person’s other agents',
  '/account/signout': 'ends the browser session, which agents do not have',
}

const source = readFileSync(
  new URL('../apps/mcp/src/account.ts', import.meta.url),
  'utf8',
)
const routes = [...source.matchAll(/case '(\/account\/[^']+)'/g)].map(
  (match) => match[1],
)
const failures = routes
  .filter((route) => !(route in AGENT) && !(route in PAGE_ONLY))
  .map(
    (route) =>
      `${route}: a new account page action. Give agents the same action through seo_account and add it to AGENT in scripts/check-account-parity.mjs, or add it to PAGE_ONLY with the reason.`,
  )
for (const route of [...Object.keys(AGENT), ...Object.keys(PAGE_ONLY)]) {
  if (!routes.includes(route)) {
    failures.push(`${route}: listed but no longer in account.ts. Remove it.`)
  }
}
if (failures.length) {
  console.error(`Account parity check failed:\n${failures.join('\n')}`)
  process.exit(1)
}
console.log(
  `Account parity check passed: ${routes.length} account page actions, ${Object.keys(PAGE_ONLY).length} page-only.`,
)
