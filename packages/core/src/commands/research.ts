import { z } from 'zod'
import type { DecisionModel } from '../decision-model.js'
import type { SearchAnalyticsQuery } from '../gsc/client/types.js'
import { AI_ANSWER_MAX_QUESTIONS, AI_ANSWER_QUESTIONS } from './ai-answers.js'
import type { QueueInbox } from './dataforseo-queue.js'
import {
  bareDomain,
  DR_ATTRIBUTION,
  domainRatings,
  withDomainRating,
} from './domain-rating.js'
import { INDEX_CHECK_PHRASES, runIndexCheck } from './index-check.js'
import { OUTLINE_TOP } from './page-outline.js'
import type { Detail } from './present.js'
import {
  type ResearchStore,
  readResearch,
  researchKey,
  saveResearch,
  workersResearchStore,
} from './research-cache.js'
import { runClusters } from './research-clusters.js'
import {
  type InstalledSerp,
  installedSerpResearch,
} from './research-installed.js'
import {
  dismissedDomains,
  runCitedPages,
  runLinkPages,
} from './research-link-targets.js'
import { OUTLINE_KEYWORDS, runOutlines } from './research-outlines.js'

export { PAGES_HELP } from './research-link-targets.js'

import {
  COUNTS_INPUT,
  MENTION_SITES,
  runAiMentions,
} from './research-ai-mentions.js'
import { ANCHORS_INPUT, runAnchors } from './research-anchors.js'
import { runBusinessProfile } from './research-business-profile.js'
import {
  COMPETITOR_KEYWORDS,
  contextFirst,
  keywordsWithoutRows,
  realCompetitors,
} from './research-competitors.js'
import { runLinkHistory } from './research-link-history.js'
import {
  LOCATION_ACTIONS,
  LOCATION_INPUT,
  locationText,
  parseLocation,
} from './research-location.js'
import { GRID_INPUT, runMapsGrid } from './research-maps-grid.js'
import { runMentions } from './research-mentions.js'
import { placeCountry, resolvePlace } from './research-place.js'
import {
  dataForSeoKeys,
  dataForSeoLanguage,
  dataForSeoMarket,
  GAP_COMPETITORS,
  OVERLAP_KEYWORDS,
  type ResearchAction as ProviderAction,
  RESEARCH_DEVICES,
  type ResearchDevice,
  type ResearchProvider,
  type ResearchScope,
  research,
  researchScope,
  SERP_DEPTH,
} from './research-providers.js'
import {
  brandNote,
  checkAiOverview,
  positionNote,
  RANKED_INPUTS,
  type RankedResult,
  type RankedSort,
  rankedRequest,
  runHistory,
  sections,
  siteTotalNote,
  TRAFFIC_MODEL,
  withBrand,
} from './research-ranked.js'
import {
  aiOverviewNote,
  localPackNote,
  peopleAlsoAskNote,
  serpBlocksText,
} from './research-serp.js'
import {
  ZERO_VOLUME_KEYWORDS,
  zeroVolumeCandidates,
  zeroVolumeRows,
} from './research-zero-volume.js'
import { PAGE_SIZE, rowsText } from './rows.js'
import { CommandError, type CommandResult } from './types.js'
import { INCLUDED_NOTE, onIncludedUsage } from './usage.js'

export type { InstalledSerp } from './research-installed.js'
// The provider's actions, outlines, which reads pages from its results, and
// the local actions: maps_grid, Google Maps searched across an area, and
// business_profile, Google Business Profiles side by side.
export type ResearchAction =
  | ProviderAction
  | 'outlines'
  | 'maps_grid'
  | 'business_profile'
export type {
  ResearchDevice,
  ResearchProvider,
  ResearchScope,
} from './research-providers.js'
export {
  RESEARCH_DEVICES,
  RESEARCH_SCOPES,
  SERP_DEPTH,
} from './research-providers.js'

export const RESEARCH_ACTIONS = [
  'keyword_metrics',
  'ranked_keywords',
  'serp',
  'competitors',
  'backlinks',
  'link_gap',
  'ai_answers',
  'top_pages',
  'pages_by_backlinks',
  'keyword_ideas',
  'serp_overlap',
  'index_check',
  'mentions',
  'outlines',
  'maps_grid',
  'business_profile',
] as const satisfies readonly ResearchAction[]

export { GENERIC_PLATFORMS } from './research-competitors.js'

export const RESEARCH_PROVIDERS = [
  'dataforseo',
  'ahrefs',
] as const satisfies readonly ResearchProvider[]

