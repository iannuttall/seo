// The crawler IP checker: is this address really the bot its user agent
// claims? It matches the address against every IP list the crawlers' owners
// publish (src/lib/bots.ts), then runs the reverse and forward DNS check the
// owners document, through Cloudflare's DNS over HTTPS. The lists are read
// live, cached for an hour, so the answer follows the owner's current file.
import { readJson } from '@seo/core/hosted'
import {
  BOT_FAMILIES,
  type BotFamily,
  CLOUD_OWNERS,
  CRAWLERS,
  FAMILY_OWNER,
  IP_SOURCES,
  type IpSource,
  isBotFamily,
  possessive,
  REVERSE_DNS,
} from '../../src/lib/bots.ts'
import { jsonResponse } from './http.ts'
import { readRequest, ToolInputError } from './serp-preview.ts'
import { isBrowserRequestFromSameSite } from './sitemap.ts'

export const BOT_IP_LIMITS = Object.freeze({
  listBytes: 1_000_000,
  listCacheSeconds: 3_600,
  timeoutMilliseconds: 8_000,
})

type Address = { version: 4 | 6; value: bigint; text: string }
type Prefix = { version: 4 | 6; value: bigint; bits: number; text: string }

function parseIpv4(text: string): bigint | undefined {
  const parts = text.split('.')
  if (parts.length !== 4) return undefined
  let value = 0n
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return undefined
    value = (value << 8n) | BigInt(part)
  }
  return value
}

function parseIpv6(text: string): bigint | undefined {
  let head = text
  let tail4: bigint | undefined
  const lastColon = text.lastIndexOf(':')
  if (text.includes('.') && lastColon >= 0) {
    tail4 = parseIpv4(text.slice(lastColon + 1))
    if (tail4 === undefined) return undefined
    head = `${text.slice(0, lastColon + 1)}0:0`
  }
  const halves = head.split('::')
  if (halves.length > 2) return undefined
  const groups = (part: string) => (part ? part.split(':') : [])
  const left = groups(halves[0] ?? '')
  const right = halves.length === 2 ? groups(halves[1] ?? '') : []
  const missing = 8 - left.length - right.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return undefined
  const all = [
    ...left,
    ...Array(halves.length === 2 ? missing : 0).fill('0'),
    ...right,
  ]
  let value = 0n
  for (const group of all) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return undefined
    value = (value << 16n) | BigInt(Number.parseInt(group, 16))
  }
  if (tail4 !== undefined) value = (value & ~0xffffffffn) | tail4
  return value
}

export function parseAddress(input: unknown): Address | undefined {
  if (typeof input !== 'string') return undefined
  const text =
    input
      .trim()
      .replace(/^\[|\]$/g, '')
      .split('%')[0] ?? ''
  if (!text || text.length > 64) return undefined
  const v4 = parseIpv4(text)
  if (v4 !== undefined) return { version: 4, value: v4, text }
  const v6 = text.includes(':') ? parseIpv6(text) : undefined
  return v6 === undefined
    ? undefined
    : { version: 6, value: v6, text: text.toLowerCase() }
}

export function parsePrefix(text: string): Prefix | undefined {
  const [ip, bitsText] = text.trim().split('/')
  const address = parseAddress(ip)
  if (!address) return undefined
  const width = address.version === 4 ? 32 : 128
  const bits = bitsText === undefined ? width : Number(bitsText)
  if (!Number.isInteger(bits) || bits < 0 || bits > width) return undefined
  return {
    version: address.version,
    value: address.value,
    bits,
    text: text.trim(),
  }
}

export function inPrefix(address: Address, prefix: Prefix): boolean {
  if (address.version !== prefix.version) return false
  const width = BigInt(address.version === 4 ? 32 : 128)
  const shift = width - BigInt(prefix.bits)
  return address.value >> shift === prefix.value >> shift
}

// The prefixes in an owner's list: Google, Bing, OpenAI, Anthropic, Apple,
// Perplexity, Amazon and Ahrefs all use { prefixes: [{ ipv4Prefix }] }, and
// Amazon leaves the /32 off single addresses.
export function listPrefixes(data: unknown): Prefix[] {
  const prefixes = (data as { prefixes?: unknown })?.prefixes
  if (!Array.isArray(prefixes)) return []
  const out: Prefix[] = []
  for (const entry of prefixes) {
    const row = entry as Record<string, unknown>
    const value = row?.ipv4Prefix ?? row?.ipv6Prefix
    if (typeof value !== 'string') continue
    const prefix = parsePrefix(value)
    if (prefix) out.push(prefix)
  }
  return out
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>

async function readList(
  source: IpSource,
  fetcher: Fetcher,
): Promise<Prefix[] | undefined> {
  try {
    const response = await fetcher(source.url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(BOT_IP_LIMITS.timeoutMilliseconds),
      cf: { cacheEverything: true, cacheTtl: BOT_IP_LIMITS.listCacheSeconds },
    } as RequestInit)
    if (!response.ok) {
      await response.body?.cancel()
      return undefined
    }
    const prefixes = listPrefixes(
      await readJson(response, source.url, {
        maxBytes: BOT_IP_LIMITS.listBytes,
      }),
    )
    return prefixes.length ? prefixes : undefined
  } catch {
    return undefined
  }
}

