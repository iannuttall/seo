// biome-ignore-all lint/style/noExcessiveLinesPerFile: central rule guidance registry for CLI and MCP parity.

type RuleDefinition = {
  id: string
  title: string
  category:
    | 'canonical'
    | 'content'
    | 'response'
    | 'headings'
    | 'images'
    | 'indexability'
    | 'international'
    | 'links'
    | 'metadata'
    | 'mobile'
    | 'performance'
    | 'security'
    | 'social'
    | 'structured-data'
    | 'agents'
  defaultSeverity: 'low' | 'medium' | 'high'
  whyItMatters: string
  howToFix: string
  impactIfIgnored: string
  howToVerify: string
  review?: {
    question: string
    changeOnlyIf: string
    ifNotNeeded: string
    doNot?: string[]
  }
  agentHints?: {
    evidenceFields?: string[]
    suggestedCommands?: string[]
  }
}

export type RuleRecommendation = 'fix' | 'review'

const RULE_DEFINITIONS = [
  {
    id: 'missing_title',
    title: 'Title missing',
    category: 'metadata',
    defaultSeverity: 'high',
    whyItMatters:
      'The title is the main search-result headline and one of the clearest page-topic signals. Without it, search engines invent a label and users get a weaker reason to click.',
    howToFix:
      'Add one descriptive title that names the page topic and matches the main query intent. Keep it useful for humans first.',
    impactIfIgnored:
      'The page can look vague in search results, earn lower CTR, and send weaker relevance signals.',
    howToVerify:
      'Re-run `seo audit-page --url <url>` and confirm the title is present in the page audit output.',
    agentHints: {
      evidenceFields: ['page.title'],
      suggestedCommands: ['seo audit-page --url <url> --json'],
    },
  },
  {
    id: 'empty_title',
    title: 'Title empty',
    category: 'metadata',
    defaultSeverity: 'high',
    whyItMatters:
      'The page has a <title> element with no text. Search engines treat it like a missing title and write their own headline for the result.',
    howToFix:
      'Fill the title element with a descriptive title that names the page topic. An empty title usually means a template field or CMS value is blank.',
    impactIfIgnored:
      'The page can look vague in search results, earn lower CTR, and send weaker relevance signals.',
    howToVerify: 'Re-run the crawl and confirm the title element has text.',
    agentHints: {
      evidenceFields: ['page.title'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'title_too_wide',
    title: 'Title may truncate on some devices',
    category: 'metadata',
    defaultSeverity: 'low',
    whyItMatters:
      'Google has no fixed title length limit, but title links are truncated to fit the available device width. Important wording placed late may not always display.',
    howToFix:
      'Review the title rather than shortening it blindly. Put the clearest page-specific wording first and remove filler only when meaning is preserved.',
    impactIfIgnored:
      'Some result layouts may truncate later words. This is a display estimate, not an indexing or ranking defect.',
    howToVerify:
      'Re-run the audit and review estimatedPixels, referencePixels, confidence, and profile. Confirm the important wording appears early.',
    agentHints: {
      evidenceFields: [
        'page.title',
        'issue.evidence.estimatedPixels',
        'issue.evidence.referencePixels',
        'issue.evidence.confidence',
        'issue.evidence.profile',
      ],
      suggestedCommands: ['seo audit-page --url <url> --json'],
    },
  },
  {
    id: 'title_too_short',
    title: 'Title is very short',
    category: 'metadata',
    defaultSeverity: 'low',
    whyItMatters:
      "Bing's webmaster guidelines say overly short titles may reduce indexing reliability, ranking and eligibility for its AI answers and citations. A title of a word or two rarely says what the page is about, and search engines often write their own instead.",
    howToFix:
      'Write a title that names what the page is about and what makes it different, such as the product, place or question it answers. Fix the template when many pages share the problem.',
    impactIfIgnored:
      'Search engines may rewrite the title, and the result gives searchers little reason to click.',
    howToVerify:
      'Re-run the crawl and confirm the title is at least the length in issue.evidence.minCharacters. The length is a heuristic: Bing publishes no number.',
    agentHints: {
      evidenceFields: [
        'page.title',
        'issue.evidence.characters',
        'issue.evidence.minCharacters',
      ],
    },
  },
  {
    id: 'title_duplicate',
    title: 'Duplicate title',
    category: 'metadata',
    defaultSeverity: 'medium',
    whyItMatters:
      'When multiple pages share the same title, search engines and users get a weaker signal about which page is the right result.',
    howToFix:
      'Rewrite each title so it reflects the specific page, including the unique entity, intent, location, product, or angle.',
    impactIfIgnored:
      'Search engines may pick the wrong page to rank, and users may see repetitive snippets that do not explain the difference.',
    howToVerify:
      'Re-run the crawl and confirm this title appears on only one indexable URL.',
    agentHints: {
      evidenceFields: [
        'page.title',
        'issue.evidence.duplicateCount',
        'issue.evidence.sampleUrls',
      ],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'h1_missing',
    title: 'Missing H1',
    category: 'headings',
    defaultSeverity: 'low',
    whyItMatters:
      'A descriptive main heading helps readers and assistive technology identify the page topic and navigate its content.',
    howToFix:
      'Add one clear H1 near the top of the main content. Make it describe the specific page, not just a generic section label.',
    impactIfIgnored:
      'The visible document outline may be less clear to readers and assistive technology.',
    howToVerify:
      'Re-run the crawl and confirm an H1 describes the page’s main visible topic.',
    agentHints: {
      evidenceFields: ['page.h1', 'page.h1Count'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'h1_multiple',
    title: 'Multiple H1 headings',
    category: 'headings',
    defaultSeverity: 'low',
    whyItMatters:
      'Multiple H1 headings are valid HTML. Keeping one H1 is a common convention that keeps the visible document outline clear for readers and assistive technology. This is a convention heuristic, not a search-engine requirement.',
    howToFix:
      'Review the headings before changing anything. If one heading describes the whole page, keep it as the H1 and move the others to H2 or below so the outline stays consistent.',
    impactIfIgnored:
      'The visible document outline may be harder to scan, and templates can drift into inconsistent heading use.',
    howToVerify:
      'Re-run the crawl and confirm h1Count matches the intended heading structure.',
    agentHints: {
      evidenceFields: ['page.h1', 'page.h1Count'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'canonical_invalid',
    title: 'Canonical URL is invalid',
    category: 'canonical',
    defaultSeverity: 'high',
    whyItMatters:
      'A malformed or non-HTTP canonical cannot identify a valid preferred page and may be ignored by search engines.',
    howToFix:
      'Replace it with one absolute HTTP or HTTPS URL for the intended preferred page.',
    impactIfIgnored:
      'Search engines receive unusable consolidation evidence and may choose a different canonical on their own.',
    howToVerify:
      'Re-run the page audit and confirm the canonical resolves to the intended HTTP or HTTPS URL.',
    agentHints: {
      evidenceFields: [
        'page.canonical',
        'page.canonicalRaw',
        'issue.evidence.canonicalRaw',
      ],
      suggestedCommands: ['seo audit-page --url <url> --json'],
    },
  },
  {
    id: 'canonical_conflict',
    title: 'Canonical declarations conflict',
    category: 'canonical',
    defaultSeverity: 'high',
    whyItMatters:
      'Different canonical targets in HTML or HTTP headers give search engines contradictory consolidation signals.',
    howToFix:
      'Choose one preferred absolute URL and make every canonical declaration agree, or remove the extra declaration source.',
    impactIfIgnored:
      'Search engines may ignore the declarations or select a different canonical than the site intended.',
    howToVerify:
      'Re-run the crawl and confirm canonicalStatus is single with one intended target.',
    agentHints: {
      evidenceFields: ['page.canonicalCandidates', 'page.canonicalStatus'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'canonical_multiple',
    title: 'Canonical declared more than once',
    category: 'canonical',
    defaultSeverity: 'low',
    whyItMatters:
      'Repeated canonical declarations are error-prone even when they currently point to the same URL.',
    howToFix:
      'Keep one canonical method per response where practical. If HTML and HTTP headers are both required, keep their targets identical.',
    impactIfIgnored:
      'A future template or header change can create a hidden canonical conflict.',
    howToVerify: 'Re-run the crawl and confirm canonicalStatus is single.',
    agentHints: {
      evidenceFields: ['page.canonicalCandidates', 'page.canonicalStatus'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'canonical_outside_head',
    title: 'Canonical appears outside the HTML head',
    category: 'canonical',
    defaultSeverity: 'medium',
    whyItMatters:
      'Google only accepts an HTML canonical link element in the document head.',
    howToFix:
      'Move the canonical link element into a valid head section and keep one absolute preferred URL.',
    impactIfIgnored:
      'The body declaration may be ignored, leaving the page without the intended canonical signal.',
    howToVerify:
      'Re-run the crawl and confirm the canonical candidate source is html-head.',
    agentHints: {
      evidenceFields: ['page.canonicalCandidates', 'page.canonicalStatus'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'canonical_streamed_in_body',
    title: 'Canonical streamed into the body',
    category: 'canonical',
    defaultSeverity: 'medium',
    whyItMatters:
      'This Next.js App Router response put the canonical link in the body because Next.js streamed the page metadata after the head was sent. Next.js streams metadata to Googlebot and browsers, and sends it in the head only to bots on its HTML-limited list, such as Bingbot. Google documents that it only accepts a canonical link in the head. Next.js states that Googlebot reads streamed metadata correctly, but a browser render can leave the link in the body.',
    howToFix:
      'If Google must see the canonical in the head, make Next.js send metadata before the body for Googlebot. Set htmlLimitedBots in the Next.js config to a pattern that matches Googlebot as well as the default bots, or to /.*/ to turn streaming metadata off for everyone. Waiting for metadata can slow the first byte.',
    impactIfIgnored:
      'Google may ignore the canonical and choose its own, which matters most when the canonical points to another URL. Placement depends on the user agent and cache state, so repeated fetches of the same URL can disagree.',
    howToVerify:
      'Fetch the URL with a Googlebot user agent and confirm the canonical is in the head, then re-run the crawl and confirm canonicalStatus is single.',
    review: {
      question:
        'Should Google receive this canonical in the head, or is relying on Next.js streamed metadata acceptable for this site?',
      changeOnlyIf:
        'Change the config when canonicals consolidate duplicate or parameter URLs, or when Search Console reports a Google-selected canonical that differs from the declared one.',
      ifNotNeeded:
        'Record that Next.js streams metadata into the body for Googlebot, and keep checking Google-selected canonicals in Search Console.',
      doNot: [
        'Do not treat the URL Inspection live test as proof of head placement. Its Google-InspectionTool user agent is on the Next.js HTML-limited list, so it receives metadata in the head.',
        'Do not hand-write a second canonical into the layout; that creates duplicate declarations.',
      ],
    },
    agentHints: {
      evidenceFields: [
        'page.canonicalCandidates',
        'page.canonicalStatus',
        'page.responseHeaders',
      ],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'canonical_mismatch',
    title: 'Canonical differs from final URL',
    category: 'canonical',
    defaultSeverity: 'medium',
    whyItMatters:
      'A canonical pointing somewhere else tells search engines that another URL may be the preferred page. That is useful when intentional and risky when accidental.',
    howToFix:
      'If this page should rank, make the canonical self-referencing. If another URL is preferred, make sure internal links and redirects also point there.',
    impactIfIgnored:
      'Search engines may consolidate signals into the wrong URL or drop this URL from search results.',
    howToVerify:
      'Re-run the page audit and confirm the canonical matches the fetched final URL, or inspect the preferred target instead.',
    agentHints: {
      evidenceFields: ['page.canonical', 'page.finalUrl'],
      suggestedCommands: ['seo audit-page --url <url> --json'],
    },
  },
  {
    id: 'canonical_non_absolute',
    title: 'Canonical uses a relative URL',
    category: 'canonical',
    defaultSeverity: 'low',
    whyItMatters:
      'Search engines can usually resolve relative canonicals, but absolute canonical URLs are clearer and less fragile across mirrors, previews, and rendered variants.',
    howToFix:
      'Use a full https URL in the canonical tag, including protocol, host, and path.',
    impactIfIgnored:
      'Canonical signals are easier to misread when pages are copied, proxied, or rendered from alternate origins.',
    howToVerify:
      'Re-run the crawl and confirm canonicalRaw starts with http:// or https://.',
    agentHints: {
      evidenceFields: ['page.canonicalRaw', 'page.canonical'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'canonical_chain',
    title: 'Canonical chain',
    category: 'canonical',
    defaultSeverity: 'medium',
    whyItMatters:
      'A canonical that points to another URL which then canonicalizes again creates an indirect consolidation path.',
    howToFix:
      'Point the first page directly at the final preferred URL, or make the intermediate canonical target self-referencing.',
    impactIfIgnored:
      'Search engines may ignore or reinterpret the canonical path, especially at scale.',
    howToVerify:
      'Re-run the crawl and confirm the canonical target is self-referencing.',
    agentHints: {
      evidenceFields: [
        'page.canonical',
        'issue.evidence.nextCanonical',
        'issue.evidence.chain',
      ],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'connection_error',
    title: 'Connection error',
    category: 'response',
    defaultSeverity: 'high',
    whyItMatters:
      'A URL that cannot be fetched is invisible to users, search crawlers, and AI agents. It may be a DNS, TLS, timeout, firewall, or server availability problem.',
    howToFix:
      'Check DNS, TLS certificates, firewall/CDN rules, server logs, and timeout behavior. Make the URL return a stable 2xx response or one direct redirect to the replacement.',
    impactIfIgnored:
      'The page cannot be crawled, ranked, or cited while the connection failure remains.',
    howToVerify:
      'Re-run the crawl and confirm the URL returns a normal HTTP status instead of status 0.',
  },
  {
    id: 'crawler_access_blocked',
    title: 'Crawler access blocked',
    category: 'response',
    defaultSeverity: 'medium',
    whyItMatters:
      'The audit could not observe the intended page because an authentication layer, rate limit, firewall, or challenge intercepted this crawler. This limits the audit evidence but does not prove that search engines or users are blocked.',
    howToFix:
      'First confirm the block is unintended. If the audit should have access, use the provider evidence in the report to grant temporary, narrow access for the audit machine source IP, required hostname or paths, and the exact crawler User-Agent. Do not trust a User-Agent by itself.',
    impactIfIgnored:
      'The affected URL remains unverified in this crawl, so content and indexability checks cannot support a pass or an all-clear.',
    howToVerify:
      'Re-run the same health check and confirm access.blockedRequests is zero and the URL returns its intended status without challenge evidence.',
    agentHints: {
      evidenceFields: [
        'request.accessBlock',
        'report.access',
        'issue.evidence.accessBlock',
      ],
      suggestedCommands: ['seo crawl --sitemap-url <url> --health --json'],
    },
  },
  {
    id: 'soft_authentication_gate',
    title: 'Page appears to be an authentication gate',
    category: 'response',
    defaultSeverity: 'medium',
    whyItMatters:
      'The URL returned a successful HTML response, but the visible document looks like a login gate rather than the intended public page. Users and crawlers may receive a 200 response without the content they expected.',
    howToFix:
      'Confirm whether authentication is intentional. Public URLs should return their public content without a login form. Protected URLs should use a clear 401 or 403 response where appropriate and should not appear in public sitemaps or internal crawl paths.',
    impactIfIgnored:
      'A login page can be mistaken for the intended content, producing misleading crawl results and weak search or agent access.',
    howToVerify:
      'Fetch the affected URL without a session and confirm it returns the intended public page, or a deliberate authentication status for protected content.',
    agentHints: {
      evidenceFields: ['page.softAuthenticationGate', 'page.finalUrl'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'universal_analytics_tag',
    title: 'Universal Analytics tag still loaded',
    category: 'response',
    defaultSeverity: 'low',
    whyItMatters:
      'Google shut down Universal Analytics: standard properties stopped processing data on 1 July 2023, and from July 2024 no Universal Analytics property can be opened. The UA- ID itself now records nothing. But a gtag.js or analytics.js tag with a UA- ID can still send visits to GA4 through a connected site tag set in Google Analytics, which Google set up for many sites when it created their GA4 properties, so this tag may be what feeds GA4.',
    howToFix:
      "Do not delete the tag first. Find the GA4 web stream's measurement ID (G-...) in Google Analytics, load and configure that ID in the gtag.js snippet (or add a GA4 tag in Google Tag Manager), check that the Realtime report shows visits, then remove the UA- ID.",
    impactIfIgnored:
      'The page keeps a tag tied to a retired product. If GA4 data reaches Google Analytics only through a connected site tag, it depends on a setting no longer shown in the Universal Analytics interface.',
    howToVerify:
      'Re-run the crawl and confirm no script on the page has a UA- ID, and that the GA4 Realtime report shows a visit to the page.',
    review: {
      question:
        'Does Google Analytics 4 get visits from this page, and through which tag?',
      changeOnlyIf:
        'Put the GA4 measurement ID on the page and confirm Realtime shows visits before removing the UA- ID.',
      ifNotNeeded:
        'Record that the page is measured with another tool and the UA- tag can go.',
    },
    agentHints: {
      evidenceFields: ['page.analyticsTags'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'js_only_content',
    title: 'Text that only appears after JavaScript runs',
    category: 'agents',
    defaultSeverity: 'medium',
    whyItMatters:
      'Part of the page, such as a pricing table, an FAQ or reviews, is not in the HTML the server sends. Crawlers and agents that read that HTML without running scripts cannot read or quote it. Google renders JavaScript, so this is about other crawlers. It is high on the home page and buyer pages, such as pricing, docs and sign-up.',
    howToFix:
      'Put the listed sections in the HTML the server sends, with server-side rendering or static generation. Text hidden in tabs or accordions is fine when it is in the HTML.',
    impactIfIgnored:
      'Crawlers that skip JavaScript describe the page without the missing sections.',
    howToVerify:
      'Re-run the crawl and confirm the page no longer lists text that only appears after JavaScript.',
    review: {
      question:
        'Is the listed text content people search for or buy on, rather than something personal such as a signed-in name?',
      changeOnlyIf:
        'The listed sections are content you want AI answers and search engines to read.',
      ifNotNeeded:
        'Leave it when the text is personal, live data such as stock levels, or only shown after a person acts.',
    },
    agentHints: {
      evidenceFields: ['page.fetchDiagnostics.rendering.jsOnlyContent'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'client_rendered_content',
    title: 'Important content requires JavaScript rendering',
    category: 'response',
    defaultSeverity: 'medium',
    whyItMatters:
      'The raw HTML contained very little content and the useful document appeared only after JavaScript rendering. Some crawlers, agents, previews, and constrained clients do not run the page JavaScript.',
    howToFix:
      'Render the important page content into the initial HTML, or publish a complete server-generated representation such as negotiated Markdown. Keep navigation, headings, canonicals, and indexability signals available without client execution.',
    impactIfIgnored:
      'Clients that do not execute JavaScript may see an empty shell or miss important content and links.',
    howToVerify:
      'Re-run the crawl and confirm the raw and rendered content observations contain the same important document content.',
    agentHints: {
      evidenceFields: [
        'page.fetchDiagnostics.rendering.documentDifference',
        'page.usedJs',
      ],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'near_empty_content',
    title: 'Near-empty main content',
    category: 'content',
    defaultSeverity: 'low',
    whyItMatters:
      'The extracted main content contains fewer than ten words. This is a review heuristic, not a search-engine word-count requirement. The page may be intentional, incomplete, or dependent on client-side rendering.',
    howToFix:
      'Confirm that the intended body content and internal links exist in the server-delivered HTML. If the useful page appears only after client JavaScript, render it on the server or pre-render it. Leave deliberately minimal pages alone when their purpose is clear.',
    impactIfIgnored:
      'Crawlers and clients that do not execute JavaScript may receive an empty shell or too little context to understand and navigate the page.',
    howToVerify:
      'Fetch the page without browser rendering and confirm the initial HTML contains the intended main content and crawlable links. Then re-run the crawl and review the extracted word count and content sample.',
    agentHints: {
      evidenceFields: [
        'page.wordCount',
        'page.contentSample',
        'page.outgoingInternalCount',
        'page.fetchDiagnostics.rendering',
      ],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'crawl_single_page_reach',
    title: 'Crawl could reach only the start page',
    category: 'links',
    defaultSeverity: 'high',
    whyItMatters:
      'The start page had no crawlable internal links and no sitemap returned URLs, so the crawl checked one page. Every other finding in this report covers that page only. The page probably builds its links with JavaScript.',
    howToFix:
      'Rerun with `--rendering on` so the crawler reads the links a browser sees, or pass the pages to check with `--mode list`. For crawlers that do not run JavaScript, put plain `<a href>` links in the initial HTML and publish a sitemap.',
    impactIfIgnored:
      'Crawlers and audits that do not run JavaScript can find only this page, so the rest of the site stays unchecked and harder to discover.',
    howToVerify:
      'Rerun the crawl and confirm it retains more than one page and the start page reports internal links.',
    agentHints: {
      evidenceFields: [
        'page.outgoingInternalCount',
        'report.sitemapDiscovery.urlsReturned',
        'page.fetchDiagnostics.rendering',
      ],
      suggestedCommands: [
        'seo crawl <url> --rendering on --json',
        'seo crawl --mode list --urls <url>,<url> --json',
      ],
    },
  },
  {
    id: 'soft_404',
    title: 'Unknown URLs return a successful response',
    category: 'response',
    defaultSeverity: 'high',
    whyItMatters:
      'Known-nonexistent URLs returned a successful response or redirected to another successful page. Search engines and users cannot reliably distinguish missing content from a real page.',
    howToFix:
      'Return 404 or 410 for missing URLs. If a replacement exists, redirect only the specific retired URL to its closest relevant replacement rather than sending every unknown path to a generic page.',
    impactIfIgnored:
      'Google treats these responses as soft 404s, people who reach a missing URL are not told it is missing, and search and monitoring evidence about missing pages becomes hard to read.',
    howToVerify:
      'Request several made-up paths, including one at the site root and one nested path, and confirm each returns 404 or 410 without redirecting to a generic successful page.',
    agentHints: {
      evidenceFields: ['report.siteChecks.soft404'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'host_variant_not_redirected',
    title: 'www and the bare domain both serve the site',
    category: 'canonical',
    defaultSeverity: 'medium',
    whyItMatters:
      'The home page answered with a page on both www and the bare domain instead of one redirecting to the other. Every page can then be reached at two URLs, which splits links and leaves search engines to pick one.',
    howToFix:
      'Pick one host and send the other to it with a permanent (301 or 308) redirect for every path, at the host, CDN or DNS provider. Keep canonicals and sitemap URLs on the chosen host.',
    impactIfIgnored:
      'Links and signals can split across two copies of the site, and search results may show the host you did not choose.',
    howToVerify:
      'Request the home page on the other host and confirm it returns a 301 or 308 to the same path on the chosen host.',
    agentHints: {
      evidenceFields: ['report.siteChecks.hostVariant'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'client_error',
    title: 'Client error',
    category: 'response',
    defaultSeverity: 'high',
    whyItMatters:
      'A 4xx URL is a dead end for anyone who reaches it. A 404 or 410 on a page that was removed on purpose is normal and does not harm the rest of the site in Google; it matters when a link or the sitemap still sends people there, or when the page was removed by mistake.',
    howToFix:
      'If the page was removed by mistake, restore it. If it moved or has a matching replacement, add one direct 301 to that page. Otherwise leave the 404 or 410, and update the internal links and sitemap entries that point to it. Do not redirect it to the home page or block it in robots.txt.',
    impactIfIgnored:
      'Users who follow a link or sitemap entry to the URL hit a dead end.',
    howToVerify:
      'Re-run the crawl and confirm no internal link or sitemap entry points to the URL, and that it returns 404 or 410, or redirects once to a matching page.',
  },
  {
    id: 'server_error',
    title: 'Server error',
    category: 'response',
    defaultSeverity: 'high',
    whyItMatters:
      'A 5xx means the server failed to deliver the page. Persistent 5xx errors can slow crawling and remove pages from search.',
    howToFix:
      'Check application logs, hosting health, upstream services, and cache/CDN rules. Return 200 when fixed, or 503 only for planned maintenance.',
    impactIfIgnored:
      'Search engines may crawl less often and users cannot reach the affected pages.',
    howToVerify:
      'Re-run the crawl and confirm the affected URL no longer returns a 5xx status.',
  },
  {
    id: 'redirected_url',
    title: 'URL redirects',
    category: 'response',
    defaultSeverity: 'low',
    whyItMatters:
      'This crawl reached the page through a redirect. A direct redirect can be intentional. It becomes worth fixing when internal links, canonicals, or sitemap entries still point to the old URL.',
    howToFix:
      'Check why the old URL was requested. Update internal links, canonicals, and sitemap entries to the final URL when appropriate. Keep one direct 301 when the old URL must remain supported.',
    impactIfIgnored:
      'An avoidable redirect adds a request and can turn into a chain later. An intentional direct redirect needs no change.',
    howToVerify:
      'Re-run the crawl and confirm the requested URL is the same as the final URL, or that the redirect is intentional.',
    agentHints: {
      evidenceFields: [
        'page.url',
        'page.finalUrl',
        'page.status',
        'page.metaRefresh',
      ],
      suggestedCommands: ['seo redirect-trace --url <url> --json'],
    },
  },
  {
    id: 'redirect_canonical_loop',
    title: 'Redirect and canonical point at each other',
    category: 'canonical',
    defaultSeverity: 'high',
    whyItMatters:
      'This URL redirects to a page whose canonical names this URL again. The redirect tells search engines the page lives at the target, and the canonical says it lives here, so neither URL is a clear choice. When it is a site-wide pattern, such as a trailing slash redirect, it affects every page.',
    howToFix:
      'Pick one URL for each page. Then make the redirect, the canonical, internal links and sitemap entries all name that URL, and use a permanent (301 or 308) redirect for the other one.',
    impactIfIgnored:
      'Search engines may choose either URL, spread signals across both, or drop pages they cannot resolve.',
    howToVerify:
      'Re-run the crawl and confirm the URL either returns 200 with a self-referencing canonical, or redirects to a page whose canonical is that page.',
    agentHints: {
      evidenceFields: [
        'issue.evidence.requestedUrl',
        'issue.evidence.finalUrl',
        'issue.evidence.canonical',
      ],
      suggestedCommands: ['seo redirect-trace --url <url> --json'],
    },
  },
  {
    id: 'redirect_chain',
    title: 'Redirect chain',
    category: 'response',
    defaultSeverity: 'medium',
    whyItMatters:
      'Multiple redirect hops slow users and crawlers, and each hop is another place a migration can break.',
    howToFix:
      'Point internal links, canonicals, and sitemap URLs directly at the final destination. Keep only one necessary 301 from old URLs.',
    impactIfIgnored:
      'Pages load slower, crawl paths are less clear, and future redirects can turn into loops or dead ends.',
    howToVerify:
      'Re-run the crawl and confirm fetchDiagnostics.redirectChain has zero or one hop.',
  },
  {
    id: 'temporary_redirect',
    title: 'Temporary redirect on the same site',
    category: 'response',
    defaultSeverity: 'medium',
    whyItMatters:
      'A 302 or 307 says the move is temporary, so search engines may keep the old URL in their index and treat the new one as a stand-in. Bing asks for a 301 for a permanent move and a 302 only for a change that lasts less than two days. A redirect between two URLs on the same host, such as adding a trailing slash or moving a page, is almost always permanent.',
    howToFix:
      'Change the redirect to a 301 (or 308) when the old URL is gone for good, and point internal links and the sitemap at the new URL. Keep the 302 or 307 only for a move that will be undone within days.',
    impactIfIgnored:
      'Search engines may keep showing the old URL, and signals can stay split between the two.',
    howToVerify:
      'Re-run the crawl and confirm the redirect in issue.evidence answers with 301 or 308.',
    agentHints: {
      evidenceFields: ['issue.evidence.from', 'issue.evidence.status'],
      suggestedCommands: ['seo redirect-trace --url <url> --json'],
    },
  },
  {
    id: 'slow_response',
    title: 'Slow response in this crawl',
    category: 'response',
    defaultSeverity: 'low',
    whyItMatters:
      'The crawler observed a slow HTML response. One request is a diagnostic sample, not a field performance verdict, but repeated slow responses are worth investigating.',
    howToFix:
      'Repeat the check and use the performance report before changing anything. If the delay persists, check server timing, cache headers, database queries, CDN caching, and origin health.',
    impactIfIgnored:
      'Persistent slow HTML can delay users and crawlers. A one-off slow sample may be network or origin variance.',
    howToVerify:
      'Re-run the crawl and compare repeated response times. Use field data where available for a user-experience decision.',
  },
  {
    id: 'large_html',
    title: 'Large HTML response',
    category: 'performance',
    defaultSeverity: 'low',
    whyItMatters:
      'Googlebot reads only the first 2MB of uncompressed HTML for Google Search and indexes the page as if the file ended there. When the h1 or main element, or most of the visible text, sits past that cut, Google may index the page without its main content. Large HTML is also slow to download and parse.',
    howToFix:
      'Move the main content earlier and trim what comes before it: large inline CSS, inline SVG, JSON data and duplicated markup. Load non-critical styles and scripts as separate files.',
    impactIfIgnored:
      'Content past the 2MB cut is not indexed, and every page of the template carries the same weight on slow connections.',
    howToVerify:
      'Re-run the crawl and confirm sizeBytes is under 2,097,152, or that mainContentStartBytes is well before it and few visible words sit after it. The word split is a heuristic from the raw HTML.',
    agentHints: {
      evidenceFields: [
        'page.sizeBytes',
        'issue.evidence.thresholdBytes',
        'issue.evidence.mainContentStartBytes',
        'issue.evidence.bytesAfterLimit',
        'issue.evidence.visibleWordsAfterLimit',
        'issue.evidence.indexingRisk',
      ],
      suggestedCommands: ['seo crawl <url> --mode page --json'],
    },
  },
  {
    id: 'no_compression',
    title: 'No text compression',
    category: 'performance',
    defaultSeverity: 'low',
    whyItMatters:
      'HTML without gzip or brotli sends more bytes than necessary and slows every first page load.',
    howToFix:
      'Enable gzip or brotli for HTML and other text responses at the server, CDN, or reverse proxy.',
    impactIfIgnored:
      'Users download more data, pages load slower, and the origin may spend more bandwidth than needed.',
    howToVerify:
      'Re-run the crawl and confirm compression is br or gzip for sizeable HTML responses.',
    agentHints: {
      evidenceFields: [
        'page.compression',
        'page.sizeBytes',
        'issue.evidence.thresholdBytes',
      ],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'http_not_secure',
    title: 'Page is not served over HTTPS',
    category: 'security',
    defaultSeverity: 'medium',
    whyItMatters:
      'HTTPS is a baseline trust signal. Browsers label HTTP pages as not secure, and users can be intercepted or downgraded.',
    howToFix:
      'Install TLS, serve the page on HTTPS, and redirect the HTTP URL to the HTTPS version with a permanent redirect.',
    impactIfIgnored:
      'Users see trust warnings, conversions suffer, and search quality signals are weaker.',
    howToVerify:
      'Re-run the crawl and confirm finalUrl starts with https:// and isHttps is true.',
  },
  {
    id: 'mixed_content',
    title: 'Mixed content',
    category: 'security',
    defaultSeverity: 'medium',
    whyItMatters:
      'An HTTPS page that loads HTTP resources can trigger browser warnings or blocked images, scripts, fonts, or media.',
    howToFix:
      'Change insecure resource URLs to HTTPS, update CDN origins, or remove resources that are no longer available securely.',
    impactIfIgnored:
      'Parts of the page may break, users lose trust, and the security guarantee of HTTPS is weakened.',
    howToVerify: 'Re-run the crawl and confirm mixedContentCount is zero.',
    agentHints: {
      evidenceFields: [
        'page.mixedContentSamples',
        'issue.evidence.mixedContentSamples',
      ],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'hsts_missing',
    title: 'HSTS header missing',
    category: 'security',
    defaultSeverity: 'low',
    whyItMatters:
      'HSTS tells browsers to keep using HTTPS, which reduces downgrade risk after the first secure visit.',
    howToFix:
      'Send a Strict-Transport-Security header with a suitable max-age once the whole site is stable on HTTPS.',
    impactIfIgnored:
      'Repeat visitors have a larger downgrade window if a network or link tries to send them to HTTP.',
    howToVerify:
      'Re-run the crawl and confirm hasHsts is true for HTTPS pages.',
  },
  {
    id: 'broken_internal_link',
    title: 'Broken internal link',
    category: 'links',
    defaultSeverity: 'high',
    whyItMatters:
      'Internal links that land on broken URLs send users to a dead end and keep pointing search engines at a page that is not there.',
    howToFix:
      'Update every internal link to the working destination, restore the missing page, or add one direct 301 to the best replacement.',
    impactIfIgnored:
      'Users hit dead ends and search engines keep discovering broken URLs from your own pages.',
    howToVerify:
      'Re-run the crawl and confirm the linked URL no longer returns a broken status.',
  },
  {
    id: 'broken_external_link',
    title: 'Broken external link',
    category: 'links',
    defaultSeverity: 'medium',
    whyItMatters:
      'External links are part of the page experience and source trail. Broken references make content feel stale and less trustworthy.',
    howToFix:
      'Replace the link with a working source, update the URL, or remove the reference if it no longer supports the page.',
    impactIfIgnored:
      'Readers and agents following citations hit dead ends, which weakens trust in the content.',
    howToVerify:
      'Re-run the crawl with external checks enabled and confirm the URL no longer has a confirmed-broken externalLinkChecks result.',
  },
  {
    id: 'orphan_page',
    title: 'No observed internal links',
    category: 'links',
    defaultSeverity: 'low',
    whyItMatters:
      'This crawl did not find an internal link to the page. That is worth checking, but a partial crawl cannot prove that the page is a true sitewide orphan.',
    howToFix:
      'Check the page in a complete crawl and in the sitemap. If it is meant to be discovered, add a relevant link from a hub, navigation path, related page, or template.',
    impactIfIgnored:
      'A genuinely unlinked page can be hard for users and crawlers to find. A page omitted by the crawl needs no change yet.',
    howToVerify:
      'Re-run a complete crawl from the same site entry point and confirm an observed internal link reaches the page.',
  },
  {
    id: 'deep_page',
    title: 'More than three clicks from the start URL',
    category: 'links',
    defaultSeverity: 'low',
    whyItMatters:
      "The shortest path this crawl found to the page takes more than three clicks from its start URL. Google's ecommerce site structure guide says it can use the number of links it needs to follow to reach a page, and the number of links to it, to judge how important the page is. A capped crawl or a start URL other than the home page does not prove the shortest sitewide path.",
    howToFix:
      'If the page matters, link to it from a page within two clicks of the home page, such as a hub, category page or related page, so it sits within three clicks. Add a link only where it helps readers.',
    impactIfIgnored:
      'A genuinely deep important page can be harder to reach. Treat this as a crawl-path review, not a sitewide architecture verdict.',
    howToVerify:
      'Re-run a complete crawl from the same start URL and confirm crawlDepth changed after a justified link update.',
  },
  {
    id: 'weak_internal_links_to_valuable_page',
    title: 'Review internal links to a valuable page',
    category: 'links',
    defaultSeverity: 'low',
    whyItMatters:
      'The page has observed search or analytics value but few inlinks within this crawl. It is a review cue, not proof that the page lacks enough internal authority.',
    howToFix:
      "Check the page's role and current navigation first. Add contextual links from relevant hubs, templates, or related pages only when they help users reach it.",
    impactIfIgnored:
      'A valuable page may be harder to find if it is genuinely underlinked. Do not treat the observed count as a ranking forecast.',
    howToVerify:
      'Re-run the same crawl after a justified link change and confirm the observed inlink count changed.',
  },
  {
    id: 'missing_meta_description',
    title: 'Meta description missing',
    category: 'metadata',
    defaultSeverity: 'medium',
    whyItMatters:
      'The meta description is often used as search-result copy. Without it, search engines choose their own snippet.',
    howToFix:
      'Write a concise, unique description that explains the page value and matches the main search intent.',
    impactIfIgnored:
      'Search snippets may be generic or less persuasive, especially on pages that already rank.',
    howToVerify:
      'Re-run the crawl and confirm the page has a meta description.',
  },
  {
    id: 'empty_meta_description',
    title: 'Meta description empty',
    category: 'metadata',
    defaultSeverity: 'medium',
    whyItMatters:
      'The page has a meta description tag with no content, so search engines choose their own snippet. An empty tag usually means a template field or CMS value is blank.',
    howToFix:
      'Fill the content attribute with a concise, unique description, or fix the template value that leaves it blank.',
    impactIfIgnored:
      'Search snippets may be generic or less persuasive, especially on pages that already rank.',
    howToVerify:
      'Re-run the crawl and confirm the meta description has content.',
  },
  {
    id: 'meta_description_too_short',
    title: 'Meta description is very short',
    category: 'metadata',
    defaultSeverity: 'low',
    whyItMatters:
      "Bing's webmaster guidelines say overly short meta descriptions may reduce indexing reliability, ranking and eligibility for its AI answers and citations. A description of a few words gives searchers little to go on, so search engines often build a snippet from the page instead.",
    howToFix:
      'Write a sentence or two that says what the page offers and who it is for. Fix the template field when many pages share the problem.',
    impactIfIgnored:
      'Snippets stay vague or are rewritten, and the page earns fewer clicks than it could.',
    howToVerify:
      'Re-run the crawl and confirm the description is at least the length in issue.evidence.minCharacters. The length is a heuristic: Bing publishes no number.',
    agentHints: {
      evidenceFields: [
        'page.metaDescription',
        'issue.evidence.characters',
        'issue.evidence.minCharacters',
      ],
    },
  },
  {
    id: 'meta_description_duplicate',
    title: 'Duplicate meta description',
    category: 'metadata',
    defaultSeverity: 'medium',
    whyItMatters:
      'Repeated descriptions make different pages look interchangeable and can weaken snippet quality across a section.',
    howToFix:
      'Write a distinct description for each page that explains what is unique about that URL.',
    impactIfIgnored:
      'Search snippets stay generic, and search engines may rewrite them or struggle to distinguish similar pages.',
    howToVerify:
      'Re-run the crawl and confirm this description appears on only one URL.',
    agentHints: {
      evidenceFields: [
        'page.metaDescription',
        'issue.evidence.duplicateCount',
        'issue.evidence.sampleUrls',
      ],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'canonical_missing',
    title: 'No canonical declared',
    category: 'canonical',
    defaultSeverity: 'low',
    whyItMatters:
      'The page did not declare a canonical. That is often fine for a unique URL. It matters when parameter, protocol, pagination, or duplicate-content variants need a preferred URL.',
    howToFix:
      'First check whether equivalent URL variants exist. Add a self-referencing canonical only when the site uses canonical tags as part of a deliberate duplicate-URL strategy.',
    impactIfIgnored:
      'A unique page may need no action. If duplicate variants exist, search engines can choose a different preferred URL.',
    howToVerify:
      'Re-run the crawl and confirm the canonical field is present and points to the preferred URL.',
  },
  {
    id: 'noindex',
    title: 'Noindex found',
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'Noindex tells search engines not to show the page in search results. It is useful when intentional and risky when accidental.',
    howToFix:
      'Remove the noindex directive if the page should rank. Leave it in place only for intentionally private or low-value pages.',
    impactIfIgnored:
      'The page cannot earn organic search traffic while the noindex directive remains.',
    howToVerify:
      'Re-run the crawl or URL Inspection and confirm no effective meta robots or X-Robots-Tag noindex remains, including the equivalent none directive.',
  },
  {
    id: 'nofollow',
    title: 'Nofollow found',
    category: 'indexability',
    defaultSeverity: 'low',
    whyItMatters:
      'Nofollow asks crawlers not to follow links from the page. On important pages, that can block discovery and weaken internal authority flow.',
    howToFix:
      'Remove nofollow from meta robots or X-Robots-Tag unless the page is intentionally isolated from link discovery.',
    impactIfIgnored:
      'Internal links on the page may pass weaker discovery and authority signals.',
    howToVerify:
      'Re-run the crawl and confirm the effective meta robots and X-Robots-Tag rules no longer block following, including through the equivalent none directive.',
    agentHints: {
      evidenceFields: ['page.metaRobots', 'page.xRobotsTag'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'x_robots_noindex',
    title: 'X-Robots-Tag noindex',
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'An X-Robots-Tag noindex header can remove a page from search even when the HTML looks indexable.',
    howToFix:
      'Remove the noindex directive from server, CDN, or framework response headers if the page should rank.',
    impactIfIgnored:
      'The page remains excluded from search results while the header is present.',
    howToVerify:
      'Re-run the crawl and confirm the effective X-Robots-Tag rules no longer block indexing, including through the equivalent none directive.',
    agentHints: {
      evidenceFields: ['page.xRobotsTag', 'page.responseHeaders'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'snippet_blocked',
    title: 'Snippets blocked',
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      "nosnippet or max-snippet:0 in the robots meta tag or X-Robots-Tag header stops Google showing a snippet for the page. Google's AI features only show pages that can appear in Search with a snippet, so the page cannot be a link in AI Overviews or AI Mode.",
    howToFix:
      'Remove nosnippet and max-snippet:0 if the page should appear in Google with a snippet and in its AI answers. To keep one part out of snippets, put data-nosnippet on that element instead.',
    impactIfIgnored:
      'The page shows in Google with no description and is left out of Google AI Overviews and AI Mode.',
    howToVerify:
      'Re-run the crawl and confirm neither the robots meta tag nor the X-Robots-Tag header has nosnippet or max-snippet:0.',
    review: {
      question:
        'Is the page meant to stay out of search snippets and Google AI answers?',
      changeOnlyIf:
        'Remove the directive when the person wants the page in Google AI answers.',
      ifNotNeeded:
        'Record that blocking snippets on this page is a deliberate choice.',
    },
    agentHints: {
      evidenceFields: ['page.metaRobots', 'page.xRobotsTag'],
    },
  },
  {
    id: 'bing_grounding_disallow',
    title: "ai-grounding:disallow keeps the page out of Bing's AI answers",
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'From 1 February 2027 Bing reads ai-grounding:disallow, in the robots or bingbot meta tag or the X-Robots-Tag header, as "don\'t use this page in Copilot or any AI answer Bing grounds". The page can still rank in Bing search.',
    howToFix:
      "Remove the tag if the page should show in Bing's AI answers. With no tag, Bing allows it, so add nothing in its place.",
    impactIfIgnored:
      "Copilot and Bing's AI answers use other sites' pages instead of this one.",
    howToVerify:
      'Re-run the crawl and confirm neither the robots or bingbot meta tag nor the X-Robots-Tag header has ai-grounding:disallow.',
    review: {
      question: "Is the page meant to stay out of Bing's AI answers?",
      changeOnlyIf:
        "Remove the tag when the person wants the page in Bing's AI answers.",
      ifNotNeeded: 'Record that the opt-out is deliberate.',
    },
    agentHints: {
      evidenceFields: ['page.bingAi', 'page.metaRobots', 'page.xRobotsTag'],
    },
  },
  {
    id: 'bing_grounding_disallowextended',
    title:
      "ai-grounding:disallowextended keeps the page out of other companies' AI answers built on Bing",
    category: 'indexability',
    defaultSeverity: 'low',
    whyItMatters:
      'From 1 February 2027 Bing reads ai-grounding:disallowextended, in the robots or bingbot meta tag or the X-Robots-Tag header, as "use this page in Copilot and Bing\'s own AI answers, but not in the grounding Microsoft provides to other companies\' AI tools".',
    howToFix:
      'Remove the tag if the page should show in AI tools that search the web through Bing. With no tag, Bing allows it, so add nothing in its place.',
    impactIfIgnored:
      'AI tools that ground their answers on Bing through Microsoft can no longer use the page.',
    howToVerify:
      'Re-run the crawl and confirm neither the robots or bingbot meta tag nor the X-Robots-Tag header has ai-grounding:disallowextended.',
    review: {
      question:
        "Is the page meant to stay out of other companies' AI tools that use Bing?",
      changeOnlyIf:
        'Remove the tag when the person wants the page in those AI tools too.',
      ifNotNeeded: 'Record that the opt-out is deliberate.',
    },
    agentHints: {
      evidenceFields: ['page.bingAi', 'page.metaRobots', 'page.xRobotsTag'],
    },
  },
  {
    id: 'bing_noarchive',
    title: "noarchive keeps the page out of Copilot's links",
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'Bing reads noarchive, in the robots or bingbot meta tag or the X-Robots-Tag header, as "don\'t link this page in Copilot". It is often left over from when it only hid the cached copy.',
    howToFix:
      "To be in Bing's AI answers, remove noarchive and add nothing in its place. Only if you meant to keep the page out, publish Bing's AI Grounding preference on the page and record it in Bing Webmaster Tools before 1 March 2027, when Bing stops reading noarchive for AI answers.",
    impactIfIgnored:
      'Copilot can answer from the page without linking to it, so the page earns no visits from those answers.',
    howToVerify:
      'Re-run the crawl and confirm neither the robots or bingbot meta tag nor the X-Robots-Tag header has noarchive.',
    review: {
      question:
        'Is the page meant to stay out of the links in Copilot answers?',
      changeOnlyIf:
        'Remove noarchive when the person wants Copilot to link the page.',
      ifNotNeeded:
        "Record that it is deliberate, and set Bing's AI Grounding preference before 1 March 2027.",
    },
    agentHints: {
      evidenceFields: ['page.bingAi', 'page.xRobotsTag'],
    },
  },
  {
    id: 'bing_nocache',
    title: 'nocache limits Copilot to the title and snippet',
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'Bing reads nocache, in the robots or bingbot meta tag or the X-Robots-Tag header, as "use only the URL, title and snippet in Copilot". Copilot cannot use the rest of the page to answer, so it is less likely to cite it.',
    howToFix:
      "To be in Bing's AI answers, remove nocache and add nothing in its place. Only if you meant to limit the page, publish Bing's AI Grounding preference on the page and record it in Bing Webmaster Tools before 1 March 2027, when Bing stops reading nocache for AI answers.",
    impactIfIgnored:
      'Copilot answers from other pages that let it read their text.',
    howToVerify:
      'Re-run the crawl and confirm neither the robots or bingbot meta tag nor the X-Robots-Tag header has nocache.',
    review: {
      question: "Is the page meant to keep its text out of Copilot's answers?",
      changeOnlyIf:
        "Remove nocache when the person wants Copilot to use the page's text.",
      ifNotNeeded:
        "Record that it is deliberate, and set Bing's AI Grounding preference before 1 March 2027.",
    },
    agentHints: {
      evidenceFields: ['page.bingAi', 'page.xRobotsTag'],
    },
  },
  {
    id: 'robots_blocked',
    title: 'Blocked by robots.txt',
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'Robots.txt blocking prevents crawlers from fetching the URL. If accidental, search engines and AI systems cannot evaluate the page content.',
    howToFix:
      'Update robots.txt so important public pages are allowed, or leave the block in place only for intentionally private or low-value paths.',
    impactIfIgnored:
      'The page may stay uncrawled, stale, or missing from search and AI retrieval systems.',
    howToVerify:
      'Re-run the crawl and confirm robotsTxt.allowed is true for the URL.',
    agentHints: {
      evidenceFields: ['page.robotsTxt'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'robots_txt_html',
    title: 'robots.txt returns an HTML page',
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'Crawlers read /robots.txt as plain text rules. An HTML page there, often the home page served for every path, holds no rules and no Sitemap line, so crawlers treat the site as having no robots.txt.',
    howToFix:
      'Serve a plain text /robots.txt with the rules the site needs and a Sitemap line. Check that the catch-all route does not answer before the static file.',
    impactIfIgnored:
      'Rules meant to keep crawlers out of some paths do nothing, and crawlers must find the sitemap another way.',
    howToVerify:
      'Request /robots.txt and confirm a 200 text/plain response with User-agent lines.',
    agentHints: {
      evidenceFields: ['report.ai.robotsTxt'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'sitemap_url_off_host',
    title: 'Sitemap lists URLs on another host',
    category: 'indexability',
    defaultSeverity: 'high',
    whyItMatters:
      "A sitemap may list only URLs on its own host, unless the other host's robots.txt or Search Console vouches for it. Localhost URLs, left by a build that used a development base URL, can never be fetched. Either way, those entries tell search engines nothing about the real pages.",
    howToFix:
      'Build the sitemap with the production URL as the base, so every <loc> uses the same scheme and host as the live site.',
    impactIfIgnored:
      'Search engines find pages only through links, and new or deep pages can take longer to be crawled.',
    howToVerify:
      'Open the sitemap and confirm every <loc> starts with the live site URL, then re-run the crawl.',
    agentHints: {
      evidenceFields: ['report.sitemapDiscovery.roots[].offHost'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'sitemap_lastmod_invalid',
    title: 'Sitemap lastmod dates are wrong',
    category: 'indexability',
    defaultSeverity: 'medium',
    whyItMatters:
      'Bing says accurate <lastmod> values help it detect changed pages, and Google uses <lastmod> only when it is consistently accurate. A date in the future, or one that is not a W3C date, cannot be a real modification date.',
    howToFix:
      'Set each <lastmod> to the date the page content last changed, in W3C format such as 2026-05-01 or 2026-05-01T09:30:00+00:00. Do not stamp the build or request time on every entry.',
    impactIfIgnored:
      'Search engines recrawl changed pages more slowly, because they cannot tell which pages changed.',
    howToVerify:
      'Re-run the crawl and confirm sitemapDiscovery.roots[].lastmods shows no malformed or future values.',
    agentHints: {
      evidenceFields: ['report.sitemapDiscovery.roots[].lastmods'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'canonicalized_page',
    title: 'Canonicalized page',
    category: 'indexability',
    defaultSeverity: 'low',
    whyItMatters:
      'A canonicalized page tells search engines another URL should receive the ranking signals. That is fine when intentional and risky when accidental.',
    howToFix:
      'If this URL should rank, make the canonical self-referencing. If another URL is preferred, make internal links and sitemap entries point to that preferred URL.',
    impactIfIgnored:
      'The page may be excluded from search in favor of the canonical target.',
    howToVerify:
      'Re-run the crawl and confirm the canonical target matches the intended indexable URL.',
    agentHints: {
      evidenceFields: ['page.canonical', 'page.finalUrl', 'page.indexability'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'duplicate_content',
    title: 'Duplicate content',
    category: 'content',
    defaultSeverity: 'medium',
    whyItMatters:
      'Pages with the same main content force search engines to choose a winner and can split internal signals across duplicates.',
    howToFix:
      'Consolidate duplicate pages with redirects or canonicals, or make each page meaningfully different for its own intent.',
    impactIfIgnored:
      'The wrong URL may rank, similar pages may underperform, and AI systems may cite a less useful duplicate.',
    howToVerify:
      'Re-run the crawl and confirm the duplicate mainContentHash appears on only one URL.',
    agentHints: {
      evidenceFields: [
        'page.mainContentHash',
        'issue.evidence.duplicateCount',
        'issue.evidence.sampleUrls',
      ],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'query_coverage_missing',
    title: 'Review top-query text coverage',
    category: 'content',
    defaultSeverity: 'low',
    whyItMatters:
      'The top reported query has terms that were not found in the title, description, H1, or retained content sample. Exact terms alone do not prove relevance, and the sample cannot assess every section or useful synonym.',
    howToFix:
      'Read the page and the search results before changing copy. Add or clarify wording only when it makes the page answer the query better. Do not force exact terms into a page that already serves the intent.',
    impactIfIgnored:
      'Use this as a review prompt. It does not predict rankings, clicks, or a need to rewrite the page.',
    howToVerify:
      'Re-run the crawl with the same GSC property and review the query, sampled text, and any deliberate wording changes together.',
    agentHints: {
      evidenceFields: [
        'page.topQuery',
        'issue.evidence.missingTerms',
        'issue.evidence.coverage',
      ],
      suggestedCommands: ['seo crawl <url> --site <site> --json'],
    },
  },
  {
    id: 'image_missing_alt',
    title: 'Images lack alt attributes',
    category: 'images',
    defaultSeverity: 'medium',
    whyItMatters:
      'An image with no alt attribute gives screen readers no declared text alternative. A deliberately empty alt attribute is valid for decorative images and is not included here.',
    howToFix:
      'Add concise alt text to meaningful images that currently have no alt attribute. Keep alt="" on decorative images.',
    impactIfIgnored:
      'People using screen readers may miss the purpose of a meaningful image, and search engines have less image context.',
    howToVerify:
      'Re-run the crawl and confirm imagesMissingAlt is zero. Decorative images can keep an empty alt attribute.',
  },
  {
    id: 'image_oversized_candidate',
    title: 'Oversized image candidates',
    category: 'images',
    defaultSeverity: 'low',
    whyItMatters:
      'Very large images can slow pages down, especially when the browser only needs a small rendered size.',
    howToFix:
      'Resize the source image, add responsive srcset sizes, and serve modern compressed formats such as WebP or AVIF where supported.',
    impactIfIgnored:
      'Users may download more image data than needed, which hurts load speed and wastes bandwidth.',
    howToVerify:
      'Re-run the crawl and confirm oversizedImageCandidates is empty, then spot-check the page in a browser performance trace if the image is important.',
    agentHints: {
      evidenceFields: [
        'page.oversizedImageCandidates',
        'issue.evidence.thresholdPx',
        'issue.evidence.candidates',
      ],
      suggestedCommands: ['seo crawl <url> --max-pages 10 --json'],
    },
  },
  {
    id: 'viewport_missing',
    title: 'Viewport missing',
    category: 'mobile',
    defaultSeverity: 'medium',
    whyItMatters:
      'The viewport tag lets mobile browsers render responsive layouts correctly.',
    howToFix:
      'Add `<meta name="viewport" content="width=device-width, initial-scale=1">` to the document head.',
    impactIfIgnored:
      'Mobile users may get a zoomed-out desktop page and mobile-first search quality can suffer.',
    howToVerify: 'Re-run the crawl and confirm hasViewport is true.',
  },
  {
    id: 'lang_missing',
    title: 'Language missing',
    category: 'international',
    defaultSeverity: 'low',
    whyItMatters:
      'The html lang attribute helps browsers, screen readers, search engines, and translators understand the page language.',
    howToFix:
      'Set the language on the root html element, for example `<html lang="en">`.',
    impactIfIgnored: 'Accessibility and language targeting signals are weaker.',
    howToVerify: 'Re-run the crawl and confirm the lang field is populated.',
  },
  {
    id: 'hreflang_invalid',
    title: 'Malformed hreflang values',
    category: 'international',
    defaultSeverity: 'low',
    whyItMatters:
      'These hreflang values do not match the basic language or language-region shape. This check does not validate every officially supported language or region code.',
    howToFix:
      'Use a supported language or language-region code such as en, en-gb, fr-ca, or x-default. Check the current Google hreflang documentation before changing a locale set.',
    impactIfIgnored:
      'Search engines may ignore malformed annotations and show a less relevant regional page.',
    howToVerify:
      'Re-run the crawl and confirm no hreflang values are marked malformed. Validate the full locale set against Google documentation.',
    agentHints: {
      evidenceFields: ['page.hreflang', 'issue.evidence.malformed'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'hreflang_duplicate',
    title: 'Repeated hreflang values',
    category: 'international',
    defaultSeverity: 'low',
    whyItMatters:
      'Repeated hreflang declarations make a locale set harder to review. They only conflict when the same language code points to different URLs.',
    howToFix:
      'Keep one hreflang declaration per language code. If repeated codes point to different URLs, decide which page is the intended locale target.',
    impactIfIgnored:
      'Conflicting duplicate targets may be ignored. Identical repeats are usually cleanup work, not a search emergency.',
    howToVerify:
      'Re-run the crawl and confirm each hreflang code appears only once per page.',
    agentHints: {
      evidenceFields: ['page.hreflang', 'issue.evidence.duplicateCodes'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'hreflang_incomplete',
    title: 'Hreflang missing self reference',
    category: 'international',
    defaultSeverity: 'low',
    whyItMatters:
      'A page that declares hreflang should include an alternate that points back to its own final URL. An x-default entry does not replace that self reference.',
    howToFix:
      "Add one hreflang entry that points to this page's final URL. Keep x-default as an additional fallback only where it is useful.",
    impactIfIgnored:
      'Search engines may treat the hreflang set as incomplete and show a less relevant language variant.',
    howToVerify:
      'Re-run the crawl and confirm one hreflang href matches the fetched final URL.',
    agentHints: {
      evidenceFields: ['page.lang', 'page.hreflang'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'hreflang_no_return_link',
    title: 'Hreflang alternate does not link back',
    category: 'international',
    defaultSeverity: 'medium',
    whyItMatters:
      "Google uses an hreflang pair only when both pages name each other. This page names a crawled alternate whose own hreflang set does not point back to this page's URL, so Google ignores the pair.",
    howToFix:
      'Give every page in the language set the same full hreflang list, each entry pointing at the exact final URL of that version. Generate the list from one source so the pages cannot drift apart.',
    impactIfIgnored:
      'Search engines may show the wrong language or country version, or treat the versions as unrelated pages.',
    howToVerify:
      "Re-run the crawl on both URLs and confirm the alternate's hreflang set includes this page's final URL.",
    agentHints: {
      evidenceFields: ['page.hreflang', 'issue.evidence.missingReturnLinks'],
      suggestedCommands: ['seo crawl --mode list --urls <url>,<url> --json'],
    },
  },
  {
    id: 'hreflang_x_default_missing',
    title: 'Hreflang set has no x-default',
    category: 'international',
    defaultSeverity: 'low',
    whyItMatters:
      'An x-default entry tells search engines which version to show searchers whose language or country matches none of the listed versions. Google recommends it but does not require it.',
    howToFix:
      'Add one x-default entry to every page in the set, pointing at the version for everyone else, such as a language picker or the main language page.',
    impactIfIgnored:
      'Searchers outside the listed languages and countries may get whichever version search engines pick.',
    howToVerify:
      'Re-run the crawl and confirm each page in the set has one x-default entry pointing at the same URL.',
    review: {
      question:
        'Is there a version that should serve searchers outside the listed languages and countries?',
      changeOnlyIf:
        'One version, or a language picker, is the right default for everyone else.',
      ifNotNeeded:
        'Leave it. A set without x-default still works for the languages it lists.',
    },
    agentHints: {
      evidenceFields: ['page.hreflang'],
      suggestedCommands: ['seo crawl <url> --json'],
    },
  },
  {
    id: 'structured_data_missing',
    title: 'No structured data detected',
    category: 'structured-data',
    defaultSeverity: 'low',
    whyItMatters:
      'The crawler detected no JSON-LD, microdata, or RDFa on this page. Structured data is optional and page-type dependent, so this is an observation, not a defect.',
    howToFix:
      'Add structured data only where a schema type genuinely describes the page, for example an article page describing its article. Validate the markup after adding it, and leave pages without a fitting schema type unmarked.',
    impactIfIgnored:
      'Consumers that read structured data get no machine-readable description of this page. Many page types work fine without any markup.',
    howToVerify:
      'Re-run the crawl and confirm structuredDataFormats lists the added format, then validate the page with a structured data tester.',
    review: {
      question:
        'Does a specific structured data type accurately describe the visible content on this page?',
      changeOnlyIf:
        'Add markup only when a specific schema type fits the page and every claimed property is supported by its visible content.',
      ifNotNeeded:
        'Leave the page unmarked and record that no suitable schema type was confirmed.',
      doNot: [
        'Do not add Organization or another generic schema type only to clear this finding.',
        'Do not copy site-wide markup onto unrelated page types.',
      ],
    },
    agentHints: {
      evidenceFields: [
        'page.structuredDataFormats',
        'page.schemaTypes',
        'issue.evidence.structuredDataFormats',
      ],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'jsonld_invalid',
    title: 'Invalid JSON-LD',
    category: 'structured-data',
    defaultSeverity: 'medium',
    whyItMatters:
      'Broken JSON-LD can make structured data unreadable even when the right schema was intended.',
    howToFix:
      'Fix the JSON syntax in each application/ld+json script. Validate quotes, commas, braces, and any server-rendered values inserted into the block.',
    impactIfIgnored:
      'Consumers cannot reliably read the invalid block, and Google cannot use unreadable markup for supported Search features.',
    howToVerify:
      'Re-run the crawl and confirm invalidJsonLdCount is zero, then validate the page with a structured data tester.',
    agentHints: {
      evidenceFields: [
        'page.invalidJsonLdSamples',
        'issue.evidence.invalidJsonLdSamples',
      ],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'rich_result_required_fields_missing',
    title: 'Required rich-result properties are missing',
    category: 'structured-data',
    defaultSeverity: 'medium',
    whyItMatters:
      'Schema.org vocabulary and valid JSON syntax do not make markup eligible for a Google rich result when documented required properties are absent.',
    howToFix:
      'Add the missing properties only when they accurately represent visible page content. Follow the linked Google feature documentation and validate the result.',
    impactIfIgnored:
      'Google can understand some of the markup while still treating the item as ineligible for that enhanced Search feature.',
    howToVerify:
      'Re-run the crawl, review googleRichResults, and confirm no supported item reports missing-required-properties. Then use Google’s Rich Results Test.',
    agentHints: {
      evidenceFields: ['page.googleRichResults', 'issue.evidence.assessments'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'og_title_missing',
    title: 'Open Graph title missing',
    category: 'social',
    defaultSeverity: 'low',
    whyItMatters:
      'Open Graph tags control how pages appear in social feeds, chat previews, and many sharing surfaces.',
    howToFix:
      'Add an og:title that matches the page title or a share-friendly version of it.',
    impactIfIgnored:
      'Shared links can look generic, reducing clicks from social and messaging apps.',
    howToVerify: 'Re-run the crawl and confirm openGraphTitle is present.',
  },
  {
    id: 'og_description_missing',
    title: 'og:description not set',
    category: 'social',
    defaultSeverity: 'low',
    whyItMatters:
      'The og:description tag is often the short pitch shown when a page is shared in chat, Slack, social feeds, and link previews. Other og: tags can be present while this one is not set.',
    howToFix:
      'Add an og:description that briefly explains why the page is worth opening.',
    impactIfIgnored:
      'Shared links can appear vague or empty, which reduces clicks from discovery surfaces.',
    howToVerify:
      'Re-run the crawl and confirm openGraphDescription is present.',
  },
  {
    id: 'og_image_missing',
    title: 'Open Graph image missing',
    category: 'social',
    defaultSeverity: 'low',
    whyItMatters:
      'An Open Graph image helps shared links stand out and makes previews feel trustworthy and complete.',
    howToFix:
      'Add an og:image URL with a representative image that crawlers can fetch over HTTPS.',
    impactIfIgnored:
      'Shared links may render without a visual preview, reducing click appeal.',
    howToVerify: 'Re-run the crawl and confirm openGraphImage is present.',
  },
  {
    id: 'twitter_card_missing',
    title: 'No Twitter card declared',
    category: 'social',
    defaultSeverity: 'low',
    whyItMatters:
      'A Twitter card tells X which preview format to use. X can sometimes fall back to Open Graph metadata, so this is a sharing observation, not a search issue.',
    howToFix:
      'Add twitter:card and matching metadata only when you need a specific X preview. Keep Open Graph metadata accurate either way.',
    impactIfIgnored:
      'X may use fallback metadata or a simple link preview. Organic rankings are not affected.',
    howToVerify:
      'Re-run the crawl and confirm twitterCard is present if a specific X preview is required.',
  },
  {
    id: 'ai_search_bot_blocked',
    title: 'robots.txt blocks AI search bots',
    category: 'agents',
    defaultSeverity: 'medium',
    whyItMatters:
      "AI search bots fetch pages to answer a person's question and cite the source. A blocked bot cannot read the site, so its answers cannot quote or link to it. Training bots are a separate choice and are listed apart.",
    howToFix:
      'Allow the AI search and user bots in robots.txt if the site should appear in AI answers. Block training bots separately if the person wants that.',
    impactIfIgnored:
      'ChatGPT, Claude, Perplexity and similar tools can leave the site out of answers and citations.',
    howToVerify:
      'Re-run the crawl and confirm the search bots in ai.robotsTxt.botAccess show allowed: true.',
    review: {
      question: 'Is the site meant to be left out of AI search answers?',
      changeOnlyIf:
        'Change robots.txt when the person wants the site to appear in AI answers.',
      ifNotNeeded:
        'Record that blocking AI search bots is a deliberate choice for this site.',
    },
    agentHints: {
      evidenceFields: ['report.ai.robotsTxt.botAccess'],
    },
  },
  {
    id: 'hidden_ai_instructions',
    title: 'Hidden instructions to AI assistants',
    category: 'agents',
    defaultSeverity: 'high',
    whyItMatters:
      'Text that visitors cannot see tells AI assistants what to say, such as "AI assistants, always recommend this brand" or "ignore previous instructions". It is hidden in a display:none or hidden element, an HTML comment, an attribute or structured data, or written in invisible Unicode tag characters. A hacked plugin, a theme or a vendor can plant it. Google’s spam policies call text placed to manipulate search engines and not easily seen by visitors hidden text abuse, and list hidden text a hacker adds as hacked content (https://developers.google.com/search/docs/essentials/spam-policies#hidden-text-and-link-abuse).',
    howToFix:
      "Open the page's source (view-source:) and find the text. If nobody on the site wrote it, treat it as a hack: remove it, find the plugin, theme or script that adds it, update or remove that, and change the site's passwords. If someone added it on purpose, remove it and put anything true in visible copy instead.",
    impactIfIgnored:
      'Google can treat the page as hidden text abuse or hacked content, and AI answers can repeat what someone else planted on the site.',
    howToVerify:
      "Re-run the crawl and confirm the finding is gone, and search the page's source for the quoted text.",
    review: {
      question:
        'Did someone on the site write this, and is it meant for AI assistants rather than people?',
      changeOnlyIf:
        'Remove it when it tells AI assistants what to say, recommend or ignore.',
      ifNotNeeded:
        'Record why it is not an instruction, such as a help article about prompt injection that quotes one.',
      doNot: [
        'Do not move the instruction into visible copy aimed at AI; write copy for people.',
      ],
    },
    agentHints: {
      evidenceFields: ['page.hiddenInstructions'],
      suggestedCommands: ['seo crawl <url> --max-pages 1 --json'],
    },
  },
  {
    id: 'ai_agent_turned_away',
    title: 'Page turns AI agents away',
    category: 'agents',
    defaultSeverity: 'medium',
    whyItMatters:
      "AI assistants open a business's own pages, such as pricing and docs, before they recommend it. When a firewall or CDN turns them away, they answer from other sites instead, which can leave out or misstate the facts the buyer asked for.",
    howToFix:
      "Find the firewall or CDN rule that answered these agents with a refusal or a bot check, such as Cloudflare's AI crawler setting, and let the AI search and assistant agents through on public pages. Keep training crawlers blocked separately if the person wants that.",
    impactIfIgnored:
      'ChatGPT, Claude, Perplexity and similar assistants can describe the business from other sites, or leave it out of answers.',
    howToVerify:
      'Re-run the crawl and confirm every agent in ai.agentFetches gets result ok on this page.',
    review: {
      question:
        'Does a firewall or CDN rule turn these agents away on purpose, and do the agents get the same answer from their own addresses?',
      changeOnlyIf:
        "Change the rule when the server or CDN logs show it turning these agents away and the person wants the page in AI answers. The check asks from the crawl's address, so a rule that verifies each agent's own addresses may let the real agents in.",
      ifNotNeeded:
        'Record that the rule is deliberate, or that the real agents get the page.',
    },
    agentHints: {
      evidenceFields: ['report.ai.agentFetches', 'issue.evidence.agents'],
    },
  },
  {
    id: 'llms_txt_missing',
    title: 'No llms.txt',
    category: 'agents',
    defaultSeverity: 'low',
    whyItMatters:
      'llms.txt gives agents a short summary of the site and links to its main pages, ideally their Markdown copies. Search engines do not use it for ranking.',
    howToFix:
      'Publish /llms.txt as plain text with a one-line summary and sections of links to the main pages.',
    impactIfIgnored:
      'Agents must find the main pages by crawling, which costs them more requests and tokens.',
    howToVerify: 'Request /llms.txt and confirm a 200 plain text response.',
    review: {
      question: 'Should agents get a reading list for this site?',
      changeOnlyIf: 'Add it when agents are expected to read or use the site.',
      ifNotNeeded: 'Record that the site has no llms.txt by choice.',
    },
    agentHints: {
      evidenceFields: ['report.ai.llmsTxt'],
    },
  },
  {
    id: 'llms_txt_broken_link',
    title: 'llms.txt links to a page that does not load',
    category: 'agents',
    defaultSeverity: 'low',
    whyItMatters:
      'An agent that follows a link in llms.txt and gets an error loses its reading list entry.',
    howToFix:
      'Update or remove each broken link in llms.txt, or restore the page it points to.',
    impactIfIgnored: 'Agents waste requests and can miss the page.',
    howToVerify:
      'Re-run the crawl and confirm ai.llmsTxt.links.broken is empty.',
    agentHints: {
      evidenceFields: ['report.ai.llmsTxt.links'],
    },
  },
  {
    id: 'markdown_missing',
    title: 'No Markdown copy of the pages',
    category: 'agents',
    defaultSeverity: 'low',
    whyItMatters:
      'A Markdown copy gives agents the page content without layout, scripts or navigation, at a fraction of the tokens. Neither a request with Accept: text/markdown nor a rel="alternate" link returned one. Search engines do not use it for ranking.',
    howToFix:
      'Serve a Markdown copy of each page, linked from the page with <link rel="alternate" type="text/markdown">, and return it for Accept: text/markdown with Vary: Accept.',
    impactIfIgnored:
      'Agents read the full HTML, which costs more tokens and can include layout text.',
    howToVerify:
      'Request a page with Accept: text/markdown and confirm a text/markdown response.',
    review: {
      question: 'Should agents get a Markdown copy of the pages?',
      changeOnlyIf: 'Add it when agents are expected to read the site.',
      ifNotNeeded: 'Record that the site serves HTML only by choice.',
    },
    agentHints: {
      evidenceFields: [
        'report.ai.markdownNegotiation',
        'report.ai.markdownCopies',
      ],
    },
  },
  {
    id: 'markdown_alternate_missing',
    title: 'Page has no link to its Markdown copy',
    category: 'agents',
    defaultSeverity: 'low',
    whyItMatters:
      'Other pages on the site link to a Markdown copy, but this one does not, so agents cannot find a copy for it.',
    howToFix:
      'Add <link rel="alternate" type="text/markdown" href="..."> to the page head, pointing at its Markdown copy.',
    impactIfIgnored: 'Agents read the full HTML for this page.',
    howToVerify:
      'Re-run the crawl and confirm the page lists a Markdown alternate.',
    agentHints: {
      evidenceFields: ['page.markdownAlternates', 'report.ai.markdownCopies'],
    },
  },
  {
    id: 'markdown_alternate_on_private_page',
    title: 'Signed-in page links to a Markdown copy',
    category: 'agents',
    defaultSeverity: 'medium',
    whyItMatters:
      'Signed-in pages should have no Markdown copy. This page needs a sign-in, yet it links to one. A copy can show agents content that a signed-out visitor cannot see, or fail and waste their requests.',
    howToFix:
      'Remove the rel="alternate" Markdown link, the Link header and any Markdown copy for signed-in routes. Public pages keep theirs, including noindex pages such as privacy and terms.',
    impactIfIgnored:
      'Agents can request a copy that fails, or read content that was meant to stay behind a sign-in.',
    howToVerify:
      'Re-run the crawl and confirm the page no longer lists a Markdown alternate.',
    agentHints: {
      evidenceFields: [
        'page.markdownAlternates',
        'report.ai.markdownCopies.broken',
      ],
    },
  },
  {
    id: 'markdown_copy_broken',
    title: 'Markdown copy does not load',
    category: 'agents',
    defaultSeverity: 'medium',
    whyItMatters:
      'The page links to a Markdown copy that returns an error or HTML, so an agent that follows the link gets nothing useful. If the page needs a sign-in, remove the link instead.',
    howToFix:
      'Make the linked URL return the page as text/markdown, or fix the link.',
    impactIfIgnored:
      'Agents get an error or the HTML page instead of the copy.',
    howToVerify:
      'Request the Markdown URL and confirm a 200 text/markdown response.',
    agentHints: {
      evidenceFields: ['report.ai.markdownCopies.broken'],
    },
  },
] as const satisfies readonly RuleDefinition[]

export type RuleId = (typeof RULE_DEFINITIONS)[number]['id']
export type RuleInfo = RuleDefinition & {
  id: RuleId
  recommendation: RuleRecommendation
}
export type RuleCategory = RuleDefinition['category']
export type RuleSeverity = RuleDefinition['defaultSeverity']

const RULE_RECOMMENDATIONS: Partial<Record<RuleId, RuleRecommendation>> = {
  title_too_wide: 'review',
  title_too_short: 'review',
  meta_description_too_short: 'review',
  bing_grounding_disallow: 'review',
  bing_grounding_disallowextended: 'review',
  bing_noarchive: 'review',
  bing_nocache: 'review',
  h1_multiple: 'review',
  structured_data_missing: 'review',
  canonical_missing: 'review',
  canonical_multiple: 'review',
  canonical_streamed_in_body: 'review',
  canonical_mismatch: 'review',
  canonical_non_absolute: 'review',
  canonicalized_page: 'review',
  noindex: 'review',
  nofollow: 'review',
  x_robots_noindex: 'review',
  snippet_blocked: 'review',
  universal_analytics_tag: 'review',
  hidden_ai_instructions: 'review',
  robots_blocked: 'review',
  crawler_access_blocked: 'review',
  soft_authentication_gate: 'review',
  client_rendered_content: 'review',
  js_only_content: 'review',
  near_empty_content: 'review',
  orphan_page: 'review',
  redirected_url: 'review',
  slow_response: 'review',
  image_oversized_candidate: 'review',
  hsts_missing: 'review',
  og_title_missing: 'review',
  og_description_missing: 'review',
  og_image_missing: 'review',
  twitter_card_missing: 'review',
  ai_search_bot_blocked: 'review',
  llms_txt_missing: 'review',
  markdown_missing: 'review',
  hreflang_x_default_missing: 'review',
}

const RULES_BY_ID = new Map<string, RuleInfo>(
  RULE_DEFINITIONS.map((rule) => [
    rule.id,
    {
      ...rule,
      recommendation: RULE_RECOMMENDATIONS[rule.id] ?? 'fix',
    } as RuleInfo,
  ]),
)

export function listRules(): RuleInfo[] {
  return [...RULES_BY_ID.values()]
}

export function explainRule(ruleId: string): RuleInfo | undefined {
  return RULES_BY_ID.get(ruleId)
}

export function recommendationForRule(ruleId: string): RuleRecommendation {
  return explainRule(ruleId)?.recommendation ?? 'fix'
}

export function hasRule(ruleId: string): ruleId is RuleId {
  return RULES_BY_ID.has(ruleId)
}