export const RESEARCH_HELP = `provider is optional: without it the call uses the saved key, DataForSEO when both are saved. In the CLI and the local MCP server, serp can also use a provider package installed on this machine that supplies live search results: pass its id as provider. The target is a domain (the whole site), a path ending in / such as example.com/blog/ (every URL under it), or one page; scope overrides that. keyword_metrics (keywords: volume, difficulty, CPC; or target a Search Console site with no keywords: its top queries by impressions that the provider rates at zero or does not know, zero-volume keywords, in one call of up to 700 queries, about $0.10 on DataForSEO or 100 on Ahrefs), keyword_ideas (up to 5 seed keywords: searches that contain each seed, by volume; with related true, DataForSEO only, the searches Google shows as related to each seed, two steps out, instead: other words for the same need and rival product names that never contain the seed, at the same price), ranked_keywords (target: keywords a site, subfolder or page ranks for, with the provider's traffic total for the whole target; with ai_overview true, DataForSEO only, the searches whose Google AI Overview cites the target instead, each with the cited page, the passage Google shows, the target's place among the sources and search volume, at the same price; with history true, DataForSEO only, the target's estimated traffic and ranking searches for each of the last 24 months instead, about $0.14. result featured_snippet or local_pack, DataForSEO only, reads the searches where the target holds the featured snippet or sits in the local pack instead, at the same price. sort is traffic (default), volume or position. max_position and min_volume filter on DataForSEO's side, before the rows are paid for, and the totals follow the filters. Every row has brand true or false, matched on brand, else the business context's brand names, else the domain name; non_brand true leaves brand searches out on DataForSEO's side, so every row read and the totals are non-brand. The JSON's sections groups the rows read by subdomain and first folder, with pages, searches and traffic in each), top_pages (target: the pages with the most estimated organic traffic), serp (keywords, up to 5: the ranking pages with their organic position beside DataForSEO's rank_absolute, which also counts AI Overviews and other blocks, plus the AI Overview's sources, the People Also Ask questions and the local pack's businesses with their Google rating and reviews; device desktop or mobile, DataForSEO only; each with its domain's authority: DataForSEO domain_rank 0 to 100, Ahrefs domain_rating; depth sets results per keyword, default ${SERP_DEPTH}; rows run position by position across the keywords), outlines (keywords, up to ${OUTLINE_KEYWORDS}: the H1 to H3 headings and word count of each keyword's top ${OUTLINE_TOP} organic pages, read live, for a content brief. On DataForSEO each keyword is one Google search on its queue, about $0.0012 a keyword, which follows Google's redirect links to the real pages. That usually takes one to two minutes, so a call returns what is ready and says which searches are still waiting; call again with the same keywords to read the rest at no cost. With provider ahrefs the pages come from Ahrefs' last record of each results page and are read at once. device desktop or mobile, DataForSEO only), maps_grid (DataForSEO only; one keyword, location the grid's centre as "latitude,longitude", usually the business's address, and target the business's domain or "cid:<Google business ID>": one Google Maps search at each point of a grid, grid 3 (9 points, default) or 5 (25), spacing_km apart, default 2, on mobile unless device desktop. Returns the business's rank at each point as a map, how often it is in the top 3, and the businesses that rank most across the grid with their category, rating and reviews. The searches run on DataForSEO's queue, about $0.0006 each, so about $0.005 for 3 and $0.015 for 5, and take one to five minutes: call again with the same input to read the rest at no cost, also with another target), business_profile (DataForSEO only; target the business as "cid:<id>" from serp or maps_grid, "place_id:<id>", or its name as Google shows it with location its town, and up to 3 competitors the same way: each one's Google Business Profile, whether it is claimed, its primary and other categories, rating, reviews, photos, hours, website and description, then what the business's profile lacks next to the competitors in the order to fix it: claim, categories, reviews, then the rest. The owner makes these edits at business.google.com, not on the website. About $0.0054 a profile, kept for a day), index_check (DataForSEO only; target: one page URL; keywords: up to ${INDEX_CHECK_PHRASES} exact phrases from the page, default its H1 or title. Searches Google for site:<url> and each "<phrase>" on desktop and mobile, retries failed searches, treats Google's fallback to unrelated sites as no match, and says indexed, not found or unknown with each search's evidence; about $0.01 a page), serp_overlap (2 to 10 keywords: for each pair, how many of their top 10 pages and sites are the same, to decide one page or several; results behind a Google redirect link are compared by their breadcrumb's site and path, and counted, not compared, when it is shortened. 11 to 1,000 keywords, DataForSEO only: groups them into clusters, each one page to build, from the real pages in each keyword's top 10 Google results; pass them by search volume, highest first, and add a site as target to judge each cluster against its business context. The searches run on DataForSEO's queue, about $0.0012 a keyword, and take a few minutes: call again with the same keywords to read the clusters at no cost. Each cluster gets Jev's intent and page type labels where TypeSafe is set up), mentions (DataForSEO only; target: a domain; brand: up to 3 brand names. Pages on other sites that name the domain or brand, one per site, from DataForSEO's content index, and whether each site already links to the target in DataForSEO's backlink index; sites with no link come first, to ask for the link. About $0.03 a term plus one backlinks call, under $0.10 a run), competitors (target: domains that share keywords; when the target is one of the person's sites, the competitors in its business context come first, with in_context true. With keywords instead, up to ${COMPETITOR_KEYWORDS}, DataForSEO only: the sites ranking across those searches, most visible first, with how many each ranks for and its best position in each, the real rivals for a topic where shared keywords also pull in sites that rank for everything; a target there is left out of the rows, and its business context's competitors still come first. About $0.025), backlinks (target: referring domains; with anchors true, DataForSEO only, the link text other sites use for it with referring domains and when each was first seen, link sellers' anchors marked, about $0.03; with history true, DataForSEO only, a domain's referring domains and backlinks at the end of each of the last 24 months instead, with the domains gained and lost each month, about $0.025), pages_by_backlinks (target: the pages with the most referring domains), link_gap (target and 2 to 5 competitors, or none to use the first 5 in the target's business context: referring domains that link to two or more competitors and not the target, highest authority first, from each site's top 1,000 referring domains; costs one backlinks call per site). With pages true, backlinks and link_gap (DataForSEO only) return linking pages instead of domains: each page's title, the words around the link, how many competitors it links and a guessed context (listicle, review, directory, forum and so on), with spam left out, from one call of up to 1,000 pages, about $0.03 to $0.06; use them to find link and listicle targets. ai_answers (DataForSEO only; target: the site. Without keywords it takes the site’s top ${AI_ANSWER_QUESTIONS} chat-style and long questions from Search Console’s AI-shaped queries itself. With up to ${AI_ANSWER_MAX_QUESTIONS} questions in keywords it asks those instead (more than ${AI_ANSWER_QUESTIONS} only when the person chooses to pay for them; questions times samples at most 100), and the target can be any domain, such as a competitor's. Each answer row also lists the other sites it cites, and the notes rank them. Answers come from DataForSEO's queue: answers not ready after about 40 seconds are returned as tasks, already paid for; call again with the same target and those tasks to read them at no cost. Asking the same questions again the same day (UTC) reads that run back at no cost too; refresh true asks again and pays. samples (1 to 5) asks each question that many times and reports how often the answers cite or name the site, a rate instead of one sample; each sample costs a full run. It asks ChatGPT search, the Gemini app, Google AI Mode and Google AI Overviews each one and says whether the answer cites or mentions the site. When the target is one of the person's sites, the competitors in its business context are judged on the same answers at no extra cost: each row lists the ones it cites or names, and the notes give share of voice. Each ChatGPT row lists the web searches ChatGPT ran (fan-out), and the notes rank the most common; to see them for any questions, pass the questions in keywords with any target. Web search is not forced: forcing costs the same but makes ChatGPT search questions it answers from memory, so "none returned" means it answered without searching. Gemini, AI Mode and AI Overviews do not report their searches. DataForSEO’s queue prices are about $0.0096 a question across the four engines, so about $0.10 a run of 10 and $0.29 a run of 30 (on SEO Skill's usage about $0.125 and $0.37): tell the person before running it. With up to 3 competitors and the site as target, it instead reads DataForSEO's LLM mentions database for ChatGPT and AI Overviews and ranks the pages cited by buyer answers that name a competitor, the pages to get the site onto; about $0.35 a site, tell the person first. With counts true and the site as target, it instead counts the answers in that database that cite the site and up to 4 competitors, default the business context's, on ChatGPT and AI Overviews, with each one's share and the sites cited beside each: database counts, never added to or compared with the live answers; about $0.20). Rows with a domain, and the target, get a free Ahrefs domain_rating column. Numbers are provider estimates, not Search Console data.`

