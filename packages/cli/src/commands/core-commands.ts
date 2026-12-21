import { existsSync, writeFileSync } from 'node:fs'
import {
  cloudLinked,
  installedProviderSerp,
  localDecisionModel,
  localError,
  localResearchKeys,
  localResearchStore,
  nodeCommandDeps,
  readLintFiles,
  SeoError,
} from '@seo/core'
import {
  answerKeeper,
  asksLive,
  type Caller,
  type CommandResult,
  htmlReference,
  INSPECT_LIMIT,
  LABEL_HELP,
  LINT_CATEGORIES,
  LINT_FORMATS,
  LINT_MAX_CHARS,
  LINT_META_KINDS,
  LINT_PRESETS,
  type LintCategory,
  type LintFormat,
  type LintMetaKind,
  type LintPreset,
  LOCATION_HELP,
  MARK_NAMES,
  MAX_INSPECT_LIMIT,
  type MarkName,
  PAGES_HELP,
  REPORT_SECTIONS,
  RESEARCH_ACTIONS,
  RESEARCH_DEVICES,
  RESEARCH_PROVIDERS,
  RESEARCH_SCOPES,
  type ResearchAction,
  type ResearchDevice,
  type ResearchInput,
  type ResearchScope,
  researchProgress,
  runAiAnswers,
  runAllSites,
  runBingReport,
  runCompare,
  runLint,
  runLostPages,
  runPage,
  runReport,
  runResearch,
  type SectionId,
  savedBrandNames,
  savedCompetitors,
  TEARDOWN_SECTION,
  tagKeys,
  teardownBrief,
  tracksProgress,
  UPDATES_SECTION,
  withTestimonialAsk,
} from '@seo/core/commands'
import { defineCommand } from 'citty'
import { booleanArg, csvArg, jsonFlag, numberArg, stringArg } from '../args.js'
import { createProgressReporter } from '../progress.js'
import { requireSite, resolveProperty } from '../selection.js'
import { printJson } from '../utils.js'
import { exampleArgs, exampleOptions } from './example-options.js'

// The shared commands: the same core code and text as the hosted MCP, with
// this machine's Google sign-in. Each takes a target, optional dates and
// progressive detail, nothing more.

const FLAGS: Record<string, string> = {
  site: '--site',
  url: '--url',
  section: '--section',
  date: '--date',
  pages: '--pages',
  dimensions: '--dimensions',
  detail: '--detail',
  offset: '--offset',
  max_urls: '--max-urls',
  mark: '--mark',
  issues: '--issues',
  suggestion: '--suggestion',
  note: '--note',
  fixed_on: '--fixed-on',
  start_date: '--start-date',
  end_date: '--end-date',
  search_type: '--search-type',
  generative_ai: '--generative-ai',
  page_regex: '--page-regex',
  query_regex: '--query-regex',
  exclude_query_regex: '--exclude-query-regex',
  sort: '--sort',
  min_impressions: '--min-impressions',
  brand: '--brand',
  country: '--country',
  location: '--location',
  grid: '--grid',
  spacing_km: '--spacing-km',
  device: '--device',
  resolve: '--resolve',
  ai_overview: '--ai-overview',
  history: '--history',
  anchors: '--anchors',
  related: '--related',
  dead: '--dead',
  counts: '--counts',
  result: '--result',
  max_position: '--max-position',
  min_volume: '--min-volume',
  non_brand: '--non-brand',
}

// ranked_keywords' result type, order and filters, read once for the call
// and for the command that pages through it.
const rankedArgs = (args: Record<string, unknown>) => ({
  result: stringArg(args.result) as ResearchInput['result'],
  sort: stringArg(args.sort) as ResearchInput['sort'],
  max_position: numberArg(args['max-position']),
  min_volume: numberArg(args['min-volume']),
  non_brand: booleanArg(args['non-brand']) || undefined,
})

