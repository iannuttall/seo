import { z } from 'zod'
import { LINT_MAX_CHARS } from '../lint/types.js'
import { ACCOUNT_TOOL } from './account.js'
import {
  AI_ANSWER_DOMAINS,
  AI_ANSWER_ENGINES,
  AI_ANSWER_INPUTS,
  AI_ANSWER_MAX_QUESTIONS,
  AI_ANSWER_SAMPLES,
  AI_ANSWER_TASK_PATTERN,
  runAiAnswers,
} from './ai-answers.js'
import { analyticsSignIn, runAnalyticsRows } from './analytics.js'
import { AUDIT_SECTION, AUDIT_SECTION_TEXT } from './audit.js'
import {
  CHECKS_PAGE_SIZE,
  CHECKS_SUMMARY_ROWS,
  runAuditChecks,
} from './audit-checks.js'
import { runBingRows } from './bing.js'
import { clickyLabel, clickySites, runClickyRows } from './clicky.js'
import { CONTEXT_MAX } from './context.js'
import { labelled } from './dataforseo-api.js'
import { FEEDBACK_TOOL } from './feedback.js'
import { HISTORY_INPUTS } from './history.js'
import { INSPECT_LIMIT, MAX_INSPECT_LIMIT } from './indexing.js'
import { MARK_NAMES, NOTE_MAX, SAVED_MAX } from './issues.js'
import { type LintSource, lintInput, runLint } from './lint.js'
import { NEXT_TEXT, runNext } from './next.js'
import type { Detail } from './present.js'
import { answerKeeper } from './progress-answers.js'
import { researchProgress } from './progress-track.js'
import {
  REPORT_SECTION_TEXTS,
  REPORT_SECTIONS,
  runBingReport,
  runReport,
} from './report.js'
import {
  type InstalledSerp,
  RESEARCH_ACTIONS,
  RESEARCH_HELP,
  RESEARCH_PROVIDERS,
  RESEARCH_SCOPES,
  runResearch,
  SERP_INPUTS,
} from './research.js'
import { asksLive } from './research-ai-mentions.js'
import type { ResearchStore } from './research-cache.js'
import { type ClusterSurface, clusterOptions } from './research-clusters.js'
import { LINK_INPUTS, linkTargetOptions } from './research-link-targets.js'
import {
  DATA_SOURCES,
  DIMENSIONS,
  rowsInput,
  rowTextFilters,
  runRows,
} from './rows.js'
import {
  runSimpleAnalyticsRows,
  simpleAnalyticsKey,
} from './simple-analytics.js'
import {
  INDEXING_RULE,
  LOST_PAGES_RULE,
  runCompare,
  runLostPages,
  runPage,
} from './site.js'
import { type GoogleAccount, runSites } from './sites.js'
import { runSubmit, SUBMIT_ACTIONS, SUBMIT_HELP } from './submit.js'
import { TEARDOWN_SECTION, teardownBrief } from './teardown.js'
import {
  type Caller,
  type CommandDeps,
  CommandError,
  type CommandId,
  type CommandResult,
} from './types.js'
import { onIncludedUsage } from './usage.js'
import { runAllSites } from './week.js'

// The MCP tools for the shared commands, defined once for the hosted MCP and
// the local MCP. Each surface supplies how it reaches Google and the keys.

export type ToolSurface = ClusterSurface & {
  // Includes Bing calls when Bing is connected.
  deps: CommandDeps
  // The Search Console property that covers a site or URL.
  resolveSite: (site: string) => Promise<string>
  // Provider keys as header-style names, such as x-ahrefs-key.
  keys: () => Promise<Headers>
  // Reads the saved Clicky account's sites again and returns the new keys,
  // or null when no Clicky account is saved.
  refreshClicky?: () => Promise<Headers | null>
  // Where research results are kept for a day; the Workers cache if unset.
  researchStore?: ResearchStore
  // The Ahrefs key for the free Domain Rating column, when there is one.
  drKey?: string | null
  // serp from installed provider packages, where the surface loads them.
  installedSerp?: InstalledSerp
  // Every Google sign-in on this surface, for listing and Google Analytics.
  accounts: () => Promise<GoogleAccount[]>
  // What to do when Google rejects the sign-in.
  signIn: string
  // Where to add a Google account, Bing or a key on this surface.
  connect: string
  // Reads files for seo_lint, where the surface runs on the person's
  // machine (the local MCP).
  readFiles?: (paths: string[]) => Promise<LintSource[]>
}

const site = z
  .string()
  .min(1)
  .describe(
    'Search Console property or site, such as sc-domain:example.com, https://example.com/ or example.com.',
  )

const dates = {
  start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      'YYYY-MM-DD. Optional; without end_date it runs to the latest final day.',
    ),
  end_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('YYYY-MM-DD. Optional.'),
}

const detail = {
  detail: z
    .enum(['summary', 'rows', 'full'])
    .default('summary')
    .describe(
      'summary first. rows: the next page of rows. full: every field as JSON.',
    ),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe('rows only: the first row to return.'),
}