// The name DNS gives for an address, as in `host 66.249.66.1`.
export function reverseName(address: Address): string {
  if (address.version === 4) {
    const bytes = [24n, 16n, 8n, 0n].map(
      (shift) => (address.value >> shift) & 255n,
    )
    return `${bytes.reverse().join('.')}.in-addr.arpa`
  }
  const nibbles = address.value.toString(16).padStart(32, '0').split('')
  return `${nibbles.reverse().join('.')}.ip6.arpa`
}

async function dnsQuery(
  name: string,
  type: 'PTR' | 'A' | 'AAAA',
  fetcher: Fetcher,
): Promise<string[] | undefined> {
  try {
    const response = await fetcher(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
      {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(BOT_IP_LIMITS.timeoutMilliseconds),
      },
    )
    if (!response.ok) {
      await response.body?.cancel()
      return undefined
    }
    const data = await readJson<{
      Status?: number
      Answer?: Array<{ type?: number; data?: unknown }>
    }>(response, 'DNS lookup', { maxBytes: 64_000 })
    if (data.Status !== 0 && data.Status !== 3) return undefined
    const wanted = { PTR: 12, A: 1, AAAA: 28 }[type]
    return (data.Answer ?? [])
      .filter(
        (answer) => answer.type === wanted && typeof answer.data === 'string',
      )
      .map((answer) => String(answer.data).toLowerCase().replace(/\.$/, ''))
      .slice(0, 10)
  } catch {
    return undefined
  }
}

// Who the address is registered to, from the regional registry's RDAP
// record, such as "Cloudflare, Inc." or a hosting company.
async function registeredTo(
  address: Address,
  fetcher: Fetcher,
): Promise<string | null> {
  try {
    const response = await fetcher(
      `https://rdap.org/ip/${encodeURIComponent(address.text)}`,
      {
        headers: {
          accept: 'application/rdap+json, application/json',
          'user-agent':
            'SEO-Crawler-IP-Checker/1.0 (+https://seoskill.dev/tools/crawler-ip-checker)',
        },
        signal: AbortSignal.timeout(BOT_IP_LIMITS.timeoutMilliseconds),
        cf: { cacheEverything: true, cacheTtl: 86_400 },
      } as RequestInit,
    )
    if (!response.ok) {
      await response.body?.cancel()
      return null
    }
    type Entity = {
      roles?: string[]
      vcardArray?: [string, Array<[string, unknown, string, unknown]>]
      entities?: Entity[]
    }
    const data = await readJson<{ entities?: Entity[] }>(response, 'RDAP', {
      maxBytes: 200_000,
    })
    const field = (entity: Entity, key: string) => {
      const value = entity.vcardArray?.[1]?.find((row) => row[0] === key)?.[3]
      return typeof value === 'string' && value.trim() ? value.trim() : null
    }
    // The organisation that holds the network. Registries also list
    // maintainers, people and abuse contacts, which say less about it.
    const entities = (data.entities ?? []).flatMap((entity) => [
      entity,
      ...(entity.entities ?? []),
    ])
    const orgs = entities.filter((entity) => field(entity, 'kind') === 'org')
    const holder =
      orgs.find((entity) => entity.roles?.includes('registrant')) ?? orgs[0]
    const label = holder ? field(holder, 'fn') : null
    return label ? label.slice(0, 120) : null
  } catch {
    return null
  }
}

export type IpMatch = {
  owner: string
  covers: string
  url: string
  prefix: string
  family?: BotFamily
}

export type IpCheck = {
  ip: string
  version: 4 | 6
  claimed: BotFamily | null
  // Every published list that contains the address.
  lists: IpMatch[]
  // Owners with a list that could not be read this time.
  unread: string[]
  // Who the network is registered to, when the registry says.
  network: string | null
  dns: {
    // The host name the address resolves to, if any.
    host: string | null
    // The owner whose documented host names it ends in.
    owner: string | null
    covers: string | null
    family: BotFamily | null
    // The owner doesn't publish these host names, so a match isn't proof.
    unpublished: boolean
    // The host name resolves back to the same address.
    confirmed: boolean
    state: 'done' | 'no-name' | 'failed'
  }
  verdict: 'real' | 'not-real' | 'other-owner' | 'unknown'
  sentence: string
}

