import { type AgentGuide, heredoc } from './types'

export const openclaw: AgentGuide = {
  id: 'openclaw',
  prompt: 'openclaw',
  path: '/guides/openclaw-seo',
  name: 'OpenClaw',
  maker: 'an independent open source non-profit',
  metaTitle: 'OpenClaw SEO: run SEO Skill on a cron schedule',
  description:
    'Connect OpenClaw to the SEO Skill MCP server and run your site’s SEO as a cron job: it finds the work, opens a pull request for each fix and reports in chat.',
  h1: 'OpenClaw SEO on a schedule',
  lead: 'Connect OpenClaw to SEO Skill, copy the setup prompt and see what each cron run does on your machine.',
  answer:
    'OpenClaw can run your site’s SEO as a cron job on your own machine once SEO Skill is connected. SEO Skill reads your Search Console and Google Analytics data and picks the due jobs, and OpenClaw opens a pull request for each change. New pages, redirects, deletions and template changes always wait for you. The Gateway must be running, so a VPS suits a weekly job better than a laptop.',
  card: 'Self-hosted, runs on your machine or a server, and talks to you on WhatsApp, Telegram or Slack.',
  glance: {
    runs: 'The OpenClaw Gateway on your machine or server',
    connects: 'openclaw mcp add, with OAuth sign-in',
    schedules: 'openclaw cron create, in an isolated session',
    changes: 'git and gh on the Gateway host',
    machine: 'Yes, the Gateway must be running',
  },
  runText:
    'OpenClaw’s scheduler starts the run on your machine, SEO Skill picks the work from your Search Console data, and each change waits in a pull request.',
  run: [
    {
      title: 'The Gateway wakes the agent',
      text: 'OpenClaw’s scheduler runs inside the Gateway process, so the job fires at the time you set and starts a fresh agent turn in its own session.',
    },
    {
      title: 'SEO Skill picks the work',
      text: 'The run calls seo_next for your site. It returns the one step that is due, such as pages Google dropped or titles that lose clicks, with up to five jobs.',
    },
    {
      title: 'OpenClaw makes each change',
      text: 'It edits your site’s repository on the Gateway host and opens one pull request per change, with the job ids in the description.',
    },
    {
      title: 'You get the summary in chat',
      text: 'With --announce the run posts what it opened and what waits for you to the chat app you use with OpenClaw. SEO Skill measures each merged fix 28 and 56 days later.',
    },
  ],
  connectText:
    'Add the hosted MCP server with one command, sign in with Google, and check that it answers. The setup prompt does all three and asks you only for the sign-in.',
  connect: [
    {
      title: 'Add the server',
      text: 'OpenClaw speaks Streamable HTTP to remote servers.',
      code: 'openclaw mcp add seoskill --url https://seoskill.dev/mcp --transport streamable-http',
    },
    {
      title: 'Sign in with Google',
      text: 'Run the login while the Gateway is up. You can also ask OpenClaw to connect in a direct chat, and it sends the sign-in link back.',
      code: 'openclaw mcp login seoskill',
    },
    {
      title: 'Check that it answers',
      text: 'Saving a server proves nothing about reachability. The probe lists the tools SEO Skill returns.',
      code: 'openclaw mcp doctor seoskill --probe',
    },
    {
      title: 'Add the CLI for crawls and Bing',
      text: 'Install seo on the Gateway host and run seo login to link it to the same account. Site crawls and Bing data run there.',
      code: 'npm i -g seo\nseo login',
    },
  ],
  scheduleText:
    'An OpenClaw automation holds the schedule, the run prompt and where the result goes. Use an isolated session, so each run starts clean and does not fill your main chat.',
  schedule: [
    {
      title: 'Pick the cadence',
      text: 'Weekly runs the whole loop and suits most sites. Daily also catches pages that drop out of Google within a day.',
    },
    {
      title: 'Create the job',
      text: 'Use the builder below. Without a time zone, a cron expression uses the Gateway host’s own.',
    },
    {
      title: 'Check it ran',
      text: 'openclaw cron list shows the next run, and openclaw cron runs shows each run’s history. Failed runs retry with backoff before OpenClaw alerts you.',
    },
  ],
  builder: {
    kind: 'command',
    label: 'Run this on the Gateway host',
    repoLabel: 'Repository folder on the Gateway host',
    repoExample: '/srv/sites/example',
    template: heredoc(
      'openclaw cron create "{cron}"',
      '\\\n  --name "SEO autopilot for {site}" --tz {tz} --session isolated --announce',
      'Work in the repository at {repo}.',
    ),
  },
  changesText:
    'OpenClaw changes your site the way you would: in the repository on the machine it runs on, with the git and GitHub access you give it.',
  changes: [
    {
      title: 'Give it the repository',
      text: 'Clone the site on the Gateway host and sign in with gh, so a run can push a branch and open a pull request.',
    },
    {
      title: 'One pull request per change',
      text: 'The run prompt asks for one pull request per change, so you can merge a title fix without waiting on a new page.',
    },
    {
      title: 'Questions go where you review',
      text: 'Before a new page, a redirect or a deletion, the run leaves an issue with the evidence instead of making the change.',
    },
  ],
  watchText:
    'OpenClaw is as reliable as the machine it runs on, and as careful as the model and tools you give it.',
  watch: [
    {
      title: 'A sleeping laptop misses runs',
      text: 'Cron runs inside the Gateway, so the job only fires while it is running. A small server that stays on is the safer home for a weekly job.',
    },
    {
      title: 'Runs use your own model provider',
      text: 'Each run uses the model provider you set up in OpenClaw. SEO Skill caps a run at five jobs to keep that bounded.',
    },
    {
      title: 'Give it only the tools it needs',
      text: 'openclaw mcp add takes --include to expose some tools only, and the composer’s Tool access view can deny a tool per session.',
    },
  ],
  docs: [
    {
      label: 'Connect MCP servers',
      href: 'https://docs.openclaw.ai/tools/mcp',
    },
    {
      label: 'Scheduled tasks',
      href: 'https://docs.openclaw.ai/automation/cron-jobs',
    },
  ],
  related: [
    {
      title: 'Hermes Agent SEO',
      text: 'Another self-hosted agent, on a laptop, a VPS or a sandbox, with cron built in.',
      href: '/guides/hermes-agent-seo',
      link: 'Hermes Agent guide',
    },
  ],
  faq: [
    {
      question: 'Can OpenClaw do SEO on its own?',
      answer:
        'It can run the work on a schedule once SEO Skill is connected. SEO Skill reads your Search Console and Google Analytics data and picks the due jobs, and OpenClaw opens a pull request for each change. New pages, redirects, deletions and template changes always wait for you.',
    },
    {
      question: 'Does OpenClaw support remote MCP servers?',
      answer:
        'Yes. openclaw mcp add takes a URL with the streamable-http or SSE transport, and openclaw mcp login handles OAuth sign-in while the Gateway runs.',
    },
    {
      question: 'Which model should OpenClaw use for SEO runs?',
      answer:
        'OpenClaw’s own docs advise the strongest current model you can use, for quality and for safety. A run reads data, edits files and opens pull requests, so a weak model makes more work for the person reviewing.',
    },
    {
      question: 'Can I run OpenClaw SEO jobs on a VPS?',
      answer:
        'Yes, and it suits a weekly job better than a laptop. Install the CLI there with an account token, as the cloud agents guide explains, so nothing needs a browser after the first sign-in.',
    },
  ],
}