// The issues section's list: what the person decided about issues.
const marks = {
  mark: z
    .enum(MARK_NAMES)
    .optional()
    .describe(
      'Optional, with site and issues or suggestion: started when a pull request with the change waits for review (note: its URL), fixed (or done) once the change is live, dismissed when the person decides against it or it conflicts with the project\'s own rules or plan documents, superseded when the person chose another way to do it, or open to undo. The mark it replaces is kept as an earlier mark, shown as "before" in the issues section, with the call that puts it back. dismissed and superseded need note, and are not suggested again for the site. ignored is the old name for dismissed.',
    ),
  issues: z
    .string()
    .min(1)
    .optional()
    .describe('With mark: issue ids from the issues section, comma-separated.'),
  suggestion: z
    .string()
    .min(1)
    .max(300)
    .optional()
    .describe(
      'Optional, with mark instead of issues. An idea of your own that has no issue id, such as a search for a new page, a competitor gap or a link target, to track or dismiss for this site. Use the same text each time, such as the search or the URL.',
    ),
  note: z
    .string()
    .max(NOTE_MAX)
    .optional()
    .describe(
      'With mark dismissed or superseded, the reason in the person’s words, such as the project rule it breaks or what replaced it. Optional with the other marks, or the pull request URL for started.',
    ),
  ...HISTORY_INPUTS,
  saved: z
    .string()
    .max(SAVED_MAX)
    .optional()
    .describe(
      "Optional, with section issues or mark: a list saved in the person's project before, such as .seo/issues.json, to carry over its marks once. This server keeps the list from then on.",
    ),
}

export type SharedTool = {
  name: string
  command: CommandId
  title: string
  description: string
  input: z.ZodObject
  // A wider input for the local MCP only, for options that need this
  // machine (such as the URL Inspection quota count).
  localInput?: z.ZodObject
  // Changes data, a plan or credits; 'destructive' when it can replace, cancel or charge.
  writes?: true | 'destructive'
  run: (surface: ToolSurface, input: never) => Promise<CommandResult>
}

// MCP annotations: read-only, or a write that is not safe to repeat blindly.
export function toolAnnotations(tool: Pick<SharedTool, 'writes'>) {
  return {
    readOnlyHint: !tool.writes,
    destructiveHint: tool.writes === 'destructive',
    ...(tool.writes ? { idempotentHint: false } : {}),
    openWorldHint: true,
  }
}

function tool<S extends z.ZodObject>(spec: {
  name: string
  command: CommandId
  title: string
  description: string
  input: S
  localInput?: z.ZodObject
  writes?: true | 'destructive'
  run: (surface: ToolSurface, input: z.output<S>) => Promise<CommandResult>
}): SharedTool {
  return spec as unknown as SharedTool
}

const listSites = async (surface: ToolSurface) =>
  runSites({
    accounts: await surface.accounts(),
    keys: await surface.keys(),
    clicky: clickySites(await surface.keys()).map(clickyLabel),
    simpleAnalytics: Boolean(simpleAnalyticsKey(await surface.keys())),
    signIn: surface.signIn,
    bing: surface.deps.bing ? await surface.deps.bing() : undefined,
    connect: surface.connect,
    // The account's paid usage, where the surface has an account.
    usage: surface.deps.usage
      ? await surface.deps.usage().catch(() => null)
      : undefined,
  })