type Row = Awaited<ReturnType<typeof research>>['rows'][number]

// The header each provider's key arrives under.
const KEY_HEADER: Record<ResearchProvider, string> = {
  dataforseo: 'x-dataforseo-login',
  ahrefs: 'x-ahrefs-key',
}

// The provider to use: the one asked for, else the one with a saved key,
// DataForSEO when both are saved. A provider asked for without its key, or
// no key at all, fails in the call with how to add the key.
function chooseProvider(asked: string | undefined, keys: Headers): string {
  return (
    asked ??
    RESEARCH_PROVIDERS.find((name) => keys.has(KEY_HEADER[name])) ??
    'dataforseo'
  )
}

// Actions whose rows carry a search volume, and how each provider gets it.
const VOLUME_ACTIONS: ResearchAction[] = ['keyword_metrics', 'keyword_ideas']
const VOLUME_MODEL: Record<ResearchProvider, string> = {
  dataforseo:
    "DataForSEO search_volume is Google Ads' average monthly searches over the last 12 months, rounded into Google's bands.",
  ahrefs:
    "Ahrefs volume is Ahrefs' own estimate of average monthly searches, from clickstream data and its keyword database.",
}
const VOLUMES_DIFFER =
  'The two providers can differ two to eight times for the same keyword, so compare keywords within one provider. A null volume is unknown, not zero.'

// seo_research's options beyond the action, target and keywords.
export const SERP_INPUTS = {
  ...RANKED_INPUTS,
  ...ANCHORS_INPUT,
  ...COUNTS_INPUT,
  ...LOCATION_INPUT,
  ...GRID_INPUT,
  related: z
    .boolean()
    .optional()
    .describe(
      'keyword_ideas only, DataForSEO: the searches Google shows as related to each seed, two steps out, such as rival product names and other words for the same need, instead of searches that contain the seed. Same price.',
    ),
  depth: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe(
      `serp only: results per keyword, default ${SERP_DEPTH}. Deeper costs more.`,
    ),
  device: z
    .enum(RESEARCH_DEVICES)
    .optional()
    .describe(
      'serp only: desktop (default) or mobile. Google ranks pages differently on each. DataForSEO only.',
    ),
}

export type ResearchInput = {
  depth?: number
  // serp only: desktop (default) or mobile results.
  device?: ResearchDevice
  // serp from DataForSEO only: People Also Ask questions to open for more
  // questions, 0 (default) to 4.
  peopleAlsoAskDepth?: number
  // dataforseo, ahrefs, or for serp the id of an installed provider package.
  provider?: string
  scope?: ResearchScope
  action: ResearchAction
  keywords?: string[]
  target?: string
  competitors?: string[]
  // mentions: brand names to search for beside the domain. ranked_keywords:
  // the brand names that make a search a brand search.
  brand?: string[]
  // backlinks and link_gap: linking pages with the words around each link.
  pages?: boolean
  // ranked_keywords: AI Overview citations, or traffic by month
  // (research-ranked.ts).
  ai_overview?: boolean
  history?: boolean
  result?: RankedResult
  sort?: RankedSort
  max_position?: number
  min_volume?: number
  non_brand?: boolean
  // backlinks: link text instead of domains (research-anchors.ts).
  anchors?: boolean
  // keyword_ideas: Google's related searches instead of ones with the seed.
  related?: boolean
  // ai_answers: counts from the mentions database (research-ai-mentions.ts).
  counts?: boolean
  country?: string
  // serp and keyword_metrics: a place inside the country (research-location).
  // maps_grid: the grid's centre.
  location?: string
  // maps_grid: points a side and km between them (research-maps-grid).
  grid?: number
  spacing_km?: number
  detail?: Detail
  offset?: number
}

