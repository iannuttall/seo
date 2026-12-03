import type { AgentGuide } from './types'

export const grokBot: AgentGuide = {
  id: 'grok-bot',
  prompt: 'grok-bot',
  path: '/guides/grok-bot-seo',
  name: 'Grok Bot',
  maker: 'SpaceXSI',
  metaTitle: 'Grok Bot SEO: a routine that runs SEO Skill',
  description:
    'Connect Grok Bot to the SEO Skill MCP server and give your Bot a weekly SEO routine. It finds the work, hands code changes to Cursor and reports back.',
  h1: 'Grok Bot SEO routines',
  lead: 'Give your Bot the setup prompt and it adds SEO Skill as a custom connector, writes your site’s business context with you, then owns a weekly SEO routine on its cloud computer. Code changes go to a Cursor Cloud Agent as pull requests.',
  answer:
    'Grok Bot can run your site’s SEO as a weekly routine once SEO Skill is a custom connector. SEO Skill reads your Search Console and Google Analytics data and picks the due work, and the Bot runs it on its cloud computer, so it keeps going with your laptop closed. Code changes go to a Cursor Cloud Agent as pull requests for you to review.',
  card: 'Always-on Bots with their own cloud computer, routines, Slack and X Chat, signed in with a Cursor account.',
  glance: {
    runs: 'The Bot’s cloud computer',
    connects: 'A custom connector by URL, with OAuth',
    schedules: 'A routine the Bot owns',
    changes: 'Hands code to a Cursor Cloud Agent',
    machine: 'No, it runs with your laptop closed',
  },
  runText:
    'Your Bot’s routine starts the run in the cloud, SEO Skill picks the work, and Cursor opens the pull requests.',
  run: [
    {
      title: 'The routine starts the Bot',
      text: 'Routines run in the cloud at the time in your Bot settings’ time zone, while your laptop is closed.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'The Bot calls seo_next for your site and gets the step that is due, with up to five jobs.',
    },
    {
      title: 'Cursor makes the code change',
      text: 'For anything in the repository, the Bot starts a Cursor Cloud Agent, which opens the pull request and the Bot attaches it to its reply.',
    },
    {
      title: 'The Bot does the rest on its own computer',
      text: 'Outreach drafts, a page brief in Google Drive or a CMS edit on a site with no API happen on the Bot’s own computer, with your approval before anything is sent.',
    },
  ],
  connectText:
    'A Bot can add an MCP server that is not in the catalog by URL, and shows a Connect card when it needs you to sign in.',
  connect: [
    {
      title: 'Ask the Bot, or add it yourself',
      text: 'In the desktop app, open Connect apps, choose Add a custom connector, name it seoskill, pick Remote HTTPS and enter the URL.',
      code: 'https://seoskill.dev/mcp',
    },
    {
      title: 'Sign in from the Connect card',
      text: 'Sign in with Google. The tools are ready from your next message.',
    },
    {
      title: 'Connect Cursor for code changes',
      text: 'Bots hand coding work to Cursor Cloud Agents. Connect the site’s repository in Cursor first.',
    },
  ],
  scheduleText:
    'A routine is a skill or prompt the Bot repeats on a schedule. Ask the Bot that should own the job, in plain words, and say what it may not do.',
  schedule: [
    {
      title: 'Say who, when and what not to do',
      text: 'Name the schedule, the site, where to post the result, and the line it must not cross, such as publishing a page.',
    },
    {
      title: 'Check When to run',
      text: 'Open the routine and read When to run, which shows the saved schedule in words. Choose Edit if it is wrong.',
    },
    {
      title: 'Test it now',
      text: 'A new routine waits for its next scheduled time. Use Test to run it straight away.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Send this to your Bot',
    repoLabel: 'GitHub repository',
    repoExample: 'example/website',
    template:
      'Set up a routine to run {when} {tz}. Each run, use the seoskill tools and do this. Hand every change to the {repo} repository to a Cursor Cloud Agent and attach its pull request. Never publish or merge anything the rules do not allow. Post the summary in this conversation.\n\n{prompt}',
  },
  changesText:
    'Grok Bot splits the work: it does the SEO reading and the non-code jobs itself, and a Cursor Cloud Agent makes the code change.',
  changes: [
    {
      title: 'Pull requests from Cursor',
      text: 'The Cloud Agent works in your repository and opens the pull request, which the Bot attaches to its reply.',
    },
    {
      title: 'Auto Review before sending',
      text: 'The Bot asks before it sends an email or posts for you, so outreach drafts wait for your OK.',
    },
    {
      title: 'Sites with no API',
      text: 'Its cloud computer has a browser, so it can make a change in a CMS that has no connector. Sites that block cloud traffic hand the step back to you.',
    },
  ],
  watchText:
    'Grok Bot works best with one clear job per Bot and a narrow routine prompt.',
  watch: [
    {
      title: 'Bots share one computer',
      text: 'Every Bot on your account shares the same cloud computer, files and logins. Treat that as one trust boundary.',
    },
    {
      title: 'A routine only uses what it can reach',
      text: 'If the Cursor connection or the repository is missing, the routine can find the work but not open the pull request. It should say so.',
    },
    {
      title: 'Grok Bot is not the Grok app',
      text: 'Grok Bot signs in with a Cursor account and has its own limits. The Grok app’s SuperGrok limits do not apply.',
    },
  ],
  docs: [
    {
      label: 'Connect an app',
      href: 'https://docs.x.ai/grok-bot/computer-and-apps',
    },
    {
      label: 'Skills and routines',
      href: 'https://docs.x.ai/grok-bot/skills-routines-and-automations',
    },
  ],
  related: [
    {
      title: 'Agent link outreach',
      text: 'How I used Grok Bot to send link outreach from my own Gmail, one approved email at a time.',
      href: '/blog/agent-link-outreach',
      link: 'Read the post',
    },
  ],
  faq: [
    {
      question: 'Can Grok Bot do SEO for my site?',
      answer:
        'With SEO Skill connected, yes. SEO Skill reads your own Search Console and Google Analytics data and picks the due work, and the Bot runs it as a routine, handing code changes to Cursor as pull requests.',
    },
    {
      question: 'Does Grok Bot support custom MCP servers?',
      answer:
        'Yes. A Bot can add a server by URL, or you add a custom connector in the desktop app with the Remote HTTPS type. If your team admin’s MCP policy blocks the server, it cannot be saved.',
    },
    {
      question: 'Does the routine run when my laptop is closed?',
      answer:
        'Yes. Routines run on the Bot’s cloud computer, so closing the app, laptop or phone does not stop them.',
    },
    {
      question: 'Is Grok Bot the same as Grok?',
      answer:
        'No. Grok is SpaceXSI’s chat app. Grok Bot is a separate app with always-on Bots, and it signs in with your Cursor account.',
    },
  ],
}
