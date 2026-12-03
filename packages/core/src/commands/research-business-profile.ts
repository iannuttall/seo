import { inParallel, LIVE_PARALLEL } from './parallel.js'
import {
  RESEARCH_TTL_SECONDS,
  type ResearchStore,
  researchKey,
} from './research-cache.js'
import {
  locationText,
  type ResearchLocation,
  serpLocation,
} from './research-location.js'
import type { DataForSeoCountry } from './research-place.js'
import { dataForSeoKeys, dataForSeoTask } from './research-providers.js'
import { CommandError, type CommandResult } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage } from './usage.js'

// The business_profile action: a business's Google Business Profile, the
// listing behind its Maps and local pack results, beside up to
// PROFILE_COMPETITORS others. The differences come in the order that most
// often holds a listing back: whether the owner has claimed it, its
// categories, then its reviews, photos, hours, website and description.
// That order is a heuristic from how Google describes local ranking
// (relevance, distance, prominence), not a measured ranking factor. Live
// lookups, $0.0054 a profile, kept for a day.

export const PROFILE_COMPETITORS = 3

export type BusinessProfile = {
  asked: string
  found: boolean
  error: string | null
  title: string | null
  cid: string | null
  placeId: string | null
  claimed: boolean | null
  category: string | null
  additionalCategories: string[]
  rating: number | null
  reviews: number | null
  photos: number | null
  hours: boolean
  website: string | null
  phone: string | null
  address: string | null
  // Where Google places it, the centre for maps_grid.
  point: string | null
  description: boolean
  mapsUrl: string | null
}

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : null
const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

// DataForSEO takes a business as its name, or "cid:<id>" or
// "place_id:<id>" in the same field.
const identifier = (value: string) => {
  const trimmed = value.trim()
  const id = /^(cid|place_id):\s*(\S+)$/i.exec(trimmed)
  return id ? `${id[1]?.toLowerCase()}:${id[2]}` : trimmed
}

export function profileFrom(
  asked: string,
  result: Record<string, unknown> | null,
): BusinessProfile {
  const item = (result?.items as Record<string, unknown>[] | undefined)?.[0]
  const rating = item?.rating as Record<string, unknown> | null | undefined
  const work = item?.work_time as Record<string, unknown> | null | undefined
  const hours = (work?.work_hours as Record<string, unknown> | null)?.timetable
  return {
    asked,
    found: Boolean(item),
    error: null,
    title: text(item?.title),
    cid: text(item?.cid),
    placeId: text(item?.place_id),
    claimed: typeof item?.is_claimed === 'boolean' ? item.is_claimed : null,
    category: text(item?.category),
    additionalCategories: Array.isArray(item?.additional_categories)
      ? (item.additional_categories as unknown[]).flatMap((c) => text(c) ?? [])
      : [],
    rating: number(rating?.value),
    reviews: number(rating?.votes_count),
    photos: number(item?.total_photos),
    hours: Boolean(hours && Object.keys(hours).length),
    website: text(item?.url),
    phone: text(item?.phone),
    address: text(item?.address),
    point:
      number(item?.latitude) !== null && number(item?.longitude) !== null
        ? `${Math.round((item?.latitude as number) * 1e7) / 1e7},${Math.round((item?.longitude as number) * 1e7) / 1e7}`
        : null,
    description: Boolean(text(item?.description)),
    mapsUrl: text(result?.check_url),
  }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2
}

// What the business's profile lacks next to the others, in fix order.
export function profileGaps(
  own: BusinessProfile,
  others: BusinessProfile[],
): string[] {
  const rivals = others.filter((other) => other.found)
  const gaps: string[] = []
  if (own.claimed === false) {
    gaps.push(
      'Not claimed: no owner has verified this profile, so nobody can fix its categories, hours or photos or answer reviews. Claim it at business.google.com first.',
    )
  }
  const rivalCategories = new Map<string, number>()
  for (const rival of rivals) {
    for (const category of new Set([
      rival.category,
      ...rival.additionalCategories,
    ])) {
      if (category)
        rivalCategories.set(category, (rivalCategories.get(category) ?? 0) + 1)
    }
  }
  const ownCategories = new Set(
    [own.category, ...own.additionalCategories].filter(Boolean),
  )
  const primaries = rivals.flatMap((rival) => rival.category ?? [])
  const usual = primaries.find(
    (category) => primaries.filter((c) => c === category).length > 1,
  )
  if (usual && own.category !== usual) {
    gaps.push(
      `Primary category: ${own.category ?? 'none'}, while ${primaries.filter((c) => c === usual).length} of ${rivals.length} competitors use "${usual}". Use it as the primary category if it describes the business.`,
    )
  }
  const missing = [...rivalCategories]
    .filter(([category]) => !ownCategories.has(category))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([category, count]) => `${category} (${count})`)
  if (missing.length) {
    gaps.push(
      `Categories competitors list that this profile does not: ${missing.slice(0, 8).join(', ')}. Add the ones that describe real services.`,
    )
  }
  const rivalReviews = rivals.flatMap((rival) => rival.reviews ?? [])
  if (rivalReviews.length) {
    const usualReviews = median(rivalReviews)
    if ((own.reviews ?? 0) < usualReviews) {
      gaps.push(
        `Reviews: ${own.reviews ?? 0}${own.rating !== null ? ` at ${own.rating}` : ''}, against a competitor median of ${usualReviews}. Ask recent customers for a review and reply to every one.`,
      )
    }
  }
  const rivalPhotos = rivals.flatMap((rival) => rival.photos ?? [])
  if (rivalPhotos.length && (own.photos ?? 0) < median(rivalPhotos)) {
    gaps.push(
      `Photos: ${own.photos ?? 0}, against a competitor median of ${median(rivalPhotos)}.`,
    )
  }
  if (!own.hours) gaps.push('No opening hours on the profile.')
  if (!own.website) gaps.push('No website linked from the profile.')
  if (!own.description)
    gaps.push(
      'No business description: write one that says what the business does and where.',
    )
  return gaps
}