// Provider data for one action. keys holds header-style key names such as
// x-ahrefs-key; drKey is the Ahrefs key for the free Domain Rating column.
export async function runResearch(
  input: ResearchInput,
  keys: Headers,
  options: {
    drKey?: string | null
    call: (offset: number) => string
    // Where results are kept for a day; the Workers cache when unset.
    store?: ResearchStore | null
    // serp from installed provider packages, on the surfaces that load them.
    installedSerp?: InstalledSerp
    // keyword_metrics with a site and no keywords reads the site's queries.
    searchAnalytics?: SearchAnalyticsQuery
    // The competitors in the target's business context, for competitors
    // and link_gap.
    saved?: string[]
    // The brand names in the target's business context, for
    // ranked_keywords.
    brands?: string[]
    // serp_overlap clustering: where queued results arrive, the model that
    // labels clusters, how long to wait for the queue, and the target's
    // business context.
    queueInbox?: QueueInbox | null
    decisionModel?: DecisionModel | null
    queueWaitMs?: number
    business?: string | null
    dismissed?: Parameters<typeof runLinkPages>[0]['dismissed']
  },
): Promise<CommandResult> {
  // A place name that ends with its country, such as Leeds,West
  // Yorkshire,England,United Kingdom, sets the country, which otherwise
  // defaults to us.
  const country = placeCountry(input.location) ?? input.country ?? 'us'
  const target = input.target ?? ''
  const offset = input.offset ?? 0
  if (input.action === 'ai_answers' && input.counts) {
    if (input.provider && input.provider !== 'dataforseo') {
      throw new CommandError('INVALID_INPUT', 'counts uses dataforseo.')
    }
    // Without competitors, the ones in the business context.
    const competitors = input.competitors?.length
      ? input.competitors
      : (options.saved ?? []).slice(0, MENTION_SITES - 1)
    return runAiMentions({ target, competitors, country }, keys)
  }
  if (input.action === 'ai_answers') {
    if (!input.competitors?.length) {
      throw new CommandError('INVALID_INPUT', 'ai_answers runs on its own.')
    }
    if (input.provider && input.provider !== 'dataforseo') {
      throw new CommandError('INVALID_INPUT', 'ai_answers uses dataforseo.')
    }
    const { competitors, detail } = input
    const { dismissed } = options
    return runCitedPages(
      { target, competitors, country, offset, detail, dismissed },
      keys,
      options.call,
    )
  }
  if (input.anchors && input.action === 'backlinks') {
    return runAnchors({ ...input, target, offset }, keys)
  }
  if (input.history && input.action === 'backlinks') {
    return runLinkHistory({ ...input, target }, keys)
  }
  if (input.history && input.action === 'ranked_keywords') {
    checkAiOverview(input, 'dataforseo')
    return runHistory({ ...input, target, country }, keys)
  }
  if (input.action === 'mentions') {
    if (input.provider && input.provider !== 'dataforseo') {
      throw new CommandError('INVALID_INPUT', 'mentions uses dataforseo.')
    }
    const { dismissed } = options
    return runMentions({ ...input, target, offset, dismissed }, keys)
  }
  if (
    input.pages &&
    (input.action === 'backlinks' || input.action === 'link_gap')
  ) {
    if (input.provider && input.provider !== 'dataforseo') {
      throw new CommandError('INVALID_INPUT', 'pages uses dataforseo.')
    }
    return runLinkPages(
      {
        action: input.action,
        target,
        // Without competitors, the first ones in the business context.
        competitors: input.competitors?.length
          ? input.competitors
          : (options.saved ?? []).slice(0, GAP_COMPETITORS),
        offset,
        detail: input.detail,
        store: options.store,
        dismissed: options.dismissed,
      },
      keys,
      options.call,
    )
  }
  const provider = chooseProvider(input.provider, keys)
  const byKeywords =
    input.action === 'competitors' && Boolean(input.keywords?.length)
  if (byKeywords && provider !== 'dataforseo') {
    throw new CommandError(
      'INVALID_INPUT',
      'competitors with keywords uses dataforseo.',
    )
  }
  if (input.related && provider !== 'dataforseo') {
    throw new CommandError('INVALID_INPUT', 'related uses dataforseo.')
  }
  if (
    input.action === 'serp_overlap' &&
    (input.keywords?.length ?? 0) > OVERLAP_KEYWORDS
  ) {
    if (provider !== 'dataforseo') {
      throw new CommandError(
        'INVALID_INPUT',
        `serp_overlap with more than ${OVERLAP_KEYWORDS} keywords clusters them on DataForSEO's search queue, so it needs provider dataforseo.`,
      )
    }
    return runClusters(
      {
        keywords: input.keywords ?? [],
        country,
        offset,
        detail: input.detail ?? 'summary',
        business: options.business,
      },
      keys,
      {
        store: options.store ?? workersResearchStore(),
        inbox: options.queueInbox,
        model: options.decisionModel,
        waitMs: options.queueWaitMs,
        call: options.call,
      },
    )
  }
  if (
    input.action === 'keyword_metrics' &&
    !input.keywords?.length &&
    target &&
    options.searchAnalytics
  ) {
    return zeroVolume(input, keys, provider, options.searchAnalytics, options)
  }
  const builtIn = (RESEARCH_PROVIDERS as readonly string[]).includes(provider)
    ? (provider as ResearchProvider)
    : null
  if (!builtIn && input.action !== 'serp') {
    throw new CommandError(
      'INVALID_INPUT',
      `An installed provider answers serp only; ${input.action} needs a built-in provider.`,
    )
  }
  if (input.action === 'index_check') {
    if (provider === 'ahrefs') {
      throw new CommandError(
        'INVALID_INPUT',
        'index_check uses DataForSEO: it runs live Google searches, which Ahrefs does not offer.',
      )
    }
    return runIndexCheck(
      { url: target, phrases: input.keywords, country },
      keys,
    )
  }
  if (input.action === 'outlines') {
    if (!input.keywords?.length) {
      throw new CommandError(
        'INVALID_INPUT',
        `outlines needs keywords, up to ${OUTLINE_KEYWORDS}.`,
      )
    }
    if (input.device === 'mobile' && provider === 'ahrefs') {
      throw new CommandError(
        'INVALID_INPUT',
        "Ahrefs' SERP overview has no device choice. Use provider dataforseo for device mobile.",
      )
    }
    return runOutlines(
      {
        keywords: input.keywords,
        country,
        device: input.device ?? 'desktop',
        provider,
      },
      keys,
      {
        store: options.store ?? workersResearchStore(),
        inbox: options.queueInbox,
        waitMs: options.queueWaitMs,
        call: options.call,
      },
    )
  }
  if (input.action === 'business_profile') {
    if (provider !== 'dataforseo') {
      throw new CommandError(
        'INVALID_INPUT',
        'business_profile uses DataForSEO: Ahrefs has no Business Profile data.',
      )
    }
    const market = dataForSeoMarket(country, dataForSeoLanguage(country))
    return runBusinessProfile(
      {
        target,
        competitors: input.competitors ?? [],
        location: input.location
          ? await resolvePlace(
              dataForSeoKeys(keys),
              parseLocation(input.location),
              country,
              options.store ?? workersResearchStore(),
            )
          : null,
        countryName: market.location_name,
        language: market.language_code,
      },
      keys,
      { store: options.store ?? workersResearchStore() },
    )
  }
  if (input.action === 'maps_grid') {
    if (provider !== 'dataforseo') {
      throw new CommandError(
        'INVALID_INPUT',
        'maps_grid uses DataForSEO: it runs Google Maps searches.',
      )
    }
    return runMapsGrid(
      {
        keywords: input.keywords ?? [],
        location: input.location ? parseLocation(input.location) : null,
        target,
        grid: input.grid,
        spacingKm: input.spacing_km,
        device: input.device,
        language: dataForSeoMarket(country, dataForSeoLanguage(country))
          .language_code,
      },
      keys,
      {
        store: options.store ?? workersResearchStore(),
        inbox: options.queueInbox,
        waitMs: options.queueWaitMs,
        call: options.call,
      },
    )
  }
  checkAiOverview(input, provider)
  if (input.device && input.action !== 'serp') {
    throw new CommandError(
      'INVALID_INPUT',
      'device works with serp only. ranked_keywords and the other database actions have one ranking per keyword, from desktop results.',
    )
  }
  if (input.device === 'mobile' && provider === 'ahrefs') {
    throw new CommandError(
      'INVALID_INPUT',
      "Ahrefs' SERP overview has no device choice, so it cannot show mobile results. Use provider dataforseo for device mobile.",
    )
  }
  const parsed = input.location ? parseLocation(input.location) : null
  if (parsed) {
    if (!(LOCATION_ACTIONS as readonly string[]).includes(input.action)) {
      throw new CommandError(
        'INVALID_INPUT',
        `location works with ${LOCATION_ACTIONS.join(', ')} only; the other actions read whole countries.`,
      )
    }
    if (provider !== 'dataforseo') {
      throw new CommandError(
        'INVALID_INPUT',
        'location needs provider dataforseo: Ahrefs has whole countries only.',
      )
    }
  }
  const location = parsed
    ? await resolvePlace(
        dataForSeoKeys(keys),
        parsed,
        country,
        options.store ?? workersResearchStore(),
      )
    : null
  const device = input.action === 'serp' ? (input.device ?? 'desktop') : null
  const language =
    provider === 'dataforseo' ? dataForSeoLanguage(country) : null
  const scoped = [
    'ranked_keywords',
    'top_pages',
    'backlinks',
    'pages_by_backlinks',
  ].includes(input.action)
  const scope = scoped && target ? researchScope(target, input.scope) : null
  const limit = Math.min(1000, Math.max(100, offset + PAGE_SIZE))
  const saved = options.saved ?? []
  // link_gap without competitors compares the ones in the business context.
  const fromContext =
    input.action === 'link_gap' && !input.competitors?.length && saved.length
  const competitors = fromContext
    ? saved.slice(0, GAP_COMPETITORS)
    : (input.competitors ?? [])
  // ranked_keywords: brand labels, result type, order and filters.
  const { brand, rankedAs, ranked } = rankedRequest(
    input,
    target,
    input.brand?.length ? input.brand : options.brands,
  )
  const request = {
    action: input.action,
    keywords: input.keywords ?? [],
    target,
    ...(scope ? { scope } : {}),
    competitors,
    country,
    // Unset keeps the earlier cache key.
    ...(location ? { location } : {}),
    ...(input.action === 'serp' ? { depth: input.depth ?? SERP_DEPTH } : {}),
    // Desktop keeps the earlier cache key, so saved desktop results still
    // read back.
    ...(device === 'mobile' ? { device } : {}),
    // Unset keeps the earlier cache key too.
    ...(input.action === 'serp' && input.peopleAlsoAskDepth
      ? { peopleAlsoAskDepth: input.peopleAlsoAskDepth }
      : {}),
    ...(input.ai_overview ? { aiOverview: true } : {}),
    // Unset keeps the earlier cache key.
    ...(input.related && input.action === 'keyword_ideas'
      ? { related: true }
      : {}),
    // Unset keeps the earlier cache key.
    ...(ranked ? { ranked } : {}),
  }
  const store = options.store ?? workersResearchStore()
  // A live results page does not depend on whose package account asked, so
  // an installed provider's results are kept by provider and request.
  const credential = builtIn ? keys.get(KEY_HEADER[builtIn]) : null
  const key = await researchKey([provider, credential, request])
  const kept = await readResearch(store, key, limit)
  const result =
    kept?.result ??
    (builtIn
      ? await research(builtIn, keys, { ...request, limit })
      : await installedSerpResearch(
          provider,
          { ...request, limit },
          options.installedSerp,
        ))
  if (!kept) {
    await saveResearch(store, key, {
      limit,
      savedAt: new Date().toISOString(),
      result,
    })
  }
  const {
    rows: fetched,
    costUsd: paid,
    partial,
    missed,
    noData,
    floor,
    leftOut,
    available,
    siteTotal,
    rankFailed,
    compared,
    aiOverviews,
    peopleAlsoAsk,
    localPacks,
    warnings,
  } = result
  const fromWeb = request.keywords.filter((k) => result.fromWeb?.includes(k))
  // A saved result costs nothing now; its first cost is in the note.
  const costUsd = kept ? 0 : paid
  // Several SERPs read best side by side: every keyword's first result,
  // then every second result, so each page shows all the keywords.
  const order = new Map(request.keywords.map((word, index) => [word, index]))
  const found =
    input.action === 'serp' && request.keywords.length > 1
      ? [...fetched].sort(
          (a, b) =>
            // A featured snippet has no organic position and comes first.
            Number(a.position ?? 0) - Number(b.position ?? 0) ||
            (order.get(String(a.keyword)) ?? 0) -
              (order.get(String(b.keyword)) ?? 0),
        )
      : fetched
  const real =
    input.action === 'competitors'
      ? realCompetitors(found, target)
      : dismissedDomains(found, options.dismissed)
  const { note } = real
  const known =
    input.action === 'competitors' && saved.length
      ? contextFirst(real.rows, saved)
      : null
  const rows = withBrand(known?.rows ?? real.rows, brand)
  const unresolved = rows.filter(
    (row) => row.url === null && row.url_hint !== undefined,
  ).length
  const drKey = keys.get('x-ahrefs-key') ?? options.drKey
  const byDr = input.action === 'link_gap' && provider === 'dataforseo' && drKey
  const rated = byDr
    ? await sortedByDomainRating(rows, drKey)
    : await withDomainRating(rows, drKey, offset)
  const targetDr = target
    ? (await domainRatings([target], drKey)).get(bareDomain(target))
    : undefined
  const hasTargetDr = targetDr !== undefined && targetDr !== null
  // full means every row read; summary and rows go a page at a time.
  const detail = input.detail ?? 'summary'
  const size = detail === 'full' ? Math.max(rated.rows.length, 1) : PAGE_SIZE
  const shown = rated.rows.slice(offset, offset + size)
  const next =
    offset + shown.length < rated.rows.length ? offset + shown.length : null
  const perKeyword =
    input.action === 'serp'
      ? Object.fromEntries(
          request.keywords.map((word) => [
            word,
            rated.rows.filter((row) => row.keyword === word).length,
          ]),
        )
      : null
  const emptyKeywords = byKeywords
    ? keywordsWithoutRows(rated.rows, request.keywords)
    : []
  const table = rowsText({
    title: `${provider} ${input.action}${device && provider === 'dataforseo' ? ` (${device})` : ''}${target ? ` for ${target}` : ''}${byKeywords ? ` by ${Math.min(request.keywords.length, COMPETITOR_KEYWORDS)} keywords` : ''}${scope ? ` (${SCOPE_TEXT[scope]})` : ''}${LINK_ACTIONS.includes(input.action) ? ', all countries' : `, ${location ? locationText(location) : country}${language ? `, language ${language}` : ''}`}${location && input.action === 'keyword_metrics' ? ', Google Ads search volume (no keyword difficulty)' : ''}.`,
    rows: rated.rows,
    offset,
    limit: size,
    detail,
    notes: [
      `${provider} estimates, in the provider’s own units.`,
      ...(byKeywords
        ? [
            `Sites in Google's organic results for ${Math.min(request.keywords.length, COMPETITOR_KEYWORDS)} keywords${request.keywords.length > COMPETITOR_KEYWORDS ? ` (the first ${COMPETITOR_KEYWORDS} of ${request.keywords.length})` : ''}, most visible first: keywords_ranked is how many of them each site ranks for, positions its best position for each, and etv DataForSEO's estimate of its monthly visits from these keywords only, not its whole traffic.`,
            ...(emptyKeywords.length
              ? [
                  `No sites for ${emptyKeywords.length} of the keywords: ${emptyKeywords.map((keyword) => `"${keyword}"`).join(', ')}. DataForSEO has no results page for them, so they add nothing here; check them with serp.`,
                ]
              : []),
          ]
        : []),
      ...(input.related && input.action === 'keyword_ideas'
        ? [
            "Related searches: the ones Google shows as related to each seed and to those, two steps out, so they need not contain the seed. A rival's product name among them shows who buyers weigh against it.",
          ]
        : []),
      ...(known ? [known.note] : []),
      ...(fromContext
        ? [`Competitors from the business context: ${competitors.join(', ')}.`]
        : []),
      ...(compared
        ? [
            `Compared: ${compared.withPage} of ${compared.results} top results by page, so shared_pages counts only those${compared.fromBreadcrumb ? `; ${compared.fromBreadcrumb} of them came back as Google redirect links and were matched by Google's breadcrumb (site and path), which names the page but can't tell apart two pages with the same breadcrumb` : ''}. ${compared.results - compared.withPage} had no page to compare (a shortened or site-only breadcrumb). ${compared.withSite} had a known site for shared_sites. Unique pages and sites are counted per keyword. Each keyword is one live snapshot, and live results can change a lot from one pull to the next, so a low overlap is weak evidence on its own; where the site already ranks, Search Console queries that land on the same page are a steadier sign of one topic.${compared.withPage < compared.results / 2 && provider === 'dataforseo' ? ' With this few pages, shared_pages cannot settle one page or several; provider ahrefs returns real pages.' : ''}`,
          ]
        : []),
      ...(VOLUME_ACTIONS.includes(input.action) && builtIn
        ? [`Volume model: ${VOLUME_MODEL[builtIn]} ${VOLUMES_DIFFER}`]
        : []),
      ...(input.action === 'serp' || input.action === 'ranked_keywords'
        ? [positionNote(provider, rankedAs)]
        : []),
      ...(brand ? [brandNote(brand, rows, ranked)] : []),
      ...(aiOverviews?.length
        ? [aiOverviewNote(aiOverviews, request.keywords.length)]
        : input.action === 'serp' && provider === 'dataforseo' && rows.length
          ? ['No AI Overview on these results pages.']
          : []),
      ...(fromWeb.length
        ? [
            `Poisoned results replaced for ${fromWeb.join(', ')}: Google showed unrelated sites, so the organic results come from Google's Web tab instead (from_web). The AI Overview and People Also Ask are as Google sent them.`,
          ]
        : []),
      ...(peopleAlsoAsk?.length
        ? [peopleAlsoAskNote(peopleAlsoAsk, request.keywords.length)]
        : []),
      ...(localPacks?.length
        ? [localPackNote(localPacks, request.keywords.length)]
        : location && input.action === 'serp' && rows.length
          ? ['No local pack (the map results) on these results pages.']
          : []),
      ...(perKeyword
        ? [
            `Results per keyword: ${Object.entries(perKeyword)
              .map(([word, count]) => `${word} ${count}`)
              .join(', ')}. Rows run position by position across the keywords.`,
          ]
        : []),
      ...(siteTotal && builtIn
        ? [siteTotalNote(builtIn, siteTotal, rows.length, Boolean(ranked))]
        : []),
      ...(available !== undefined && available > found.length
        ? [
            `Capped: ${provider} has ${available.toLocaleString('en-US')} rows for this; this read the first ${found.length.toLocaleString('en-US')} in its order.`,
          ]
        : []),
      ...(!found.length && scope
        ? [
            emptyNote(
              provider,
              input.action,
              input.ai_overview ? 'ai_overview' : input.result,
            ),
          ]
        : []),
      ...(input.action === 'serp' && provider === 'dataforseo'
        ? [
            rankFailed
              ? 'domain_rank is missing: the DataForSEO rank call failed, so it is unknown, not zero.'
              : "domain_rank is DataForSEO's own authority score for the domain, 0 to 100. It is not Ahrefs' Domain Rating.",
          ]
        : []),
      ...(input.action === 'serp' && !drKey && provider === 'dataforseo'
        ? [
            'No domain_rating column: Domain Rating by Ahrefs needs an Ahrefs key (or the hosted MCP at https://seoskill.dev/mcp, which adds it).',
          ]
        : []),
      ...(store && rated.rows.length > PAGE_SIZE
        ? [
            'The result is kept for a day, so the next pages, and the same rows in full, cost nothing more.',
          ]
        : []),
      ...(kept
        ? [
            `Read from the result saved at ${kept.savedAt}, at no new cost${paid && !onIncludedUsage(keys) ? ` (it cost $${paid} then)` : ''}. Results are kept for a day.`,
          ]
        : costUsd !== null
          ? [
              builtIn && onIncludedUsage(keys)
                ? INCLUDED_NOTE
                : builtIn
                  ? `DataForSEO cost: $${costUsd}.`
                  : `Cost the ${provider} package reports: $${costUsd}.`,
            ]
          : []),
      ...(partial
        ? [
            `Partial: ${builtIn ? 'DataForSEO' : provider} could not fetch some pages of results, so rows may be missing.`,
          ]
        : []),
      ...(warnings?.length
        ? [`${provider} warnings: ${warnings.join(' ')}`]
        : []),
      ...(missed.length
        ? [
            `Partial: ${provider} failed for ${missed.join(', ')}, so those keywords have no rows. Ask for them again.`,
          ]
        : []),
      ...(noData.length ? [noDataNote(provider, input.action, noData)] : []),
      ...(byDr
        ? [
            rows.length > GAP_RATED
              ? `Sorted by Domain Rating for the top ${GAP_RATED} rows by DataForSEO rank; the ${rows.length - GAP_RATED} rows after them follow by rank, with no Domain Rating.`
              : 'Sorted by Domain Rating, then DataForSEO rank.',
          ]
        : []),
      ...(leftOut?.length
        ? [
            `Left out ${leftOut.length} link lists, URL shorteners and directories that link to most sites (a guess from the host name): ${leftOut.join(', ')}.`,
          ]
        : []),
      ...(floor
        ? [
            `Cut at ${floor.field} ${floor.value}: at least one site has more than 1,000 referring domains, and only its top 1,000 were read, so domains below ${floor.field} ${floor.value} are left out rather than guessed.`,
          ]
        : []),
      ...(unresolved ? [unresolvedNote(unresolved, rows.length)] : []),
      ...(note ? [note] : []),
      ...(hasTargetDr
        ? [`${bareDomain(target)} domain_rating: ${targetDr}.`]
        : []),
      ...(rated.added || hasTargetDr ? [DR_ATTRIBUTION] : []),
    ],
    more: options.call,
  })
  return {
    text: table + serpBlocksText(input.action, provider, detail, result),
    data: {
      provider,
      action: input.action,
      target: target || null,
      scope,
      siteTotal:
        siteTotal && builtIn
          ? { ...siteTotal, model: TRAFFIC_MODEL[builtIn] }
          : null,
      available: available ?? null,
      country,
      language,
      ...(device ? { device: provider === 'dataforseo' ? device : null } : {}),
      ...(input.action === 'serp' && provider === 'dataforseo'
        ? {
            aiOverviews: aiOverviews ?? [],
            peopleAlsoAsk: peopleAlsoAsk ?? [],
            localPacks: localPacks ?? [],
            fromWeb,
          }
        : {}),
      targetDomainRating: hasTargetDr ? targetDr : null,
      attribution: rated.added || hasTargetDr ? DR_ATTRIBUTION : null,
      leftOut: note,
      costUsd,
      savedAt: kept?.savedAt ?? null,
      partial,
      missedKeywords: missed,
      noDataKeywords: noData,
      ...(warnings?.length ? { warnings } : {}),
      ...(input.action === 'link_gap'
        ? {
            competitors,
            cutAt: floor ?? null,
            leftOut: leftOut ?? [],
          }
        : {}),
      ...(perKeyword ? { resultsPerKeyword: perKeyword } : {}),
      ...(compared ? { compared } : {}),
      ...(input.action === 'ranked_keywords'
        ? { sections: sections(rated.rows, target) }
        : {}),
      total: rated.rows.length,
      offset,
      // The first row after these, or null when these are the last.
      next,
      rowsLeftOut: rated.rows.length - shown.length,
      rows: shown,
    },
  }
}

