import type { AgentGuide } from './types'

export const amp: AgentGuide = {
  id: 'amp',
  prompt: 'amp',
  path: '/guides/ampcode-seo',
  name: 'Amp',
  maker: 'Amp',
  metaTitle: 'Amp SEO: scheduled SEO runs with SEO Skill',
  description:
    'Connect Amp to the SEO Skill MCP server and put your site’s SEO on a thread schedule: each run works in an orb and opens a pull request per change.',
  h1: 'Amp SEO on a schedule',
  lead: 'Amp threads can set their own schedules and wake themselves up. Connect SEO Skill as a remote MCP server, and a thread in your site’s project runs the SEO work every week in an orb, with a pull request per change.',
  answer:
    'Connect SEO Skill to Amp as a remote MCP server, then give a thread in your site’s project the setup prompt and it sets its own schedule. Each run wakes in an orb, SEO Skill picks the due jobs from your Search Console data, and the thread opens a pull request per change. Puck can start that thread for you.',
  card: 'Agent threads that schedule themselves and run in orbs, with remote MCP servers saved on your account.',
  glance: {
    runs: 'An orb for the thread, resumed when it is due',
    connects: 'amp mcp remote, or MCP server settings',
    schedules: 'A schedule on the thread, in plain words',
    changes: 'The orb’s checkout of your repository',
    machine: 'No, orbs run in Amp’s cloud',
  },
  runText:
    'The thread’s schedule wakes the agent in an orb, SEO Skill picks the work, and the run opens a pull request per change.',
  run: [
    {
      title: 'The schedule wakes the thread',
      text: 'Amp wakes the agent with its saved prompt and resumes the orb when the run needs the repository.',
    },
    {
      title: 'It keeps the thread’s history',
      text: 'Each run continues the same thread, so it remembers last week’s pull requests and what you said about them.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'The run calls seo_next and works through at most five jobs in the orb.',
    },
    {
      title: 'It stays quiet until it needs you',
      text: 'Snooze the thread and runs keep going without notifications. Tell the prompt to unsnooze when a run needs a decision.',
    },
  ],
  connectText:
    'Remote MCP servers saved on ampcode.com reach orbs, the TUI and Puck without a local settings file.',
  connect: [
    {
      title: 'Add the server to your account',
      text: 'Or open ampcode.com/settings/mcp-servers and choose Add MCP Server.',
      code: 'amp mcp remote --personal add seoskill https://seoskill.dev/mcp --auth oauth',
    },
    {
      title: 'Sign in with Google',
      text: 'Amp starts the OAuth flow for the server. Sign in with the account that reads your Search Console.',
    },
    {
      title: 'Start a thread in the site’s project',
      text: 'The orb gets your repository, so the run can open pull requests.',
    },
  ],
  scheduleText:
    'Tell the thread what to do and when, in the same words you use for any task. Each thread has one schedule.',
  schedule: [
    {
      title: 'Say the time and the stop rule',
      text: 'A repeating schedule runs until you pause or delete it, or it reaches an end you gave it.',
    },
    {
      title: 'Snooze until it needs you',
      text: 'Choose Snooze Until I’m Needed, and runs stay out of your sidebar until one asks you something.',
    },
    {
      title: 'Read the saved prompt',
      text: 'Expand the get_schedule tool call in the thread to see exactly what each run starts with.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Send this in an orb thread',
    repoLabel: 'Amp project',
    repoExample: 'example/website',
    template:
      'Set a schedule on this thread: {when} {tz}, in the {repo} project. Each run, do the steps below. Snooze this thread, and unsnooze it only when a run needs my decision.\n\n{prompt}',
  },
  changesText:
    'The orb has a full checkout of your repository, so the run works on a branch and opens the pull request itself.',
  changes: [
    {
      title: 'Pull requests from the orb',
      text: 'With GitHub connected to the project, the run pushes a branch and opens one pull request per change.',
    },
    {
      title: 'CI results wake the thread',
      text: 'Subscribe the thread to GitHub CI for its pull requests, and it comes back to fix a failing check.',
    },
    {
      title: 'Hand work to other threads',
      text: 'A run can start another thread for a bigger job, such as a page you approved, and report back when it is done.',
    },
  ],
  watchText:
    'Amp bills orbs by the minute while they run, and the agent by its model usage.',
  watch: [
    {
      title: 'One schedule per thread',
      text: 'Use one thread per site, so each site keeps its own history and schedule.',
    },
    {
      title: 'Orbs do not read local settings',
      text: 'A server in ~/.config/amp/settings.json does not reach an orb. Use a remote MCP definition on your account.',
    },
    {
      title: 'Remote servers connect from Amp',
      text: 'Amp’s servers call SEO Skill, so the connection works without anything on your machine.',
    },
  ],
  docs: [
    {
      label: 'Automations',
      href: 'https://ampcode.com/docs/orbs/automations',
    },
    { label: 'MCP', href: 'https://ampcode.com/docs/customize/mcp' },
  ],
  related: [
    {
      title: 'Cloud agents',
      text: 'The CLI with an account token on machines that are rebuilt each time, such as orbs.',
      href: '/docs/cloud-agents',
      link: 'Cloud agents docs',
    },
  ],
  faq: [
    {
      question: 'Can Amp run SEO on its own?',
      answer:
        'Yes, on a thread schedule once SEO Skill is connected. SEO Skill picks the due jobs from your Search Console data, and the thread opens a pull request per change in an orb.',
    },
    {
      question: 'Does Amp support remote MCP servers with OAuth?',
      answer:
        'Yes. amp mcp remote add takes --auth oauth, and a server saved on your account works in orbs, the TUI and Puck.',
    },
    {
      question: 'Can Puck set this up for me?',
      answer:
        'Yes. Ask Puck to start a thread in your site’s project with the setup prompt, and that thread sets its own schedule.',
    },
  ],
}
