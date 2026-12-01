import {
  AI_ANSWER_MAX_QUESTIONS,
  AI_ANSWER_QUESTIONS,
  AI_ANSWER_SAMPLES,
} from './ai-answers.js'
import { INDEX_CHECK_PHRASES } from './index-check.js'
import type { ResearchAction } from './research.js'
import { PROFILE_COMPETITORS } from './research-business-profile.js'
import { CLUSTER_KEYWORDS } from './research-clusters.js'
import { MENTION_TERMS } from './research-mentions.js'
import { OUTLINE_KEYWORDS } from './research-outlines.js'
import {
  GAP_COMPETITORS,
  IDEA_SEEDS,
  OVERLAP_KEYWORDS,
  SERP_DEPTH,
} from './research-providers.js'
import { PAGE_SIZE } from './rows.js'

// The most a seo_research call can cost on DataForSEO, in US dollars, worked
// out before it runs from DataForSEO's published prices and the limits each
// action sends. Paid usage holds this much before the call and is charged
// what DataForSEO reports after it, so a call never spends more than is
// left. Keep the prices in step with dataforseo.com/pricing.
export const DATAFORSEO_PRICES = {
  // DataForSEO Labs: per task plus per item returned.
  labsTask: 0.012,
  labsItem: 0.00012,
  // Labs historical rank overview: per task plus per month returned.
  historyTask: 0.1,
  historyRow: 0.0018,
  // Google Ads search volume, live, per call of up to 1,000 keywords:
  // keyword_metrics for a place (research-location.ts).
  adsVolumeTask: 0.09,
  // competitors_domain is billed at ten times Labs (audit/competitors.ts).
  competitorsTask: 0.12,
  competitorsItem: 0.0012,
  // Backlinks and Content Analysis: per task plus per row.
  backlinksTask: 0.024,
  backlinksRow: 0.000036,
  // LLM Mentions: per task plus per row.
  mentionsTask: 0.1,
  mentionsRow: 0.001,
  // Google Organic SERP, per page of 10 results: live, and the standard
  // queue that clustering and tracked searches use.
  serpLivePage: 0.002,
  serpStandardPage: 0.0006,
  // Google Maps on the standard queue, per search of up to 100 businesses.
  mapsStandardSearch: 0.0006,
  // A Google Business Profile, live.
  businessProfile: 0.0054,
  // One AI answer question on high priority across the four engines:
  // ChatGPT and Gemini scrapers and AI Mode at $0.0024, and the organic
  // results page for its AI Overview plus the Web-tab check at $0.0012 each.
  aiAnswerQuestion: 0.0096,
} as const

const P = DATAFORSEO_PRICES
// The row limit runResearch asks for at offset 0, and at most.
const ROWS_DEFAULT = Math.max(100, PAGE_SIZE)
const ROWS_MAX = 1000
// Organic SERP worst case per keyword: a retry when Google shows no
// results, each with the Web-tab check's extra page.
const SERP_ATTEMPTS = 2
const serpKeyword = (depth: number) =>
  SERP_ATTEMPTS * (Math.ceil(depth / 10) + 1) * P.serpLivePage
// Tracked searches and questions read from the business context.
const TRACKED_SEARCHES = 30
const TRACKED_DEPTH = 30
// ai_answers with competitors: the site and up to 3 rivals, two platforms,
// 100 answers each (research-link-targets.ts).
const CITED_DOMAINS = 4
const CITED_PLATFORMS = 2
const CITED_ANSWERS = 100
const OVERLAP_DEPTH = 10
const SERP_KEYWORDS = 5

export type CeilingInput = {
  action: ResearchAction
  keywords: string[]
  target?: string
  competitors?: string[]
  tasks?: string[]
  pages?: boolean
  history?: boolean
  anchors?: boolean
  counts?: boolean
  depth?: number
  samples?: number
  offset?: number
  location?: string
  grid?: number
}

const rows = (input: CeilingInput) =>
  Math.min(ROWS_MAX, Math.max(ROWS_DEFAULT, (input.offset ?? 0) + PAGE_SIZE))