// Link data has no country: the provider counts links from everywhere.
const LINK_ACTIONS: ResearchAction[] = [
  'backlinks',
  'pages_by_backlinks',
  'link_gap',
]

const SCOPE_TEXT: Record<ResearchScope, string> = {
  domain: 'the whole site with its subdomains',
  prefix: 'every URL under this path',
  exact: 'this page only',
}

// An empty list for a site, subfolder or page: the provider has no rows for
// it, which is not the same as no traffic or no links.
// A ranked_keywords result type reads one kind of result only, which the
// other provider does not have.
const RESULT_ROWS: Record<string, string> = {
  ai_overview: 'searches whose AI Overview cites',
  featured_snippet: 'featured snippets held by',
  local_pack: 'local pack places for',
}
function emptyNote(
  provider: string,
  action: ResearchAction,
  result?: string,
): string {
  const rows = result && RESULT_ROWS[result]
  if (rows) {
    return `No rows: ${provider} has no ${rows} this target in its database. That does not show there are none; it records only some results pages, so check the target and scope.`
  }
  const what =
    action === 'backlinks' || action === 'pages_by_backlinks'
      ? 'links'
      : 'rankings'
  return `No rows: ${provider} has no ${what} for this target in its database. That does not show the target has none; check the target and scope, or ask the other provider.`
}

