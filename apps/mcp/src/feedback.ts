import {
  CommandError,
  cleanFeedback,
  commandErrorFrom,
  type FeedbackReport,
} from '@seo/core/commands'
import { SEO_VERSION } from '@seo/core/hosted'
import { linkOf } from './cli.ts'
import { clientNameOf } from './oauth.ts'
import { fixedReason, OUR_SIDE, payingSql } from './runs.ts'
import { userAgentOf } from './signup.ts'
import { accountsOf } from './store.ts'

// seo_feedback: a bug or idea about SEO Skill from an agent, forwarded to
// the maintainer's Amp webhook (FEEDBACK_WEBHOOK_URL), which posts it into
// a thread for review. Nothing is kept here except today's count per
// sender, hashed (migrations/0022). The hosted MCP sends the account's
// email; the CLI and the local MCP post to /mcp/feedback, with the
// account's email when the machine is linked and anonymously otherwise.

// Reports a day from one account or IP address, and from everyone.
const PER_SENDER = 10
const PER_DAY = 100
const BODY_MAX = 16_000

type Sender = { account: { id: string; email: string | null } | null }

const day = () => new Date().toISOString().slice(0, 10)

async function hash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

// Counts one report for the sender and for the day, and refuses one over
// either cap.
async function count(env: Env, sender: string): Promise<void> {
  const today = day()
  const key = await hash(`${sender}:${today}`)
  const add = (who: string) =>
    env.DB.prepare(
      `INSERT INTO feedback_counts (day, sender, n) VALUES (?1, ?2, 1)
       ON CONFLICT (day, sender) DO UPDATE SET n = n + 1 RETURNING n`,
    ).bind(today, who)
  const [mine, all] = await env.DB.batch<{ n: number }>([
    add(key),
    add('*'),
    env.DB.prepare('DELETE FROM feedback_counts WHERE day < ?1').bind(today),
  ])
  if (
    (mine?.results[0]?.n ?? 0) > PER_SENDER ||
    (all?.results[0]?.n ?? 0) > PER_DAY
  ) {
    throw new CommandError(
      'RATE_LIMITED',
      'Too much feedback today. Try again tomorrow, or open an issue at https://github.com/iannuttall/seo/issues.',
    )
  }
}

async function emailOf(env: Env, userId: string): Promise<string | null> {
  const first = (await accountsOf(env, userId)).find(
    (account) => account.provider === 'google',
  )
  return first?.label.includes('@') ? first.label : null
}

