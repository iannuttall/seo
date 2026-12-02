import type { AgentGuide } from './types'

export const chatgptDots: AgentGuide = {
  id: 'chatgpt-dots',
  prompt: 'chatgpt-dots',
  path: '/guides/chatgpt-dots-seo',
  name: 'ChatGPT dots',
  maker: 'OpenAI',
  metaTitle: 'ChatGPT dots SEO: a scheduled task with SEO Skill',
  description:
    'Set up your ChatGPT dot to run your site’s SEO with SEO Skill: a scheduled task that finds the work and opens pull requests through Codex cloud.',
  h1: 'ChatGPT dots SEO on a schedule',
  lead: 'Give your dot the setup prompt and it connects SEO Skill, writes your site’s business context with you, then saves the SEO work as a scheduled task. Code changes run as Codex cloud tasks that open pull requests.',
  answer:
    'A ChatGPT dot can run your site’s SEO as a scheduled task once SEO Skill is connected. Give it the setup prompt and it connects SEO Skill, writes your business context with you and saves the task. SEO Skill picks the due jobs from your Search Console data, and Codex cloud opens a pull request per code change for you to review. Your computer does not need to be on.',
  card: 'OpenAI’s always-on agents in ChatGPT, with their own cloud computer, scheduled tasks and Codex.',
  glance: {
    runs: 'The dot’s cloud computer and Codex cloud',
    connects: 'A custom MCP plugin, or the CLI in Codex cloud',
    schedules: 'A scheduled task the dot saves',
    changes: 'Codex cloud tasks in your environment',
    machine: 'No, it works while your computer is off',
  },
  runText:
    'Your dot’s scheduled task starts the run, SEO Skill picks the work, and Codex cloud opens the pull requests.',
  run: [
    {
      title: 'The scheduled task wakes the dot',
      text: 'Your dot keeps a saved schedule for work that repeats, and runs it while your computer is off.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'The dot calls seo_next for the site, or runs seo next in Codex, and gets the due step with up to five jobs.',
    },
    {
      title: 'Codex cloud makes each change',
      text: 'For code, the dot creates a cloud coding task in the Codex environment for your repository, which opens the pull request.',
    },
    {
      title: 'It messages you when it needs you',
      text: 'Tell it which results deserve a message. It reports in ChatGPT or Slack, and asks before anything goes out.',
    },
  ],
  connectText:
    'A custom MCP plugin gives the dot the seoskill tools in chat, and the CLI in a Codex cloud environment works for every change in the repository.',
  connect: [
    {
      title: 'Add the plugin',
      text: 'In ChatGPT, open Plugins, choose +, then Add custom MCP server. Name it seoskill, enter the URL, choose OAuth, and Create as a plugin.',
      code: 'https://seoskill.dev/mcp',
    },
    {
      title: 'Check your plan allows it',
      text: 'OpenAI lists custom MCP servers for Business, Enterprise and Edu, where an admin may create the plugin, and read-only servers on Pro.',
    },
    {
      title: 'Set up the Codex environment',
      text: 'Create a Codex cloud environment for the site’s repository with the CLI in its setup script and SEO_TOKEN from your account page as an environment variable.',
      code: 'npm i -g seo',
    },
    {
      title: 'Turn on internet access',
      text: 'Codex cloud agents have no internet by default. Allow seoskill.dev and googleapis.com, plus the API you use for research.',
    },
  ],
  scheduleText:
    'Work that repeats at fixed times needs a saved schedule. Tell the dot what to check, when, which results deserve a message and where to send them, then ask it to confirm.',
  schedule: [
    {
      title: 'Say the time and time zone',
      text: 'Give the day, time and time zone, and an end date if the job should stop.',
    },
    {
      title: 'Say when to message you',
      text: 'Only when a pull request is ready, a job needs your decision or a source is missing.',
    },
    {
      title: 'Review it in Scheduled',
      text: 'Open Scheduled to see active and paused tasks. Pausing the dot does not cancel a schedule, so cancel it there.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Send this to your dot',
    repoLabel: 'Codex cloud environment or repository',
    repoExample: 'example/website',
    template:
      'Save a scheduled task for {when} {tz}. Each run, do the steps below. For every code change, create a cloud coding task in my Codex environment for {repo}, and message me in ChatGPT when its pull request is ready. If the seoskill tools are missing, run the same steps with seo next --site {site} in that environment. Confirm the schedule.\n\n{prompt}',
  },
  changesText:
    'Your dot plans the run and checks the result. Codex does the code work in the environment you set up, so your laptop can stay closed.',
  changes: [
    {
      title: 'Codex cloud opens the pull request',
      text: 'Each change runs as a cloud coding task in your environment, and appears as its own thread you can open and steer.',
    },
    {
      title: 'Custom rules for what it may do',
      text: 'Add instructions such as “show me drafts before sending”, or custom rules in the dot’s controls for lasting limits.',
    },
    {
      title: 'Proactive research stays read only',
      text: 'Between tasks, a dot can look for ways to help with read-only tools. Changes come only from the scheduled task you saved.',
    },
  ],
  watchText:
    'Dots are new, and some of how they use your plugins is not documented yet.',
  watch: [
    {
      title: 'Custom plugins in a dot',
      text: 'OpenAI says a dot uses supported plugins installed for your account, but not whether a custom MCP plugin counts. The Codex route works either way.',
    },
    {
      title: 'Who can get a dot',
      text: 'OpenAI rolled dots out on Pro, Business Premium and Enterprise in eligible markets. Workspace admins can switch them off.',
    },
    {
      title: 'Codex tasks have their own limits',
      text: 'Work your dot hands to Codex or Work counts against those products’ limits.',
    },
  ],
  docs: [
    { label: 'Meet dots', href: 'https://learn.chatgpt.com/docs/dots' },
    {
      label: 'Tasks and memory',
      href: 'https://learn.chatgpt.com/codex/dots/tasks-and-memory',
    },
    {
      label: 'Custom MCP servers in ChatGPT',
      href: 'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt',
    },
  ],
  related: [
    {
      title: 'ChatGPT setup',
      text: 'Add SEO Skill to ChatGPT as a custom MCP plugin, step by step.',
      href: '/integrations/chatgpt',
      link: 'ChatGPT setup',
    },
    {
      title: 'Codex cloud',
      text: 'Secrets, environment variables and internet access for the CLI in Codex cloud.',
      href: '/docs/cloud-agents#codex-cloud',
      link: 'Cloud agents docs',
    },
  ],
  faq: [
    {
      question: 'Can a ChatGPT dot do SEO for me?',
      answer:
        'It can run the work on a schedule with SEO Skill connected. SEO Skill picks the due jobs from your Search Console data, the dot runs them, and Codex cloud opens a pull request per code change for you to review.',
    },
    {
      question: 'Can a dot use a custom MCP server?',
      answer:
        'OpenAI’s docs say a dot uses supported plugins installed and enabled for your account, and a custom MCP server is added in ChatGPT as a plugin. They do not say whether custom plugins count as supported, so this guide also gives the Codex cloud route, which runs the seo CLI instead.',
    },
    {
      question: 'Does my computer need to be on?',
      answer:
        'No. The dot and Codex cloud tasks run in the cloud. Only work on a connected computer of yours needs it online with the ChatGPT app open.',
    },
    {
      question: 'How is a dot different from a ChatGPT scheduled task?',
      answer:
        'A scheduled task runs one request at set times. A dot keeps an ongoing job, decides its own follow-ups between runs, and can create Codex tasks. Both can run the SEO Skill prompt; the dot can also chase what the last run left open.',
    },
  ],
}