export const SHARED_TOOLS: SharedTool[] = [
  tool({
    name: 'seo_sites',
    command: 'data',
    title: 'List sites',
    description:
      'Lists the Search Console and Google Analytics properties the connected Google accounts can read, the Bing Webmaster site for each, which research keys are set and the plan usage left. Call it first. To add a site to the weekly site audit or connect a Google account, Bing or a key, use seo_account.',
    input: z.object({}),
    run: (surface) => listSites(surface),
  }),
  ACCOUNT_TOOL,
  tool({
    name: 'seo_next',
    command: 'next',
    title: 'What to do next',
    description: `Start here when the person asks you to work on a site's SEO, to use SEO Skill, or what to do next. ${NEXT_TEXT} Do the step, then call it again. To read the saved business context without changing anything, call it with history true. With context: saves the business context the first step asks for, replacing the saved one, which is kept as a version that restore puts back, then returns the next step. With questions: saves the AI questions the person approved under "## AI questions", after the ones already there, and says how many it saved.`,
    writes: 'destructive',
    input: z.object({
      site,
      context: z
        .string()
        .max(CONTEXT_MAX)
        .optional()
        .describe(
          'Optional. Saves this as the business context, replacing the saved one: Markdown under the headings the context step gives, only after the person has seen it. Never a word such as "read": it only saves. To read, use history.',
        ),
      confirm: z
        .boolean()
        .optional()
        .describe(
          'Optional, with context. true saves a context much shorter than the saved one, or without a section the saved one fills. Only after the person agreed to lose what it leaves out.',
        ),
      history: z
        .union([z.literal(true), z.number().int().min(1)])
        .optional()
        .describe(
          'Optional. Only reads: true returns the saved business context in full and the earlier versions kept, a version id returns that version in full. Nothing else runs.',
        ),
      restore: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe(
          'Optional. Puts back the earlier version with this id, as history lists it, keeping the saved one as a version. Only after the person agreed.',
        ),
      questions: z
        .array(z.string().max(500))
        .max(AI_ANSWER_MAX_QUESTIONS)
        .optional()
        .describe(
          `Optional. The AI questions the person approved, one per item, word for word. They are saved under "## AI questions" in the business context after the questions already there, which stay first; one already there is not added twice. At most ${AI_ANSWER_MAX_QUESTIONS} in the set. Only after the person has approved them.`,
        ),
      saved: marks.saved.describe(
        "Optional: an issues list saved in the person's project before, such as .seo/issues.json, to carry over its marks once. This server keeps the list from then on.",
      ),
      autopilot: z
        .boolean()
        .optional()
        .describe(
          'Optional. true returns the steps to put the site on autopilot, a scheduled run of the agent, with the prompt each run starts with, instead of the due step. Only after the person has said yes.',
        ),
    }),
    run: async (surface, input) =>
      runNext(
        {
          site: await surface.resolveSite(input.site),
          context: input.context,
          confirm: input.confirm,
          history: input.history,
          restore: input.restore,
          questions: input.questions,
          saved: input.saved,
          autopilot: input.autopilot,
          researchKey: await surface
            .keys()
            .then(
              (keys) =>
                !onIncludedUsage(keys) &&
                (keys.has('x-dataforseo-login') || keys.has('x-ahrefs-key')),
            ),
        },
        surface.deps,
      ),
  }),
  tool({
    name: 'seo_report',
    command: 'report',
    title: 'Search Console report',
    description: `Start here for questions about a site's search traffic. Without site: a short summary of every site in the person's weekly site audit for last week, with each site's Google index, weekly crawl and search clicks, sites with changes first, ending with the site to ask about next; an account without the audit gets its site list to pick from. With site: the main report for that Search Console property, the overview plus each section's row count and top rows. With site and section: that section's rows; page sections also check their top 20 URLs live. Sections:\n${Object.entries(
      REPORT_SECTION_TEXTS,
    )
      .map(([id, text]) => `- ${id}: ${text}`)
      .join(
        '\n',
      )}\nWith site, mark and issues (or one suggestion of your own): records what happened to them (started, fixed, dismissed or superseded with the reason, or open to undo) and runs no checks. Dismissed and superseded ones are not suggested again for the site. With site and published or redirects: records pages you published and redirects you set up, with the day they went live, in the history section.`,
    writes: true,
    input: z.object({
      site: site
        .optional()
        .describe(
          'Leave it out for the summary of every site in the weekly site audit. Otherwise a Search Console property or site, such as sc-domain:example.com, https://example.com/ or example.com.',
        ),
      section: z
        .enum(REPORT_SECTIONS)
        .optional()
        .describe(
          'Optional, needs site. Leave it out first; then ask for one section.',
        ),
      ...dates,
      ...detail,
      ...marks,
    }),
    run: async (surface, input) => {
      // Marks and history records change data and run no report.
      const writes = [input.mark, input.issues, input.suggestion]
        .concat(input.published, input.redirects)
        .some(Boolean)
      if (!input.site) {
        if (input.section) {
          throw new CommandError(
            'INVALID_INPUT',
            `section needs a site: ${surface.deps.call('report', { site: '<site>', section: input.section })}.`,
          )
        }
        if (writes) {
          throw new CommandError(
            'INVALID_INPUT',
            `mark, published and redirects need a site: ${surface.deps.call('report', { site: '<site>', mark: input.mark ?? 'fixed', issues: input.issues ?? '<id>' })}.`,
          )
        }
        return runAllSites(surface.deps, () => listSites(surface))
      }
      const target = input.site
      if (writes) {
        return runReport(
          {
            site: await surface.resolveSite(target),
            section: input.section,
            mark: input.mark,
            issues: input.issues?.split(','),
            suggestion: input.suggestion,
            note: input.note,
            liveOn: input.live_on ?? input.fixed_on,
            published: input.published?.split(','),
            redirects: input.redirects?.split(','),
            saved: input.saved,
          },
          surface.deps,
        )
      }
      // A site with no Search Console property can still have Bing, on a
      // surface that reads Bing.
      const resolved = await surface
        .resolveSite(target)
        .catch((error: unknown) =>
          error instanceof Error ? error : new Error(String(error)),
        )
      if (resolved instanceof Error && !input.section && surface.deps.bing) {
        return runBingReport(
          {
            site: target,
            startDate: input.start_date,
            endDate: input.end_date,
          },
          surface.deps,
        ).catch(() => {
          throw resolved
        })
      }
      // A teardown works for any domain: without a property, the brief.
      if (resolved instanceof Error && input.section === TEARDOWN_SECTION) {
        return teardownBrief(target, resolved.message, surface.deps.call)
      }
      // The bing section needs only Bing: without a Google property it shows
      // the Bing rows and says Google was not available.
      if (resolved instanceof Error && input.section !== 'bing') throw resolved
      return runReport(
        {
          site: resolved instanceof Error ? target : resolved,
          section: input.section,
          startDate: input.start_date,
          endDate: input.end_date,
          detail: input.detail,
          offset: input.offset,
          saved: input.saved,
        },
        surface.deps,
      )
    },
  }),
  tool({
    name: 'seo_page',
    command: 'page',
    title: 'One page',
    description:
      'Everything for one URL: live page facts (status, redirect, title, description, H1, canonical, robots), Google’s index status from URL Inspection, the page’s Search Console queries against the previous period, and Core Web Vitals from Chrome UX Report (real Chrome users on phones) where this server has a key. Any public URL works: for a site outside the person’s Search Console, such as a prospect or competitor, it returns the live page facts and Core Web Vitals only.',
    input: z.object({ url: z.url(), ...dates, ...detail }),
    run: async (surface, input) =>
      runPage(
        {
          // A URL outside the person's Search Console still gets its live
          // page facts.
          site: await surface
            .resolveSite(input.url)
            .catch((error: unknown) =>
              error instanceof CommandError && error.code === 'NO_ACCESS'
                ? null
                : Promise.reject(error),
            ),
          url: input.url,
          startDate: input.start_date,
          endDate: input.end_date,
          detail: input.detail,
          offset: input.offset,
        },
        surface.deps,
      ),
  }),
  tool({
    name: 'seo_compare',
    command: 'compare',
    title: 'Before and after a date',
    description:
      'Compares equal periods before and after a date, such as a site change or a Google update: a verdict from daily totals on when the level changed against the date, unusual days left out, and whether the change is beyond normal day-to-day swings; totals, devices, and the pages and queries that moved, Google Analytics sessions from the property whose web stream matches the site, Clicky visits from a saved Clicky site with the same domain, Simple Analytics visitors when an API key is saved and it has the site, brand against not brand by the saved brand names and by Google’s own classification, each market group saved in the business context, and Google updates in the window. Optional pages narrows it to URLs that contain that text, such as /blog/.',
    input: z.object({
      site,
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .describe('YYYY-MM-DD: the first day after the change.'),
      pages: z
        .string()
        .min(1)
        .optional()
        .describe('Optional URL text, such as /blog/.'),
    }),
    run: async (surface, input) =>
      runCompare(
        {
          site: await surface.resolveSite(input.site),
          date: input.date,
          pages: input.pages,
        },
        surface.deps,
        await surface.keys(),
      ),
  }),
  tool({
    name: 'seo_index',
    command: 'index',
    title: 'Google indexing reasons and pages that lost their clicks',
    description: `${INDEXING_RULE} Use it for a first baseline and then weekly: keep the full result and compare by URL and reason to find new reasons. Also: ${LOST_PAGES_RULE}`,
    input: z.object({ site, ...dates, ...detail }),
    localInput: z.object({
      site,
      ...dates,
      max_urls: z
        .number()
        .int()
        .min(1)
        .max(MAX_INSPECT_LIMIT)
        .optional()
        .describe(
          `URLs to inspect with Google, ${INSPECT_LIMIT} by default, up to the URL Inspection quota left today.`,
        ),
      ...detail,
    }),
    run: async (surface, input) =>
      runLostPages(
        {
          site: await surface.resolveSite(input.site),
          startDate: input.start_date,
          endDate: input.end_date,
          detail: input.detail,
          offset: input.offset,
          maxUrls: (input as { max_urls?: number }).max_urls,
        },
        surface.deps,
      ),
  }),
  tool({
    name: 'seo_submit',
    command: 'submit',
    title: 'Ask search engines to crawl pages',
    writes: true,
    description: `Sends page URLs to search engines. IndexNow is free and reaches Bing, Yandex, Seznam, Naver and Yep, not Google; it needs a key file on the site, which indexnow_key sets up and checks. Index My Site (indexmysite.app) is paid from the person's own credits: it sends URLs to Google, checks each, and gives a credit back for each page Google has not indexed by its final check. It never sends without confirm true, and only after the person saw the cost. Submitting asks for a crawl; it does not make a search engine index a page. Fix redirects, noindex, errors and canonicals first. Actions: ${SUBMIT_HELP}`,
    input: z.object({
      action: z.enum(SUBMIT_ACTIONS),
      site: z
        .string()
        .min(1)
        .max(300)
        .optional()
        .describe(
          'indexnow_key: the host or a URL on it, such as example.com.',
        ),
      urls: z
        .array(z.string().min(1).max(2048))
        .max(2000)
        .optional()
        .describe(
          'indexnow and indexmysite: full page URLs. indexnow takes one host per call.',
        ),
      key: z
        .string()
        .max(128)
        .optional()
        .describe(
          'indexnow_key and indexnow, optional: an IndexNow key the site already serves at /<key>.txt.',
        ),
      fast: z
        .boolean()
        .optional()
        .describe(
          'indexmysite, optional: faster Google indexing, 1 more credit per URL, not returned. Only when the person asks.',
        ),
      bing: z
        .boolean()
        .optional()
        .describe(
          'indexmysite, optional: also send each URL to Bing, 1 more credit per URL, not returned. Only when the person asks.',
        ),
      name: z
        .string()
        .max(120)
        .optional()
        .describe('indexmysite, optional: a label for the job.'),
      job_id: z
        .string()
        .min(1)
        .max(100)
        .optional()
        .describe('indexmysite_status and indexmysite_approve: the job id.'),
      url_ids: z
        .array(z.string().min(1).max(100))
        .max(2000)
        .optional()
        .describe(
          'indexmysite_approve: the url_id of each URL the person chose.',
        ),
      all: z
        .boolean()
        .optional()
        .describe(
          'indexmysite_approve: every URL waiting for approval, only when the person chose all of them.',
        ),
      confirm: z
        .boolean()
        .optional()
        .describe(
          'indexmysite and indexmysite_approve: true sends and spends credits. Without it the call returns the cost and sends nothing.',
        ),
    }),
    run: (surface, input) =>
      runSubmit(
        {
          action: input.action,
          site: input.site,
          urls: input.urls,
          key: input.key,
          fast: input.fast,
          bing: input.bing,
          name: input.name,
          jobId: input.job_id,
          urlIds: input.url_ids,
          all: input.all,
          confirm: input.confirm,
        },
        surface.deps,
      ),
  }),
  tool({
    name: 'seo_research',
    command: 'research',
    title: 'Keyword, competitor, backlink and AI answer data',
    // Spends plan usage or the provider's credits, so it is not read-only.
    writes: true,
    description: `Data from DataForSEO or Ahrefs. On the hosted server it runs on the account’s plan usage, or on the person’s own DataForSEO or Ahrefs key when they saved one on their seoskill.dev account; the CLI and the local MCP server use a key saved on this machine. Each call uses plan usage or the provider’s credits. serp or ai_answers with a site as target and no keywords checks the tracked searches or AI questions in the site's business context and keeps the result in its progress. Actions: ${RESEARCH_HELP}`,
    input: z.object({
      provider: z
        .string()
        .max(64)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
        .optional()
        .describe(
          `${RESEARCH_PROVIDERS.join(' or ')}. Optional: without it, the saved key; DataForSEO when both are saved. For serp in the CLI and the local MCP server it can also be the id of an installed provider package with live search results.`,
        ),
      action: z.enum(RESEARCH_ACTIONS),
      keywords: z.array(z.string().min(1)).max(1000).default([]),
      target: z
        .string()
        .default('')
        .describe(
          'Domain (the whole site), a path ending in / for every URL under it, such as example.com/blog/, or one page.',
        ),
      scope: z
        .enum(RESEARCH_SCOPES)
        .optional()
        .describe(
          'Optional: domain, prefix or exact, to read the target another way than its shape says.',
        ),
      ...LINK_INPUTS,
      tasks: z
        .array(z.string().regex(AI_ANSWER_TASK_PATTERN))
        .max(AI_ANSWER_MAX_QUESTIONS * AI_ANSWER_ENGINES * AI_ANSWER_SAMPLES)
        .default([])
        .describe(
          'ai_answers only: the tasks an earlier run returned as not ready, to read back at no cost.',
        ),
      also: z
        .array(z.string().min(1))
        .max(AI_ANSWER_DOMAINS - 1)
        .default([])
        .describe(
          "ai_answers only: the brand's other domains, such as claude.ai beside claude.com. A citation to any of them counts as citing the target.",
        ),
      brand: z
        .array(z.string().min(1).max(60))
        .max(10)
        .default([])
        .describe(
          "ai_answers and mentions: the brand names that count as a mention, such as Datadog for datadoghq.com. Default: each domain's name for ai_answers; mentions searches the domain itself plus up to 3 names. ranked_keywords: the names that make a search a brand search, such as Hevy for hevyapp.com. Default: the business context's brand names, else the domain name.",
        ),
      ...AI_ANSWER_INPUTS,
      refresh: z
        .boolean()
        .default(false)
        .describe(
          "ai_answers only: ask again and pay. Without it, questions asked earlier today are read back free, and the business context's AI questions are read back free from a check of the same questions and country in the last 6 days, with every answer's row.",
        ),
      country: z
        .string()
        .regex(/^[a-z]{2}$/)
        .default('us')
        .describe('Two-letter country code.'),
      ...SERP_INPUTS,
      ...detail,
    }),
    run: async (untagged, input) => {
      const surface = labelled(untagged, input)
      const more = (offset: number) =>
        `seo_research with the same input, detail "rows", offset ${offset}`
      const tracked = await researchProgress(input, surface, more)
      if (tracked) return tracked
      if (asksLive(input)) {
        if (input.provider && input.provider !== 'dataforseo') {
          throw new CommandError('INVALID_INPUT', 'ai_answers uses dataforseo.')
        }
        const chosen = input.keywords.length || input.tasks.length
        const site = chosen
          ? input.target
          : await surface.resolveSite(input.target)
        // Every check of one of the account's sites joins its history,
        // whoever chose the questions.
        const own = chosen
          ? await surface.resolveSite(input.target).catch(() => null)
          : site
        const history = surface.deps.siteProgress
        return runAiAnswers(
          {
            site,
            keep:
              own && history
                ? answerKeeper(own, history, surface.deps.now)
                : undefined,
            country: input.country,
            detail: input.detail,
            offset: input.offset,
            questions: input.keywords,
            tasks: input.tasks,
            also: input.also,
            brand: input.brand,
            store: surface.researchStore,
            refresh: input.refresh,
            samples: input.samples,
            engines: input.engines,
            resolveSite: surface.resolveSite,
          },
          await surface.keys(),
          surface.deps,
          (offset, tasks) =>
            `seo_research with the same provider, action, target, also and brand, tasks ${JSON.stringify(tasks)}, detail "rows", offset ${offset}. Passing the tasks reads these answers back at no cost; without them every question is asked and paid for again`,
        )
      }
      // keyword_metrics with a site and no keywords: zero-volume keywords.
      const zeroVolume =
        input.action === 'keyword_metrics' &&
        !input.keywords.length &&
        input.target
      return runResearch(
        zeroVolume
          ? { ...input, target: await surface.resolveSite(input.target) }
          : input,
        await surface.keys(),
        {
          searchAnalytics: zeroVolume
            ? surface.deps.searchAnalytics
            : undefined,
          drKey: surface.drKey,
          ...(await linkTargetOptions(input, surface)),
          store: surface.researchStore,
          installedSerp: surface.installedSerp,
          call: more,
          ...(await clusterOptions(input, surface)),
        },
      )
    },
  }),
  tool({
    name: 'seo_data',
    command: 'data',
    title: 'Raw rows',
    description: `Raw rows for questions the report does not answer. search_console (default): rows for any dimensions, each with the previous period and the change (the hour dimension gives the last 10 days by hour, up to a few hours ago, each beside the same hour a week earlier, for a drop or a launch in the last days), from web search or with search_type from image, video, news, Discover, Google News or multimodal (Google Lens and Circle to Search); generative_ai narrows to Google’s own clicks, impressions and CTR from AI Overviews and AI Mode (or Discover’s AI features with search_type discover), by page, date, country or device, with no queries or positions; brand narrows to Google’s own branded or non_branded searches, and the brandedClassification dimension splits by it; country and device take lists; page and query narrow to rows whose URL or query contains that text; page_regex, query_regex and exclude_query_regex take RE2 regexes for custom cuts; sort orders rows by impressions, ctr, position or a gain or loss instead of clicks, and min_impressions drops rows seen too rarely to judge. google_analytics: landing pages for visits from search, with Google Analytics’ own metric names. google_analytics_site_search: the terms people searched for on the site itself (view_search_results events), from every channel; terms with searches and no page that answers them are ideas for new pages. google_analytics_ai_referrals: sessions sent by AI assistants such as ChatGPT, Perplexity, Claude, Gemini and Copilot, by assistant and landing page with key events, as their own channel apart from Organic Search. bing: Bing Webmaster query or page rows (first dimension) for the same site, by week. clicky: landing-page visits, traffic sources and search engines from a Clicky site the person saved (site is its domain or Clicky site ID; at most 31 days). simple_analytics: landing-page visitors, referrers, utm_source tags and AI tools from Simple Analytics with the API key the person saved (site is its domain).`,
    input: z.object({
      source: z.enum(DATA_SOURCES).default('search_console'),
      site: z
        .string()
        .min(1)
        .describe(
          'search_console and bing: the property or site. google_analytics, google_analytics_site_search and google_analytics_ai_referrals: numeric property id from seo_sites. clicky: the site or its Clicky site ID. simple_analytics: the site domain.',
        ),
      dimensions: z
        .array(z.enum(DIMENSIONS))
        .max(4)
        .optional()
        .describe(
          'search_console, default query (page for discover and google_news); hour goes without date or searchAppearance, and without dates covers yesterday and today; bing uses the first, query or page.',
        ),
      ...rowsInput,
      ...dates,
      ...detail,
    }),
    run: async (surface, input) => {
      if (input.source === 'simple_analytics') {
        return runSimpleAnalyticsRows(
          {
            site: input.site,
            startDate: input.start_date,
            endDate: input.end_date,
            detail: input.detail,
            offset: input.offset,
          },
          await surface.keys(),
          {
            connect: surface.connect,
            call: (offset) =>
              `seo_data with source "simple_analytics", site "${input.site}", detail "rows", offset ${offset}`,
          },
        )
      }
      if (input.source === 'clicky') {
        return runClickyRows(
          {
            site: input.site,
            startDate: input.start_date,
            endDate: input.end_date,
            detail: input.detail,
            offset: input.offset,
          },
          await surface.keys(),
          {
            connect: surface.connect,
            call: (offset) =>
              `seo_data with source "clicky", site "${input.site}", detail "rows", offset ${offset}`,
            refresh: surface.refreshClicky,
          },
        )
      }
      if (input.source === 'bing') {
        return runBingRows(
          {
            site: input.site,
            dimension: input.dimensions?.[0] === 'page' ? 'page' : 'query',
            startDate: input.start_date,
            endDate: input.end_date,
            detail: input.detail,
            offset: input.offset,
          },
          surface.deps,
        )
      }
      if (input.source !== 'search_console') {
        return runAnalyticsRows(
          {
            source: input.source,
            property: input.site,
            startDate: input.start_date,
            endDate: input.end_date,
            detail: input.detail,
            offset: input.offset,
          },
          await analyticsSignIn(
            await surface.accounts(),
            input.site,
            surface.signIn,
          ),
          {
            signIn: surface.signIn,
            call: (offset) =>
              `seo_data with source "${input.source}", site "${input.site}", detail "rows", offset ${offset}`,
          },
        )
      }
      return runRows(
        {
          site: await surface.resolveSite(input.site),
          dimensions: input.dimensions,
          filters: rowTextFilters({
            page: input.page,
            query: input.query,
            pageRegex: input.page_regex,
            queryRegex: input.query_regex,
            excludeQueryRegex: input.exclude_query_regex,
          }),
          searchType: input.search_type,
          generativeAi: input.generative_ai,
          brand: input.brand,
          countries: input.country,
          devices: input.device,
          sort: input.sort,
          minImpressions: input.min_impressions,
          startDate: input.start_date,
          endDate: input.end_date,
          detail: input.detail,
          offset: input.offset,
        },
        surface.deps,
      )
    },
  }),
  tool({
    name: 'seo_lint',
    command: 'lint',
    title: 'Check copy or find a page example',
    description:
      'For a page brief or review, use example to get a free annotated page by site and page type. ' +
      'Checks landing page copy, blog posts, titles and meta descriptions for patterns common in AI-written text (such as "isn\'t X, it\'s Y" reframes, ", not X" contrasts, two-beat fragments, stock idioms and kicker lines), weak copy (dash punctuation, buzzwords, vague link text) and SEO rules (title 30 to 60 characters, description 70 to 160, one H1). Each error and warning has a line, the words, and a concrete fix. Each finding has a category (ai, copy or seo); only limits the check, such as only ["ai"] to leave out house style like dashes. Review items are judgement calls for you: read each quote and change it only when it fails the question. A url checks the main content of a live page. It reads no accounts.',
    input: z.object(lintInput),
    localInput: z.object({
      ...lintInput,
      paths: z
        .array(z.string().min(1))
        .max(20)
        .optional()
        .describe(
          'Optional instead of text: files, folders or globs on this machine (.md, .mdx, .html, .astro, .txt). The format comes from each file name.',
        ),
    }),
    run: async (surface, input) => {
      const pageMarkdown = surface.deps.pageMarkdown
      return runLint(
        {
          example: input.example,
          detail: input.detail,
          text: input.text,
          paths: (input as { paths?: string[] }).paths,
          url: input.url,
          format: input.format,
          preset: input.preset,
          ignoreRules: input.ignore_rules,
          ignorePhrases: input.ignore_phrases,
          only: input.only,
          metaKind: input.meta_kind,
          rules: input.rules,
        },
        surface.readFiles,
        pageMarkdown && ((url) => pageMarkdown(url, LINT_MAX_CHARS)),
        surface.deps.examples,
      )
    },
  }),
  FEEDBACK_TOOL,
]

