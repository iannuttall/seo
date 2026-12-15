import type { AgentGuide } from './types'

export const amp: AgentGuide = {
  id: 'amp',
  prompt: 'amp',
  path: '/guides/ampcode-seo',
  name: 'Amp',
  maker: 'Amp',
  metaTitle: 'SEO in Amp with Spaces, schedules and role threads',
  description:
    "Run your site's SEO in Amp (ampcode) with one Space per site, role threads on a schedule and a pull request per change from an orb.",
  h1: 'How to do SEO in Amp',
  lead: 'Set up a Space for your site, give the SEO work to role threads that run on a schedule, and see what each run does.',
  answer:
    "SEO Skill lets Amp fix your SEO and win customers from Google and AI search. Add it to your Amp account once and every thread can read your Search Console, analytics and research data, in orbs and in Puck. Then give the site its own Space, split the work into an analyst, a marketer and a developer thread, and put each one's repeat jobs on a schedule. Each run opens a pull request per change and only comes back to you when it needs a decision.",
  card: 'A Space per site, role threads with their own schedules, runs in orbs and remote MCP servers saved on your account.',
  glance: {
    runs: 'An orb for each thread, resumed when a run is due',
    connects: 'amp mcp remote, or MCP server settings on ampcode.com',
    schedules: 'Schedules on each role thread, set in plain words',
    changes: 'A pull request per change from the orb’s checkout',
    machine: 'No, orbs run in Amp’s cloud',
  },
  runText:
    'A schedule wakes a role thread, the run starts a fresh thread for the job, SEO Skill picks the work and the run opens a pull request per change.',
  run: [
    {
      title: 'The schedule wakes the role thread',
      text: 'Amp wakes the agent with the saved prompt and resumes the orb when the job needs the repository.',
    },
    {
      title: 'Each run gets a fresh thread',
      text: 'A schedule can start a new thread for every run, so last week’s context never crowds this week’s job. The role thread keeps the history of what ran.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'The run calls seo_next for the site and works through the jobs it returns, with your Search Console data behind each one.',
    },
    {
      title: 'It asks only when it needs you',
      text: 'Snooze the role thread and runs keep going without notifications. A run that needs an approval asks in its own thread, and that thread shows up in your sidebar.',
    },
  ],
  sections: [
    {
      id: 'space-heading',
      title: 'Give each site its own Space',
      text: 'A Space is where you and your team direct the work on one site. Amp starts threads from its chat, and each thread shows as a card with its live status.',
      items: [
        {
          title: 'One Space per site or client',
          text: 'Set the goal, such as more sign-ups from non-branded search, and the site’s project. Every thread the Space starts runs in that repository.',
        },
        {
          title: 'Ask for one-off work in the chat',
          text: 'A new comparison page, a redirect fix or a pricing page rewrite each gets its own thread, so you can review and ship it alone.',
        },
        {
          title: 'Keep the business context in a skill',
          text: 'A skill for the site holds who it sells to, its competitors and its voice. Every run reads it before it writes a word.',
        },
        {
          title: 'Write down who owns what',
          text: 'A short routing note in the Space says which role takes which kind of request, so a new ask goes to the right thread.',
        },
        {
          title: 'Bring Slack into it',
          text: 'Link a Slack channel and anyone who mentions @Amp there sends a request to the Space.',
        },
      ],
    },
    {
      id: 'roles-heading',
      title: 'Split the SEO work into role threads',
      text: 'One standing thread per role keeps each kind of work in one place. Each role has a short handbook that says what it does, what it may change and when it must ask.',
      items: [
        {
          title: 'Analyst',
          text: 'Reads Search Console, Google Analytics and Bing, and writes the weekly and monthly reports. It changes nothing on the site.',
        },
        {
          title: 'Marketer',
          text: 'Writes briefs, new pages and social posts from the gaps SEO Skill finds, and checks each draft with seo lint before you see it.',
        },
        {
          title: 'Developer',
          text: 'Runs the weekly SEO jobs, fixes technical issues such as redirects, canonicals and sitemaps, and opens a pull request for each change.',
        },
        {
          title: 'Designer',
          text: 'Works on the pages that turn search visits into sign-ups, such as pricing, onboarding and calls to action.',
        },
        {
          title: 'A team lead thread',
          text: 'Sets up the role threads, checks their first runs and fixes a handbook when a role keeps getting something wrong.',
        },
      ],
    },
    {
      id: 'jobs-heading',
      title: 'Which SEO jobs to schedule in Amp',
      text: 'A thread can have several schedules, so each role carries its own repeat jobs. These jobs pay off when they run without anyone asking.',
      items: [
        {
          title: 'The developer’s weekly SEO run',
          text: 'Monday morning. Calls seo_next, works through the due jobs and opens a pull request per change.',
        },
        {
          title: 'The analyst’s weekly report',
          text: 'Clicks, queries and pages against last week, what the changes you merged did, and what AI answers mention or cite.',
        },
        {
          title: 'The analyst’s daily index check',
          text: 'Pages that dropped out of Google, each with what to do. It stays quiet when nothing needs work.',
        },
        {
          title: 'The marketer’s monthly content refresh',
          text: 'Pages losing clicks or stuck just off page one, each with a brief for the update.',
        },
        {
          title: 'The developer’s monthly fact check',
          text: 'Prices, plan limits and product claims on your pages checked against what the product does today.',
        },
      ],
    },
    {
      id: 'events-heading',
      title: 'Let events wake the threads too',
      text: 'Not everything runs on a timer. Amp threads can wait for an event and pick the work up when it arrives.',
      items: [
        {
          title: 'CI results',
          text: 'Subscribe a thread to GitHub CI for its pull request, and it comes back to fix a failing check.',
        },
        {
          title: 'Pull request comments',
          text: 'Review comments wake the thread that opened the pull request, so it answers them without you starting it again.',
        },
        {
          title: 'Webhooks from other tools',
          text: 'An Amp plugin can give an orb a webhook, so a form submission or a deploy can start an SEO job.',
        },
        {
          title: 'Read-only checks first',
          text: 'Point feedback and failure reports at a thread that only reads and reports. Nothing changes until you say so.',
        },
      ],
    },
  ],
  connectText:
    'Remote MCP servers saved on ampcode.com reach orbs, the TUI and Puck without a local settings file. Save it for your whole workspace and each member signs in with their own Google account.',
  connect: [
    {
      title: 'Add the server to your account',
      text: 'Or open your MCP server settings on ampcode.com and add it there. Use --workspace in place of --personal for a team.',
      code: 'amp mcp remote --personal add seoskill https://seoskill.dev/mcp --auth oauth',
    },
    {
      title: 'Sign in with Google',
      text: 'Run amp mcp remote --personal login seoskill if no browser opens. Sign in with the account that reads your Search Console.',
    },
    {
      title: 'Create the Space in the site’s project',
      text: 'Its threads get an orb with your repository, so a run can open pull requests.',
    },
  ],
  scheduleText:
    'Tell a role thread what to do and when, in the same words you use for any task. Amp saves the timing as the schedule and the rest as the prompt every run starts with.',
  schedule: [
    {
      title: 'Say the time, the job and the stop rule',
      text: 'A repeating schedule runs until you pause or delete it, or it reaches an end you gave it.',
    },
    {
      title: 'Start a new thread for each run',
      text: 'Ask for a fresh thread per run, so each job starts clean and you can open it on its own.',
    },
    {
      title: 'Snooze until it needs you',
      text: 'Choose Snooze Until I’m Needed. A run that only says nothing changed leaves the thread hidden.',
    },
    {
      title: 'Read the saved prompt',
      text: 'Open the automation indicator on the thread to see the schedule, the next run and the prompt.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Send this in an orb thread',
    repoLabel: 'Amp project',
    repoExample: 'example/website',
    template:
      'Set a schedule on this thread: {when} {tz}, in the {repo} project, starting a new thread for each run. Each run, do the steps below. Snooze this thread, and unsnooze it only when a run needs my decision.\n\n{prompt}',
  },
  changesText:
    'The orb has a full checkout of your repository, so the run works on a branch and opens the pull request itself.',
  changes: [
    {
      title: 'Pull requests from the orb',
      text: 'With GitHub connected to the project, the run pushes a branch and opens one pull request per change.',
    },
    {
      title: 'Reports as artifacts',
      text: 'The analyst saves each report as an artifact in the Space, so you and your client open the same page every week.',
    },
    {
      title: 'Bigger jobs in their own threads',
      text: 'A run can start another thread for a page you approved and report back when it is done.',
    },
  ],
  watchText:
    'Amp bills orbs by the minute while they run, and the agent by its model usage.',
  watch: [
    {
      title: 'One Space per site',
      text: 'Keep each site’s threads apart, so a run never mixes up two clients.',
    },
    {
      title: 'Orbs do not read local settings',
      text: 'A server in ~/.config/amp/settings.json does not reach an orb. Use a remote MCP server on your account.',
    },
    {
      title: 'Keep role threads unarchived',
      text: 'Archiving a thread stops its schedules and the events it waits for.',
    },
  ],
  docs: [
    {
      label: 'Automations',
      href: 'https://ampcode.com/docs/orbs/automations',
    },
    { label: 'Spaces', href: 'https://ampcode.com/docs/spaces' },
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
        'Yes, on thread schedules once SEO Skill is connected. SEO Skill picks the due jobs from your Search Console data, and each run opens a pull request per change in an orb. New pages, redirects and deletions wait for your yes.',
    },
    {
      question: 'Does Amp support remote MCP servers with OAuth?',
      answer:
        'Yes. amp mcp remote add takes --auth oauth, and a server saved on your account works in orbs, the TUI and Puck.',
    },
    {
      question: 'Can one Amp thread have more than one schedule?',
      answer:
        'Yes. A role thread can carry a weekly run, a daily check and a monthly report at once.',
    },
    {
      question: 'Can I run SEO for clients in Amp?',
      answer:
        'Yes. Give each client a Space and a skill with their business context, and add their Google account on your seoskill.dev account page. Each report reads the site with the account that can open it.',
    },
    {
      question: 'Can Puck set this up for me?',
      answer:
        'Yes. Ask Puck to create a Space for your site with the setup prompt, and it starts the threads and their schedules.',
    },
  ],
}