// Single quotes, so a regex's $, \ and backticks reach the command as typed.
const quote = (value: string | number) =>
  /^[\w:/.,<>@#?=&%+-]+$/.test(String(value))
    ? String(value)
    : `'${String(value).replaceAll("'", `'\\''`)}'`

// seo submit's own shape: URLs as arguments, key, status and approve as
// subcommands, and Index My Site's connect under providers.
function submitCall(args: Parameters<Caller>[1] & object) {
  const flags = [
    args.fast === 'true' ? '--fast' : null,
    args.bing === 'true' ? '--bing' : null,
    args.confirm === 'true' ? '--yes' : null,
  ].filter(Boolean)
  const urls = args.urls === undefined ? '<url...>' : String(args.urls)
  switch (args.action) {
    case 'indexnow_key':
      return `seo submit key ${args.site ?? '<site>'}`
    case 'indexmysite':
      return ['seo submit', urls, '--indexmysite', ...flags].join(' ')
    case 'indexmysite_status':
      return `seo submit status${args.job_id ? ` ${args.job_id}` : ''}`
    case 'indexmysite_approve':
      return [
        `seo submit approve ${args.job_id ?? '<job-id>'} <url-id...>`,
        ...flags,
      ].join(' ')
    case 'indexmysite_connect':
      return 'seo providers indexmysite connect'
    default:
      return `seo submit ${urls}`
  }
}

// seo research takes its action as an argument, not a flag.
export const cliCall: Caller = (command, args) =>
  command === 'submit'
    ? submitCall(args ?? {})
    : [
        `seo ${command}`,
        ...(command === 'research' && args?.action !== undefined
          ? [String(args.action)]
          : []),
        ...Object.entries(args ?? {})
          .filter(([key]) => !(command === 'research' && key === 'action'))
          .filter(([, value]) => value !== undefined && value !== false)
          .map(([key, value]) => [FLAGS[key] ?? `--${key}`, value])
          .map(([flag, value]) =>
            value === true ? flag : `${flag} ${quote(String(value ?? ''))}`,
          ),
      ].join(' ')

export const common = {
  account: { type: 'string', description: 'Saved Google account email.' },
  json: {
    type: 'boolean',
    default: false,
    description: 'Print machine-readable JSON.',
  },
  refresh: {
    type: 'boolean',
    default: false,
    description: 'Bypass the local cache and fetch fresh data.',
  },
} as const

export const dates = {
  'start-date': { type: 'string', description: 'Optional YYYY-MM-DD.' },
  'end-date': { type: 'string', description: 'Optional YYYY-MM-DD.' },
} as const

export const detail = {
  detail: {
    type: 'string',
    description: 'summary (default), rows for the next page, or full.',
  },
  offset: { type: 'string', description: 'rows only: the first row.' },
} as const

type Args = Record<string, unknown>

export function detailArg(args: Args) {
  const value = stringArg(args.detail) ?? 'summary'
  if (!['summary', 'rows', 'full'].includes(value)) {
    throw new SeoError('INVALID_INPUT', '--detail is summary, rows or full.')
  }
  return value as 'summary' | 'rows' | 'full'
}

// The property that covers --site or --url.
export function property(args: Args, target?: string): Promise<string> {
  return resolveProperty(target, {
    refresh: booleanArg(args.refresh),
    account: stringArg(args.account),
  })
}

export async function run(
  args: Args,
  task: (deps: ReturnType<typeof nodeCommandDeps>) => Promise<CommandResult>,
) {
  try {
    const result = await task({
      ...nodeCommandDeps({
        call: cliCall,
        account: stringArg(args.account),
        refresh: booleanArg(args.refresh),
      }),
      // On stderr, TTY or not: agents run without one and wait the longest.
      progress: createProgressReporter(!jsonFlag(args)),
    })
    if (jsonFlag(args)) printJson(result.data)
    else process.stdout.write(`${result.text}\n`)
  } catch (error) {
    throw localError(error)
  }
}

export const reportCommand = defineCommand({
  meta: {
    name: 'report',
    description:
      'Questions about search traffic. No --site: last week across your audited sites (weekly site audit, after `seo login`). --site: overview and every section. Add --section for one',
  },
  args: {
    site: {
      type: 'string',
      description:
        'Site, URL or Search Console property. Leave it out for the summary of every audited site (weekly site audit, after `seo login`).',
    },
    section: {
      type: 'string',
      description: `Optional, needs --site. One of ${REPORT_SECTIONS.join(', ')}. issues keeps a list of what was found for the site, on this machine. ${UPDATES_SECTION} lays the latest Google ranking update (or the latest that started by --end-date) over the site. ${TEARDOWN_SECTION} returns the brief and the data for your agent to write a full teardown of the site, for any domain.`,
    },
    mark: {
      type: 'string',
      description: `With --site and --issues or --suggestion: ${MARK_NAMES.join(', ')}. Records what happened to them; runs no checks. dismissed and superseded need --note and are not suggested again for the site.`,
    },
    issues: {
      type: 'string',
      description:
        'With --mark: issue ids from --section issues, comma-separated.',
    },
    suggestion: {
      type: 'string',
      description:
        'With --mark instead of --issues: an idea of your own with no issue id, such as a search for a new page, to track or dismiss for this site.',
    },
    note: {
      type: 'string',
      description:
        'With --mark dismissed or superseded: the reason. Optional with the other marks, or the pull request URL for started.',
    },
    'fixed-on': {
      type: 'string',
      description:
        'Optional, with --mark fixed: the day the change went live, YYYY-MM-DD.',
    },
    ...dates,
    ...detail,
    ...common,
  },
  run: async ({ args }) => {
    const section = stringArg(args.section)
    if (section && !(REPORT_SECTIONS as readonly string[]).includes(section)) {
      throw new SeoError(
        'INVALID_INPUT',
        `--section is one of ${REPORT_SECTIONS.join(', ')}.`,
      )
    }
    const target = stringArg(args.site)
    const mark = stringArg(args.mark)
    const issues = stringArg(args.issues)
    const suggestion = stringArg(args.suggestion)
    if (mark || issues || suggestion) {
      if (mark && !MARK_NAMES.includes(mark as MarkName)) {
        throw new SeoError(
          'INVALID_INPUT',
          `--mark is one of ${MARK_NAMES.join(', ')}.`,
        )
      }
      const site = await property(args, requireSite(target))
      await run(args, (deps) =>
        runReport(
          {
            site,
            section: section as SectionId | undefined,
            mark: mark as MarkName | undefined,
            issues: issues?.split(','),
            suggestion,
            note: stringArg(args.note),
            fixedOn: stringArg(args['fixed-on']),
          },
          deps,
        ),
      )
      return
    }
    // No site on a machine linked to a seoskill.dev account: the summary of
    // every audited site. Unlinked, the "no site given" error stays.
    if (!target && !section && cloudLinked()) {
      await run(args, (deps) => runAllSites(deps))
      return
    }
    // A teardown works for any domain: without a property, the brief.
    if (section === TEARDOWN_SECTION) {
      const domain = requireSite(target)
      const found = await property(args, domain).catch(
        (error: unknown) =>
          new Error(error instanceof Error ? error.message : String(error)),
      )
      if (found instanceof Error) {
        await run(args, async () =>
          teardownBrief(domain, found.message, cliCall),
        )
        return
      }
    }
    // The bing section needs only Bing: without a Google property it shows
    // the Bing rows and says Google was not available.
    const site =
      section === 'bing'
        ? await property(args, target).catch(() => requireSite(target))
        : await property(args, target).catch(async (error: unknown) => {
            // A site with no Search Console property can still have Bing.
            if (section || !target) throw error
            await run(args, (deps) =>
              runBingReport(
                {
                  site: requireSite(target),
                  startDate: stringArg(args['start-date']),
                  endDate: stringArg(args['end-date']),
                },
                deps,
              ).catch(() => {
                throw error
              }),
            )
            return null
          })
    if (site === null) return
    await run(args, async (deps) =>
      withTestimonialAsk(
        await runReport(
          {
            site,
            section: section as SectionId | undefined,
            startDate: stringArg(args['start-date']),
            endDate: stringArg(args['end-date']),
            detail: detailArg(args),
            offset: numberArg(args.offset),
          },
          deps,
        ),
        deps,
        true,
      ),
    )
  },
})

export const pageCommand = defineCommand({
  meta: {
    name: 'page',
    description:
      'One URL: live page facts, Google index status and its queries',
  },
  args: {
    url: { type: 'string', description: 'The page URL.', required: true },
    ...dates,
    ...detail,
    ...common,
  },
  run: async ({ args }) => {
    const url = stringArg(args.url) ?? ''
    if (!/^https?:\/\/\S+$/.test(url)) {
      throw new SeoError('INVALID_INPUT', '--url must be a full http(s) URL.')
    }
    // A URL outside this login's Search Console still gets its live page.
    const site = await property(args, url).catch((error: unknown) =>
      error instanceof SeoError && error.code === 'PROPERTY_NOT_FOUND'
        ? null
        : Promise.reject(error),
    )
    await run(args, (deps) =>
      runPage(
        {
          site,
          url,
          startDate: stringArg(args['start-date']),
          endDate: stringArg(args['end-date']),
          detail: detailArg(args),
          offset: numberArg(args.offset),
        },
        deps,
      ),
    )
  },
})

// Where to add a Simple Analytics key from the CLI.
export const SIMPLE_ANALYTICS_CONNECT =
  'save it at https://seoskill.dev/account#simple-analytics and run `seo login`, or run `seo analytics simple-analytics connect` to keep it on this machine only.'

export const compareCommand = defineCommand({
  meta: {
    name: 'compare',
    description:
      'Equal periods before and after a date, with the pages and queries that moved',
  },
  args: {
    site: {
      type: 'string',
      description: 'Site, URL or Search Console property.',
    },
    date: {
      type: 'string',
      description: 'YYYY-MM-DD: the first day after the change.',
      required: true,
    },
    pages: {
      type: 'string',
      description: 'Optional URL text, such as /blog/.',
    },
    ...common,
  },
  run: async ({ args }) => {
    const site = await property(args, stringArg(args.site))
    await run(args, async (deps) =>
      runCompare(
        {
          site,
          date: stringArg(args.date) ?? '',
          pages: stringArg(args.pages),
        },
        deps,
        await localResearchKeys().catch(() => undefined),
      ),
    )
  },
})

export const indexCommand = defineCommand({
  meta: {
    name: 'index',
    description:
      'Google indexing reasons for known URLs, checked live, and pages that lost most of their clicks',
  },
  args: {
    site: {
      type: 'string',
      description: 'Site, URL or Search Console property.',
    },
    'max-urls': {
      type: 'string',
      description: `How many URLs to ask Google about, ${INSPECT_LIMIT} by default. Ask for more when you want a fuller picture; it stops at the URL Inspection quota left today.`,
    },
    ...dates,
    ...detail,
    ...common,
  },
  run: async ({ args }) => {
    const site = await property(args, stringArg(args.site))
    const maxUrls = numberArg(args['max-urls'])
    if (
      maxUrls !== undefined &&
      (!Number.isInteger(maxUrls) || maxUrls < 1 || maxUrls > MAX_INSPECT_LIMIT)
    ) {
      throw new SeoError(
        'INVALID_INPUT',
        `--max-urls is a whole number from 1 to ${MAX_INSPECT_LIMIT}.`,
      )
    }
    await run(args, (deps) =>
      runLostPages(
        {
          site,
          startDate: stringArg(args['start-date']),
          endDate: stringArg(args['end-date']),
          detail: detailArg(args),
          offset: numberArg(args.offset),
          maxUrls,
        },
        deps,
      ),
    )
  },
})

export const researchCommand = defineCommand({
  meta: {
    name: 'research',
    description:
      'Keyword, SERP, competitor, backlink and AI answer data from your DataForSEO or Ahrefs key',
  },
  args: {
    action: {
      type: 'positional',
      required: true,
      description: RESEARCH_ACTIONS.join(', '),
    },
    provider: {
      type: 'string',
      description: `${RESEARCH_PROVIDERS.join(', ')}, or for serp an installed provider package with live search results. Default: the saved key, DataForSEO when both are saved.`,
    },
    scope: {
      type: 'string',
      description: `${RESEARCH_SCOPES.join(', ')}. Default: from the target. A domain is the whole site, a path ending in / is every URL under it (example.com/blog/), any other path is one page.`,
    },
    keywords: { type: 'string', description: 'Comma-separated keywords.' },
    label: { type: 'string', description: LABEL_HELP },
    tasks: {
      type: 'string',
      description:
        'ai_answers only: comma-separated tasks an earlier run returned as not ready.',
    },
    samples: {
      type: 'string',
      description:
        'ai_answers only: how many times to ask each question (1 to 5), to report a rate. Each sample costs a full run.',
    },
    engines: {
      type: 'string',
      description:
        'ai_answers only: comma-separated engines to ask (chatgpt, gemini, google_ai_mode, google_ai_overview), such as the ones an answer failed on. Default: all four.',
    },
    also: {
      type: 'string',
      description:
        "ai_answers only: the brand's other domains, comma-separated, such as claude.ai beside claude.com. A citation to any of them counts as citing the target.",
    },
    brand: {
      type: 'string',
      description:
        "ai_answers, mentions and ranked_keywords: comma-separated brand names, such as Datadog for datadoghq.com. ai_answers counts them as a mention (default: each domain's name); mentions searches for them beside the domain; ranked_keywords marks searches with them as brand (default: the business context's names, else the domain name).",
    },
    target: {
      type: 'string',
      description: 'Domain, subfolder ending in / or page URL.',
    },
    competitors: {
      type: 'string',
      description:
        'link_gap: 2 to 5 comma-separated competitor domains. Default: the business context. ai_answers: up to 3. business_profile: up to 3 businesses, each cid:<id> or a name.',
    },
    pages: { type: 'boolean', default: false, description: PAGES_HELP },
    anchors: {
      type: 'boolean',
      default: false,
      description:
        'backlinks only, DataForSEO: the link text other sites use for the target, with referring domains. About $0.03.',
    },
    counts: {
      type: 'boolean',
      default: false,
      description:
        "ai_answers only, DataForSEO: how many answers in DataForSEO's LLM mentions database cite the target and up to 4 competitors (default: the business context's), on ChatGPT and AI Overviews. About $0.20.",
    },
    related: {
      type: 'boolean',
      default: false,
      description:
        "keyword_ideas only, DataForSEO: Google's related searches for each seed, such as rival product names, instead of searches that contain it.",
    },
    dead: {
      type: 'boolean',
      default: false,
      description:
        "pages_by_backlinks only, DataForSEO: only the target's pages that return 404 or 410 and still have links.",
    },
    history: {
      type: 'boolean',
      default: false,
      description:
        "DataForSEO, each of the last 24 months. ranked_keywords: the target's estimated traffic and ranking searches, about $0.14. backlinks: referring domains and backlinks, gained and lost, about $0.025.",
    },
    'ai-overview': {
      type: 'boolean',
      default: false,
      description:
        'ranked_keywords only, DataForSEO: the searches whose Google AI Overview cites the target, with the cited page and passage, instead of organic rankings.',
    },
    result: {
      type: 'string',
      description:
        'ranked_keywords only, DataForSEO: organic (default), featured_snippet, local_pack or ai_overview. Same price.',
    },
    sort: {
      type: 'string',
      description:
        'ranked_keywords only, DataForSEO: traffic (default), volume or position.',
    },
    'max-position': {
      type: 'string',
      description:
        'ranked_keywords only, DataForSEO, organic rows: position this or better, such as 10 for page one.',
    },
    'min-volume': {
      type: 'string',
      description:
        'ranked_keywords only, DataForSEO: searches with at least this monthly volume.',
    },
    'non-brand': {
      type: 'boolean',
      default: false,
      description:
        "ranked_keywords only, DataForSEO: leave out searches that contain the brand (--brand, else the business context's names, else the domain name).",
    },
    country: {
      type: 'string',
      description: 'Two-letter country code. Default us.',
    },
    location: { type: 'string', description: LOCATION_HELP },
    grid: {
      type: 'string',
      description:
        'maps_grid only: 3 (default, 9 searches) or 5 (25) points a side.',
    },
    'spacing-km': {
      type: 'string',
      description: 'maps_grid only: km between grid points. Default 2.',
    },
    depth: {
      type: 'string',
      description:
        'serp only: results per keyword, 1 to 100. Default 20. Deeper costs more.',
    },
    device: {
      type: 'string',
      description:
        'serp only: desktop (default) or mobile. Google ranks pages differently on each. DataForSEO only.',
    },
    resolve: {
      type: 'boolean',
      default: false,
      description:
        "serp only, DataForSEO: follow Google's redirect links so every row has its exact ranking URL. A little cheaper, one to two minutes.",
    },
    ...detail,
    account: common.account,
    json: common.json,
    refresh: {
      type: 'boolean',
      default: false,
      description:
        'Ask the provider again instead of reading the result saved in the last day.',
    },
  },
  run: async ({ args }) => {
    const action = stringArg(args.action) as ResearchAction
    if (!RESEARCH_ACTIONS.includes(action)) {
      throw new SeoError(
        'INVALID_INPUT',
        `The action is one of ${RESEARCH_ACTIONS.join(', ')}.`,
      )
    }
    const keys = tagKeys(await localResearchKeys(), args.label, args.target)
    // Any other id is an installed provider package, for serp.
    const provider = stringArg(args.provider)
    const scope = stringArg(args.scope) as ResearchScope | undefined
    if (scope && !RESEARCH_SCOPES.includes(scope)) {
      throw new SeoError(
        'INVALID_INPUT',
        `--scope is one of ${RESEARCH_SCOPES.join(', ')}.`,
      )
    }
    const device = stringArg(args.device) as ResearchDevice | undefined
    if (device && !RESEARCH_DEVICES.includes(device)) {
      throw new SeoError(
        'INVALID_INPUT',
        `--device is one of ${RESEARCH_DEVICES.join(', ')}.`,
      )
    }
    const keywords = csvArg(args.keywords) ?? []
    const target = stringArg(args.target)
    const competitors = csvArg(args.competitors) ?? []
    const country = stringArg(args.country)
    // A site's own tracked searches or AI questions, kept as progress.
    const counts = booleanArg(args.counts)
    const own = !keywords.length && !args.tasks && !competitors.length && target
    const tracked = own && (await property(args, target).catch(() => null))
    const plain = nodeCommandDeps({ call: cliCall })
    if (tracked && (await tracksProgress(action, tracked, plain, counts))) {
      const input = {
        action,
        target: tracked,
        keywords,
        counts,
        country: country ?? 'us',
        device,
        refresh: booleanArg(args.refresh),
        detail: detailArg(args),
        offset: numberArg(args.offset) ?? 0,
      }
      return run(
        args,
        async (deps) =>
          (await researchProgress(
            input,
            {
              deps,
              resolveSite: async (value) => value,
              keys: async () => keys,
              // No MCP client to time out, so wait for the standard queue.
              queueWaitMs: 10 * 60_000,
            },
            (offset) =>
              cliCall('research', {
                action,
                target,
                country,
                detail: 'rows',
                offset,
              }),
          )) as CommandResult,
      )
    }
    if (asksLive({ action, competitors, counts })) {
      if (provider && provider !== 'dataforseo')
        throw new SeoError('INVALID_INPUT', 'ai_answers uses dataforseo.')
      const tasks = csvArg(args.tasks) ?? []
      const [also, brand] = [csvArg(args.also), csvArg(args.brand)]
      const chosen = keywords.length || tasks.length
      const site = chosen ? (target ?? '') : await property(args, target)
      // Every check of one of the account's sites joins its history,
      // whoever chose the questions.
      const own = chosen
        ? target
          ? await property(args, target).catch(() => null)
          : null
        : site
      await run(args, (deps) =>
        runAiAnswers(
          {
            site,
            keep:
              own && deps.siteProgress
                ? answerKeeper(own, deps.siteProgress, deps.now)
                : undefined,
            country: country ?? 'us',
            detail: detailArg(args),
            offset: numberArg(args.offset) ?? 0,
            questions: keywords,
            tasks,
            also,
            brand,
            waitSeconds: 240, // No MCP client to time out.
            store: localResearchStore(booleanArg(args.refresh)),
            samples: numberArg(args.samples),
            engines: csvArg(args.engines),
            resolveSite: (value) => property(args, value),
          },
          keys,
          deps,
          (offset, answered) =>
            cliCall('research', {
              action,
              target,
              also: also?.join(','),
              brand: brand?.join(','),
              tasks: answered.join(',') || undefined,
              country,
              detail: 'rows',
              offset,
            }),
        ),
      )
      return
    }
    // keyword_metrics with a site and no keywords: zero-volume keywords.
    const zeroVolume =
      action === 'keyword_metrics' && !keywords.length && target
    const site = zeroVolume ? await property(args, target) : target
    await run(args, async (deps) =>
      runResearch(
        {
          provider,
          scope,
          depth: numberArg(args.depth),
          device,
          action,
          keywords,
          target: site,
          competitors,
          brand: csvArg(args.brand),
          pages: booleanArg(args.pages),
          ai_overview: booleanArg(args['ai-overview']),
          history: booleanArg(args.history),
          anchors: booleanArg(args.anchors),
          related: booleanArg(args.related),
          dead: booleanArg(args.dead),
          resolve: booleanArg(args.resolve),
          counts: booleanArg(args.counts),
          ...rankedArgs(args),
          country,
          location: stringArg(args.location),
          grid: numberArg(args.grid),
          spacing_km: numberArg(args['spacing-km']),
          detail: detailArg(args),
          offset: numberArg(args.offset),
        },
        keys,
        {
          searchAnalytics: zeroVolume ? deps.searchAnalytics : undefined,
          saved: await savedCompetitors(
            { action, target },
            { deps, resolveSite: (value) => property(args, value) },
          ),
          brands: await savedBrandNames(
            { action, target },
            { deps, resolveSite: (value) => property(args, value) },
          ),
          store: localResearchStore(booleanArg(args.refresh)),
          installedSerp: installedProviderSerp,
          // Clustering and outlines: no MCP client to time out, so wait
          // for the queue.
          queueWaitMs: 10 * 60_000,
          decisionModel: await localDecisionModel(),
          call: (offset) =>
            cliCall('research', {
              action,
              provider,
              scope,
              depth: numberArg(args.depth),
              device,
              keywords: keywords.join(',') || undefined,
              target,
              competitors: competitors.join(',') || undefined,
              pages: booleanArg(args.pages),
              ai_overview: booleanArg(args['ai-overview']),
              history: booleanArg(args.history),
              anchors: booleanArg(args.anchors),
              related: booleanArg(args.related),
              dead: booleanArg(args.dead),
              resolve: booleanArg(args.resolve),
              counts: booleanArg(args.counts),
              brand: csvArg(args.brand)?.join(','),
              ...rankedArgs(args),
              country,
              location: stringArg(args.location),
              grid: numberArg(args.grid),
              spacing_km: numberArg(args['spacing-km']),
              detail: 'rows',
              offset,
            }),
        },
      ),
    )
  },
})

export const lintCommand = defineCommand({
  meta: {
    name: 'lint',
    description:
      'Check copy for patterns common in AI-written text, weak copy and title and description length',
  },
  args: {
    paths: {
      type: 'positional',
      required: false,
      description:
        'Files, folders or globs: .md, .mdx, .html, .astro or .txt. Up to 100 files. `seo lint rules` lists the rules instead (add --only ai for the AI-pattern rules).',
    },
    ...exampleArgs,
    url: {
      type: 'string',
      description:
        'Instead of files: a live page. Checks its main content as Markdown (what seo page --detail full shows), with the blog preset unless you set one.',
    },
    only: {
      type: 'string',
      description: `Check only these categories, comma-separated: ${LINT_CATEGORIES.join(', ')}. ai is patterns common in AI-written text; copy is weak copy and house style such as dashes; seo is titles, descriptions and headings.`,
    },
    preset: {
      type: 'string',
      description: `${LINT_PRESETS.join(', ')}. Default blog for Markdown and text, landing for HTML and Astro. meta reads one title or description per line of a .txt file; start a line with "title:" or "description:" to say which.`,
    },
    'meta-kind': {
      type: 'string',
      description:
        'With --preset meta: title or description, what a line with no "title:" or "description:" label is. Default: a line up to 70 characters is a title, a longer one a description.',
    },
    format: {
      type: 'string',
      description: `${LINT_FORMATS.join(', ')}. Default: from each file name.`,
    },
    'fail-on': {
      type: 'string',
      description:
        'error (default) or warning: exit with code 1 when a finding at that level or above is found. A file or page that could not be checked in full also exits with code 1.',
    },
    ignore: {
      type: 'string',
      description: 'Rule ids or review lenses to skip, comma-separated.',
    },
    'ignore-phrase': {
      type: 'string',
      description:
        'A phrase to allow, such as a product name a rule keeps matching. Repeat it for more.',
    },
    json: common.json,
  },
  run: async ({ args }) => {
    const preset = stringArg(args.preset)
    if (preset && !LINT_PRESETS.includes(preset as LintPreset)) {
      throw new SeoError(
        'INVALID_INPUT',
        `--preset is one of ${LINT_PRESETS.join(', ')}.`,
      )
    }
    const metaKind = stringArg(args['meta-kind'])
    if (metaKind && !LINT_META_KINDS.includes(metaKind as LintMetaKind)) {
      throw new SeoError(
        'INVALID_INPUT',
        `--meta-kind is ${LINT_META_KINDS.join(' or ')}.`,
      )
    }
    const format = stringArg(args.format)
    if (format && !LINT_FORMATS.includes(format as LintFormat)) {
      throw new SeoError(
        'INVALID_INPUT',
        `--format is one of ${LINT_FORMATS.join(', ')}.`,
      )
    }
    const failOn = stringArg(args['fail-on']) ?? 'error'
    if (failOn !== 'error' && failOn !== 'warning') {
      throw new SeoError('INVALID_INPUT', '--fail-on is error or warning.')
    }
    const positionals = (args._ as unknown[] | undefined) ?? []
    const paths = positionals.filter(
      (value): value is string => typeof value === 'string',
    )
    const url = stringArg(args.url)
    // `seo lint rules` lists the rules, unless a file named rules exists.
    const listRules =
      !url && paths.length === 1 && paths[0] === 'rules' && !existsSync('rules')
    const { example, detail, output } = exampleOptions(
      args,
      Boolean(paths.length || url || jsonFlag(args)),
    )
    if (!listRules && !example && Boolean(url) === paths.length > 0) {
      throw new SeoError(
        'INVALID_INPUT',
        'Give files, folders or globs to check, or --url with a live page, but not both.',
      )
    }
    const only = csvArg(args.only)
    const unknown = only?.filter(
      (value) => !LINT_CATEGORIES.includes(value as LintCategory),
    )
    if (unknown?.length) {
      throw new SeoError(
        'INVALID_INPUT',
        `--only takes ${LINT_CATEGORIES.join(', ')}, comma-separated.`,
      )
    }
    const phrases = ([] as unknown[])
      .concat(args['ignore-phrase'] ?? [])
      .filter((value): value is string => typeof value === 'string')
    try {
      const { pageMarkdown, examples } = nodeCommandDeps({ call: cliCall })
      if (listRules || (example && !url && !paths.length)) {
        const listed = await runLint(
          {
            rules: listRules,
            example,
            detail,
            only: only as LintCategory[] | undefined,
          },
          undefined,
          undefined,
          examples,
        )
        if (output) {
          writeFileSync(output, htmlReference(listed.data), { flag: 'wx' })
          process.stdout.write(`Saved ${example} to ${output}.\n`)
          return
        }
        if (jsonFlag(args)) printJson(listed.data)
        else process.stdout.write(`${listed.text}\n`)
        return
      }
      const result = await runLint(
        {
          example,
          detail,
          paths,
          url,
          preset: preset as LintPreset | undefined,
          format: format as LintFormat | undefined,
          ignoreRules: csvArg(args.ignore),
          ignorePhrases: phrases,
          only: only as LintCategory[] | undefined,
          metaKind: metaKind as LintMetaKind | undefined,
        },
        (inputs) => readLintFiles(inputs),
        pageMarkdown && ((page) => pageMarkdown(page, LINT_MAX_CHARS)),
        examples,
      )
      if (jsonFlag(args)) printJson(result.data)
      else process.stdout.write(`${result.text}\n`)
      const { errors, warnings, skipped, partial } = result.data as {
        errors: number
        warnings: number
        skipped: number
        partial: number
      }
      // Text that was not checked cannot pass: a skipped file or a cut
      // page fails the run like an error does.
      if (
        errors > 0 ||
        (failOn === 'warning' && warnings > 0) ||
        skipped > 0 ||
        partial > 0
      ) {
        process.exitCode = 1
      }
    } catch (error) {
      throw localError(error)
    }
  },
})
