import { account, accountCallback } from './account.ts'
import { sendDueAlerts } from './alerts/deliver.ts'
import { sendGoogleUpdateAlerts } from './audit/google-updates.ts'
import { sendIndexRoundups } from './audit/index-roundup.ts'
import { startDue } from './audit/schedule.ts'
import { sendFirstSummaries, sendWeeklySummaries } from './audit/week.ts'
import { sendAuditOrders } from './audit-order.ts'
import { betaFlags, hasWeeklyAudit } from './beta.ts'
import { stripeWebhook } from './billing.ts'
import { withCheckout } from './checkout.ts'
import {
  cliAccount,
  cliStore,
  cliUsage,
  cliWeek,
  credentials,
  finishLogin,
  linkOf,
  logout,
  startLogin,
  unlinked,
} from './cli.ts'
import { connectRoute } from './connect.ts'
import { checkCosts, sendCostReport } from './cost-report.ts'
import { forgetCreditIps } from './credit.ts'
import { reviewLogin } from './demo.ts'
import { failureReport } from './failure-report.ts'
import { cliFeedback, reportProblem, sendWeeklyReport } from './feedback.ts'
import { directory } from './google.ts'
import { indexMySiteHandOff } from './indexmysite.ts'
import { serveExamples, serveMcp, serverCard, TOOLS } from './mcp.ts'
import {
  authorize,
  CHATGPT_MCP_PATH,
  callback,
  challenge,
  MCP_PATH,
  mcpPathOf,
  register,
  resourceMetadata,
  serverMetadata,
  toGoogle,
  token,
  userOf,
} from './oauth.ts'
import { cliProgress } from './progress.ts'
import { deleteOldQueueTasks, POSTBACK_PATH, postback } from './queue-inbox.ts'
import { deleteExpiredResearch } from './research-store.ts'
import { deleteOldRuns } from './runs.ts'
import { unseal } from './seal.ts'
import { sendSignupReport, sendTelegram } from './signup-report.ts'
import { accountsOf, deleteExpiredOAuthCodes, keysOf } from './store.ts'
import {
  cliSubmissions,
  sendSubmissionResults,
  settleSubmissions,
} from './submissions.ts'
import { cliTestimonial } from './testimonial.ts'
import type { Tool } from './tools/registry.ts'
import { sendWelcomeEmails } from './welcome.ts'
import { sendWinBackEmails } from './win-back.ts'

export { SiteAudit } from './audit/site-audit.ts'
export { InternalLinks } from './internal-links/run.ts'

// seoskill.dev routes /mcp, /oauth/*, /account, /.well-known/oauth-*,
// /.well-known/mcp/* and /.well-known/openai-apps-challenge to this Worker.
// The static site Worker serves everything else.

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers':
    'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'access-control-expose-headers': 'www-authenticate, mcp-session-id',
  'access-control-max-age': '86400',
}

function withCors(response: Response): Response {
  const out = new Response(response.body, response)
  for (const [name, value] of Object.entries(cors)) out.headers.set(name, value)
  return out
}

// PUBLIC_URL can carry a path, such as https://example.com/seo. Routes below are
// relative to it; the well-known documents stay at the origin root.
export function localPath(env: Env, pathname: string): string {
  const base = new URL(env.PUBLIC_URL).pathname.replace(/\/$/, '')
  if (pathname.startsWith('/.well-known/')) return pathname
  return base && pathname.startsWith(base)
    ? pathname.slice(base.length) || '/'
    : pathname
}

// Redirects an OAuth callback into Path=/account so the browser sends the
// seo_session cookie and the handler can verify who started the flow.
function accountHandOff(env: Env, path: string, search: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      location: `${env.PUBLIC_URL}${path}${search}`,
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  })
}

