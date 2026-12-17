// Whether an agent can sign a person up, pay and start using the site on its
// own. This only matters for a site built to be used by agents, so the step
// runs only when the site publishes llms.txt, a Markdown copy or agent files.
// Everything here reads what the site publishes. It never creates an account.
import type { AgentPage } from '@seo/core/agent-page'
import { readJson } from '@seo/core/hosted'
import type { Fetched, ReadinessCheck, State } from './agent-readiness-steps.ts'
import { parsePublicUrl } from './page-signals.ts'
import type { SitemapFetcher } from './sitemap.ts'

type Read = Fetched & { page: AgentPage }

export type SelfServe = {
  mcp: {
    url: string
    status: number | null
    tools: string[]
  } | null
  // The protected resource metadata the MCP server points to, if any.
  resourceMetadata: string | null
  auth: {
    issuer: string
    registration: boolean
    metadataDocuments: boolean
    promptCreate: boolean
  } | null
  // An answer of 402 Payment Required, as x402 and machine payments send.
  pays402: boolean
}

const TIMEOUT = 8_000
const JSON_BYTES = 64_000

function safeUrl(value: unknown, base?: URL): URL | null {
  try {
    const url = parsePublicUrl(
      typeof value === 'string' && base
        ? new URL(value, base).toString()
        : value,
    )
    return url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

async function getJson(
  fetcher: SitemapFetcher,
  url: URL,
): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetcher(url.toString(), {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT),
    })
    if (!response.ok) {
      response.body?.cancel().catch(() => undefined)
      return null
    }
    const data = await readJson<unknown>(response, 'Agent file', {
      maxBytes: JSON_BYTES,
    })
    return data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function cardOf(text: string | undefined): {
  url: unknown
  tools: string[]
} {
  try {
    const card = JSON.parse(text ?? '') as {
      serverUrl?: unknown
      url?: unknown
      tools?: Array<{ name?: unknown }>
    }
    return {
      url: card.serverUrl ?? card.url,
      tools: (Array.isArray(card.tools) ? card.tools : [])
        .map((tool) => tool?.name)
        .filter((name): name is string => typeof name === 'string')
        .slice(0, 100),
    }
  } catch {
    return { url: undefined, tools: [] }
  }
}

// Whether the site looks built for agents. A heuristic, which the result
// says, from the files and copies a site adds only for agents.
export function agentFocused(state: State): boolean {
  return (
    state.markdown === true ||
    Boolean(state.home?.page?.markdownAlternate) ||
    state.files.some(
      (file) => file.found === true && file.name !== 'Commerce profile (UCP)',
    )
  )
}

// Follows the MCP server's sign-in the way an MCP client does, from its 401
// answer to the authorization server's metadata.
export async function probeSelfServe(
  fetcher: SitemapFetcher,
  home: URL,
  cardText: string | undefined,
): Promise<SelfServe> {
  const card = cardOf(cardText)
  const result: SelfServe = {
    mcp: null,
    resourceMetadata: null,
    auth: null,
    pays402: false,
  }
  const mcpUrl = safeUrl(card.url, home) ?? new URL('/mcp', home)
  let challenge = ''
  try {
    const response = await fetcher(mcpUrl.toString(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'seoskill-agent-readiness', version: '1' },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    })
    response.body?.cancel().catch(() => undefined)
    challenge = response.headers.get('www-authenticate') ?? ''
    result.pays402 =
      response.status === 402 || response.headers.has('payment-required')
    const looksLikeMcp =
      cardText !== undefined ||
      response.status === 401 ||
      /json|event-stream/i.test(response.headers.get('content-type') ?? '')
    if (looksLikeMcp)
      result.mcp = {
        url: mcpUrl.toString(),
        status: response.status,
        tools: card.tools,
      }
  } catch {
    if (cardText !== undefined)
      result.mcp = { url: mcpUrl.toString(), status: null, tools: card.tools }
  }
  if (result.mcp?.status !== 401) return result

  const pointed = /resource_metadata="([^"]+)"/i.exec(challenge)?.[1]
  const path = mcpUrl.pathname === '/' ? '' : mcpUrl.pathname
  const candidates = [
    pointed ? safeUrl(pointed, mcpUrl) : null,
    new URL(`/.well-known/oauth-protected-resource${path}`, mcpUrl),
    new URL('/.well-known/oauth-protected-resource', mcpUrl),
  ].filter((url): url is URL => Boolean(url))
  let resource: Record<string, unknown> | null = null
  for (const url of candidates) {
    resource = await getJson(fetcher, url)
    if (resource) {
      result.resourceMetadata = url.toString()
      break
    }
  }
  const servers = resource?.authorization_servers
  const issuer = safeUrl(Array.isArray(servers) ? servers[0] : undefined)
  if (!issuer) return result
  const issuerPath = issuer.pathname === '/' ? '' : issuer.pathname
  let metadata: Record<string, unknown> | null = null
  for (const well of ['oauth-authorization-server', 'openid-configuration']) {
    metadata = await getJson(
      fetcher,
      new URL(`/.well-known/${well}${issuerPath}`, issuer),
    )
    if (metadata) break
  }
  if (!metadata) return result
  const prompts = metadata.prompt_values_supported
  result.auth = {
    issuer: issuer.toString(),
    registration: typeof metadata.registration_endpoint === 'string',
    metadataDocuments: metadata.client_id_metadata_document_supported === true,
    promptCreate: Array.isArray(prompts) && prompts.includes('create'),
  }
  return result
}