export function researchCeilingUsd(input: CeilingInput): number {
  const n = input.keywords.length
  const limit = rows(input)
  switch (input.action) {
    case 'keyword_metrics':
      if (input.location) return P.adsVolumeTask
      // No keywords and a site: up to 700 Search Console queries.
      return P.labsTask + P.labsItem * (n ? Math.min(n, 700) : 700)
    case 'keyword_ideas':
      return Math.min(n, IDEA_SEEDS) * (P.labsTask + P.labsItem * limit)
    case 'ranked_keywords':
      // history: one task plus a row per month (research-ranked.ts).
      return input.history
        ? P.historyTask + P.historyRow * 36
        : P.labsTask + P.labsItem * limit
    case 'top_pages':
      return P.labsTask + P.labsItem * limit
    case 'competitors':
      // keywords: serp_competitors, one Labs task (research-providers.ts).
      if (n) return P.labsTask + P.labsItem * limit
      return P.competitorsTask + P.competitorsItem * limit
    case 'backlinks':
    case 'pages_by_backlinks':
      // anchors: one task of up to 100 rows (research-anchors.ts).
      if (input.anchors) return P.backlinksTask + P.backlinksRow * 100
      // history: one task plus a row per month (research-link-history.ts).
      if (input.history) return P.backlinksTask + P.backlinksRow * 36
      return P.backlinksTask + P.backlinksRow * (input.pages ? 1000 : limit)
    case 'link_gap':
      if (input.pages) return P.backlinksTask + P.backlinksRow * 1000
      return (
        (1 + (input.competitors?.length || GAP_COMPETITORS)) *
        (P.backlinksTask + P.backlinksRow * 1000)
      )
    case 'serp': {
      if (!n) {
        // On the standard queue: its pages plus the Web-tab check's page.
        return (
          TRACKED_SEARCHES *
          (Math.ceil(TRACKED_DEPTH / 10) + 1) *
          P.serpStandardPage
        )
      }
      const depth = input.depth ?? SERP_DEPTH
      const kept = Math.min(n, SERP_KEYWORDS)
      // One domain_rank call for every domain in the results.
      const rank =
        P.backlinksTask + P.backlinksRow * Math.min(1000, kept * depth)
      return kept * serpKeyword(depth) + rank
    }
    case 'serp_overlap':
      // More than 10 keywords cluster on the standard queue: one page each
      // plus the Web-tab check's page, with no retry.
      if (n > OVERLAP_KEYWORDS) {
        return Math.min(n, CLUSTER_KEYWORDS) * 2 * P.serpStandardPage
      }
      return n * serpKeyword(OVERLAP_DEPTH)
    case 'outlines':
      // On the standard queue: one page each plus the Web-tab check's page.
      // Ahrefs costs nothing here.
      return Math.min(n, OUTLINE_KEYWORDS) * 2 * P.serpStandardPage
    case 'business_profile':
      return (
        (1 + Math.min(input.competitors?.length ?? 0, PROFILE_COMPETITORS)) *
        P.businessProfile
      )
    case 'maps_grid':
      return (input.grid === 5 ? 25 : 9) * P.mapsStandardSearch
    case 'index_check':
      // site: plus each phrase, on desktop and mobile.
      return (1 + INDEX_CHECK_PHRASES) * 2 * serpKeyword(10)
    case 'mentions':
      return (
        MENTION_TERMS * (P.backlinksTask + P.backlinksRow * 100) +
        P.backlinksTask +
        P.backlinksRow * 1000
      )
    case 'ai_answers': {
      // counts: one task per engine (research-ai-mentions.ts).
      if (input.counts) return 2 * (P.mentionsTask + P.mentionsRow * 5)
      if (input.competitors?.length) {
        return (
          CITED_DOMAINS *
          CITED_PLATFORMS *
          (P.mentionsTask + P.mentionsRow * CITED_ANSWERS)
        )
      }
      // Reading back tasks an earlier run paid for costs nothing.
      if (input.tasks?.length && !n) return 0
      const questions = n
        ? Math.min(n, AI_ANSWER_MAX_QUESTIONS)
        : AI_ANSWER_QUESTIONS
      const samples = Math.min(input.samples ?? 1, AI_ANSWER_SAMPLES)
      return questions * samples * P.aiAnswerQuestion
    }
    default:
      // Not an action: the tool's own checks reject it.
      return 0
  }
}

// Actions whose cost grows with the keywords sent, so a call that does not
// fit can run on fewer.
const LIST_ACTIONS: Partial<Record<ResearchAction, number>> = {
  keyword_metrics: 1,
  keyword_ideas: 1,
  serp: 1,
  serp_overlap: 2,
  ai_answers: 1,
  outlines: 1,
}

// The input with only as many keywords, first first, as budgetUsd pays for
// at the worst case, or null when not even the fewest fit. The caller
// passes keywords in the order that matters, such as by search volume.
export function fitResearch<T extends CeilingInput>(
  input: T,
  budgetUsd: number,
): { input: T; kept: number; asked: number } | null {
  const asked = input.keywords.length
  if (researchCeilingUsd(input) <= budgetUsd) {
    return { input, kept: asked, asked }
  }
  // Clustering stays clustering: fewer than 11 keywords would compare pairs
  // on live searches instead.
  const clustering = input.action === 'serp_overlap' && asked > OVERLAP_KEYWORDS
  const fewest = clustering ? OVERLAP_KEYWORDS + 1 : LIST_ACTIONS[input.action]
  if (!fewest || !asked || input.competitors?.length) return null
  for (let kept = asked - 1; kept >= fewest; kept--) {
    const fewer = { ...input, keywords: input.keywords.slice(0, kept) }
    if (researchCeilingUsd(fewer) <= budgetUsd) {
      return { input: fewer, kept, asked }
    }
  }
  return null
}
