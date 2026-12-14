import {
  AI_FETCH_AGENTS,
  AI_FETCH_BYTES,
  aiFetchResult,
  boundedText,
  type ConversionPath,
  isBuyerPath,
} from '@seo/core/commands'
import type robotsParser from 'robots-parser'
import type { Meter } from './meter.ts'

// The weekly crawl's check that AI agents can open the site's key pages:
// the start page and the conversion pages from the business context (or,
// without a context, pages whose address reads like pricing, docs or
// sign-up), each asked for as every AI agent robots.txt lets in. Only pages
// the crawl loaded as HTML are asked, so a refusal is the agent's alone.
// The requests come from our address, not the agents' own, so a block is
// likely, never certain.

const MAX_PAGES = 6
const FETCH_TIMEOUT_MS = 15_000

type Result = 'ok' | 'blocked' | 'challenge' | 'error'

// The pages asked this run, kept in the run row for rules.ts.
export type AgentFetches = {
  url: string
  agents: { agent: string; status: number | null; result: Result }[]
}[]

// The start page, then one crawled page for each conversion page in the
// context's order (a section's first page in URL order), up to MAX_PAGES.
export function agentPages(
  meter: Meter,
  start: string,
  conversion: ConversionPath[],
  htmlOk: string,
): string[] {
  const loaded = (urls: string[]) =>
    new Set(
      meter
        .all<{ url: string }>(
          `SELECT url FROM pages WHERE ${htmlOk} AND url IN (SELECT value FROM json_each(?))`,
          JSON.stringify(urls),
        )
        .map((row) => row.url),
    )
  const origin = new URL(start).origin
  const pages = loaded([start]).size ? [start] : []
  if (!conversion.length) {
    const buyer = meter
      .all<{ url: string }>(
        `SELECT url FROM pages WHERE ${htmlOk} ORDER BY url`,
      )
      .map((row) => row.url)
      .filter((url) => url !== start && isBuyerPath(new URL(url).pathname))
    return [...pages, ...buyer].slice(0, MAX_PAGES)
  }
  for (const page of conversion) {
    if (pages.length >= MAX_PAGES) break
    const path = page.path.replace(/\*$/, '')
    const url = page.prefix
      ? meter.one<{ url: string }>(
          `SELECT url FROM pages WHERE ${htmlOk} AND substr(url, 1, ?) = ? ORDER BY url LIMIT 1`,
          origin.length + path.length,
          `${origin}${path}`,
        )?.url
      : // The page with or without a trailing slash, as the crawl found it.
        [
          ...loaded([
            `${origin}${path.replace(/\/+$/, '')}`,
            `${origin}${path.replace(/\/+$/, '')}/`,
          ]),
        ].sort()[0]
    if (url && !pages.includes(url)) pages.push(url)
  }
  return pages
}

// Asks for each page as every agent robots.txt allows, the agents at once
// and the pages one after another, waiting the crawl's gap between pages.
// Saved to the run row, with the requests it made.
export async function fetchAgents(
  meter: Meter,
  pages: string[],
  robots: ReturnType<typeof robotsParser>,
  gap: () => Promise<void>,
): Promise<AgentFetches> {
  const asked: AgentFetches = []
  let requests = 0
  for (const url of pages) {
    const agents = AI_FETCH_AGENTS.filter(
      ([agent]) => robots.isAllowed(url, agent) === true,
    )
    if (!agents.length) continue
    if (asked.length) await gap()
    requests += agents.length
    asked.push({
      url,
      agents: await Promise.all(
        agents.map(async ([agent, userAgent]) => {
          try {
            const response = await fetch(url, {
              redirect: 'follow',
              headers: { 'user-agent': userAgent, accept: 'text/html' },
              signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            })
            const head = (await boundedText(response, AI_FETCH_BYTES)).slice(
              0,
              AI_FETCH_BYTES,
            )
            return {
              agent,
              status: response.status,
              result: aiFetchResult(response.status, response.headers, head),
            }
          } catch {
            return { agent, status: null, result: 'error' as const }
          }
        }),
      ),
    })
  }
  meter.run(
    'UPDATE run SET agents = ?, requests = requests + ?',
    JSON.stringify(asked),
    requests,
  )
  return asked
}

// The pages that turned an agent away: a bot check, or an error other than
// a rate limit, which the check's own burst of requests can cause.
export function agentsTurnedAway(
  asked: AgentFetches,
): { subject: string; details: string }[] {
  return asked
    .map((page) => ({
      subject: page.url,
      agents: page.agents.filter(
        (agent) =>
          agent.result === 'challenge' ||
          (agent.result === 'blocked' && agent.status !== 429),
      ),
    }))
    .filter((page) => page.agents.length)
    .map((page) => ({
      subject: page.subject,
      details: JSON.stringify({
        agents: page.agents.map(({ agent, status, result }) => ({
          agent,
          status,
          result,
        })),
      }),
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject))
}
