import type { JsOnlyContent } from '../js-only-content.js'
export interface GscRow {
  keys: string[]
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type CrawlerIdentity = {
  name: string
  robotsToken: string
  version: string
  userAgent: string
  documentationUrl: string
}

export type AccessBlockEvidence = {
  provider: 'cloudflare' | 'unknown'
  kind: 'challenge' | 'firewall' | 'rate-limit' | 'authentication'
  status: number
  crawler: CrawlerIdentity
  indicators: string[]
  requestId?: string
  guidance: {
    summary: string
    recommendedAction: string
    securityNote: string
    documentationUrl?: string
  }
}

export interface PageFetchResult {
  url: string
  finalUrl: string
  status: number
  headers: Record<string, string>
  html: string
  usedJs: boolean
  diagnostics: PageFetchDiagnostics
  warnings: string[]
  robotsTxt?: {
    url: string
    allowed: boolean | null
    availability:
      | 'available'
      | 'absent'
      | 'access-blocked'
      | 'rate-limited'
      | 'unreachable'
      | 'unreadable'
    status?: number
    error?: string
    matchedLine?: string
  }
}

export interface PageFetchDiagnostics {
  source: 'cache' | 'network' | 'rendered'
  cache: 'hit' | 'miss' | 'bypass'
  fetched: boolean
  rendered: boolean
  blocked: boolean
  durationMs: number
  retries: number
  rateLimit: {
    host: string
    concurrency: number
    intervalCap: number
    intervalMs: number
  }
  backpressure?: {
    host: string
    status: 'ok' | 'slowed' | 'stopped'
    reason?: string
    delayMs: number
    cooldownUntil?: string
    consecutiveSlow: number
    consecutiveBlocked: number
    consecutiveErrors: number
    recentP95Ms?: number
  }
  accessBlock?: AccessBlockEvidence
  robotsTxt?: {
    url: string
    cache: 'hit' | 'miss' | 'bypass'
    allowed: boolean | null
    availability:
      | 'available'
      | 'absent'
      | 'access-blocked'
      | 'rate-limited'
      | 'unreachable'
      | 'unreadable'
    status?: number
    error?: string
  }
  redirectChain?: Array<{
    url: string
    status: number
    location?: string
  }>
  rendering?: {
    mode: 'auto' | 'on' | 'off'
    status:
      | 'not-requested'
      | 'not-needed'
      | 'skipped'
      | 'rendered'
      | 'unavailable'
      | 'failed'
    raw?: {
      source: 'cache' | 'network'
      cache: 'hit' | 'miss' | 'bypass'
      url: string
      finalUrl: string
      status: number
    }
    documentDifference?: RenderingDocumentDifference
    // Text of the rendered page missing from the raw HTML, when it matters.
    jsOnlyContent?: JsOnlyContent
    browser?: {
      source:
        | 'environment'
        | 'playwright-cache'
        | 'agent-browser-cache'
        | 'system'
      product: string
      version?: string
    }
    navigation?: {
      waitUntil: 'domcontentloaded'
      networkIdleTimeoutMs: number
      networkIdleReached: boolean
    }
    consoleErrors?: string[]
    pageErrors?: string[]
    failedRequests?: Array<{
      url: string
      resourceType: string
      error: string
    }>
    securityObservations?: Array<{
      kind: 'content-security-policy' | 'cors' | 'mixed-content'
      message: string
    }>
    error?: string
  }
}

export type RenderingDocumentField =
  | 'title'
  | 'metaDescription'
  | 'canonical'
  | 'robots'
  | 'headings'
  | 'links'
  | 'content'
  | 'structuredData'

export type RenderingDocumentSnapshot = {
  title?: string
  metaDescription?: string
  canonical: {
    status: import('../extract/canonical.js').CanonicalEvidence['status']
    url?: string
  }
  robots: {
    meta?: string
    googlebot?: string
    http?: string
  }
  headings: Array<{ level: number; text: string }>
  links: {
    total: number
    internal: number
    external: number
    fingerprint: string
  }
  content: {
    characters: number
    wordCount: number
    fingerprint: string
  }
  structuredData: {
    blocks: number
    formats: Array<'json-ld' | 'microdata' | 'rdfa'>
    schemaTypes: string[]
  }
}

export type RenderingDocumentDifference = {
  raw: RenderingDocumentSnapshot
  rendered: RenderingDocumentSnapshot
  changed: RenderingDocumentField[]
}

export interface CoverageField {
  phraseCount: number
  matchedTerms: string[]
  missingTerms: string[]
  termCoverage: number
}

export type QueryContentClassification =
  | 'covered'
  | 'serp-framing'
  | 'content-gap'
  | 'technical-check'
  | 'fetch-failed'

export type QueryContentSignal =
  | 'http-non-2xx'
  | 'http-no-content'
  | 'redirected'
  | 'fetch-incomplete'
  | 'exact-phrase-missing'
  | 'title-gap'
  | 'meta-description-gap'
  | 'h1-gap'
  | 'body-gap'
  | 'blocked'
  | 'meta-noindex'
  | 'x-robots-noindex'
  | 'canonical-mismatch'

export interface QueryContentCoverage {
  verifiedAt: string
  query: string
  url: string
  finalUrl?: string
  status: 'verified' | 'failed'
  error?: string
  httpStatus?: number
  warnings?: string[]
  wordCount?: number
  fetchDiagnostics?: PageFetchDiagnostics
  contentGapScore: number
  queryTerms: string[]
  fields: {
    title: CoverageField
    h1: CoverageField
    metaDescription: CoverageField
    mainContent: CoverageField
  }
  classification: QueryContentClassification
  signals: QueryContentSignal[]
  recommendation: string
  summary: string
}

export type ContentExtractor = 'crawler' | 'defuddle' | 'readability'

export interface ContentExtractionDiagnostics {
  requested: ContentExtractor
  used: ContentExtractor
  fallback: boolean
  fallbackReason?: 'defuddle_error' | 'defuddle_empty'
  fallbackDetail?: string
  wordCountSource: 'defuddle' | 'local_cjk_aware'
  baseUrl: string
  extractorType?: string
  /** React streaming segments moved into place before extraction. */
  streamedSegments?: {
    resolved: number
    skipped: number
    truncated: boolean
  }
}

export type ExtractedLinkLocation =
  | 'main-content'
  | 'navigation'
  | 'footer'
  | 'other'

export type GoogleRichResultAssessmentStatus =
  | 'no-required-properties'
  | 'required-properties-observed'
  | 'missing-required-properties'
  | 'retired'
  | 'not-assessed'

export type GoogleRichResultAssessment = {
  format: 'json-ld' | 'microdata' | 'rdfa'
  block?: number
  path: string
  schemaType:
    | 'Article'
    | 'BlogPosting'
    | 'NewsArticle'
    | 'Product'
    | 'BreadcrumbList'
    | 'FAQPage'
  feature: 'article' | 'product-snippet' | 'breadcrumb' | 'faq'
  status: GoogleRichResultAssessmentStatus
  observedProperties: string[]
  missingRequiredProperties: string[]
  limitations: string[]
  documentationUrl: string
}

export type GoogleRichResultAssessmentSelection = {
  limit: number
  eligible: number
  returned: number
  omitted: number
  partial: boolean
  eligibleByStatus: Record<GoogleRichResultAssessmentStatus, number>
  returnedByStatus: Record<GoogleRichResultAssessmentStatus, number>
  omittedByStatus: Record<GoogleRichResultAssessmentStatus, number>
}

export interface ExtractedPage {
  url: string
  finalUrl: string
  title?: string
  metaDescription?: string
  metaRobots?: string
  xRobotsTag?: string
  // Bing's AI Grounding opt-out, noarchive or nocache, from the robots and
  // bingbot meta tags and the X-Robots-Tag header.
  bingAi?: import('../robots-directives.js').BingAiControl
  canonical?: string
  canonicalEvidence?: import('../extract/canonical.js').CanonicalEvidence
  lang?: string
  hasViewport: boolean
  headings: Array<{ level: number; text: string }>
  links: Array<{
    href: string
    text: string
    rel: string[]
    internal: boolean
    location: ExtractedLinkLocation
  }>
  markdownAlternates?: string[]
  describedBy?: string[]
  hreflang: Array<{ hreflang: string; href: string }>
  jsonLd: unknown[]
  invalidJsonLdCount: number
  invalidJsonLdSamples: Array<{ snippet: string; error: string }>
  unrecognizedJsonLdTypes?: Array<{
    block: number
    path: string
    value: string
    reason:
      | 'missing-schema-context'
      | 'unresolved-context'
      | 'unsupported-vocabulary'
  }>
  structuredDataFormats?: Array<'json-ld' | 'microdata' | 'rdfa'>
  googleRichResults?: GoogleRichResultAssessment[]
  schemaSameAsEvidence?: Array<{
    url: string
    block: number
    path: string
    subjectId?: string
    subjectTypes: string[]
  }>
  invalidSchemaSameAs?: Array<{ block: number; path: string; value: string }>
  schemaTypes: string[]
  openGraph: Record<string, string>
  twitter: Record<string, string>
  author?: string
  hasAuthor: boolean
  hasDate: boolean
  imagesTotal: number
  imagesMissingAlt: number
  oversizedImageCandidates: Array<{
    src: string
    width?: number
    height?: number
    detectedFrom: string
  }>
  mixedContentUrls: string[]
  semanticHtml: boolean
  questionHeadings: number
  listCount: number
  tableCount: number
  structuredBlocks: number
  answerable: boolean
  contentText: string
  excerpt?: string
  wordCount: number
  contentExtraction: ContentExtractionDiagnostics
  warnings: string[]
}
