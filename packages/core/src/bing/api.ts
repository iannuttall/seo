import { SeoError } from '../errors.js'
import { readJson } from '../http/read-json.js'

// Bing Webmaster Tools API calls shared by every surface. The CLI signs
// requests with an API key; the hosted MCP with a Bing OAuth access token.
// Works in Node and in Workers.

const BASE = 'https://ssl.bing.com/webmaster/api.svc/json'
const MAX_BYTES = 8_000_000
const RETRY_PAUSE_MS = 1_000

export type BingAuth =
  | { apiKey: string }
  | { accessToken: () => Promise<string> | string }

// One Bing Webmaster API method with its query parameters. Returns the
// response's "d" value.
export type BingCall = (
  method: string,
  params?: Record<string, string>,
) => Promise<unknown>

export function bingCall(
  auth: BingAuth,
  options: { signIn: string },
): BingCall {
  return async (method, params = {}) => {
    const url = new URL(`${BASE}/${method}`)
    for (const [name, value] of Object.entries(params)) {
      url.searchParams.set(name, value)
    }
    const headers: Record<string, string> = { accept: 'application/json' }
    if ('apiKey' in auth) url.searchParams.set('apikey', auth.apiKey)
    else headers.authorization = `Bearer ${await auth.accessToken()}`
    const send = () =>
      fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
    let response: Response
    try {
      // Bing's 5xx answers and dropped requests are usually brief, so one
      // retry after a pause; a second failure is reported as it is.
      const first = await send().catch(() => null)
      if (first && first.status < 500) response = first
      else {
        await first?.body?.cancel().catch(() => {})
        await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS))
        response = await send()
      }
    } catch (error) {
      throw new SeoError(
        'OPTIONAL_PROVIDER_UNAVAILABLE',
        `Bing Webmaster did not respond: ${error instanceof Error ? error.message : String(error)}`,
        'Bing no response',
      )
    }
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 200)
      if (response.status === 401 || /invalidapikey/i.test(detail)) {
        throw new SeoError(
          'AUTH_REQUIRED',
          `Bing Webmaster rejected the sign-in. ${options.signIn}`,
        )
      }
      if (response.status === 403 || /notauthorized/i.test(detail)) {
        throw new SeoError(
          'ACCESS_DENIED',
          'Bing Webmaster denied access to this site. It must be verified in the connected Bing account.',
        )
      }
      // ErrorCode 17 "ThrottleIP" blocks the caller's network, often for
      // days; waiting or retrying does not lift it. 4 and 5 are user and
      // host limits that do pass.
      if (/ThrottleIP/i.test(detail)) {
        throw new SeoError(
          'RATE_LIMITED',
          'Bing Webmaster is blocking requests from this network (ThrottleIP). Run the same report with the CLI on your own machine, where Bing answers.',
          'Bing ThrottleIP',
        )
      }
      if (response.status === 429 || /throttle/i.test(detail)) {
        throw new SeoError(
          'RATE_LIMITED',
          'Bing Webmaster is limiting requests. Try again in a few minutes.',
          'Bing throttled',
        )
      }
      throw new SeoError(
        'OPTIONAL_PROVIDER_UNAVAILABLE',
        `Bing Webmaster answered ${response.status}. ${detail}`.trim(),
        `Bing HTTP ${response.status}`,
      )
    }
    const json = await readJson<{ d?: unknown }>(response, 'Bing Webmaster', {
      maxBytes: MAX_BYTES,
    })
    return json.d
  }
}

// "/Date(1700000000000)/" or an ISO date, as YYYY-MM-DD.
function day(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const legacy = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(value)
  const date = legacy ? new Date(Number(legacy[1])) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10)
}

const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null

function list(data: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(data)) {
    throw new SeoError(
      'OPTIONAL_PROVIDER_UNAVAILABLE',
      `Bing Webmaster returned an invalid ${label}.`,
    )
  }
  return data.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object',
  )
}

export type BingSite = { url: string; verified: boolean }