// seo_index for an account in the weekly site audit beta: it answers at once
// from the site's stored URL Inspection results, with the same input. A site
// outside the audit gets the usual bounded seo_index: adding a site starts
// paid background work, so only seo_account add does it, when the person
// asks.
function indexFromStore(shared: SharedTool): SharedTool {
  // detail and offset page through the rows only where seo_index takes them.
  const paged = 'detail' in shared.input.shape
  return {
    ...shared,
    description: `${shared.description} For a site in the weekly site audit it answers at once from the URL Inspection results this server keeps for the site, checked in the background each day, and says how many URLs are covered, how many are queued and the time left.`,
    run: async (surface, parsed: never) => {
      const input = parsed as {
        site: string
        detail?: Detail
        offset?: number
      }
      const audit = surface.deps.audit
      if (!audit) return shared.run(surface, parsed)
      const site = await surface.resolveSite(input.site)
      const detail = input.detail ?? 'summary'
      const offset = detail === 'rows' ? (input.offset ?? 0) : 0
      const limit = detail === 'rows' ? CHECKS_PAGE_SIZE : CHECKS_SUMMARY_ROWS
      const checks = await audit.checks(site, offset, limit)
      if (!checks) {
        const result = await shared.run(surface, parsed)
        return {
          text: `${result.text}\n\n${site} is not in the weekly site audit, so this checked a sample now and keeps nothing. Add it only when the person asks for the audit (a weekly crawl and daily Google checks of every known URL, on their plan): seo_account with add "${site}".`,
          data: result.data,
        }
      }
      return runAuditChecks(
        { site, detail, offset, paged },
        checks,
        surface.deps.call,
      )
    },
  }
}