const article = (owner: string) => (/^[AEIOU]/.test(owner) ? 'an' : 'a')

function verdictFor(
  check: Omit<IpCheck, 'verdict' | 'sentence'>,
): Pick<IpCheck, 'verdict' | 'sentence'> {
  const owners = [
    ...new Set([
      ...check.lists.map((match) => match.owner),
      ...(check.dns.confirmed && check.dns.owner ? [check.dns.owner] : []),
    ]),
  ]
  const listed = check.lists[0]
  const registered = check.network
    ? ` The network is registered to ${check.network.replace(/\.$/, '')}.`
    : ''
  if (check.claimed) {
    const expected = FAMILY_OWNER[check.claimed]
    const bot = CRAWLERS[BOT_FAMILIES[check.claimed][0]].token
    // Google and Ahrefs name their crawlers' hosts, so DNS settles it. For
    // owners that don't, an address registered to them is worth saying.
    const namesHosts = REVERSE_DNS.some((entry) => entry.owner === expected)
    // Only the list or host names for this crawler count. Google also lists
    // addresses for AdsBot and user fetchers, which aren't Googlebot.
    const own = check.lists.find((match) => match.family === check.claimed)
    if (own) {
      return {
        verdict: 'real',
        sentence: `Yes. ${check.ip} is in ${possessive(own.owner)} published list for ${own.covers}.`,
      }
    }
    if (check.dns.confirmed && check.dns.family === check.claimed) {
      return check.dns.unpublished
        ? {
            verdict: 'unknown',
            sentence: `Probably. ${check.ip} resolves to ${check.dns.host}, which resolves back to the same address, and only ${expected} can create those names. ${expected} publishes no IP list or host names for ${bot}, so no check can prove it.`,
          }
        : {
            verdict: 'real',
            sentence: `Yes. ${check.ip} resolves to ${check.dns.host}, which resolves back to the same address, and ${expected} says ${bot} uses that domain.`,
          }
    }
    const sibling =
      check.lists.find((match) => match.owner === expected)?.covers ??
      (check.dns.confirmed && check.dns.owner === expected
        ? check.dns.covers
        : null)
    if (sibling) {
      return {
        verdict: 'other-owner',
        sentence: `No. ${check.ip} is ${article(expected)} ${expected} address, but ${expected} lists it for ${sibling}, not ${bot}. A request from it that claims to be ${bot} isn’t the real crawler.`,
      }
    }
    if (owners.length) {
      return {
        verdict: 'other-owner',
        sentence: `No. ${check.ip} belongs to ${owners.join(' and ')}, not ${expected}, so a request from it that claims to be ${bot} is fake.`,
      }
    }
    if (
      !namesHosts &&
      !CLOUD_OWNERS.has(expected) &&
      check.network?.toLowerCase().includes(expected.toLowerCase())
    ) {
      return {
        verdict: 'unknown',
        sentence: `${check.ip} isn’t in any address list ${expected} publishes, but the network is registered to ${check.network}. The address is ${expected}’s, but ${expected} doesn’t list it for its crawlers.`,
      }
    }
    if (check.unread.includes(expected)) {
      return {
        verdict: 'unknown',
        sentence: `${possessive(expected)} IP list couldn’t be read just now, so this check isn’t complete. Try again in a minute.`,
      }
    }
    if (!IP_SOURCES.some((source) => source.owner === expected)) {
      return {
        verdict: 'not-real',
        sentence: `Probably not. ${check.ip} doesn’t resolve to a ${expected} host name and back${check.dns.host ? ` (its name is ${check.dns.host})` : ''}. ${expected} publishes no IP list for ${bot}, so no check can prove it either way.${registered}`,
      }
    }
    const rented =
      CLOUD_OWNERS.has(expected) &&
      check.network?.toLowerCase().includes(expected.toLowerCase())
        ? ` Anyone can rent addresses on ${possessive(expected)} cloud.`
        : ''
    return {
      verdict: 'not-real',
      sentence: `No. ${check.ip} isn’t in any address list ${expected} publishes${namesHosts && check.dns.host ? `, and its host name, ${check.dns.host}, isn’t one ${expected} uses for its crawlers` : ''}. A request from it that claims to be ${bot} is fake.${registered}${rented}`,
    }
  }
  if (listed) {
    return {
      verdict: 'real',
      sentence: `${check.ip} is ${article(listed.owner)} ${listed.owner} address, in the published list for ${listed.covers}.`,
    }
  }
  if (check.dns.confirmed && check.dns.owner) {
    return check.dns.unpublished
      ? {
          verdict: 'unknown',
          sentence: `${check.ip} resolves to ${check.dns.host} and back, a name only ${check.dns.owner} can create. ${check.dns.owner} publishes no IP list or host names for ${check.dns.family ? CRAWLERS[BOT_FAMILIES[check.dns.family][0]].token : 'its bots'}, so this is a strong sign it’s ${possessive(check.dns.owner)}, not proof.`,
        }
      : {
          verdict: 'real',
          sentence: `${check.ip} resolves to ${check.dns.host} and back, a host name ${check.dns.owner} uses for ${check.dns.covers}.`,
        }
  }
  if (check.unread.length) {
    return {
      verdict: 'unknown',
      sentence: `${check.ip} isn’t in any crawler IP list we could read, but ${possessive(check.unread.join(' and '))} couldn’t be read just now. Try again in a minute.`,
    }
  }
  return {
    verdict: 'not-real',
    sentence: `${check.ip} isn’t in any crawler IP list we check, and its DNS doesn’t point to a crawler owner. If it claims to be a bot, it’s almost certainly fake.${registered}`,
  }
}