export async function listBingSites(call: BingCall): Promise<BingSite[]> {
  return list(await call('GetUserSites'), 'site list')
    .filter((row) => typeof row.Url === 'string')
    .map((row) => ({
      url: row.Url as string,
      verified: row.IsVerified === true,
    }))
    .sort((a, b) => a.url.localeCompare(b.url, 'en'))
}

export type BingRows<T> = { rows: T[]; invalidRows: number }

// Daily clicks and impressions for the whole site.
export type BingDay = { date: string; clicks: number; impressions: number }

export async function bingTraffic(
  call: BingCall,
  site: string,
): Promise<BingRows<BingDay>> {
  const rows: BingDay[] = []
  let invalidRows = 0
  for (const row of list(
    await call('GetRankAndTrafficStats', { siteUrl: site }),
    'traffic list',
  )) {
    const date = day(row.Date)
    const clicks = count(row.Clicks)
    const impressions = count(row.Impressions)
    if (!date || clicks === null || impressions === null) {
      invalidRows += 1
      continue
    }
    rows.push({ date, clicks, impressions })
  }
  rows.sort((a, b) => a.date.localeCompare(b.date, 'en'))
  return { rows, invalidRows }
}

// A query or page row. Bing groups these rows by week; the date names the
// week. Position is Bing's average impression position, null when unknown.
export type BingRow = {
  date: string
  key: string
  clicks: number
  impressions: number
  position: number | null
}

async function keyed(
  call: BingCall,
  method: string,
  params: Record<string, string>,
): Promise<BingRows<BingRow>> {
  const rows: BingRow[] = []
  let invalidRows = 0
  for (const row of list(await call(method, params), 'row list')) {
    const date = day(row.Date)
    const key = typeof row.Query === 'string' ? row.Query.trim() : ''
    const clicks = count(row.Clicks)
    const impressions = count(row.Impressions)
    const position = count(row.AvgImpressionPosition)
    if (!date || !key || clicks === null || impressions === null) {
      invalidRows += 1
      continue
    }
    rows.push({ date, key, clicks, impressions, position })
  }
  rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date, 'en') || a.key.localeCompare(b.key, 'en'),
  )
  return { rows, invalidRows }
}

export const bingQueries = (call: BingCall, site: string) =>
  keyed(call, 'GetQueryStats', { siteUrl: site })

// GetPageStats names the page in its Query field.
export const bingPages = (call: BingCall, site: string) =>
  keyed(call, 'GetPageStats', { siteUrl: site })

export const bingPageQueries = (call: BingCall, site: string, page: string) =>
  keyed(call, 'GetPageQueryStats', { siteUrl: site, page })

// A search from Bing's keyword research, with Bing's impressions for the
// dates: exact matches, and broad ones that contain it.
export type BingKeyword = {
  query: string
  impressions: number
  broadImpressions: number
}

// The searches Bing relates to a query in one country, in Bing's relevance
// order. Keyword research is not tied to a site, and Bing keeps about six
// months of it. Country is Bing's lowercase two-letter code (bingCountry).
export async function bingRelatedKeywords(
  call: BingCall,
  query: string,
  country: string,
  range: { startDate: string; endDate: string },
): Promise<BingRows<BingKeyword>> {
  const rows: BingKeyword[] = []
  let invalidRows = 0
  for (const row of list(
    await call('GetRelatedKeywords', { q: query, country, ...range }),
    'keyword list',
  )) {
    const text = typeof row.Query === 'string' ? row.Query.trim() : ''
    const impressions = count(row.Impressions)
    const broadImpressions = count(row.BroadImpressions)
    if (!text || impressions === null || broadImpressions === null) {
      invalidRows += 1
      continue
    }
    rows.push({ query: text, impressions, broadImpressions })
  }
  return { rows, invalidRows }
}