// The shared tools for an account in the weekly site audit beta: seo_report
// also takes the weekly-audit section, and seo_index answers from the
// site's stored checks. Only the hosted server uses them, so every other
// account and surface sees the tools unchanged.
export const AUDIT_TOOLS: SharedTool[] = SHARED_TOOLS.map((shared) =>
  shared.name === 'seo_index'
    ? indexFromStore(shared)
    : shared.name === 'seo_report'
      ? {
          ...shared,
          description: `${shared.description}\n- ${AUDIT_SECTION}: ${AUDIT_SECTION_TEXT}`,
          input: shared.input.extend({
            section: z
              .enum([...REPORT_SECTIONS, AUDIT_SECTION])
              .optional()
              .describe(
                'Optional. Leave it out first; then ask for one section.',
              ),
          }),
        }
      : shared,
)

// Parses the input with the tool's schema, so bad input fails the same way on
// every surface.
export async function runSharedTool(
  tool: SharedTool,
  surface: ToolSurface,
  input: unknown,
  // The local MCP reads the wider local input.
  local = false,
): Promise<CommandResult> {
  const parsed = ((local && tool.localInput) || tool.input).safeParse(
    input ?? {},
  )
  if (!parsed.success) {
    throw new CommandError(
      'INVALID_INPUT',
      parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
        .join('; '),
    )
  }
  return tool.run(surface, parsed.data as never)
}

