import type { AgentGuide } from './types'

export const t3Code: AgentGuide = {
  id: 't3-code',
  prompt: 't3-code',
  path: '/guides/t3-code-seo',
  name: 'T3 Code',
  maker: 'T3 Tools',
  metaTitle: 'SEO in T3 Code with scheduled tasks and every agent',
  description:
    'Run your site’s SEO in T3 Code. Add SEO Skill once for every agent it runs, then put the work on scheduled tasks with a pull request per change.',
  h1: 'How to do SEO in T3 Code',
  lead: 'Add SEO Skill once for every agent T3 Code runs, split the SEO work across agents and put the repeat jobs on scheduled tasks.',
  answer:
    'SEO Skill lets the agents in T3 Code fix your SEO and win customers from Google and AI search. Add it once under Settings, then Tools, and Claude Code, Codex and the other agents T3 Code runs can all read your Search Console, analytics and research data. Then give the site its own project, let one agent hand work to another with delegate_task, and put the weekly run on a scheduled task. Each change lands in its own worktree and pull request, and your phone tells you when a run needs you.',
  card: 'One MCP server for every agent it runs, scheduled tasks and webhooks, worktrees per change and approvals from your phone.',
  glance: {
    runs: 'The machine the T3 Code server runs on, your own or a server',
    connects: 'Settings, then Tools, shared by every agent T3 Code runs',
    schedules: 'Scheduled tasks under Settings, set by you or by an agent',
    changes: 'A worktree and a pull request per change, from the thread',
    machine:
      'Yes. Keep it awake, or run T3 Code as a background service on a server',
  },
  runText:
    'A scheduled task sends its prompt to a thread in your site’s project, the agent calls SEO Skill for the due jobs, and each change goes out as its own pull request.',
  run: [
    {
      title: 'The scheduled task starts the run',
      text: 'At the time you set, in the server’s time zone, T3 Code sends the saved prompt to the thread the task points at.',
    },
    {
      title: 'A fresh session or the same conversation',
      text: 'Pick a new thread each run, one thread that keeps the conversation, or one thread with a fresh session each run so the context never piles up.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'The run calls seo_next for the site and works through the jobs it returns, with your Search Console data behind each one.',
    },
    {
      title: 'Your phone hears about it',
      text: 'With T3 Connect on, a run that finishes, fails or needs an approval sends a push alert to the T3 Code app.',
    },
  ],
  sections: [
    {
      id: 'project-heading',
      title: 'Give each site its own project',
      text: 'A project points T3 Code at your site’s repository. Everything about that site, its threads, its scheduled tasks and its pull requests, hangs off the project.',
      items: [
        {
          title: 'One project per site or client',
          text: 'Add the site’s repository as a project and pin it. Pick the agents allowed in it under Settings, then Providers, with the project selected.',
        },
        {
          title: 'A worktree for every change',
          text: 'Set new threads to start in a worktree, so each SEO change gets its own branch and two agents never write over each other.',
        },
        {
          title: 'Project actions for the SEO commands',
          text: 'Add actions such as seo lint for your built pages to the project’s t3.json, so anyone can run them from the thread with one click.',
        },
        {
          title: 'Business context the agents read first',
          text: 'Keep who the site sells to, its competitors and its voice in a project skill, so every agent starts from the same brief. Type $ to pick it.',
        },
        {
          title: 'Settle scheduled threads instead of archiving them',
          text: 'A thread a scheduled task points at must stay unarchived. Settle it when it is done for now and the next run wakes it.',
        },
      ],
    },
    {
      id: 'roles-heading',
      title: 'Split the SEO work across agents',
      text: 'T3 Code runs the agents you already pay for, so each kind of SEO work can go to the agent that does it best. An agent hands work to another with delegate_task and gets the result back.',
      items: [
        {
          title: 'Analyst',
          text: 'Reads Search Console, Google Analytics and Bing, and writes the weekly report. Give it Supervised permissions so it changes nothing on the site.',
        },
        {
          title: 'Marketer',
          text: 'Writes briefs and new pages from the gaps SEO Skill finds, and checks each draft with seo lint before you see it.',
        },
        {
          title: 'Developer',
          text: 'Fixes technical issues such as redirects, canonicals and sitemaps in a worktree, and opens a pull request for each change.',
        },
        {
          title: 'Reviewer',
          text: 'A second agent on another model reads each pull request before you do. Codex can check what Claude wrote, or the other way round.',
        },
        {
          title: 'Ask for a model with @',
          text: 'Type @ and part of a model name, such as @opus, to tell the agent which model to hand a job to without changing the thread’s own.',
        },
      ],
    },
    {
      id: 'jobs-heading',
      title: 'Which SEO jobs to schedule in T3 Code',
      text: 'Each job is its own scheduled task with its own prompt and destination. These jobs pay off when they run without anyone asking.',
      items: [
        {
          title: 'The weekly SEO run',
          text: 'Monday morning, in one thread with a fresh session each run. Calls seo_next, works through the due jobs and opens a pull request per change.',
        },
        {
          title: 'The weekly report',
          text: 'Clicks, queries and pages against last week, what the changes you merged did, and what AI answers mention or cite.',
        },
        {
          title: 'The daily index check',
          text: 'Pages that dropped out of Google, each with what to do. It stays quiet when nothing needs work.',
        },
        {
          title: 'The monthly content refresh',
          text: 'A new thread each run for pages losing clicks or stuck just off page one, each with a brief for the update.',
        },
        {
          title: 'The monthly fact check',
          text: 'Prices, plan limits and product claims on your pages checked against what the product does today.',
        },
      ],
    },
    {
      id: 'events-heading',
      title: 'Let pull requests and webhooks start the work',
      text: 'Not every job runs on a timer. T3 Code can wake an agent when something happens on GitHub or in another tool.',
      items: [
        {
          title: 'Watch each SEO pull request',
          text: 'Ask the agent to watch its pull request. T3 Code checks every two minutes and wakes it on a failed check, a review comment or a merge conflict.',
        },
        {
          title: 'Webhook tasks',
          text: 'Set a scheduled task to run on a webhook, such as a new pull request that changes pages, and have it lint those pages. This needs T3 Connect.',
        },
        {
          title: 'Hold webhooks while the machine sleeps',
          text: 'Turn on Hold webhooks while offline under Settings, then Sharing and access, and T3 Connect keeps them for up to 24 hours.',
        },
        {
          title: 'Workflows for longer pipelines',
          text: 'Workflows, still in Labs, chain steps such as find the issue, fix it, ask you to approve and open the pull request, and survive restarts.',
        },
      ],
    },
    {
      id: 'machines-heading',
      title: 'Keep it running when your laptop is shut',
      text: 'Runs only happen while the T3 Code server is on. Put it on a machine that stays up and drive it from anywhere.',
      items: [
        {
          title: 'Run T3 Code as a background service',
          text: 'Run t3 service install on a server or a desktop that stays on. On a Mac it runs while you are logged in and the Mac is awake.',
        },
        {
          title: 'Link a second machine for crawls',
          text: 'Link a server under Settings, then Environments, and an agent on your laptop can hand a big site crawl to it with delegate_task.',
        },
        {
          title: 'Approve from your phone',
          text: 'The iOS and Android apps show the same threads. Answer a question, approve a pull request or start a fix from wherever you are.',
        },
      ],
    },
  ],
  connectText:
    'A server added in T3 Code reaches every agent it runs on that machine, so you set it up once instead of once per agent. Skills still come from each agent’s own folders.',
  connect: [
    {
      title: 'Add the server under Settings, then Tools',
      text: 'Name it seoskill and give it this URL, or ask an agent in a thread to add it. It goes into ~/.t3/userdata/settings.json under mcpServers.',
      code: 'https://seoskill.dev/mcp',
    },
    {
      title: 'Already added it to Claude Code or Codex?',
      text: 'It shows under Found in your agents in the same settings page. Choose Add and T3 Code shares it with every agent.',
    },
    {
      title: 'Install the CLI and the skill',
      text: 'Crawls run on the machine with the CLI, and seo skill install puts the skill where Claude Code and Codex look for skills.',
      code: 'npm i -g seo\nseo login\nseo skill install',
    },
    {
      title: 'Restart the agent session and sign in',
      text: 'Run Restart agent session from the command palette, choose Sign in on the seoskill notice and sign in with Google. If T3 Code asks, paste the address your browser ends on into Finish sign-in.',
    },
  ],
  scheduleText:
    'Open Settings, then Scheduled tasks, and choose New task. Or ask the agent in a thread, which can create and change scheduled tasks for you.',
  schedule: [
    {
      title: 'Pick the time and the destination',
      text: 'Fixed times use the server’s time zone. For the weekly run, choose one thread with a fresh session each run.',
    },
    {
      title: 'Point it at the site’s project',
      text: 'The run works in that repository, so it can open pull requests.',
    },
    {
      title: 'Paste the run prompt',
      text: 'The builder below writes it for you, with the prompt seo_next autopilot gives your agent.',
    },
    {
      title: 'Run it now once',
      text: 'Choose Run now from the task’s menu to check the first run before you leave it alone.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Send this in a T3 Code thread',
    repoLabel: 'T3 Code project',
    repoExample: 'website',
    template:
      'Create a T3 Code scheduled task for the {repo} project that runs {when} {tz}, in one thread with a fresh session each run. Each run, do the steps below and ask me in that thread when a change needs my decision.\n\n{prompt}',
  },
  changesText:
    'Each thread can work in its own worktree, so the run commits on a branch and opens the pull request itself with your GitHub sign-in.',
  changes: [
    {
      title: 'One pull request per change',
      text: 'T3 Code writes the title and description from the work in the thread, including the checks it ran.',
    },
    {
      title: 'Review guides for big changes',
      text: 'Turn on review guides and an agent writes an ordered tour of a large pull request, with the parts to look at closely first.',
    },
    {
      title: 'Threads tidy up after merge',
      text: 'A thread settles when its pull request merges, and worktree cleanup can remove its branch folder for you.',
    },
  ],
  watchText:
    'Each run uses your own agent subscriptions, the same as any thread you start yourself.',
  watch: [
    {
      title: 'The machine has to be on',
      text: 'A run that falls due while the server is off does not happen. Use a server or the background service for anything weekly.',
    },
    {
      title: 'Permissions carry over',
      text: 'A scheduled run uses the thread’s permission mode. Full access means no prompts at all, so give a run that merges nothing Supervised or Auto.',
    },
    {
      title: 'Restart after adding servers or skills',
      text: 'An open session keeps the tools it started with. Run Restart agent session after any change.',
    },
  ],
  docs: [
    {
      label: 'MCP servers and skills',
      href: 'https://t3.codes/docs/tools',
    },
    {
      label: 'Scheduled tasks and webhooks',
      href: 'https://t3.codes/docs/project-settings#scheduled-tasks-and-webhooks',
    },
    { label: 'Subagents', href: 'https://t3.codes/docs/subagents' },
    {
      label: 'Background service',
      href: 'https://t3.codes/docs/background-service',
    },
  ],
  related: [
    {
      title: 'Claude SEO skill',
      text: 'SEO Skill in Claude Code on its own, with the questions it can answer.',
      href: '/features/claude-seo',
      link: 'Claude SEO skill',
    },
    {
      title: 'Codex SEO skill',
      text: 'The skill and the seo CLI in Codex, which T3 Code can run beside Claude Code.',
      href: '/features/codex-seo',
      link: 'Codex SEO skill',
    },
  ],
  faq: [
    {
      question: 'Which agents in T3 Code get SEO Skill?',
      answer:
        'Claude Code, Codex, Grok Build, OpenCode and ACP agents such as Kiro and Antigravity. An ACP agent that cannot use URL servers gets it only with the MCP gateway on, under Settings, then Labs. Muse Code and Pi do not get servers added in T3 Code yet.',
    },
    {
      question: 'Where does T3 Code get the SEO skill from?',
      answer:
        'From the agent it runs. seo skill install adds it where Claude Code and Codex look for skills. Type $ in the message box to pick it, or let the agent use it when a question needs it.',
    },
    {
      question: 'Can T3 Code run SEO on its own?',
      answer:
        'Yes, on a scheduled task once SEO Skill is connected and the machine stays on. SEO Skill picks the due jobs from your Search Console data, and the run opens a pull request per change. New pages, redirects and deletions wait for your yes.',
    },
    {
      question: 'Can I run SEO for clients in T3 Code?',
      answer:
        'Yes. Give each client a project and a skill with their business context, and add their Google account on your seoskill.dev account page. Each report reads the site with the account that can open it.',
    },
    {
      question: 'Do scheduled runs work from the phone app?',
      answer:
        'You can create, pause and run scheduled tasks from the phone, but the runs happen on the machine running T3 Code. The phone gets a push alert when one needs you.',
    },
  ],
}
