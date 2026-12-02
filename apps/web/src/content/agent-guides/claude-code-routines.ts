import type { AgentGuide } from './types'

export const claudeCodeRoutines: AgentGuide = {
  id: 'claude-code-routines',
  prompt: 'claude-code-routines',
  path: '/guides/claude-code-routines',
  name: 'Claude Code',
  maker: 'Anthropic',
  metaTitle: 'Claude Code routines for SEO with SEO Skill',
  description:
    'Run your site’s SEO as a Claude Code routine (now scheduled tasks): a weekly cloud run with the SEO Skill connector that opens a pull request per fix.',
  h1: 'Claude Code routines for SEO',
  lead: 'A Claude Code routine, now called a cloud scheduled task, runs in Anthropic’s cloud on your site’s repository. With SEO Skill as a connector, each run picks the due SEO work and opens a pull request per change.',
  answer:
    'A Claude Code routine, now called a cloud scheduled task, can run your site’s SEO in Anthropic’s cloud on your repository. Add SEO Skill as a custom connector on claude.ai, because cloud tasks use your claude.ai connectors. Each run picks the due SEO work and opens a pull request per change. Weekly suits most sites, and it runs with your laptop closed.',
  card: 'Cloud scheduled tasks, formerly routines: Claude Code on a cron in Anthropic’s cloud, with your connectors.',
  glance: {
    runs: 'Anthropic’s cloud, on a fresh clone',
    connects: 'The seoskill connector on claude.ai',
    schedules: '/schedule or claude.ai/code/routines',
    changes: 'Pushes claude/ branches and opens pull requests',
    machine: 'No, it runs with your laptop closed',
  },
  runText:
    'The scheduled task starts a cloud session on a fresh clone, SEO Skill picks the work, and Claude opens a pull request per change.',
  run: [
    {
      title: 'The schedule starts a cloud session',
      text: 'Each run is a full Claude Code session on a fresh clone of your repository, in auto mode.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'It calls seo_next through the connector and works through at most five jobs.',
    },
    {
      title: 'Claude pushes a claude/ branch',
      text: 'Changes go to a branch prefixed claude/, and the run opens a pull request for each one as your GitHub user.',
    },
    {
      title: 'You review the run',
      text: 'Every run is a session you can open on the web, with its log, and SEO Skill checks each merged fix 28 and 56 days later.',
    },
  ],
  connectText:
    'Cloud scheduled tasks use the connectors on your claude.ai account. A server you added locally with claude mcp add is not one of them.',
  connect: [
    {
      title: 'Add SEO Skill as a claude.ai connector',
      text: 'Open claude.ai/customize/connectors, choose Add custom connector, name it seoskill and enter the URL.',
      code: 'https://seoskill.dev/mcp',
    },
    {
      title: 'Sign in with Google',
      text: 'Sign in with the Google account that reads your Search Console. The connector is now on your account everywhere.',
    },
    {
      title: 'Or commit it to the repository',
      text: 'A task with one repository can read servers from a committed .mcp.json instead, unless it runs as threads in a project.',
    },
  ],
  scheduleText:
    'Create the task from the CLI with /schedule, from the Desktop app, or at claude.ai/code/routines. All three save to the same account.',
  schedule: [
    {
      title: 'Start a few minutes past the hour',
      text: 'A run set exactly on the hour can start several minutes late, so Anthropic suggests a time like 8:07.',
    },
    {
      title: 'Keep only the connectors it needs',
      text: 'Every connector you have is included by default. Remove all but seoskill and GitHub.',
    },
    {
      title: 'Custom cron runs in UTC',
      text: 'Preset times use your local time zone. A five-field cron expression is read as UTC, and nothing runs more often than hourly.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Type this in Claude Code',
    repoLabel: 'GitHub repository',
    repoExample: 'example/website',
    template:
      '/schedule {when} {tz} on {repo}, with the seoskill and GitHub connectors only: {prompt}',
    minute: 7,
  },
  changesText:
    'A scheduled task works as you on GitHub. Its pushes and pull requests carry your GitHub user, so use branch protection to decide where it can push.',
  changes: [
    {
      title: 'claude/ branches by default',
      text: 'Claude pushes to claude/ branches unless the prompt says otherwise. Protect main with a ruleset.',
    },
    {
      title: 'One pull request per change',
      text: 'The run prompt asks for one pull request per change, with the job ids in each description.',
    },
    {
      title: 'Questions become issues',
      text: 'Before a new page, a redirect or a deletion, the run opens an issue with the evidence and waits for you.',
    },
  ],
  watchText:
    'Scheduled tasks are a research preview, and their runs draw on your subscription usage like any session.',
  watch: [
    {
      title: 'Plans that have them',
      text: 'Pro, Max, Ultra, Team and Enterprise. On Team and Enterprise an admin turns them on first.',
    },
    {
      title: 'The run cannot reach your machine',
      text: 'A cloud task works on a fresh clone. Local scheduled tasks in the Desktop app can, but only fire while your computer is awake.',
    },
    {
      title: 'Network allowlist',
      text: 'Connectors reach their services through Anthropic, so seoskill needs no allowlist change. Other APIs the run calls might.',
    },
  ],
  docs: [
    {
      label: 'Automate work with scheduled tasks',
      href: 'https://code.claude.com/docs/en/routines',
    },
    {
      label: 'Compare scheduling options',
      href: 'https://code.claude.com/docs/en/scheduled-tasks',
    },
  ],
  related: [
    {
      title: 'Claude SEO skill',
      text: 'SEO Skill in Claude Code, claude.ai and Claude Desktop, and which parts each one uses.',
      href: '/features/claude-seo',
      link: 'Claude SEO skill',
    },
    {
      title: 'Claude Code setup',
      text: 'The hosted MCP server and the skill for interactive Claude Code sessions.',
      href: '/integrations/claude-code',
      link: 'Claude Code setup',
    },
  ],
  faq: [
    {
      question: 'Are Claude Code routines the same as scheduled tasks?',
      answer:
        'Yes. Anthropic renamed cloud routines to scheduled tasks. The name routines still appears in the web address, the /routines alias and the API.',
    },
    {
      question:
        'Can a Claude Code routine use an MCP server I added with claude mcp add?',
      answer:
        'No. Cloud tasks use your claude.ai connectors. Add SEO Skill as a custom connector on claude.ai, or declare it in a committed .mcp.json for a task with one repository.',
    },
    {
      question: 'How often can a Claude Code scheduled task run?',
      answer:
        'At most hourly. Weekly runs the whole SEO loop and suits most sites; daily also catches pages that drop out of Google.',
    },
    {
      question: 'Can SEO Skill alerts start a routine?',
      answer:
        'Not directly. A routine’s API trigger needs its own bearer token and headers, which SEO Skill’s signed alert calls do not send. Use the schedule.',
    },
  ],
}
