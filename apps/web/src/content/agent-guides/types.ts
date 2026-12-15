// The autopilot guides: how to run SEO Skill on a schedule in each agent,
// one page per agent at /guides/<path>, plus the /guides/seo-automation
// hub. Facts here come from each vendor's own docs (linked in `docs`), and
// every step must match what `seo_next autopilot` asks the agent to do
// (packages/core/src/commands/autopilot.ts). No prices: each run uses the
// person's own agent plan or model usage.

export type GuideStep = { title: string; text: string; code?: string }
export type GuideItem = { title: string; text: string }
export type GuideFaq = { question: string; answer: string }

/**
 * The schedule the builder writes. `kind` says whether the person runs it
 * as a command or sends it to the agent. The template uses {site}, {repo},
 * {cron}, {when} (such as "every Monday at 08:00"), {tz} and {prompt}, the
 * run prompt from seo_next autopilot.
 */
export type ScheduleTemplate = {
  kind: 'command' | 'message'
  label: string
  /** What {repo} means for this agent, for the builder's field label. */
  repoLabel: string
  repoExample: string
  template: string
  /** Start a few minutes past the hour, as the vendor's docs advise. */
  minute?: number
}

export type AgentGuide = {
  id: string
  /** The setup prompt id in setup-prompts.ts. */
  prompt: string
  path: string
  name: string
  maker: string
  metaTitle: string
  description: string
  h1: string
  lead: string
  /** The page's question answered in two to four sentences, shown at the top. */
  answer: string
  /** One sentence for the hub's card and table. */
  card: string
  glance: {
    runs: string
    connects: string
    schedules: string
    changes: string
    machine: string
  }
  runText: string
  run: GuideItem[]
  connectText: string
  connect: GuideStep[]
  scheduleText: string
  schedule: GuideStep[]
  builder: ScheduleTemplate
  changesText: string
  changes: GuideItem[]
  watchText: string
  watch: GuideItem[]
  docs: { label: string; href: string }[]
  /** Existing seoskill.dev pages for the same agent. */
  related: { title: string; text: string; href: string; link: string }[]
  faq: GuideFaq[]
  /** How to run SEO in this agent beyond one schedule, such as how to
   * split the work and which jobs to schedule. Shown after the run. */
  sections?: { id: string; title: string; text: string; items: GuideItem[] }[]
}

export const heredoc = (command: string, rest: string, lead = '') =>
  `${command} "$(cat <<'EOF'\n${lead ? `${lead}\n\n` : ''}{prompt}\nEOF\n)" ${rest}`
