// Rewrites packages/core/src/updates/ranking-history.ts from Google's Search
// Status Dashboard: every incident on the Ranking history page, with the start
// and end times from its incident page. Google's incidents.json feed keeps only
// the latest few, so this snapshot is what lets older windows find their
// updates. Run it after Google posts a new update:
//
//   node scripts/refresh-google-updates.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ORIGIN = 'https://status.search.google.com'
const HISTORY = `${ORIGIN}/products/rGHU1u87FJnkP6W2GwMi/history`
const OUTPUT = resolve(
  import.meta.dirname,
  '../packages/core/src/updates/ranking-history.ts',
)

async function page(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.text()
}

const decode = (text) =>
  text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

// A US/Pacific wall-clock time as an ISO time in UTC.
function pacificToUtc(local) {
  const [date, time] = local.split(' ')
  const guess = new Date(`${date}T${time}:00Z`)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(guess)
      .map((part) => [part.type, part.value]),
  )
  const shown = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  )
  const utc = new Date(guess.getTime() + (guess.getTime() - shown))
  return `${utc.toISOString().slice(0, 19)}+00:00`
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]
const pad = (n) => String(n).padStart(2, '0')

// A preannounced update starts at its release, not at the preannouncement
// the incident began with. Google may post the release late with its real
// date, as in "Released the December 2026 core update on December 2, 2026",
// so that date wins over the time of the post (the same rule as
// releaseStart in packages/core/src/updates/search-updates.ts).
function releaseBegin(text, id) {
  const dated = text.match(/Released the .+? on (\w{3})\w* (\d{1,2}), (\d{4})/)
  if (dated && MONTHS.includes(dated[1])) {
    const month = pad(MONTHS.indexOf(dated[1]) + 1)
    return pacificToUtc(`${dated[3]}-${month}-${pad(dated[2])} 00:00`)
  }
  const posted = text.match(
    /(\d{1,2}) (\w{3}) (\d{4}) (\d\d:\d\d) P[SD]T Released the/,
  )
  if (!posted || !MONTHS.includes(posted[2])) {
    throw new Error(`Could not read the release of incident ${id}.`)
  }
  const month = pad(MONTHS.indexOf(posted[2]) + 1)
  return pacificToUtc(`${posted[3]}-${month}-${pad(posted[1])} ${posted[4]}`)
}

const history = await page(HISTORY)
const ids = [
  ...new Set(
    [...history.matchAll(/incidents\/([A-Za-z0-9]+)/g)].map((m) => m[1]),
  ),
]
if (ids.length < 40) throw new Error(`Only ${ids.length} incidents found.`)

const incidents = []
for (const id of ids) {
  const html = await page(`${ORIGIN}/incidents/${id}`)
  const text = decode(html)
  const name = text.match(
    /Incident affecting Ranking (.+?) Incident began/,
  )?.[1]
  const began = text.match(/Incident began at (\d{4}-\d\d-\d\d \d\d:\d\d)/)?.[1]
  const ended = text.match(/and ended at (\d{4}-\d\d-\d\d \d\d:\d\d)/)?.[1]
  if (!began || !name) throw new Error(`Could not read incident ${id}.`)
  // A preannounced update has not started: the live feed shows it, and it
  // is saved once Google releases it.
  const preannounced = /Preannounced/.test(text)
  if (preannounced && !/Released the/.test(text)) continue
  incidents.push({
    id,
    begin: preannounced ? releaseBegin(text, id) : pacificToUtc(began),
    ...(ended ? { end: pacificToUtc(ended) } : {}),
    external_desc: name.trim(),
  })
}

// Check the parsing against the live feed, which has exact times.
const feed = await (await fetch(`${ORIGIN}/incidents.json`)).json()
for (const live of feed) {
  const mine = incidents.find((incident) => incident.id === live.id)
  if (!mine) continue
  const same = (a, b) => (a && b ? Date.parse(a) === Date.parse(b) : a === b)
  // The feed's begin is the preannouncement for a preannounced update.
  const preannounced = live.updates?.some((post) =>
    /^pre-?announced\b/i.test(post.text.trim()),
  )
  if (
    (!preannounced && !same(mine.begin, live.begin)) ||
    !same(mine.end, live.end)
  ) {
    throw new Error(`Times for ${live.id} do not match the feed.`)
  }
}

// Google's history page lists a rolling window, so keep every update saved
// before that has since dropped off it.
const saved = readFileSync(OUTPUT, 'utf8')
for (const match of saved.matchAll(
  /\{\s*id: '([^']+)',\s*begin: '([^']+)',\s*(?:end: '([^']+)',\s*)?external_desc: '([^']+)',\s*\}/g,
)) {
  const [, id, begin, end, external_desc] = match
  if (incidents.some((incident) => incident.id === id)) continue
  incidents.push({ id, begin, ...(end ? { end } : {}), external_desc })
}

incidents.sort((a, b) => (a.begin < b.begin ? 1 : a.begin > b.begin ? -1 : 0))
const rows = incidents
  .map((incident) => `  ${JSON.stringify(incident)},`)
  .join('\n')
writeFileSync(
  OUTPUT,
  `// Generated by scripts/refresh-google-updates.mjs from Google's Search Status
// Dashboard Ranking history. Do not edit by hand.

export const RANKING_HISTORY_CHECKED = '${new Date().toISOString().slice(0, 10)}'

export const RANKING_HISTORY: ReadonlyArray<{
  id: string
  begin: string
  end?: string
  external_desc: string
}> = [
${rows}
]
`,
)
execFileSync('pnpm', ['exec', 'biome', 'format', '--write', OUTPUT])
console.log(`Wrote ${incidents.length} ranking updates to ${OUTPUT}`)
