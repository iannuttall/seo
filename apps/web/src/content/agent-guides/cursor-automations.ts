import type { AgentGuide } from './types'

export const cursorAutomations: AgentGuide = {
  id: 'cursor-automations',
  prompt: 'cursor-automations',
  path: '/guides/cursor-automations-seo',
  name: 'Cursor Automations',
  maker: 'Cursor',
  metaTitle: 'Cursor Automations for SEO with SEO Skill',
  description:
    'Run your site’s SEO as a Cursor Automation: a scheduled cloud agent with the SEO Skill MCP server that opens a pull request for each change.',
  h1: 'Cursor Automations for SEO',
  lead: 'A Cursor Automation runs a cloud agent on a schedule. Give it your site’s repository and the SEO Skill MCP server, and each run picks the due SEO work and opens a pull request per change.',
  answer:
    'A Cursor Automation can run your site’s SEO as a cloud agent on a schedule. Give it your site’s repository and the SEO Skill MCP server as a tool, and each run picks the due SEO work from your Search Console data and opens a pull request per change. Pick the repository in its settings, because a scheduled trigger has none by default and cannot open pull requests without one.',
  card: 'Cloud agents on a schedule or an event, with an MCP server tool and pull requests on by default.',
  glance: {
    runs: 'Cursor’s cloud agents',
    connects: 'The MCP server tool in the automation',
    schedules: 'A scheduled trigger, preset or cron',
    changes: 'Pull request creation, on by default',
    machine: 'No, it runs in the cloud',
  },
  runText:
    'The scheduled trigger starts a cloud agent on your repository, SEO Skill picks the work, and the agent opens the pull requests.',
  run: [
    {
      title: 'The trigger starts a cloud agent',
      text: 'A scheduled trigger never starts early, though it can start a little late.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'The agent calls seo_next through the MCP server tool and works through at most five jobs.',
    },
    {
      title: 'The agent opens pull requests',
      text: 'Run as you, the pull requests come from your GitHub account. Run as a service account, they come from cursor.',
    },
    {
      title: 'Memories carry notes between runs',
      text: 'The Memories tool keeps notes across runs. SEO Skill already records which job went into which pull request, so a run never redoes one.',
    },
  ],
  connectText:
    'Connect SEO Skill in Cursor first, then add it to the automation as an MCP server tool.',
  connect: [
    {
      title: 'Add the server in Cursor',
      text: 'Add it to ~/.cursor/mcp.json and sign in from the MCP section of Cursor’s settings.',
      code: '{\n  "mcpServers": {\n    "seoskill": { "url": "https://seoskill.dev/mcp" }\n  }\n}',
    },
    {
      title: 'Add it to the automation',
      text: 'Under tools, add MCP server and pick seoskill. The automation gets every tool the server exposes.',
    },
    {
      title: 'Pick the repository',
      text: 'Scheduled triggers default to no repository, which cannot open pull requests. Choose the site’s repository and branch.',
    },
  ],
  scheduleText:
    'Create the automation at cursor.com/automations, in the Agents Window, or with the /automate skill from a local agent session, which fills in the trigger, prompt and tools for you.',
  schedule: [
    {
      title: 'Scheduled trigger',
      text: 'Pick a preset or enter a cron expression.',
    },
    {
      title: 'Run as me',
      text: 'The MCP sign-in is yours, so run the automation as you. A service account needs its own seoskill sign-in.',
    },
    {
      title: 'Watch for MCP authentication failed',
      text: 'If SEO Skill rejects the automation’s credentials, the run carries on without its tools and its page shows that event.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Send this to a Cursor agent',
    repoLabel: 'GitHub repository',
    repoExample: 'example/website',
    template:
      '/automate A scheduled automation on {repo} (default branch), cron {cron} in {tz}, run as me, with the seoskill MCP server as a tool and pull request creation on. Prompt:\n\n{prompt}',
  },
  changesText:
    'An automation with a repository opens pull requests by itself. You decide what merges.',
  changes: [
    {
      title: 'Pull request creation is on',
      text: 'Every repository automation can open pull requests. Keep it on; the run prompt asks for one per change.',
    },
    {
      title: 'Approvals are a separate switch',
      text: 'Comment on pull request can also approve if you turn approvals on. Leave them off for SEO runs.',
    },
    {
      title: 'Bugbot can review them',
      text: 'If your team uses Bugbot, it reviews the SEO pull requests like any other.',
    },
  ],
  watchText:
    'Automations run as cloud agents, and their usage is billed like cloud agents.',
  watch: [
    {
      title: 'Billed at API pricing',
      text: 'Each run is a cloud agent run billed for the model you pick, to you or to the team pool, depending on Run as.',
    },
    {
      title: 'Alerts cannot start it directly',
      text: 'A webhook trigger needs Cursor’s bearer key, which SEO Skill’s signed alert calls do not send. Use the schedule.',
    },
    {
      title: 'Every tool on the server',
      text: 'The MCP tool exposes every tool SEO Skill has. They read data and save the site’s plan; none change Search Console.',
    },
  ],
  docs: [
    {
      label: 'Automations',
      href: 'https://cursor.com/docs/cloud-agent/automations',
    },
    { label: 'MCP in Cursor', href: 'https://cursor.com/docs/context/mcp' },
  ],
  related: [
    {
      title: 'Cursor setup',
      text: 'Add SEO Skill to the Cursor editor and its agent for interactive work.',
      href: '/integrations/cursor',
      link: 'Cursor setup',
    },
  ],
  faq: [
    {
      question: 'Can a Cursor Automation do SEO?',
      answer:
        'With SEO Skill as its MCP server tool, yes. SEO Skill picks the due jobs from your Search Console data, and the cloud agent opens a pull request for each change on your schedule.',
    },
    {
      question: 'Why can’t my automation open a pull request?',
      answer:
        'Scheduled triggers default to no repository, and an automation with no repository cannot edit code or open pull requests. Pick the site’s repository in its settings.',
    },
    {
      question: 'Can Grok Bot hand work to Cursor too?',
      answer:
        'Yes. Grok Bot can hand coding work to Cursor Cloud Agents, so the two fit together: the Bot does the SEO reading and outreach, Cursor makes the code change.',
    },
  ],
}
