import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import {
  AUDIT_TOOLS,
  CLI_LINK,
  commandErrorFrom,
  exampleInput,
  foundQuestion,
  MCP_INSTRUCTIONS,
  MCP_SERVER_INFO,
  NO_CHECKOUT_NOTE,
  pageExample,
  SHARED_TOOLS,
  type SharedTool,
  SKILL_RESOURCE,
  testimonialAsk,
  toolAnnotations,
  withoutCheckout,
} from '@seo/core/commands'
import { SEO_VERSION } from '@seo/core/hosted'
import { z } from 'zod'
// The same skills/seo/SKILL.md that `npx skills add` installs, bundled as
// text by the Text rule in wrangler.jsonc.
import skill from '../../../skills/seo/SKILL.md'
import {
  type PaymentProblem,
  paymentNoticeForAgent,
  paymentProblem,
} from './billing.ts'
import { checkoutOn } from './checkout.ts'
import { reportFailure } from './feedback.ts'
import { claimFoundQuestion } from './found.ts'
import { isBingBlip } from './google.ts'
import { chargedBy, includedOn, ownKey } from './included.ts'
import { ownKeyRefusal, refusalMessage } from './own-key.ts'
import {
  inputShape,
  internalReason,
  isTimeout,
  OUR_SIDE,
  type RunFailure,
  recordFailedRun,
} from './runs.ts'
import { runShared } from './shared-tool.ts'
import { countRun } from './telemetry.ts'
import { claimTestimonialAsk } from './testimonial.ts'
import { internalLinksTool } from './tool-internal-links.ts'
import { hostedExamples } from './tools/deps.ts'
import { type Tool, type ToolContext, ToolError } from './tools/registry.ts'

// The shared tools from core, run with the person's linked accounts and keys.
function sharedTool(shared: SharedTool): Tool {
  return {
    name: shared.name,
    writes: shared.writes,
    title: shared.title,
    description: shared.description,
    input: shared.input,
    run: async (context, input) =>
      (await runShared(shared, context, input)).text,
  }
}

// seo_internal_links runs on this server's own cloud crawl
// (tool-internal-links.ts), so it is defined here, not in core.
export const TOOLS: Tool[] = [
  ...SHARED_TOOLS.map(sharedTool),
  internalLinksTool,
]

// The tools for one request: seo_report and seo_index with the weekly site
// audit for an account that has it, and seo_account without the options
// that buy or pay where checkout is off (checkout.ts).
function toolsFor(audit: boolean): Tool[] {
  const shared = audit ? AUDIT_TOOLS : SHARED_TOOLS
  return [
    ...(checkoutOn() ? shared : withoutCheckout(shared)).map(sharedTool),
    internalLinksTool,
  ]
}

// Which research keys this person saved, so the agent asks for a missing
// key before it calls seo_research instead of after the call fails.
function savedKeys(env: Env, headers: Headers): string {
  const saved = [
    headers.get('x-dataforseo-login') && 'dataforseo',
    headers.get('x-ahrefs-key') && 'ahrefs',
  ].filter(Boolean)
  if (includedOn(env) && !ownKey(headers)) {
    return `Research runs on SEO Skill's DataForSEO account and uses this account's plan usage (or its free credit); seo_sites shows what's left.${
      saved.length
        ? ' An Ahrefs key is saved too: seo_research without provider uses it for the actions Ahrefs offers, and provider dataforseo uses the plan usage.'
        : ''
    } Never quote a dollar cost for research here, including the DataForSEO prices in seo_research's description and in report guidance: they are for people with their own DataForSEO key. Say research uses the plan's usage instead. When usage runs out, seo_research returns USAGE_LIMIT with what to do next; the free tools keep working. A person with their own DataForSEO account can save its key through seo_account with connect "dataforseo", and research then runs on it instead.`
  }
  return saved.length
    ? `Research keys saved: ${saved.join(', ')}. seo_research with another provider needs that key saved first.`
    : `No research key is saved, so seo_research fails until the person saves a DataForSEO or Ahrefs key. Ask them first, then call seo_account with connect "dataforseo" or "ahrefs" for a link where they type it.`
}

const instructions = (env: Env, headers: Headers) => `${MCP_INSTRUCTIONS}
${savedKeys(env, headers)}
seo_internal_links runs on this server for a site in the person's Search Console and needs a plan. Crawls run on a machine with the open-source CLI, not on this server. ${CLI_LINK} Then run, for example, \`npx -y seo crawl https://example.com --json\`. When a Google account, Bing, Index My Site or a key is missing, call seo_account with connect: it returns a link for the person to open, where they sign in or type the key. Never ask for a key, password or token in the chat. Run the same call again once they're done. This server keeps those sign-ins and keys, encrypted, and report data only for sites in the weekly site audit.${
  checkoutOn() ? '' : `\n${NO_CHECKOUT_NOTE}`
}`

// The package version, so clients and logs show which release is live.
const SERVER_INFO = { ...MCP_SERVER_INFO, version: SEO_VERSION }

// The static server card at /.well-known/mcp/server-card.json, so
// directories such as Smithery can list the tools without signing in.
export function serverCard(): Response {
  return Response.json({
    serverInfo: SERVER_INFO,
    authentication: { required: true, schemes: ['oauth2'] },
    tools: TOOLS.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: z.toJSONSchema(tool.input, { io: 'input' }),
      annotations: toolAnnotations(tool),
    })),
    resources: [SKILL_RESOURCE],
    prompts: [],
  })
}

