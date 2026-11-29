import { z } from 'zod'
import type { QueueInbox } from './dataforseo-queue.js'
import { readTasks, sendTasks } from './dataforseo-queue.js'
import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
} from './research-cache.js'
import {
  dataForSeoLanguage,
  dataForSeoMarket,
  parseLocation,
  type ResearchLocation,
} from './research-location.js'
import {
  DATAFORSEO_NO_RESULTS,
  type DataForSeoQueued,
  dataForSeoKeys,
  type ResearchDevice,
} from './research-providers.js'
import type { CommandResult } from './types.js'
import { CommandError } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage } from './usage.js'

// The maps_grid action: one Google Maps search for a keyword at each point
// of a square grid around a coordinate, usually the business's storefront,
// and where the business ranks at each point. Local results change street
// by street, so one search from the centre says little about the area a
// business serves. The searches run on DataForSEO's standard queue, about
// $0.0006 each; a call waits a short while and returns what is back, and
// the next call with the same input reads the rest at no cost. Each
// point's businesses are kept, so asking again for another business on the
// same grid is free too.

export const GRID_SIZES = [3, 5] as const
const SPACING_KM = 2
// Businesses kept per point: Maps shows 20 before the person scrolls.
const DEPTH = 20

export const GRID_INPUT = {
  grid: z
    .union([z.literal(3), z.literal(5)])
    .optional()
    .describe(
      'maps_grid only: 3 (9 searches, the default) or 5 (25) points a side.',
    ),
  spacing_km: z
    .number()
    .min(0.25)
    .max(10)
    .optional()
    .describe(
      `maps_grid only: km between neighbouring points, default ${SPACING_KM}. Use about 0.5 to 1 in a city centre and 3 to 5 for a business that drives out to customers.`,
    ),
}

type Place = {
  rank: number
  title: string | null
  domain: string | null
  cid: string | null
  rating: number | null
  reviews: number | null
  category: string | null
}

type Point = { row: number; col: number; lat: number; lng: number }

// One grid's state, kept for a day: each point's queued search, then its
// businesses once read, or the point in failed.
type GridState = {
  refs: Record<string, string>
  places: Record<string, Place[]>
  failed: string[]
}

const KM_PER_LAT = 110.574
const kmPerLng = (lat: number) =>
  111.32 * Math.max(Math.abs(Math.cos((lat * Math.PI) / 180)), 0.01)
const round7 = (value: number) => Math.round(value * 1e7) / 1e7

// Row 0 is the northern edge; points run row by row, west to east.
export function gridPoints(
  center: { lat: number; lng: number },
  size: number,
  spacingKm: number,
): Point[] {
  const middle = (size - 1) / 2
  return Array.from({ length: size * size }, (_, index) => {
    const row = Math.floor(index / size)
    const col = index % size
    return {
      row,
      col,
      lat: round7(center.lat + ((middle - row) * spacingKm) / KM_PER_LAT),
      lng: round7(
        center.lng + ((col - middle) * spacingKm) / kmPerLng(center.lat),
      ),
    }
  })
}

// The map zoom at which one point's view is about the grid spacing wide,
// so neighbouring points search neighbouring areas.
export const gridZoom = (spacingKm: number, lat: number) =>
  Math.min(
    18,
    Math.max(
      4,
      Math.floor(
        Math.log2(
          (24_045 * Math.max(Math.abs(Math.cos((lat * Math.PI) / 180)), 0.01)) /
            spacingKm,
        ),
      ),
    ),
  )

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : null
const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

function placesFrom(task: DataForSeoQueued): Place[] {
  const items =
    (task.result?.items as Record<string, unknown>[] | undefined) ?? []
  return items
    .filter((item) => item.type === 'maps_search')
    .slice(0, DEPTH)
    .map((item, index) => {
      const rating = item.rating as Record<string, unknown> | null | undefined
      return {
        rank: number(item.rank_group) ?? index + 1,
        title: text(item.title),
        domain: text(item.domain)?.replace(/^www\./, '') ?? null,
        cid: text(item.cid),
        rating: number(rating?.value),
        reviews: number(rating?.votes_count),
        category: text(item.category),
      }
    })
}

