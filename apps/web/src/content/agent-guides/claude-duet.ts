import type { AgentGuide } from './types'

export const claudeDuet: AgentGuide = {
  id: 'claude-duet',
  prompt: 'claude-duet',
  path: '/guides/claude-duet-seo',
  name: 'Claude Duet',
  maker: 'Anthropic',
  metaTitle: 'Claude Duet SEO: weekly SEO with SEO Skill',
  description:
    'Use Claude Duet with the SEO Skill connector for weekly SEO: it finds the work, drafts the fixes and briefs, and tells you only when something needs you.',
  h1: 'Claude Duet SEO',
  lead: 'Claude Duet uses the connectors on your Claude account, so once SEO Skill is a connector, Duet can check your site every week, draft the fixes and briefs, and message you only when something needs a decision.',
  answer:
    'Claude Duet can run weekly SEO once SEO Skill is a connector on your Claude account. It checks your site on a schedule, picks the due work from your Search Console data, drafts the fixes and briefs, and messages you only when something needs a decision. Code changes need a coding agent, such as a Claude Code scheduled task, and you should put your own limits in the task.',
  card: 'Anthropic’s proactive agent, in research preview, that uses your Claude account’s connectors.',
  glance: {
    runs: 'Duet’s own cloud computer',
    connects: 'The seoskill connector on your Claude account',
    schedules: 'A scheduled task you ask Duet for',
    changes: 'Drafts and briefs; code goes to Claude Code',
    machine: 'No, it keeps working with the app closed',
  },
  runText:
    'Duet runs the task you scheduled, SEO Skill picks the work, and Duet drafts each change for you to approve.',
  run: [
    {
      title: 'Duet checks in on a schedule',
      text: 'Duet checks your connected accounts at set intervals and runs the tasks you schedule, using your plan’s usage.',
    },
    {
      title: 'SEO Skill picks the jobs',
      text: 'It calls seo_next for your site and gets the step that is due, with up to five jobs and the evidence behind each.',
    },
    {
      title: 'It drafts the work',
      text: 'New titles and descriptions, a brief for a page to build, or outreach emails, returned as files in the Make tab.',
    },
    {
      title: 'You approve what goes out',
      text: 'Duet shows you exactly what it is about to send and waits before it emails anyone or deletes anything.',
    },
  ],
  connectText:
    'Duet carries over the connectors on your Claude account, so there is nothing to add inside Duet itself.',
  connect: [
    {
      title: 'Add the custom connector on claude.ai',
      text: 'Open Customize, then Connectors. Choose Add, then Add custom connector, name it seoskill and enter the URL.',
      code: 'https://seoskill.dev/mcp',
    },
    {
      title: 'Sign in with Google',
      text: 'Choose Register automatically if Claude asks how to register, then sign in with the Google account that reads your Search Console.',
    },
    {
      title: 'Message Duet',
      text: 'Duet sees the connector from your next message. Give it the setup prompt to pick the site and write the business context.',
    },
  ],
  scheduleText:
    'Ask Duet for the recurring job in its main thread. Say when, what it should check and what is worth a message, because it decides on its own when to reach out.',
  schedule: [
    {
      title: 'Ask for a weekly task',
      text: 'Weekly suits Duet best. It checks your accounts every few hours anyway, and each check counts against your limits.',
    },
    {
      title: 'Say what needs you',
      text: 'Tell it to message you only when a draft is ready to approve or a job needs your decision.',
    },
    {
      title: 'Follow it in Tasks',
      text: 'The Tasks tab shows what Duet is working on and what needs your input. Only you can mark a task done.',
    },
  ],
  builder: {
    kind: 'message',
    label: 'Send this to Claude Duet',
    repoLabel: 'Repository, for briefs that need code',
    repoExample: 'example/website',
    template:
      'Run this {when} {tz}: use the seoskill connector and do the steps below for {site}. You cannot change code, so write each code change as a short brief for {repo} that I or a Claude Code scheduled task can pick up, and put it in Make. Message me only when something is ready to approve or needs my decision.\n\n{prompt}',
  },
  changesText:
    'Duet prepares the change and you, or a coding agent, ship it. Anthropic says Duet can read your work in Claude but cannot change it, and cannot see files on your computer.',
  changes: [
    {
      title: 'Briefs for code changes',
      text: 'Each code change becomes a short brief with the job ids and evidence, ready for a pull request.',
    },
    {
      title: 'Pair it with Claude Code',
      text: 'A Claude Code scheduled task can pick the briefs up and open the pull requests, so Duet handles judgement and Claude Code handles code.',
    },
    {
      title: 'Website changes in its browser',
      text: 'For a CMS with no connector, Duet can use its own cloud browser. It asks before it saves anything that publishes.',
    },
  ],
  watchText:
    'Duet is a research preview with a waitlist, and Anthropic is still tuning when it reaches out.',
  watch: [
    {
      title: 'Waitlist and countries',
      text: 'Duet is open by invitation on Pro, Max and Ultra in the US, India, Indonesia, Brazil and Japan, and not on Enterprise yet.',
    },
    {
      title: 'Background work uses your limits',
      text: 'Check-ins and scheduled tasks count against your five-hour and weekly limits like chats do.',
    },
    {
      title: 'It checks at intervals',
      text: 'Something urgent can land between checks. For pages that drop out of Google within a day, a coding agent on a daily schedule reacts faster.',
    },
  ],
  docs: [
    {
      label: 'Get started with Claude Duet',
      href: 'https://support.claude.com/en/articles/17631495-get-started-with-claude-duet',
    },
    {
      label: 'Custom connectors',
      href: 'https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp',
    },
  ],
  related: [
    {
      title: 'Claude setup',
      text: 'Add the seoskill connector for claude.ai, the desktop app and Claude on your phone.',
      href: '/integrations/claude',
      link: 'Claude setup',
    },
  ],
  faq: [
    {
      question: 'Can Claude Duet do SEO?',
      answer:
        'With SEO Skill connected to your Claude account, Duet can check your site on a schedule, pick the due work from your Search Console data and draft the fixes. Code changes need a coding agent, such as a Claude Code scheduled task.',
    },
    {
      question: 'Does Claude Duet use my Claude connectors?',
      answer:
        'Yes. Duet runs on your Claude account, so the memory, skills and connectors you set up in Claude are there from your first message, including a custom connector such as seoskill.',
    },
    {
      question: 'Who can use Claude Duet?',
      answer:
        'People on Pro, Max and Ultra plans in the US, India, Indonesia, Brazil and Japan, with an invitation from the waitlist or another Duet user. It is not on Enterprise plans yet.',
    },
    {
      question: 'Will Duet publish changes without asking?',
      answer:
        'Anthropic designed it to ask before it sends a message, makes a payment, signs a document or deletes anything. Its academy notes it will not always ask first when it runs a task you scheduled, so put your own limits in the task.',
    },
  ],
}