// A new stateless server for each request, with JSON responses.
export async function serveMcp(
  request: Request,
  context: ToolContext,
): Promise<Response> {
  const server = new McpServer(SERVER_INFO, {
    instructions: instructions(context.env, context.headers),
  })
  const { name, uri, ...meta } = SKILL_RESOURCE
  server.registerResource(name, uri, meta, async (url) => ({
    contents: [{ uri: url.href, mimeType: meta.mimeType, text: skill }],
  }))
  // A failed plan payment, read alongside a tool call (not on initialize or
  // tools/list), so the agent can tell the person before the plan ends.
  let payment: Promise<PaymentProblem | null> | undefined
  for (const tool of toolsFor(context.weeklyAudit)) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input.shape,
        annotations: { title: tool.title, ...toolAnnotations(tool) },
      },
      async (input: unknown): Promise<CallToolResult> => {
        const count = (failure: RunFailure) =>
          context.waitUntil(
            countRun(context.env, {
              userId: context.userId,
              tool: tool.name,
              args: input as Record<string, unknown> | undefined,
              userAgent: context.headers.get('user-agent'),
              failure,
            }),
          )
        payment ??= paymentProblem(context.env, context.userId).catch(
          () => null,
        )
        try {
          const result = await tool.run(context, input)
          count(null)
          // The first result a new account's agent gets opens with the
          // one-time question about how it found SEO Skill.
          // seo_next and seo_report end with the one testimonial ask, once
          // the account has a measured win.
          // Where checkout is off (the ChatGPT directory plugin), results
          // carry neither ask: its rules ban asks the person didn't make.
          const asks = checkoutOn()
          const [problem, ask, win] = await Promise.all([
            payment,
            asks &&
              claimFoundQuestion(context.env, context.userId).catch(
                () => false,
              ),
            asks && (tool.name === 'seo_next' || tool.name === 'seo_report')
              ? claimTestimonialAsk(context.env, context.userId, 'agent').catch(
                  () => null,
                )
              : null,
          ])
          const asked = ask
            ? `${foundQuestion('seo_account {"found": "<answer>"}')}\n\n${result}`
            : result
          const text = win ? `${asked}\n\n${testimonialAsk(win, false)}` : asked
          return {
            content: [
              {
                type: 'text',
                text: problem
                  ? `${text}\n\n${paymentNoticeForAgent(problem, checkoutOn())}`
                  : text,
              },
            ],
          }
        } catch (thrown) {
          // Core errors (from the shared Google calls) report like tool errors.
          const error = commandErrorFrom(thrown)
          const known = error instanceof ToolError
          // DataForSEO refused the person's own key for a reason on their
          // DataForSEO account: theirs to change, not ours to report.
          const refusal =
            known && ownKey(context.headers)
              ? ownKeyRefusal(error.reason)
              : null
          if (refusal) {
            count('NO_ACCESS')
            return {
              content: [
                {
                  type: 'text',
                  text: `Error NO_ACCESS: ${refusalMessage(refusal)}`,
                },
              ],
              isError: true,
            }
          }
          const code = known ? error.code : 'INTERNAL'
          count(code)
          if (!known) console.error(tool.name, error)
          const ourSide = OUR_SIDE.includes(code)
          const reason = known ? error.reason : internalReason(error)
          const shape = inputShape(input)
          const charged = chargedBy(context)
          // A first timeout is Google being slow: the agent calls again, and
          // only a repeat within minutes is reported.
          const repeat = ourSide
            ? await recordFailedRun(context.env, {
                userId: context.userId,
                tool: tool.name,
                error: code,
                reason,
                shape,
                charged,
              }).catch((failed) => {
                console.error('failed run', failed)
                return true
              })
            : false
          const retry = ourSide && isTimeout(reason) && !repeat
          const reported = ourSide && !retry
          // hostedBing has already counted a Bing blip and sends it only
          // when it repeats, so a second report here would undo that.
          if (reported && !isBingBlip(reason)) {
            context.waitUntil(
              reportFailure(context.env, context.headers, {
                userId: context.userId,
                tool: tool.name,
                code,
                reason,
                shape,
                charged,
                repeat: repeat && isTimeout(reason),
              }).catch((failed) => console.error('failure report', failed)),
            )
          }
          return {
            content: [
              {
                type: 'text',
                text: `${
                  known
                    ? `Error ${error.code}: ${error.message}${
                        error.code === 'NO_KEY'
                          ? ' Call seo_account with connect and the provider this names (dataforseo, ahrefs, typesafe, clicky or simple_analytics): it returns a link where the person types the key. Never ask for a key in the chat.'
                          : ''
                      }`
                    : 'Error INTERNAL: the tool failed on our side.'
                }${
                  retry
                    ? ' Call this tool again now, as the error says, and do not send seo_feedback: a second timeout is reported automatically.'
                    : ''
                }${
                  reported
                    ? ' This failed on our side or a provider’s, not because of anything the person did. It has been reported to the maintainer automatically, so do not send seo_feedback about it. Tell the person, then try again once; if it fails again, try later.'
                    : ''
                }`,
              },
            ],
            isError: true,
          }
        }
      },
    )
  }
  return respond(server, request)
}

// This server only receives the public asset binding. It has no account,
// live URL reader, or access to the signed-in tool registry.
export function serveExamples(request: Request, site: Env['SITE']) {
  const server = new McpServer({ ...SERVER_INFO, name: 'seo-examples' })
  server.registerTool(
    'seo_lint',
    {
      title: 'Find a free page example',
      description:
        'Plan or review a page with SEOFOMO examples by Aleyda Solis. Start with the outline. Request a numbered label for advice and sources. Use your own facts.',
      inputSchema: z.strictObject(exampleInput),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ example, detail }) => {
      const result = await pageExample(example, detail, hostedExamples(site))
      return { content: [{ type: 'text', text: result.text }] }
    },
  )
  return respond(server, request)
}

async function respond(server: McpServer, request: Request) {
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  return transport.handleRequest(request)
}