// What an MCP client shows for the server: one identity for the hosted and
// local servers. The local server changes only its title and description.
// Icons are absolute so a client can fetch them from either server; sizes
// must be a list, per the 2025-11-25 spec.
export const MCP_SERVER_INFO = {
  name: 'seo',
  title: 'SEO Skill',
  description:
    'Fix your SEO and win customers from Google, ChatGPT and Claude, with your AI agent.',
  websiteUrl: 'https://seoskill.dev',
  icons: [
    {
      src: 'https://seoskill.dev/favicon-light.png',
      mimeType: 'image/png',
      sizes: ['512x512'],
      theme: 'light' as const,
    },
    {
      src: 'https://seoskill.dev/favicon-dark.png',
      mimeType: 'image/png',
      sizes: ['512x512'],
      theme: 'dark' as const,
    },
    {
      src: 'https://seoskill.dev/favicon.svg',
      mimeType: 'image/svg+xml',
      sizes: ['any'],
    },
  ],
}

export const MCP_INSTRUCTIONS = `SEO Skill fixes the person's SEO and wins them customers from Google and AI answers. You do the work with these tools, on a schedule if the person wants it on autopilot, and they decide what goes live. Every result gives its dates and limits and ends with the call to make next.
1. seo_sites lists the properties the connected accounts can read and the usage left. Call it first when you don't know the site.
2. seo_next is where work on a site starts. It returns the one step that is due in the SEO loop, with its jobs and the calls that mark them done. Do the step, ask the person before anything goes live, then call it again. With autopilot true it returns the steps to run the loop on a schedule.
3. seo_report answers a question about search traffic. Without site it sums up last week across the sites in the weekly site audit. With site it shows the overview and each section's count and top rows; then ask for the one section you need. Section issues keeps the list of what to fix between sessions, and mark records what the person decided.
4. seo_page for one URL, seo_compare for before and after a date, seo_index for Google's indexing reasons and pages that lost their clicks, seo_research for keyword, competitor, backlink and AI answer data, and seo_data for raw rows from Search Console, Google Analytics, Bing, Clicky and Simple Analytics.
5. seo_submit asks search engines to crawl pages. IndexNow is free and does not reach Google. Google goes through Index My Site, paid from the plan's usage or the person's own credits. It never sends without confirm true, so show the person the cost first.
6. seo_lint checks the copy, titles and descriptions you write. With example "list" it shows free page examples for planning or review.
7. seo_account does what the account page does. seo_feedback sends a bug or idea about these tools to the maintainer, only after the person agrees with the text.`