// The business asked for: "cid:<id>" matches Google's business ID, else the
// target is the business's website domain.
function matcher(target: string): ((place: Place) => boolean) | null {
  const value = target.trim().toLowerCase()
  if (!value) return null
  const cid = /^cid:(\d+)$/.exec(value)
  if (cid) return (place) => place.cid === cid[1]
  const domain = value
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
  return (place) =>
    place.domain === domain || Boolean(place.domain?.endsWith(`.${domain}`))
}

export function gridRunKey(
  credential: string,
  scope: string,
  input: {
    keyword: string
    center: { lat: number; lng: number }
    size: number
    spacingKm: number
    device: ResearchDevice
    language: string
  },
) {
  return researchKey(['maps_grid', credential, scope, input])
}

// The grid a call asks for, checked: the same for running it and for
// telling whether an earlier call already paid for it.
function gridRun(input: {
  keywords: string[]
  location: ResearchLocation | null
  grid?: number
  spacingKm?: number
  device?: ResearchDevice
}) {
  const keyword = input.keywords[0]?.trim()
  if (!keyword || input.keywords.length > 1) {
    throw new CommandError('INVALID_INPUT', 'maps_grid takes one keyword.')
  }
  if (input.location?.kind !== 'point') {
    throw new CommandError(
      'INVALID_INPUT',
      'maps_grid needs the grid centre as location "latitude,longitude", usually the business’s address. Its Google Business Profile or a map gives the coordinate.',
    )
  }
  const center = { lat: input.location.lat, lng: input.location.lng }
  const size = input.grid ?? 3
  if (!(GRID_SIZES as readonly number[]).includes(size)) {
    throw new CommandError('INVALID_INPUT', 'grid is 3 or 5.')
  }
  const spacingKm = input.spacingKm ?? SPACING_KM
  if (!(spacingKm >= 0.25 && spacingKm <= 10)) {
    throw new CommandError('INVALID_INPUT', 'spacing_km is 0.25 to 10.')
  }
  // Most local searches happen on a phone.
  const device = input.device ?? 'mobile'
  return { keyword, center, size, spacingKm, device }
}

// Whether an earlier call queued and paid for this grid, so this one only
// reads it back. Input as seo_research takes it; a grid it would reject
// was never paid for.
export async function mapsGridRunKept(
  store: ResearchStore | null | undefined,
  credential: string,
  scope: string,
  input: {
    keywords: string[]
    location?: unknown
    grid?: unknown
    spacing_km?: unknown
    device?: unknown
    country?: unknown
  },
): Promise<boolean> {
  if (!store || typeof input.location !== 'string') return false
  try {
    const country = typeof input.country === 'string' ? input.country : 'us'
    const run = gridRun({
      keywords: input.keywords,
      location: parseLocation(input.location),
      grid: typeof input.grid === 'number' ? input.grid : undefined,
      spacingKm:
        typeof input.spacing_km === 'number' ? input.spacing_km : undefined,
      device:
        input.device === 'desktop' || input.device === 'mobile'
          ? input.device
          : undefined,
    })
    const key = await gridRunKey(credential, scope, {
      ...run,
      language: dataForSeoMarket(country, dataForSeoLanguage(country))
        .language_code,
    })
    return Boolean(await store.get(key).catch(() => null))
  } catch {
    return false
  }
}