// Links in the guide, by their words or address. A mention in passing,
// such as "compare pricing", is not a way in.
const LINK = /\[([^\]]{0,200})\]\(([^)\s]{1,500})\)/g
const SIGNUP =
  /sign ?up|sign-up|create (?:an |your )?account|register|get started|start (?:for )?free|free trial/i
const PAY = /pricing|\bplans\b|upgrade|subscri|billing|checkout/i

function links(text: string): string[] {
  return [...text.matchAll(LINK)].map((match) => `${match[1]} ${match[2]}`)
}

const PAY_TOOL = /upgrade|checkout|subscri|billing|purchase|buy|payment/i

// The step's checks. `sells` is whether the site shows anything to pay for.
export function selfServeChecks(
  state: State,
  pages: Read[],
  sells: boolean,
  store: boolean,
): ReadinessCheck[] {
  const self = state.selfServe
  if (!self) return []
  const checks: ReadinessCheck[] = []
  const llms = state.files.find((file) => file.name === 'llms.txt')
  const guide = llms?.found ? (llms.text ?? '') : (state.markdownText ?? '')
  const where = llms?.found ? 'llms.txt' : 'Your Markdown copy'
  if (guide) {
    const found = links(guide)
    const signup = found.some((link) => SIGNUP.test(link))
    const pay = found.some((link) => PAY.test(link))
    checks.push(
      signup && (pay || !sells)
        ? {
            level: 'pass',
            title: `${where} links to sign-up${sells ? ' and your plans' : ''}`,
            detail:
              'An agent reading it knows where to start without clicking around.',
            page: llms?.found ? llms.url : undefined,
          }
        : {
            level: 'warn',
            title: `${where} doesn't link to ${signup ? 'your plans' : sells && !pay ? 'sign-up or your plans' : 'sign-up'}`,
            detail:
              'Add a short section for agents with where to create an account, what each plan costs and how to upgrade.',
            page: llms?.found ? llms.url : undefined,
          },
    )
  }
  if (sells && state.markdownText !== null && state.markdownText !== undefined)
    checks.push(
      /[$€£]\s?\d/.test(state.markdownText)
        ? {
            level: 'pass',
            title: 'Your Markdown copy shows prices',
            detail: 'An agent can quote the cost before it asks the person.',
          }
        : {
            level: 'warn',
            title: 'Your Markdown copy shows no prices',
            detail: 'Agents that read the Markdown copy see no cost to quote.',
          },
    )

  if (self.mcp) {
    const auth = self.auth
    if (self.mcp.status === 401 && auth)
      checks.push(
        auth.registration || auth.metadataDocuments
          ? {
              level: 'pass',
              title: 'Any MCP client can connect without setup',
              detail:
                'Your MCP server points to its sign-in, which lets new clients register themselves. The person approves once.',
              page: self.mcp.url,
            }
          : {
              level: 'warn',
              title: 'MCP clients need setup before they connect',
              detail:
                'Your sign-in has no dynamic client registration or client metadata documents, so each client needs a developer to register it first.',
              page: self.mcp.url,
            },
        auth.promptCreate
          ? {
              level: 'pass',
              title: 'Connecting can create the account',
              detail:
                'Your sign-in lists prompt=create, so an agent can sign the person up as it connects.',
            }
          : {
              level: 'warn',
              title: 'Connecting needs an existing account',
              detail:
                'Support prompt=create on your sign-in and list it in prompt_values_supported. Then an agent sends the person one link to confirm instead of a sign-up form.',
            },
      )
    else if (self.mcp.status === 401)
      checks.push({
        level: 'warn',
        title: "Your MCP server doesn't say where to sign in",
        detail:
          'It answers 401 without OAuth details an agent can follow, so a person has to set up the connection by hand.',
        page: self.mcp.url,
      })
    else
      checks.push({
        level: 'info',
        title: 'Found an MCP server',
        detail: self.mcp.status
          ? `It answered HTTP ${self.mcp.status} without asking an agent to sign in.`
          : "Your MCP card lists it, but it didn't answer us.",
        page: self.mcp.url,
      })
  }

  if (sells) {
    const ways = [
      ...(self.mcp?.tools.filter((tool) => PAY_TOOL.test(tool)) ?? []).map(
        (tool) => `the ${tool} MCP tool`,
      ),
      ...(pages.some((item) =>
        item.page.payLinks.some((link) => link.hosted && !link.account),
      )
        ? ['a hosted checkout link']
        : []),
      ...state.files
        .filter((file) => file.found === true && /ACP|UCP/.test(file.name))
        .map((file) => file.name),
      ...(self.pays402 ? ['a 402 payment answer'] : []),
    ]
    const api =
      Boolean(self.mcp) ||
      state.files.some((file) => file.found && file.name === 'API catalog')
    checks.push(
      ways.length
        ? {
            level: 'pass',
            title: "Agents can pay without your site's pages",
            detail: `Through ${ways.slice(0, 3).join(', ')}.`,
          }
        : {
            level: 'warn',
            title: "Agents have to use your site's pages to pay",
            detail: store
              ? 'Publish a UCP profile through Google Merchant Center or an ACP checkout, so agents can buy without clicking through your store.'
              : api
                ? 'Add an MCP tool or API call that returns a Stripe Checkout link the person approves in one tap. For pay per call, x402 or Stripe machine payments let agents pay with no account.'
                : 'Offer a hosted checkout link, such as Stripe Checkout, that works before sign-up.',
          },
    )
  }
  return checks
}