// How an MCP surface writes "run this next": the tool name and its inputs.
export const mcpCall: Caller = (command, args) => {
  const name = `seo_${command.replace('-', '_')}`
  if (command === 'submit') return submitMcpCall(args ?? {})
  const shown = Object.entries(args ?? {}).filter(
    ([, value]) => value !== undefined,
  )
  return shown.length
    ? `${name} with ${shown.map(([key, value]) => `${key} ${typeof value === 'string' ? `"${value}"` : value}`).join(', ')}`
    : name
}

// The skill as an MCP resource (Skills over MCP, SEP-2640), so a client that
// loads skills from a server gets the same skills/seo/SKILL.md as
// `npx skills add`. Each server supplies the file's text.
export const SKILL_RESOURCE = {
  name: 'seo-skill',
  uri: 'skill://seo/SKILL.md',
  title: 'SEO Skill',
  description:
    'How to use these tools: what each command returns and how to reach it.',
  mimeType: 'text/markdown',
} as const

// seo_submit with its list and true/false inputs written as such.
function submitMcpCall(args: Parameters<Caller>[1] & object) {
  const parts = Object.entries(args)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) =>
      value === 'true'
        ? `${key} true`
        : key === 'urls'
          ? `urls ${JSON.stringify(String(value).split(' '))}`
          : `${key} "${value}"`,
    )
  const needsUrls =
    (args.action === 'indexnow' || args.action === 'indexmysite') &&
    args.urls === undefined
  if (needsUrls) parts.push('the URLs in urls')
  return parts.length ? `seo_submit with ${parts.join(', ')}` : 'seo_submit'
}