export async function runBusinessProfile(
  input: {
    target: string
    competitors: string[]
    location: ResearchLocation | null
    // DataForSEO's country, the default place to look.
    country: DataForSeoCountry
    language: string
  },
  headers: Headers,
  options: { store?: ResearchStore | null },
): Promise<CommandResult> {
  if (!input.target.trim()) {
    throw new CommandError(
      'INVALID_INPUT',
      'business_profile needs target: the business as "cid:<id>" (from serp or maps_grid), "place_id:<id>", or its name as Google shows it, with location set to its town.',
    )
  }
  if (input.competitors.length > PROFILE_COMPETITORS) {
    throw new CommandError(
      'INVALID_INPUT',
      `business_profile compares up to ${PROFILE_COMPETITORS} competitors.`,
    )
  }
  const asked = [input.target, ...input.competitors].map(identifier)
  const where = input.location
    ? serpLocation(input.location)
    : { location_code: input.country.location_code }
  const keys = dataForSeoKeys(headers)
  const store = options.store ?? null
  const key = await researchKey([
    'business_profile',
    keys[0] ?? '',
    asked,
    where,
    input.language,
  ])
  const saved = store ? await store.get(key).catch(() => null) : null
  let cost = 0
  const profiles: BusinessProfile[] = saved
    ? (JSON.parse(saved) as BusinessProfile[])
    : await inParallel(asked, LIVE_PARALLEL, async (business) => {
        try {
          const done = await dataForSeoTask(
            keys,
            'v3/business_data/google/my_business_info/live',
            { keyword: business, ...where, language_code: input.language },
          )
          cost += done.cost
          return profileFrom(business, done.result)
        } catch (error) {
          cost += (error as { cost?: number }).cost ?? 0
          return {
            ...profileFrom(business, null),
            error: error instanceof Error ? error.message : String(error),
          }
        }
      })
  if (
    !saved &&
    store &&
    profiles.some((profile) => profile.found) &&
    !profiles.some((profile) => profile.error)
  ) {
    await store
      .put(key, JSON.stringify(profiles), RESEARCH_TTL_SECONDS)
      .catch(() => undefined)
  }
  const [own, ...others] = profiles as [BusinessProfile, ...BusinessProfile[]]
  const gaps = own.found ? profileGaps(own, others) : []
  const line = (profile: BusinessProfile) =>
    profile.found
      ? `- ${profile.title} (cid ${profile.cid ?? 'unknown'}): ${profile.claimed === null ? 'claim status unknown' : profile.claimed ? 'claimed' : 'not claimed'}; ${[profile.category, ...profile.additionalCategories].filter(Boolean).join(', ') || 'no categories'}; ${profile.rating ?? 'no'} rating from ${profile.reviews ?? 0} reviews; ${profile.photos ?? 0} photos; hours ${profile.hours ? 'set' : 'missing'}; website ${profile.website ?? 'missing'}; description ${profile.description ? 'set' : 'missing'}${profile.point ? `; at ${profile.point}` : ''}.`
      : `- ${profile.asked}: ${profile.error ? `lookup failed (${profile.error})` : 'no Google Business Profile found'}.`
  const costNote = saved
    ? 'Read back from a lookup in the last day at no cost.'
    : onIncludedUsage(headers)
      ? INCLUDED_NOTE
      : `DataForSEO cost: $${Math.round(cost * 10_000) / 10_000}.`
  return {
    text: [
      `dataforseo business_profile for ${asked[0]}${input.location ? `, near ${locationText(input.location)}` : `, ${input.country.name}`}.`,
      profiles.map(line).join('\n'),
      own.found
        ? gaps.length
          ? `What this profile lacks${others.length ? ' next to the competitors' : ''}, in the order to fix it:\n${gaps.map((gap, index) => `${index + 1}. ${gap}`).join('\n')}`
          : `No gaps found${others.length ? ' next to these competitors' : ''} in claim status, categories, reviews, photos, hours, website or description.`
        : 'No profile matched. A name lookup needs location set to the business’s town or coordinate; a cid from serp or maps_grid always matches.',
      'Edits to a profile are made by its owner at business.google.com, not on the website. Google does not publish how much each field counts, so the order above is a heuristic. Posts and photos’ dates are not checked.',
      costNote,
    ].join('\n\n'),
    data: {
      provider: 'dataforseo',
      action: 'business_profile',
      location: input.location ? locationText(input.location) : null,
      profiles,
      gaps,
      costUsd: cost,
    },
  }
}