// Why some keywords have no rows: the provider has no data for them, or
// Google showed no results, which is not the same as nobody ranking.
function noDataNote(
  provider: string,
  action: ResearchAction,
  keywords: string[],
): string {
  const list = keywords.join(', ')
  if (action === 'serp') {
    return `No results: ${provider} got an empty results page for ${list}${provider === 'dataforseo' ? ', twice' : ''}. Google sometimes shows no results for rare or filtered searches and shows them on the next request, so this does not mean nothing ranks. Ask again later${provider === 'dataforseo' ? ', or use provider ahrefs' : ''}.`
  }
  return `No data: ${provider} has no metrics for ${keywords.length} of the keywords asked for (${list}). Their volume is unknown, not zero.`
}

// Results whose page is unknown because the provider returned a Google
// redirect link instead of the page.
function unresolvedNote(count: number, total: number): string {
  return `${count} of ${total} results have no exact page: DataForSEO returned Google redirect links for them. Their domain and url_hint come from Google's breadcrumb, which is shortened. For exact pages, use provider ahrefs.`
}

// How many link_gap rows get a Domain Rating to sort by when the gap comes
// from DataForSEO, whose own rank is a different scale.
const GAP_RATED = 200

// link_gap rows from DataForSEO: the top GAP_RATED by rank get a Domain
// Rating and are sorted by it, then by rank and domain; the rest keep their
// order by rank.
async function sortedByDomainRating(
  rows: Row[],
  key: string,
): Promise<{ rows: Row[]; added: boolean }> {
  const top = rows.slice(0, GAP_RATED)
  const ratings = await domainRatings(
    top.map((row) => String(row.domain ?? '')),
    key,
    GAP_RATED,
  )
  // domain_rating goes right after domain, as withDomainRating places it.
  const withDr = (row: Row, rated: boolean): Row => {
    const { domain = null, ...rest } = row
    return {
      domain,
      domain_rating: rated
        ? (ratings.get(bareDomain(String(domain ?? ''))) ?? null)
        : null,
      ...rest,
    }
  }
  const dr = (row: Row) => Number(row.domain_rating ?? -1)
  const sorted = top
    .map((row) => withDr(row, true))
    .sort(
      (a, b) =>
        dr(b) - dr(a) ||
        Number(b.rank ?? 0) - Number(a.rank ?? 0) ||
        String(a.domain).localeCompare(String(b.domain)),
    )
  return {
    rows: [
      ...sorted,
      ...rows.slice(GAP_RATED).map((row) => withDr(row, false)),
    ],
    added: true,
  }
}

