import { type AgentGuide, heredoc } from './types'

export const hermes: AgentGuide = {
  id: 'hermes',
  prompt: 'hermes',
  path: '/guides/hermes-agent-seo',
  name: 'Hermes Agent',
  maker: 'Nous Research',
  metaTitle: 'Hermes Agent SEO: scheduled runs with SEO Skill',
  description:
    'Connect Hermes Agent to the SEO Skill MCP server, then run your site’s SEO as a Hermes cron job in your repository, with a pull request for each change.',
  h1: 'Hermes Agent SEO on a schedule',
  lead: 'Set up Hermes with the prompt to copy, and get each run’s results in the chat you already use.',
  answer:
    'Hermes Agent can run your site’s SEO as a cron job once SEO Skill is in its config. Give it the setup prompt and it connects SEO Skill, writes your business context with you, then runs the work inside your site’s repository and opens a pull request per change. New pages, redirects, deletions and template changes wait for you. The Hermes gateway must be running, on a laptop, a VPS or a sandbox.',
  card: 'Nous Research’s open source agent, on a laptop, a small server or serverless sandboxes, with built-in cron.',
  glance: {
    runs: 'Your laptop, a VPS, Docker, Modal or Daytona',
    connects: 'mcp_servers in config.yaml, auth: oauth',
    schedules: 'hermes cron create, with --workdir',
    changes: 'Its terminal tools in your repository',
    machine: 'Yes, the Hermes gateway must be running',
  },
  runText:
    'A Hermes cron job starts a fresh session in your repository, SEO Skill picks the work, and each change waits in a pull request.',
  run: [
    {
      title: 'The gateway starts a fresh session',
      text: 'Hermes checks its jobs file, starts a new agent session for each job that is due, and runs the prompt to the end.',
    },
    {
      title: 'It works inside your repository',
      text: 'With --workdir, the session reads your AGENTS.md and runs its terminal and file tools in the site’s folder.',
    },
    {
      title: 'SEO Skill gives it the jobs',
      text: 'The run calls seo_next for the site and works through at most five jobs, one pull request each.',
    },
    {
      title: 'The summary goes to your chat',
      text: 'Hermes delivers the run’s final answer to Telegram, Slack, Discord or wherever you set, and SEO Skill measures each merged fix later.',
    },
  ],
  connectText:
    'Hermes reads MCP servers from ~/.hermes/config.yaml and handles OAuth itself for servers with auth set to oauth.',
  connect: [
    {
      title: 'Add the server to config.yaml',
      text: 'Keep the servers you already have. This block goes under mcp_servers.',
      code: 'mcp_servers:\n  seoskill:\n    url: "https://seoskill.dev/mcp"\n    auth: oauth',
    },
    {
      title: 'Reload and sign in',
      text: 'Run /reload-mcp in a chat, or restart Hermes, and sign in with Google when it asks.',
    },
    {
      title: 'Test the connection',
      text: 'The test connects, lists the tools and exits 0 on success, so a health check can rely on it too.',
      code: 'hermes mcp test seoskill',
    },
    {
      title: 'Let cron jobs use the tools',
      text: 'Cron jobs get the toolset set for the cron platform in hermes tools, not your chat’s. Give it terminal, file and MCP tools.',
      code: 'hermes tools',
    },
  ],
  scheduleText:
    'A Hermes cron job pins the schedule, the prompt, the folder it works in and where the answer goes. You can also ask for it in plain words and Hermes creates the job.',
  schedule: [
    {
      title: 'Point it at the repository',
      text: '--workdir must be an absolute folder that exists. Hermes rejects relative paths when the job is created.',
    },
    {
      title: 'Pin the time zone',
      text: 'Pass --timezone, so the run fires at the same wall-clock time when the server’s zone differs from yours.',
    },
    {
      title: 'Try it once',
      text: 'hermes cron list shows the job id. Trigger it from the dashboard’s Cron page to test it before the first scheduled run.',
    },
  ],
  builder: {
    kind: 'command',
    label: 'Run this where Hermes runs',
    repoLabel: 'Absolute path to the repository',
    repoExample: '/home/me/sites/example',
    template: heredoc(
      'hermes cron create "{cron}"',
      '\\\n  --timezone {tz} --workdir {repo} --name "SEO autopilot for {site}" --deliver telegram',
    ),
  },
  changesText:
    'Hermes changes the site with its own terminal and file tools, in the folder the job points at, and checkpoints the folder before it edits.',
  changes: [
    {
      title: 'Pull requests through gh',
      text: 'Sign in with gh on the same machine, so a run can push a branch and open the pull request.',
    },
    {
      title: 'Rollback if a run goes wrong',
      text: 'Hermes snapshots the working folder before it changes files, and /rollback restores it.',
    },
    {
      title: 'It learns your site',
      text: 'Hermes writes skills and memory from what it does. Keep the approval rules in SEO Skill’s business context too, so every run reads the same ones.',
    },
  ],
  watchText:
    'When a Hermes cron run fails, check the setup first, such as a missing tool, a missing key or a folder that moved.',
  watch: [
    {
      title: 'The cron toolset is separate',
      text: 'If a scheduled run cannot see the seoskill tools but your chat can, the cron platform’s toolset in hermes tools is missing MCP.',
    },
    {
      title: 'Hermes checks before it runs',
      text: 'Before a job starts, Hermes checks the provider key, attached skills and delivery target, and records a failed run instead of a silent one.',
    },
    {
      title: 'Runs use your own model provider',
      text: 'Runs use the provider you set in hermes model. SEO Skill caps each run at five jobs.',
    },
  ],
  docs: [
    {
      label: 'MCP in Hermes',
      href: 'https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp',
    },
    {
      label: 'Scheduled tasks (cron)',
      href: 'https://hermes-agent.nousresearch.com/docs/user-guide/features/cron',
    },
  ],
  related: [
    {
      title: 'OpenClaw SEO',
      text: 'Another self-hosted agent, on your machine or a server, that reports back on WhatsApp, Telegram or Slack.',
      href: '/guides/openclaw-seo',
      link: 'OpenClaw guide',
    },
  ],
  faq: [
    {
      question: 'Can Hermes Agent run SEO on its own?',
      answer:
        'Yes, on a cron job, once SEO Skill is connected. SEO Skill picks the due work from your Search Console data and Hermes opens a pull request per change. New pages, redirects, deletions and template changes wait for you.',
    },
    {
      question: 'Does Hermes Agent support remote MCP servers with OAuth?',
      answer:
        'Yes. A server in mcp_servers with a url and auth set to oauth gets discovery, PKCE, token exchange and refresh handled by Hermes through the MCP Python SDK.',
    },
    {
      question: 'Can Hermes run the SEO job on a VPS or Modal?',
      answer:
        'Yes. Hermes runs on a small VPS, in Docker, or on Modal and Daytona, which hibernate when idle. On a machine with no browser, link the seo CLI with an account token, as the cloud agents guide explains.',
    },
    {
      question: 'Should I use OpenClaw or Hermes Agent for SEO?',
      answer:
        'Both can run SEO Skill on a schedule. Pick the one you already talk to every day. Hermes has a folder-aware cron job and rollback built in; OpenClaw has more chat apps and a web Control UI.',
    },
  ],
}