export async function checkBotIp(
  address: Address,
  claimed: BotFamily | null,
  fetcher: Fetcher = fetch,
): Promise<IpCheck> {
  const [lists, names, network] = await Promise.all([
    Promise.all(
      IP_SOURCES.map(async (source) => ({
        source,
        prefixes: await readList(source, fetcher),
      })),
    ),
    dnsQuery(reverseName(address), 'PTR', fetcher),
    registeredTo(address, fetcher),
  ])
  const matches: IpMatch[] = []
  const unread = new Set<string>()
  for (const { source, prefixes } of lists) {
    if (!prefixes) {
      unread.add(source.owner)
      continue
    }
    const prefix = prefixes.find((candidate) => inPrefix(address, candidate))
    if (prefix) {
      matches.push({
        owner: source.owner,
        covers: source.covers,
        url: source.url,
        prefix: prefix.text,
        ...(source.family ? { family: source.family } : {}),
      })
    }
  }
  const host = names?.[0] ?? null
  const known = host
    ? REVERSE_DNS.find((entry) =>
        entry.hosts.some((pattern) => pattern.test(host)),
      )
    : undefined
  let confirmed = false
  if (host && known) {
    const forward = await dnsQuery(
      host,
      address.version === 4 ? 'A' : 'AAAA',
      fetcher,
    )
    confirmed = (forward ?? []).some(
      (value) => parseAddress(value)?.value === address.value,
    )
  }
  const partial: Omit<IpCheck, 'verdict' | 'sentence'> = {
    ip: address.text,
    version: address.version,
    claimed,
    lists: matches,
    unread: [...unread].sort(),
    network,
    dns: {
      host,
      owner: known?.owner ?? null,
      covers: known?.covers ?? null,
      family: known?.family ?? null,
      unpublished: known?.unpublished === true,
      confirmed,
      state: names === undefined ? 'failed' : host ? 'done' : 'no-name',
    },
  }
  return { ...partial, ...verdictFor(partial) }
}

export async function handleBotIp(
  request: Request,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  if (request.method !== 'POST')
    return jsonResponse({ error: 'Method not allowed' }, 405)
  if (!isBrowserRequestFromSameSite(request))
    return jsonResponse({ error: 'Not found' }, 404)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return jsonResponse({ error: 'Send a JSON request.' }, 400)
  let address: Address
  let claimed: BotFamily | null = null
  try {
    const body = await readRequest(request)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new ToolInputError('Enter an IP address.')
    const { ip, bot, ...rest } = body as Record<string, unknown>
    if (Object.keys(rest).length)
      throw new ToolInputError('Send only the IP address and the bot.')
    if (bot !== undefined && bot !== '' && !isBotFamily(bot))
      throw new ToolInputError('Choose a bot from the list.')
    claimed = isBotFamily(bot) ? bot : null
    const parsed = parseAddress(ip)
    if (!parsed)
      throw new ToolInputError(
        'Enter one IPv4 or IPv6 address, such as 66.249.66.1.',
      )
    address = parsed
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof ToolInputError
            ? error.message
            : 'Enter an IP address.',
      },
      400,
    )
  }
  return jsonResponse({
    schema: 1,
    result: await checkBotIp(address, claimed, fetcher),
  })
}