async function forward(
  env: Env,
  report: FeedbackReport,
  from: Sender & {
    surface: 'hosted' | 'cli'
    client: string | null
    version: string
  },
): Promise<void> {
  if (!env.FEEDBACK_WEBHOOK_URL) {
    throw new CommandError(
      'PROVIDER_ERROR',
      'Feedback is not set up on this server. Open an issue at https://github.com/iannuttall/seo/issues instead.',
    )
  }
  const id = crypto.randomUUID()
  const response = await fetch(env.FEEDBACK_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': id },
    body: JSON.stringify({
      type: 'seo_feedback',
      id,
      sent_at: new Date().toISOString(),
      ...report,
      surface: from.surface,
      client: from.client,
      version: from.version,
      account: from.account,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!response?.ok) {
    throw new CommandError(
      'PROVIDER_ERROR',
      'The feedback could not be sent. Try again in a minute.',
    )
  }
}

// A hosted tool run that failed on our side or a provider's (OUR_SIDE in
// runs.ts), reported by the server itself so the agent need not send
// seo_feedback. Once a day per tool, error code and version, counted apart
// from people's own reports. Only the tool, the code, the error's fixed
// reason (such as "HTTP 503"), the input's shape, what the run charged and
// the account: never the error message, the site or anything typed in,
// since provider errors can name a site. The server keeps no logs; each
// failed run is also kept in failed_runs (runs.ts).
//
// A research provider that did not answer in time (call in
// dataforseo-api.ts) is usually a passing blip, so it is counted apart and
// sent on the PROVIDER_BLIPS-th of a day, like Bing's (google.ts).
const PROVIDER_BLIPS = 3
const isProviderTimeout = (reason: string | undefined): boolean =>
  Boolean(reason && /^(?:dataforseo|ahrefs) did not answer within/.test(reason))

export async function reportFailure(
  env: Env,
  headers: Headers,
  input: {
    userId: string
    tool: string
    code: string
    reason?: string | undefined
    // What the run asked for, without a site (runs.ts inputShape), and
    // what it charged in micro-USD.
    shape: string
    charged: number
    // A timeout that came on the retry of an earlier one.
    repeat: boolean
  },
): Promise<void> {
  const today = day()
  const blip = isProviderTimeout(input.reason)
  const [first] = await env.DB.batch<{ n: number }>([
    env.DB.prepare(
      `INSERT INTO feedback_counts (day, sender, n) VALUES (?1, ?2, 1)
       ON CONFLICT (day, sender) DO UPDATE SET n = n + 1 RETURNING n`,
    ).bind(
      today,
      await hash(
        `auto:${input.tool}:${input.code}${blip ? ':timeout' : ''}:${SEO_VERSION}:${today}`,
      ),
    ),
    env.DB.prepare('DELETE FROM feedback_counts WHERE day < ?1').bind(today),
  ])
  if (first?.results[0]?.n !== (blip ? PROVIDER_BLIPS : 1)) return
  await forward(
    env,
    {
      summary: `Automatic report: ${input.tool} failed with ${input.code}`,
      details: `The hosted server reported this itself when ${input.tool} failed with ${input.code} on ${SEO_VERSION}. ${input.reason ? `Reason: ${input.reason}.` : 'No reason was recorded.'} Asked for: ${input.shape || 'no input'}. The account pays: ${await payingOf(env, input.userId)}. Charged: ${input.charged ? `$${(input.charged / 1_000_000).toFixed(4)}` : 'nothing'}. ${input.repeat ? 'It timed out again when the agent retried a timeout from the last 15 minutes; first timeouts are not reported. ' : ''}${blip ? `This is timeout number ${PROVIDER_BLIPS} of ${input.tool} today on this version, so it is more than a passing blip; fewer in a day are counted, not sent. ` : ''}This is the first automatic report of ${input.tool} with ${input.code} on this version today, from any account; later ones today are counted but not sent, and the weekly message lists every account it hit.`,
      tool: input.tool,
    },
    {
      surface: 'hosted',
      client:
        (
          (await clientNameOf(env, headers)) ?? headers.get('user-agent')
        )?.slice(0, 200) ?? null,
      version: SEO_VERSION,
      account: { id: input.userId, email: await emailOf(env, input.userId) },
    },
  )
}

// What the account pays (runs.ts payingSql), for the reports.
async function payingOf(env: Env, userId: string): Promise<string> {
  const row = await env.DB.prepare(`SELECT ${payingSql('?1')} AS paying`)
    .bind(userId)
    .first<{ paying: string }>()
  return row?.paying ?? 'free'
}

// Reports sent every time, for money a person may have lost, a day per
// kind and code, so an outage cannot flood the thread.
const ALWAYS_PER_DAY = 20

// A failure outside a tool call, reported by the server itself: a request
// or cron job that threw, a background run that failed, or a billing step
// that failed. The first of each kind and error a day on this version is
// sent; later ones are counted in problems (migrations/0039) for the weekly
// message. always sends each one, up to ALWAYS_PER_DAY, for a charge that
// may have taken a person's money without adding it. Errors in the
// person's setup (a CommandError such as NO_ACCESS) are not bugs and are
// left out. Only the error's fixed reason (runs.ts fixedReason), never its
// message, and the account, what it pays and what the run charged. Never
// throws.
export async function reportProblem(
  env: Env,
  input: {
    // Where it failed, from a fixed list in the code, such as "weekly crawl".
    kind: string
    error: unknown
    userId?: string | undefined
    // In micro-USD.
    charged?: number
    always?: boolean
    // Send on this many a day instead of the first, for a provider's
    // passing errors, so one blip is only counted.
    after?: number
  },
): Promise<void> {
  console.error(input.kind, input.error)
  const error = commandErrorFrom(input.error)
  if (error instanceof CommandError && !OUR_SIDE.includes(error.code)) return
  try {
    const reason = fixedReason(error)
    const today = day()
    const counted = await env.DB.prepare(
      `INSERT INTO problems (day, kind, code, version, n) VALUES (?1, ?2, ?3, ?4, 1)
       ON CONFLICT (day, kind, code, version) DO UPDATE SET n = n + 1
       RETURNING n`,
    )
      .bind(today, input.kind, reason, SEO_VERSION)
      .first<{ n: number }>()
    const n = counted?.n ?? 0
    const after = input.after ?? 1
    if (!(n === after || (input.always && n <= ALWAYS_PER_DAY))) return
    const paying = input.userId ? await payingOf(env, input.userId) : null
    const charged = input.charged
      ? ` Charged: $${(input.charged / 1_000_000).toFixed(4)}.`
      : ''
    await forward(
      env,
      {
        summary: `Automatic report: ${input.kind} failed (${reason})`,
        details: `The hosted server reported this itself when ${input.kind} failed on ${SEO_VERSION}. Reason: ${reason}.${paying ? ` The account pays: ${paying}.` : ' No account.'}${charged}${input.always ? ` A charge may have taken this person's money without adding it to their usage: check Stripe and credit them. Each one is sent, up to ${ALWAYS_PER_DAY} a day; this is number ${n} today.` : after > 1 ? ` This is number ${after} today on this version, so it is more than a passing blip; fewer in a day, and later ones today, are counted, not sent, and the weekly message has the count.` : ' This is the first today on this version; later ones today are counted, not sent, and the weekly message has the count.'}`,
        tool: input.kind.slice(0, 40).replace(/[^\w -]/g, ' '),
      },
      {
        surface: 'hosted',
        client: null,
        version: SEO_VERSION,
        account: input.userId
          ? { id: input.userId, email: await emailOf(env, input.userId) }
          : null,
      },
    )
  } catch (failed) {
    console.error('problem report', failed)
  }
}

// A testimonial, a no or a withdrawal (testimonial.ts), sent to the thread
// the day it arrives so Ian can review it.
export async function sendTestimonialNote(
  env: Env,
  userId: string,
  summary: string,
  details: string,
): Promise<void> {
  await forward(
    env,
    { summary, details },
    {
      surface: 'hosted',
      client: null,
      version: SEO_VERSION,
      account: { id: userId, email: await emailOf(env, userId) },
    },
  )
}

// The weekly failure message (failure-report.ts), also sent to the thread.
export function sendWeeklyReport(env: Env, text: string): Promise<void> {
  return forward(
    env,
    { summary: 'Weekly failure summary', details: text },
    { surface: 'hosted', client: null, version: SEO_VERSION, account: null },
  )
}

// From the hosted MCP's seo_feedback.
export async function hostedFeedback(
  env: Env,
  userId: string,
  // The MCP client's registered name, else its user agent.
  client: string | null,
  report: FeedbackReport,
): Promise<void> {
  await count(env, `u:${userId}`)
  await forward(env, cleanFeedback(report), {
    surface: 'hosted',
    client: client?.slice(0, 200) ?? null,
    version: SEO_VERSION,
    account: { id: userId, email: await emailOf(env, userId) },
  })
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

// POST /mcp/feedback from the CLI and the local MCP.
export async function cliFeedback(
  request: Request,
  env: Env,
): Promise<Response> {
  const text = await request.text()
  if (text.length > BODY_MAX) {
    return json({ error: 'invalid_input', message: 'Too long.' }, 400)
  }
  let body: Record<string, unknown>
  let report: FeedbackReport
  try {
    body = JSON.parse(text)
    report = cleanFeedback(body)
  } catch (thrown) {
    return json(
      {
        error: 'invalid_input',
        message:
          thrown instanceof CommandError ? thrown.message : 'Not valid JSON.',
      },
      400,
    )
  }
  const link = await linkOf(request, env)
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const userAgent = userAgentOf(request)
  const agent =
    typeof body.agent === 'string' && /^[\w.-]{1,40}$/.test(body.agent)
      ? body.agent
      : null
  try {
    await count(env, link ? `u:${link.userId}` : `ip:${ip}`)
    await forward(env, report, {
      surface: 'cli',
      client: agent,
      version: userAgent?.match(/^seo\/([\w.+-]{1,40})/)?.[1] ?? 'unknown',
      account: link
        ? { id: link.userId, email: await emailOf(env, link.userId) }
        : null,
    })
  } catch (thrown) {
    if (thrown instanceof CommandError && thrown.code === 'RATE_LIMITED') {
      return json({ error: 'rate_limited', message: thrown.message }, 429)
    }
    throw thrown
  }
  return json({ sent: true })
}
