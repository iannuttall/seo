import type { CommandId } from './types.js'

// The report id a command run counts as in the anonymous usage stats. Older
// ids keep their names, so counts stay comparable across versions. Every id
// here must also be in TELEMETRY_REPORTS (telemetry.ts) and in the stats
// server's accept-list (apps/web/src/content/telemetry/report-ids.mjs), or
// the run is never counted. Listing (seo_sites), raw rows (seo_data), URL
// submissions and feedback are not audits and return null.

const SECTION_REPORTS: Record<string, string> = {
  overview: 'search-performance-overview',
  'quick-wins': 'quick-wins',
  'low-ctr': 'ctr-underperformers',
  'high-ctr': 'high-ctr',
  'striking-distance': 'striking-distance',
  'second-page': 'second-page',
  'content-decay': 'decaying-pages',
  cannibalization: 'cannibalisation',
  'traffic-drop': 'traffic-anomaly',
  'ai-queries': 'ai-queries',
  'image-search': 'image-search',
  bing: 'bing-comparison',
  issues: 'site-issues',
  'google-updates': 'google-updates',
  progress: 'seo-progress',
  'cited-pages': 'cited-pages',
  prune: 'content-pruning',
  history: 'site-history',
  teardown: 'teardown',
  'weekly-audit': 'weekly-audit',
}

const RESEARCH_REPORTS: Record<string, string> = {
  keyword_metrics: 'keyword-metrics',
  ranked_keywords: 'ranked-keywords',
  serp: 'serp-results',
  competitors: 'serp-competitors',
  backlinks: 'link-evidence',
  link_gap: 'link-gap',
  ai_answers: 'ai-answers',
  top_pages: 'top-pages',
  pages_by_backlinks: 'pages-by-backlinks',
  keyword_ideas: 'keyword-ideas',
  serp_overlap: 'serp-overlap',
  index_check: 'index-check',
  mentions: 'brand-mentions',
  outlines: 'serp-outlines',
  maps_grid: 'maps-grid',
  business_profile: 'business-profile',
}

export function telemetryReportFor(
  command: CommandId,
  args: { section?: string; action?: string } = {},
): string | null {
  if (command === 'report') {
    return SECTION_REPORTS[args.section || 'overview'] ?? null
  }
  if (command === 'research') return RESEARCH_REPORTS[args.action ?? ''] ?? null
  return (
    (
      {
        next: 'next-step',
        page: 'page-opportunities',
        compare: 'measure-change',
        index: 'link-recovery',
        crawl: 'site-crawl',
        'internal-links': 'internal-links',
        lint: 'copy-lint',
      } as Partial<Record<CommandId, string>>
    )[command] ?? null
  )
}