// ISO 3166 three-letter codes, as Search Console names countries, to the
// lowercase two-letter codes Bing's keyword research takes. Bing refuses
// any other form, even GB in capitals.
const COUNTRIES: ReadonlyMap<string, string> = new Map(
  `
  abw:aw afg:af ago:ao aia:ai ala:ax alb:al and:ad are:ae arg:ar arm:am
  asm:as ata:aq atf:tf atg:ag aus:au aut:at aze:az bdi:bi bel:be ben:bj
  bes:bq bfa:bf bgd:bd bgr:bg bhr:bh bhs:bs bih:ba blm:bl blr:by blz:bz
  bmu:bm bol:bo bra:br brb:bb brn:bn btn:bt bvt:bv bwa:bw caf:cf can:ca
  cck:cc che:ch chl:cl chn:cn civ:ci cmr:cm cod:cd cog:cg cok:ck col:co
  com:km cpv:cv cri:cr cub:cu cuw:cw cxr:cx cym:ky cyp:cy cze:cz deu:de
  dji:dj dma:dm dnk:dk dom:do dza:dz ecu:ec egy:eg eri:er esh:eh esp:es
  est:ee eth:et fin:fi fji:fj flk:fk fra:fr fro:fo fsm:fm gab:ga gbr:gb
  geo:ge ggy:gg gha:gh gib:gi gin:gn glp:gp gmb:gm gnb:gw gnq:gq grc:gr
  grd:gd grl:gl gtm:gt guf:gf gum:gu guy:gy hkg:hk hmd:hm hnd:hn hrv:hr
  hti:ht hun:hu idn:id imn:im ind:in iot:io irl:ie irn:ir irq:iq isl:is
  isr:il ita:it jam:jm jey:je jor:jo jpn:jp kaz:kz ken:ke kgz:kg khm:kh
  kir:ki kna:kn kor:kr kwt:kw lao:la lbn:lb lbr:lr lby:ly lca:lc lie:li
  lka:lk lso:ls ltu:lt lux:lu lva:lv mac:mo maf:mf mar:ma mco:mc mda:md
  mdg:mg mdv:mv mex:mx mhl:mh mkd:mk mli:ml mlt:mt mmr:mm mne:me mng:mn
  mnp:mp moz:mz mrt:mr msr:ms mtq:mq mus:mu mwi:mw mys:my myt:yt nam:na
  ncl:nc ner:ne nfk:nf nga:ng nic:ni niu:nu nld:nl nor:no npl:np nru:nr
  nzl:nz omn:om pak:pk pan:pa pcn:pn per:pe phl:ph plw:pw png:pg pol:pl
  pri:pr prk:kp prt:pt pry:py pse:ps pyf:pf qat:qa reu:re rou:ro rus:ru
  rwa:rw sau:sa sdn:sd sen:sn sgp:sg sgs:gs shn:sh sjm:sj slb:sb sle:sl
  slv:sv smr:sm som:so spm:pm srb:rs ssd:ss stp:st sur:sr svk:sk svn:si
  swe:se swz:sz sxm:sx syc:sc syr:sy tca:tc tcd:td tgo:tg tha:th tjk:tj
  tkl:tk tkm:tm tls:tl ton:to tto:tt tun:tn tur:tr tuv:tv twn:tw tza:tz
  uga:ug ukr:ua umi:um ury:uy usa:us uzb:uz vat:va vct:vc ven:ve vgb:vg
  vir:vi vnm:vn vut:vu wlf:wf wsm:ws xkk:xk yem:ye zaf:za zmb:zm zwe:zw
`
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(':') as [string, string]),
)

// Bing's code for a Search Console country, or null when it has none.
export const bingCountry = (code: string): string | null =>
  COUNTRIES.get(code.toLowerCase()) ?? null

// The Bing site that covers a Search Console property or URL: the same host,
// with or without www. A verified site wins over one that is not.
export function bingSiteFor(
  sites: BingSite[],
  target: string,
): BingSite | null {
  const host = (value: string) => {
    try {
      return new URL(
        value.includes('://')
          ? value
          : `https://${value.replace(/^sc-domain:/, '')}`,
      ).hostname.replace(/^www\./, '')
    } catch {
      return null
    }
  }
  const wanted = host(target)
  if (!wanted) return null
  const found = sites
    .filter((site) => host(site.url) === wanted)
    .sort(
      (a, b) =>
        Number(b.verified) - Number(a.verified) ||
        Number(b.url.startsWith('https://')) -
          Number(a.url.startsWith('https://')) ||
        a.url.localeCompare(b.url, 'en'),
    )[0]
  return found ?? null
}