async function route(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const pathname = localPath(env, new URL(request.url).pathname)
  const method = request.method
  if (pathname.startsWith('/.well-known/oauth-protected-resource')) {
    return resourceMetadata(env, mcpPathOf(pathname))
  }
  if (pathname.startsWith('/.well-known/oauth-authorization-server')) {
    return serverMetadata(env)
  }
  if (pathname === '/.well-known/mcp/server-card.json') return serverCard()
  // OpenAI's domain check for the ChatGPT plugin: the exact token as plain
  // text, never JSON. Unset until the token is in wrangler.jsonc.
  if (pathname === '/.well-known/openai-apps-challenge') {
    return env.OPENAI_APPS_CHALLENGE
      ? new Response(env.OPENAI_APPS_CHALLENGE, {
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        })
      : new Response('Not found', { status: 404 })
  }
  if (pathname === '/oauth/register' && method === 'POST') {
    return register(request, env)
  }
  if (pathname === '/oauth/authorize' && method === 'GET') {
    return authorize(request, env)
  }
  if (pathname === '/review-login') {
    return reviewLogin(request, env)
  }
  if (pathname === '/oauth/google' && method === 'POST') {
    return toGoogle(request, env)
  }
  if (pathname === '/oauth/callback' && method === 'GET') {
    const from = new URL(request.url)
    const rawState = from.searchParams.get('state')
    const write = await unseal(env.SEAL_KEY, rawState, 'gsc-write')
    if (write)
      return accountHandOff(env, '/account/properties/done', from.search)
    const web = await unseal(env.SEAL_KEY, rawState, 'web')
    if (web?.userId) {
      return accountHandOff(env, '/account/google/done', from.search)
    }
    return callback(request, env, (req, state) =>
      accountCallback(req, env, state),
    )
  }
  if (pathname === '/oauth/bing/callback' && method === 'GET') {
    return accountHandOff(
      env,
      '/account/bing/done',
      new URL(request.url).search,
    )
  }
  if (pathname === '/oauth/indexmysite/callback' && method === 'GET') {
    return indexMySiteHandOff(request, env)
  }
  // `seo login` and a linked CLI. See cli.ts.
  if (pathname === '/account/cli/start' && method === 'POST') {
    return startLogin(request, env)
  }
  if (pathname === '/account/cli/token' && method === 'POST') {
    return finishLogin(request, env)
  }
  if (pathname === '/account/cli/credentials' && method === 'GET') {
    return credentials(request, env)
  }
  if (pathname === '/account/cli/week' && method === 'GET') {
    return cliWeek(request, env)
  }
  if (pathname === '/account/cli/usage' && method === 'GET') {
    return cliUsage(request, env)
  }
  if (pathname.startsWith('/account/cli/indexmysite/')) {
    const link = await linkOf(request, env)
    if (!link) return unlinked()
    return cliSubmissions(
      request,
      env,
      link.userId,
      pathname.slice('/account/cli/indexmysite'.length),
    )
  }
  if (
    (pathname === '/account/cli/issues' ||
      pathname === '/account/cli/context') &&
    (method === 'GET' || method === 'PUT')
  ) {
    return cliStore(
      request,
      env,
      pathname === '/account/cli/issues' ? 'issues' : 'context',
    )
  }
  if (pathname === '/account/cli/testimonial' && method === 'GET') {
    return cliTestimonial(request, env)
  }
  if (pathname === '/account/cli/progress') {
    return cliProgress(request, env)
  }
  if (pathname === '/account/cli/account' && method === 'POST') {
    return cliAccount(
      request,
      env,
      (promise) => ctx.waitUntil(promise),
      TOOLS.find((tool) => tool.name === 'seo_account') as Tool,
    )
  }
  if (pathname === '/account/cli/logout' && method === 'POST') {
    return logout(request, env)
  }
  // Stripe's signed billing events, not a form on the account page.
  if (pathname === '/account/billing/webhook' && method === 'POST') {
    return stripeWebhook(request, env)
  }
  // The page an agent's connect link opens (connect.ts).
  if (pathname.startsWith('/account/connect/')) {
    return connectRoute(request, env, pathname)
  }
  if (pathname === '/account' || pathname.startsWith('/account/')) {
    return account(request, env, pathname, (promise) => ctx.waitUntil(promise))
  }
  if (pathname === '/oauth/token' && method === 'POST') {
    return token(request, env)
  }
  // Key setup lives in the site docs.
  if (pathname === '/mcp/keys' && method === 'GET') {
    return new Response(null, {
      status: 301,
      headers: { location: '/docs/keys' },
    })
  }
  // seo feedback from the CLI and the local MCP. See feedback.ts.
  // DataForSEO posts finished queued tasks here (queue-inbox.ts).
  if (pathname === POSTBACK_PATH && method === 'POST') {
    return postback(request, env)
  }
  if (pathname === '/mcp/feedback' && method === 'POST') {
    return cliFeedback(request, env)
  }
  if (pathname === '/mcp/examples') {
    if (method !== 'POST')
      return new Response(null, { status: 405, headers: { allow: 'POST' } })
    return serveExamples(request, env.SITE)
  }
  if (pathname === MCP_PATH || pathname === CHATGPT_MCP_PATH) {
    const userId = await userOf(request, env)
    if (!userId) return challenge(env, pathname)
    if (method !== 'POST') {
      return new Response(null, { status: 405, headers: { allow: 'POST' } })
    }
    const load = () =>
      Promise.all([
        accountsOf(env, userId),
        keysOf(env, userId),
        betaFlags(env, userId),
        hasWeeklyAudit(env, userId),
      ])
    // D1 sometimes fails a read for a moment (SQLITE_NOMEM, a lost
    // connection); these reads are safe to repeat once.
    const [accounts, keys, beta, weeklyAudit] = await load().catch(load)
    // A deleted person, or one with no Google account, signs in again.
    if (!accounts.some((item) => item.provider === 'google')) {
      return challenge(env, pathname)
    }
    // Keys sent as headers win over saved keys.
    const headers = new Headers(keys)
    for (const [name, value] of request.headers) headers.set(name, value)
    return withCheckout(pathname !== CHATGPT_MCP_PATH, () =>
      serveMcp(request, {
        env,
        userId,
        beta,
        weeklyAudit,
        directory: directory(env, accounts),
        headers,
        waitUntil: (promise) => ctx.waitUntil(promise),
      }),
    )
  }
  return new Response('Not found', { status: 404 })
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const pathname = localPath(env, new URL(request.url).pathname)
    const api =
      pathname !== '/mcp/keys' &&
      pathname !== '/account' &&
      !pathname.startsWith('/account/') &&
      !pathname.startsWith('/oauth/authorize') &&
      !pathname.startsWith('/oauth/google') &&
      pathname !== '/review-login' &&
      !pathname.startsWith('/oauth/callback') &&
      !pathname.startsWith('/oauth/bing/') &&
      !pathname.startsWith('/oauth/indexmysite/')
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors })
    }
    // A failure outside the tools, such as D1 being unavailable, answers
    // with a retryable 503 instead of Cloudflare's error 1101.
    const response = await route(request, env, ctx).catch((error) => {
      // Only the path's first part, so no token or id in a path is sent,
      // and a fixed list of methods, so the kinds stay few.
      const method = ['GET', 'POST'].includes(request.method)
        ? request.method
        : 'other'
      const where = `${method} /${(pathname.split('/')[1] ?? '').slice(0, 20)}`
      ctx.waitUntil(reportProblem(env, { kind: `request ${where}`, error }))
      return Response.json(
        {
          error: 'temporarily_unavailable',
          error_description: 'The server failed for a moment. Try again.',
        },
        {
          status: 503,
          headers: { 'retry-after': '5', 'cache-control': 'no-store' },
        },
      )
    })
    return api ? withCors(response) : response
  },
  // The weekly sign-up, failure and cost reports for Ian's Telegram, and
  // the hourly jobs (wrangler.jsonc triggers).
  async scheduled(controller, env, ctx) {
    // A job that throws is reported, once a day per job and error.
    const job = (name: string, work: Promise<unknown>) =>
      ctx.waitUntil(
        work.catch((error) =>
          reportProblem(env, { kind: `cron ${name}`, error }),
        ),
      )
    const at = controller.scheduledTime
    if (controller.cron === '17 * * * *') {
      job('start weekly audits', startDue(env, at))
      job('alerts', sendDueAlerts(env, at))
      job('weekly summaries', sendWeeklySummaries(env, at))
      job('first summaries', sendFirstSummaries(env, at))
      job('index roundups', sendIndexRoundups(env, at))
      job('Google update alerts', sendGoogleUpdateAlerts(env, at))
      job('cost check', checkCosts(env, at))
      job(
        'settle submissions',
        settleSubmissions(env, at).then(() => sendSubmissionResults(env, at)),
      )
      job('delete research', deleteExpiredResearch(env, at))
      job('delete expired oauth codes', deleteExpiredOAuthCodes(env, at))
      job('delete queue tasks', deleteOldQueueTasks(env, at))
      job('forget credit IPs', forgetCreditIps(env, at))
      job('welcome emails', sendWelcomeEmails(env, at))
      job('win-back emails', sendWinBackEmails(env, at))
      job('delete old runs', deleteOldRuns(env, at))
      job('audit orders', sendAuditOrders(env))
      return
    }
    const now = new Date(at)
    job('sign-up report', sendSignupReport(env, now))
    // The failure message goes to Telegram and to the maintainer's thread.
    const failures = failureReport(env.TELEMETRY_DB, now, env.DB)
    job(
      'failure report',
      sendTelegram(env, () => failures),
    )
    job(
      'failure report to Amp',
      failures.then((text) => sendWeeklyReport(env, text)),
    )
    job('cost report', sendCostReport(env, now))
  },
} satisfies ExportedHandler<Env>