// keyword_metrics for a site: its top Search Console queries by impressions,
// asked of the provider in one call, and the ones it rates at zero or does
// not know.
async function zeroVolume(
  input: ResearchInput,
  keys: Headers,
  asked: string,
  searchAnalytics: SearchAnalyticsQuery,
  options: { call: (offset: number) => string; store?: ResearchStore | null },
): Promise<CommandResult> {
  if (!(RESEARCH_PROVIDERS as readonly string[]).includes(asked)) {
    throw new CommandError(
      'INVALID_INPUT',
      'keyword_metrics for a site needs dataforseo or ahrefs.',
    )
  }
  const provider = asked as ResearchProvider
  const country = input.country ?? 'us'
  const site = input.target ?? ''
  const offset = input.offset ?? 0
  const candidates = await zeroVolumeCandidates(
    site,
    searchAnalytics,
    ZERO_VOLUME_KEYWORDS[provider],
  )
  const keywords = candidates.queries.map((query) => query.keyword)
  const request = {
    action: 'keyword_metrics' as const,
    keywords,
    target: '',
    competitors: [],
    country,
  }
  const limit = keywords.length
  const store = options.store ?? workersResearchStore()
  const key = await researchKey([
    provider,
    keys.get(KEY_HEADER[provider]),
    request,
  ])
  const saved = keywords.length ? await readResearch(store, key, limit) : null
  const result = keywords.length
    ? (saved?.result ?? (await research(provider, keys, { ...request, limit })))
    : null
  if (result && !saved) {
    await saveResearch(store, key, {
      limit,
      savedAt: new Date().toISOString(),
      result,
    })
  }
  const found = result
    ? zeroVolumeRows(candidates, result.rows, provider)
    : { rows: [], zero: 0, unknown: 0, rated: 0 }
  const costUsd = saved ? 0 : (result?.costUsd ?? null)
  const detail = input.detail ?? 'summary'
  const size = detail === 'full' ? Math.max(found.rows.length, 1) : PAGE_SIZE
  const { skipped, range } = candidates
  const metric = provider === 'dataforseo' ? 'search_volume' : 'volume'
  return {
    text: rowsText({
      title: `${provider} zero-volume keywords for ${site}, ${country}: ${found.rows.length} of ${keywords.length} of the site's top queries by Search Console impressions (${range.startDate} to ${range.endDate}) have ${metric} 0 (${found.zero}) or none (${found.unknown}); ${found.rated} have a volume.`,
      rows: found.rows,
      offset,
      limit: size,
      detail,
      notes: [
        `Impressions, clicks and position are Search Console's; ${metric} is ${provider}'s estimate. ${VOLUME_MODEL[provider]} A zero or missing volume means the provider's data is below its floor or does not have the keyword, not that nobody searches it: the impressions show people do.`,
        `Asked about ${keywords.length} queries in one call (at most ${ZERO_VOLUME_KEYWORDS[provider]} for ${provider}). Not asked: ${skipped.brand} brand queries (${candidates.brandTerms.join(', ') || 'no brand terms'}), ${skipped.notAKeyword} that are not keywords (operators, pasted text, over 10 words or 80 characters), ${skipped.overLimit} with fewer impressions.`,
        ...(candidates.capped
          ? [
              'Search Console rows were capped at 25,000 query and page rows, so some queries were not read.',
            ]
          : []),
        saved
          ? `Read from the result saved at ${saved.savedAt}, at no new cost. Results are kept for a day.`
          : costUsd !== null
            ? provider === 'dataforseo' && onIncludedUsage(keys)
              ? INCLUDED_NOTE
              : `DataForSEO cost: $${costUsd}.`
            : provider === 'ahrefs'
              ? "Ahrefs charges API units for each keyword returned; its response doesn't say how many."
              : 'No keywords to ask about, so nothing was spent.',
      ],
      more: options.call,
    }),
    data: {
      provider,
      action: 'keyword_metrics',
      target: site,
      country,
      range,
      asked: keywords.length,
      zero: found.zero,
      unknown: found.unknown,
      rated: found.rated,
      skipped,
      brandTerms: candidates.brandTerms,
      capped: candidates.capped,
      costUsd,
      savedAt: saved?.savedAt ?? null,
      rows:
        detail === 'full'
          ? found.rows
          : found.rows.slice(offset, offset + size),
    },
  }
}
