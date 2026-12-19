// The crawl audit without the crawler's own fetching, for the hosted free
// tools: they fetch pages in a Worker, then build and audit the same page
// records `seo crawl` does.
export { explainRule, type RuleInfo } from '../../rules.js'
export type { PageFetchResult } from '../../types.js'
export { snapshotFetchedPage } from '../monitoring/crawl-snapshot.js'
export type { CrawlPageSnapshot } from '../monitoring/types.js'
export { auditCrawlPages } from './audit.js'
export type { CrawlIssue } from './report.js'