export async function runMapsGrid(
  input: {
    keywords: string[]
    location: ResearchLocation | null
    target: string
    grid?: number
    spacingKm?: number
    device?: ResearchDevice
    language: string
  },
  headers: Headers,
  options: {
    store?: ResearchStore | null
    inbox?: QueueInbox | null
    waitMs?: number
    call: (offset: number) => string
  },
): Promise<CommandResult> {
  const { keyword, center, size, spacingKm, device } = gridRun(input)
  const points = gridPoints(center, size, spacingKm)
  const zoom = gridZoom(spacingKm, center.lat)
  const keys = dataForSeoKeys(headers)
  const store = options.store ?? null
  const key = await gridRunKey(keys[0] ?? '', options.inbox?.scope ?? '', {
    keyword,
    center,
    size,
    spacingKm,
    device,
    language: input.language,
  })
  const saved = store ? await store.get(key).catch(() => null) : null
  const fresh = !saved
  const state: GridState = saved
    ? (JSON.parse(saved) as GridState)
    : { refs: {}, places: {}, failed: [] }
  const keep = () =>
    store
      ?.put(key, JSON.stringify(state), RESEARCH_TTL_SECONDS)
      .catch(() => undefined)
  const id = (point: Point) => `${point.row},${point.col}`
  let cost = 0
  if (fresh) {
    const sent = await sendTasks(
      keys,
      'maps',
      points.map((point) => ({
        keyword,
        location_coordinate: `${point.lat},${point.lng},${zoom}z`,
        language_code: input.language,
        device,
        os: device === 'mobile' ? 'android' : 'windows',
        depth: DEPTH,
      })),
      { mode: 'standard', inbox: options.inbox, waitMs: 0 },
    )
    cost = sent.cost
    points.forEach((point, index) => {
      const ref = sent.refs[index]
      if (ref) state.refs[id(point)] = ref
      else state.failed.push(id(point))
    })
    // Kept before the wait, so a call the client gives up on is still read
    // back by the next one.
    await keep()
  }
  const open = () =>
    points.filter(
      (point) =>
        state.refs[id(point)] &&
        !state.places[id(point)] &&
        !state.failed.includes(id(point)),
    )
  const unread = open()
  if (unread.length) {
    const read = await readTasks(
      keys,
      unread.map((point) => state.refs[id(point)] as string),
      {
        inbox: options.inbox,
        waitMs: options.waitMs ?? 20_000,
        ...(fresh ? { postedAt: Date.now() } : {}),
      },
    )
    for (const point of unread) {
      const task = read.ready.get(state.refs[id(point)] as string)
      if (!task) continue
      if (task.status_code === DATAFORSEO_NO_RESULTS)
        state.places[id(point)] = []
      else if (task.status_code >= 40000) state.failed.push(id(point))
      else state.places[id(point)] = placesFrom(task)
    }
    if (read.ready.size) await keep()
  }

  const match = matcher(input.target)
  const cells = points.map((point) => {
    const places = state.places[id(point)]
    const found = places && match ? places.find(match) : undefined
    return {
      ...point,
      status: state.failed.includes(id(point))
        ? ('failed' as const)
        : places
          ? ('done' as const)
          : ('waiting' as const),
      rank: found?.rank ?? null,
      results: places?.length ?? null,
      top: places?.[0]?.title ?? null,
    }
  })
  const done = cells.filter((cell) => cell.status === 'done')
  const ranked = done.filter((cell) => cell.rank !== null)
  const ranks = ranked.map((cell) => cell.rank as number)
  const matched = match
    ? Object.values(state.places)
        .flat()
        .find((place) => match(place))
    : undefined
  // The businesses that rank across the grid, by how many points show them
  // in the top 3, then their average rank.
  const seen = new Map<
    string,
    { place: Place; top3: number; ranks: number[] }
  >()
  for (const cell of done) {
    for (const place of state.places[id(cell)] ?? []) {
      const who = place.cid ?? place.title ?? ''
      if (!who) continue
      const entry = seen.get(who) ?? { place, top3: 0, ranks: [] }
      entry.ranks.push(place.rank)
      if (place.rank <= 3) entry.top3 += 1
      seen.set(who, entry)
    }
  }
  const average = (values: number[]) =>
    values.length
      ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) /
        10
      : null
  const leaders = [...seen.values()]
    .map((entry) => ({
      title: entry.place.title,
      domain: entry.place.domain,
      cid: entry.place.cid,
      category: entry.place.category,
      rating: entry.place.rating,
      reviews: entry.place.reviews,
      top3Points: entry.top3,
      pointsShown: entry.ranks.length,
      averageRank: average(entry.ranks),
      target: Boolean(match?.(entry.place)),
    }))
    .sort(
      (a, b) =>
        b.top3Points - a.top3Points ||
        (a.averageRank ?? 99) - (b.averageRank ?? 99) ||
        String(a.cid ?? a.title).localeCompare(String(b.cid ?? b.title)),
    )
    .slice(0, 10)

  const map = Array.from({ length: size }, (_, row) =>
    cells
      .slice(row * size, (row + 1) * size)
      .map((cell) =>
        (cell.status === 'failed'
          ? 'x'
          : cell.status === 'waiting'
            ? '?'
            : (cell.rank?.toString() ?? '-')
        ).padStart(3, ' '),
      )
      .join(''),
  ).join('\n')
  const waiting = cells.filter((cell) => cell.status === 'waiting').length
  const width = Math.round((size - 1) * spacingKm * 10) / 10
  const costNote = onIncludedUsage(headers)
    ? INCLUDED_NOTE
    : `DataForSEO cost: $${Math.round(cost * 10_000) / 10_000}.`
  const lines = [
    `dataforseo maps_grid for "${keyword}", ${size}x${size} points ${spacingKm} km apart (${width} km across) around ${center.lat},${center.lng}, ${device}.`,
    `Rank of ${input.target ? (matched?.title ?? input.target) : 'the business'} on Google Maps at each point, north at the top; - not in the top ${DEPTH}, ? still searching, x search failed:\n\`\`\`\n${map}\n\`\`\``,
    input.target
      ? matched
        ? `${matched.title} (cid ${matched.cid ?? 'unknown'}) shows at ${ranked.length} of ${done.length} points, in the top 3 at ${ranks.filter((rank) => rank <= 3).length}, average rank ${average(ranks) ?? 'none'} where it shows.`
        : done.length
          ? `${input.target} is not in the top ${DEPTH} at any point searched. If its Maps listing has no website or another domain, find its cid in the leaders below or with serp and pass target "cid:<id>"; the same grid reads back at no cost.`
          : ''
      : 'No target: pass the business’s domain, or "cid:<id>", to see its rank at each point. The same grid reads back at no cost.',
    leaders.length
      ? `Businesses that rank most across the grid:\n${leaders
          .map(
            (leader) =>
              `- ${leader.title ?? 'unnamed'}${leader.target ? ' (target)' : ''}: top 3 at ${leader.top3Points} of ${done.length} points, average rank ${leader.averageRank}${leader.category ? `, ${leader.category}` : ''}${leader.rating !== null ? `, ${leader.rating} from ${leader.reviews ?? 0} reviews` : ''}${leader.cid ? `, cid ${leader.cid}` : ''}`,
          )
          .join('\n')}`
      : '',
    waiting
      ? `${points.length - waiting} of ${points.length} searches are back. They run on DataForSEO's queue, which usually takes one to five minutes. Call again with the same input to read the rest at no cost: ${options.call(0)}.`
      : '',
    fresh ? costNote : 'Read back from the earlier call at no cost.',
    'Maps ranks change with where and when the person searches. The grid samples one moment, so compare grids run the same way weeks apart.',
  ]
  return {
    text: lines.filter(Boolean).join('\n\n'),
    data: {
      provider: 'dataforseo',
      action: 'maps_grid',
      keyword,
      center,
      grid: size,
      spacingKm,
      zoom,
      device,
      target: input.target || null,
      matched: matched
        ? { title: matched.title, cid: matched.cid, domain: matched.domain }
        : null,
      summary: {
        pointsSearched: done.length,
        pointsWaiting: waiting,
        pointsFailed: cells.filter((cell) => cell.status === 'failed').length,
        pointsFound: ranked.length,
        top3Points: ranks.filter((rank) => rank <= 3).length,
        averageRank: average(ranks),
      },
      cells,
      leaders,
      costUsd: cost,
    },
  }
}
