// The setup box gives a person one prompt to paste into their agent. The
// agent installs the CLI, adds the hosted MCP, waits while the person signs
// in, checks it connects and then works through the hosted MCP. Every
// command here must work on the published CLI and match the client's own
// docs. The server URL comes from integrations.ts. The first four prompts
// are the box's tabs everywhere; the rest show only on their client's
// integration pages. A page can add steps, such as saving a research key.
import { mcpUrl, type Source } from './integrations'

export const examplesUrl = `${mcpUrl}/examples`

export const examplePrompt = (id: string) =>
  `Help me plan or improve my page using the SEOFOMO example ${id}. If SEO Skill is already connected, use it. Otherwise connect the public remote MCP server ${examplesUrl} as seo-examples without signing in. If I need to add the server or restart my client, tell me how and give me the task to resume.\n\nCall seo_lint with example "${id}" for the outline. Ask for my draft or page goal if you need it. Pick the three sections most useful to my visitors. Look up their numbered labels with example "${id}#N", replacing N with each label number. Explain what to add, what to leave out and what facts you need from me. Link the sources. Use my own facts and design. If we adapt the example, keep the credit and licence links and note the changes.`

export type SetupPrompt = {
  id: string
  /** Tab label, and the agent named in "Give this prompt to". */
  label: string
  /** Who the prompt is for, in "Give this prompt to {agent}". */
  agent: string
  /** The agent named in the prompt's first line. */
  setupIn: string
  steps: string[]
  end: string
  guide: { label: string; href: string }
  /** The line under the box, when the agent cannot add the server itself. */
  summary?: string
  /** One of the four tabs every setup box shows. */
  featured: boolean
}

const install =
  'If `seo --version` fails, install the SEO Skill CLI with `npm i -g seo`. If Node.js is missing or too old for it, install the current LTS release of Node.js yourself, such as with Homebrew, winget or nvm, and ask me only when it needs my password or approval.'

const link =
  'Run `seo login`. It prints a link and a code. Show me both and ask me to open the link, sign in with the same Google account and click "Link this machine". Wait until I say it is done, then run `seo login` again to finish.'

const skill = 'Run `seo skill install` to add the SEO skill.'

const sites =
  'Run `seo sites` and ask me which site to start with. If it lists none, tell me the Google account I used needs access to a Search Console property. Its last line shows my plan and how much usage is left: tell me that in a sentence.'

// Research on SEO Skill's own DataForSEO account uses the account's plan
// usage or free credit, and paid calls carry notices (core commands/usage.ts).
const usage = `Research such as keywords, competitors, backlinks and AI answers works without my own key: it uses my plan's usage or my free credit. A paid plan also sends pages to Google through seo_submit at $0.10 a URL from that usage, with no Index My Site sign-up. Show me the quote and ask before sending. If I connected my own Index My Site, use its credits instead. Bing through IndexNow is free. When a tool says I have used 50%, 80% or all of it, tell me in one line and offer the next step it gives, such as moving to the next plan. If a tool fails with USAGE_LIMIT, tell me that paid action is paused and keep going with the free tools. If I ask which plan to pick, or a tool says I need one, ask me how many sites I want in the weekly site audit, how many AI questions I want tracked each week and how much research I expect, then suggest the plan that covers it with the guide in seo_account's plan option. You can pick or change my plan, buy a top-up, set auto-reload or cancel with seo_account, but only after I say yes to that exact step and price. If it returns a Stripe link, give it to me to pay. Only add a site to the weekly site audit when I ask.`

const useMcp = (restart: string) =>
  `When it's connected, ${restart} After that, use the seoskill MCP tools for my data. Call seo_next for the site I picked and do the step it returns. Use the \`seo\` CLI only for site crawls, which run on my machine. ${usage}`

const newChat =
  'give me a message to send afterwards that asks you to run seo_next for the site I picked.'

/** The line every setup box shows under its prompt: the one-off free credit
 * (apps/mcp/src/credit.ts). */
export const freeCreditLine =
  'New accounts get $1 of free research once a Search Console site is connected. We may ask for a card first, with no charge.'

/** The full prompt, with any steps the page adds after the client's own. */
export const promptText = (client: SetupPrompt, extraSteps: string[] = []) =>
  [
    `Set up SEO Skill in ${client.setupIn} so you can work on my site's SEO with my own Search Console data. Do every step yourself and only stop when you need me.`,
    [...client.steps, ...extraSteps]
      .map((step, index) => `${index + 1}. ${step}`)
      .join('\n'),
    client.end,
  ].join('\n\n')

/** A task prompt that sets up SEO Skill first when it is missing: the task
 * on the first line, so the box names it, then the client's own setup
 * steps, then the task again once the tools load. */
export const taskSetupText = (client: SetupPrompt, task: string) =>
  [
    task,
    `If the seoskill MCP tools are not available yet, set up SEO Skill in ${client.setupIn} first. Do every step yourself and only stop when you need me.`,
    client.steps.map((step, index) => `${index + 1}. ${step}`).join('\n'),
    `When it's connected and the seoskill tools need a restart to load, tell me what to restart and give me a message to send afterwards that asks you to do the task at the top of this prompt. Use the seoskill MCP tools for it, and the \`seo\` CLI only for site crawls. ${usage}`,
  ].join('\n\n')

export const allSetupPrompts: SetupPrompt[] = [
  {
    id: 'claude-code',
    label: 'Claude Code',
    agent: 'Claude Code',
    setupIn: 'Claude Code',
    steps: [
      install,
      `Add the hosted MCP server for every project with \`claude mcp add --transport http --scope user seoskill ${mcpUrl}\`. Skip this if \`claude mcp get seoskill\` already shows that URL.`,
      'Run `claude mcp login seoskill`. It opens my browser. Tell me to sign in with Google there, which creates my free seoskill.dev account, and wait until it finishes. If it times out, ask me to type /mcp, choose seoskill and sign in.',
      link,
      skill,
      'Run `claude mcp list` and check that seoskill shows as Connected. If it does not, read the error from `claude mcp get seoskill` and fix it.',
      sites,
    ],
    end: useMcp(
      'tell me to restart Claude Code with `claude --continue` so the seoskill tools load.',
    ),
    guide: {
      label: 'Claude Code setup guide',
      href: '/integrations/claude-code',
    },
    featured: true,
  },
  {
    id: 'codex',
    label: 'Codex',
    agent: 'Codex',
    setupIn: 'Codex',
    steps: [
      install,
      `Add the hosted MCP server with \`codex mcp add seoskill --url ${mcpUrl}\`. Skip this if \`codex mcp get seoskill\` already shows that URL. Some steps need network access or write outside this folder, so ask me to approve them.`,
      'Run `codex mcp login seoskill`. It opens my browser. Tell me to sign in with Google there, which creates my free seoskill.dev account, and wait until it finishes.',
      link,
      skill,
      'Run `codex mcp list` and check that seoskill is enabled and signed in. If it is not, read the error and fix it.',
      sites,
    ],
    end: useMcp(
      'tell me to restart Codex so the seoskill tools load. In a terminal, `codex resume --last` keeps this conversation.',
    ),
    guide: { label: 'Codex setup guide', href: '/integrations/codex' },
    featured: true,
  },
  {
    id: 'cursor',
    label: 'Cursor',
    agent: 'Cursor',
    setupIn: 'Cursor',
    steps: [
      install,
      `Add the hosted MCP server for every project. In ~/.cursor/mcp.json, add \`"seoskill": { "url": "${mcpUrl}" }\` under "mcpServers". Create the file if it is missing, and keep every other server in it.`,
      "Ask me to open the MCP section of Cursor's settings and sign in when seoskill asks for it. I sign in with Google, which creates my free seoskill.dev account. Wait until I say it is done.",
      link,
      skill,
      "Ask me to check that seoskill shows as connected with its tools listed in Cursor's settings. If it shows an error, read it with me and fix it.",
      sites,
    ],
    end: useMcp(
      'tell me to start a new chat so the seoskill tools load, and give me a message to send there that asks you to run seo_next for the site I picked.',
    ),
    guide: { label: 'Cursor setup guide', href: '/integrations/cursor' },
    featured: true,
  },
  {
    id: 'other',
    label: 'Any agent',
    agent: 'your agent',
    setupIn: 'this agent',
    steps: [
      install,
      `Add the hosted MCP server ${mcpUrl} to this agent as a remote HTTP MCP server named seoskill, for every project. Use this agent's own command or config file and keep its other servers. If you cannot add MCP servers yourself, find this agent's steps at https://seoskill.dev/integrations and walk me through them.`,
      "Start this agent's MCP sign-in for seoskill, or tell me how to start it. I sign in with Google, which creates my free seoskill.dev account. Wait until it finishes.",
      link,
      skill,
      'Check that this agent lists seoskill as connected. If it does not, read the error and fix it.',
      sites,
    ],
    end: useMcp(
      `tell me what to restart so the seoskill tools load, and ${newChat}`,
    ),
    guide: { label: 'Setup guides for every agent', href: '/integrations' },
    featured: true,
  },
  {
    id: 'vs-code',
    label: 'VS Code',
    agent: 'Copilot in VS Code',
    setupIn: 'VS Code',
    steps: [
      install,
      `Ask me to open the Command Palette, run MCP: Add Server, choose HTTP, enter ${mcpUrl} with the ID seoskill, and pick Global so it works in every workspace. Wait until I say it is done.`,
      'Ask me to sign in with Google when VS Code opens the browser for seoskill, which creates my free seoskill.dev account. Wait until I say it is done.',
      link,
      skill,
      'Ask me to run Chat: Open Customizations, open MCP Servers and check that seoskill is running with its tools listed. If it shows an error, read it with me and fix it.',
      sites,
    ],
    end: useMcp(
      `tell me to start a new chat so the seoskill tools load, and ${newChat}`,
    ),
    summary:
      'Copilot installs the CLI, walks you through adding the hosted MCP server and signing in with Google, and checks it connects.',
    guide: { label: 'VS Code setup guide', href: '/integrations/vs-code' },
    featured: false,
  },
  {
    id: 'gemini-cli',
    label: 'Gemini CLI',
    agent: 'Gemini CLI',
    setupIn: 'Gemini CLI',
    steps: [
      install,
      `Add the hosted MCP server for every project with \`gemini mcp add --transport http --scope user seoskill ${mcpUrl}\`. Skip this if \`gemini mcp list\` already shows that URL.`,
      'Tell me to type /mcp auth seoskill in Gemini CLI and sign in with Google in the browser it opens, which creates my free seoskill.dev account. Wait until I say it is done.',
      link,
      skill,
      'Run `gemini mcp list` and check that seoskill shows as Connected. If it does not, read the error and fix it.',
      sites,
    ],
    end: useMcp(
      `tell me to restart Gemini CLI so the seoskill tools load, and ${newChat}`,
    ),
    guide: {
      label: 'Gemini CLI setup guide',
      href: '/integrations/gemini-cli',
    },
    featured: false,
  },
  {
    id: 'windsurf',
    label: 'Windsurf',
    agent: 'Devin Desktop',
    setupIn: 'Devin Desktop',
    steps: [
      install,
      `Add the hosted MCP server for every project with \`devin mcp add -s user seoskill ${mcpUrl}\`. Skip this if \`devin mcp get seoskill\` already shows that URL. If you are Cascade and cannot run devin, add \`"seoskill": { "serverUrl": "${mcpUrl}" }\` under "mcpServers" in your MCP config file instead, keep its other servers, and ask me to press refresh in the MCP menu.`,
      'Run `devin mcp login seoskill`. It opens my browser. Tell me to sign in with Google there, which creates my free seoskill.dev account, and wait until it finishes.',
      link,
      skill,
      'Run `devin mcp list` and check that seoskill is connected. If it shows Needs authentication or an error, read it and fix it.',
      sites,
    ],
    end: useMcp(
      `tell me to start a new session so the seoskill tools load, and ${newChat}`,
    ),
    guide: { label: 'Windsurf setup guide', href: '/integrations/windsurf' },
    featured: false,
  },
]

// The autopilot guides (/guides/seo-automation and one page per agent).
// Each prompt connects SEO Skill, then ends by putting the site on
// autopilot with that agent's own scheduler, as seo_next autopilot asks.
const sitesMcp =
  'Call seo_sites and ask me which site to start with. If it lists none, tell me the Google account I used needs access to a Search Console property. Its last line shows my plan and how much usage is left: tell me that in a sentence.'

const autopilotEnd = (scheduler: string, before = '') =>
  `${before}Use the seoskill MCP tools for my data. Call seo_next for the site I picked and do the step it returns: the first step writes the business context with me. Once that is saved, I want the site on autopilot. Call seo_next with autopilot true for the site, agree the cadence and what may merge on its own with me, and set up the scheduled run with ${scheduler}. Start one run straight away and show me what it opened. ${usage} A scheduled run never picks or changes my plan, buys a top-up or adds a site to the weekly site audit: it puts the question in its summary for me to answer here.`

export const autopilotSetupPrompts: SetupPrompt[] = [
  {
    id: 'openclaw',
    label: 'OpenClaw',
    agent: 'OpenClaw',
    setupIn: 'OpenClaw',
    steps: [
      `${install} Install it on the machine where the OpenClaw Gateway runs.`,
      `Add the hosted MCP server with \`openclaw mcp add seoskill --url ${mcpUrl} --transport streamable-http\`. Skip this if \`openclaw mcp status\` already lists seoskill with that URL.`,
      'Run `openclaw mcp login seoskill` while the Gateway is running. Show me the sign-in link and ask me to sign in with Google there, which creates my free seoskill.dev account. Wait until I say it is done.',
      link,
      'Run `openclaw mcp doctor seoskill --probe` and check that seoskill answers with its tools. If it does not, read the error and fix it.',
      sitesMcp,
    ],
    end: autopilotEnd(
      "an OpenClaw automation (`openclaw cron create`) in an isolated session that works in my site's repository and announces each run's summary in this chat",
    ),
    summary:
      'OpenClaw installs the CLI on the Gateway host, adds the hosted MCP server, waits while you sign in with Google and puts your site on a schedule.',
    guide: { label: 'OpenClaw SEO guide', href: '/guides/openclaw-seo' },
    featured: false,
  },
  {
    id: 'hermes',
    label: 'Hermes',
    agent: 'Hermes Agent',
    setupIn: 'Hermes Agent',
    steps: [
      `${install} Install it on the machine Hermes runs on.`,
      `Add the hosted MCP server to ~/.hermes/config.yaml: under mcp_servers, a server named seoskill with url "${mcpUrl}" and auth set to oauth. Keep every other server.`,
      'Reload MCP with /reload-mcp, or restart Hermes, so it connects to seoskill. When it gives a sign-in link, show it to me and ask me to sign in with Google, which creates my free seoskill.dev account. Wait until I say it is done.',
      link,
      'Run `hermes mcp test seoskill` and check that it lists the seoskill tools. If it fails, read the error and fix it.',
      'Check in `hermes tools` that the cron platform has the terminal, file and MCP tools, so scheduled jobs can use seoskill and work in my repository. Ask me before you change it.',
      sitesMcp,
    ],
    end: autopilotEnd(
      "a Hermes cron job (`hermes cron create`) with --workdir set to my site's repository, delivered to the chat where I talk to you",
    ),
    summary:
      'Hermes installs the CLI, adds the hosted MCP server to its config, waits while you sign in with Google and puts your site on a cron job.',
    guide: {
      label: 'Hermes Agent SEO guide',
      href: '/guides/hermes-agent-seo',
    },
    featured: false,
  },
  {
    id: 'grok-bot',
    label: 'Grok Bot',
    agent: 'your Grok Bot',
    setupIn: 'Grok Bot',
    steps: [
      `Add ${mcpUrl} as a custom MCP connector named seoskill, by URL. If you cannot add it yourself, ask me to open Connect apps in the desktop app, choose Add a custom connector, name it seoskill, pick Remote HTTPS, enter the URL and choose Add plugin.`,
      'When the Connect card appears, ask me to sign in with Google, which creates my free seoskill.dev account. Wait until I say it is done.',
      sitesMcp,
      "Check that you can hand code changes to a Cursor Cloud Agent for my site's repository. If the Cursor connection or repository is missing, tell me what to connect.",
    ],
    end: autopilotEnd(
      'a routine you own, in my time zone, that hands each code change to a Cursor Cloud Agent and posts the summary in this conversation',
    ),
    summary:
      'Your Bot adds the hosted MCP server as a custom connector, waits while you sign in with Google and turns the weekly run into a routine.',
    guide: { label: 'Grok Bot SEO guide', href: '/guides/grok-bot-seo' },
    featured: false,
  },
  {
    id: 'chatgpt-dots',
    label: 'Dots',
    agent: 'your dot',
    setupIn: 'ChatGPT',
    steps: [
      `Check whether a seoskill plugin is installed and enabled for my account. If it is not, ask me to open Plugins in ChatGPT, choose +, then Add custom MCP server, name it seoskill, enter ${mcpUrl}, choose OAuth, confirm and choose Create as a plugin, then sign in with Google, which creates my free seoskill.dev account. Wait until I say it is done.`,
      'Check that you can call the seoskill tools. If you cannot, tell me, and we use the CLI in a Codex cloud environment instead (the next step), with `seo` commands in place of the seoskill tools.',
      `Check that I have a Codex cloud environment for my site's repository. If I do not, walk me through creating one, with \`npm i -g seo\` in its setup script, an SEO_TOKEN environment variable made under Linked machines on https://seoskill.dev/account (never in this chat), and agent internet access that allows seoskill.dev and googleapis.com.`,
      sitesMcp,
    ],
    end: autopilotEnd(
      'a scheduled task you own, in my time zone, that creates a cloud coding task in that Codex environment for each code change and messages me in ChatGPT when a pull request is ready',
    ),
    summary:
      'Your dot connects the hosted MCP server, or the CLI in a Codex cloud environment, and saves the weekly run as a scheduled task.',
    guide: {
      label: 'ChatGPT dots SEO guide',
      href: '/guides/chatgpt-dots-seo',
    },
    featured: false,
  },
  {
    id: 'claude-duet',
    label: 'Claude Duet',
    agent: 'Claude Duet',
    setupIn: 'my Claude account',
    steps: [
      `Check whether my Claude account has a seoskill connector. If it does not, ask me to open claude.ai, go to Customize, then Connectors, choose Add, then Add custom connector, name it seoskill, enter ${mcpUrl}, choose Register automatically if asked, and sign in with Google, which creates my free seoskill.dev account. Wait until I say it is done.`,
      sitesMcp,
    ],
    end: autopilotEnd(
      'a scheduled task of yours that leaves each code change as a brief for me or for a Claude Code scheduled task, and messages me only when something needs my decision',
    ),
    summary:
      'Claude Duet uses the seoskill connector on your Claude account, walks you through adding it if it is missing, and schedules the weekly run.',
    guide: { label: 'Claude Duet SEO guide', href: '/guides/claude-duet-seo' },
    featured: false,
  },
  {
    id: 'claude-code-routines',
    label: 'Claude Code',
    agent: 'Claude Code',
    setupIn: 'Claude Code scheduled tasks',
    steps: [
      `Cloud scheduled tasks use the connectors on my claude.ai account, not servers added with claude mcp add. Ask me to open claude.ai/customize/connectors, choose Add custom connector, name it seoskill, enter ${mcpUrl} and sign in with Google, which creates my free seoskill.dev account. Wait until I say it is done.`,
      'Check that this session can call the seoskill tools. If it cannot, tell me to restart Claude Code with `claude --continue` so the connector loads.',
      sitesMcp,
    ],
    end: autopilotEnd(
      "a cloud scheduled task created with /schedule (or at claude.ai/code/routines), on my site's repository, with only the seoskill and GitHub connectors it needs and a start time a few minutes past the hour",
    ),
    summary:
      'Claude Code adds SEO Skill as a claude.ai connector, waits while you sign in with Google and saves the weekly run as a cloud scheduled task.',
    guide: {
      label: 'Claude Code routines guide',
      href: '/guides/claude-code-routines',
    },
    featured: false,
  },
  {
    id: 'cursor-automations',
    label: 'Cursor',
    agent: 'Cursor',
    setupIn: 'Cursor Automations',
    steps: [
      `If seoskill is not in ~/.cursor/mcp.json, add \`"seoskill": { "url": "${mcpUrl}" }\` under "mcpServers", keeping every other server, and ask me to sign in from the MCP section of Cursor's settings with Google, which creates my free seoskill.dev account. Wait until I say it is done.`,
      sitesMcp,
    ],
    end: autopilotEnd(
      "a Cursor Automation (use /automate) with a scheduled trigger, my site's repository and branch, the seoskill MCP server as a tool and pull request creation left on. Run it as me",
      'Tell me to start a new chat so the seoskill tools load, and give me a message to send there that asks you to carry on from this step. Then: ',
    ),
    summary:
      'Cursor adds the hosted MCP server, waits while you sign in with Google and creates a scheduled Automation that opens pull requests.',
    guide: {
      label: 'Cursor Automations SEO guide',
      href: '/guides/cursor-automations-seo',
    },
    featured: false,
  },
  {
    id: 'amp',
    label: 'Amp',
    agent: 'Amp',
    setupIn: 'Amp',
    steps: [
      `Add the hosted MCP server for my account with \`amp mcp remote --personal add seoskill ${mcpUrl} --auth oauth\`. Skip this if it is already in my MCP server settings on ampcode.com. If the command needs me, ask me to add it at ampcode.com/settings/mcp-servers instead.`,
      'When Amp starts the OAuth sign-in, ask me to sign in with Google, which creates my free seoskill.dev account. Wait until I say it is done.',
      sitesMcp,
    ],
    end: autopilotEnd(
      "a schedule on an orb thread in my site's project, which opens a pull request for each change and snoozes until a run needs me",
    ),
    summary:
      'Amp adds the hosted MCP server to your account, waits while you sign in with Google and puts the weekly run on a thread schedule.',
    guide: { label: 'Amp SEO guide', href: '/guides/ampcode-seo' },
    featured: false,
  },
  {
    id: 't3-code',
    label: 'T3 Code',
    agent: 'an agent in T3 Code',
    setupIn: 'T3 Code',
    steps: [
      install,
      `Add the hosted MCP server to T3 Code for every agent, as a URL server named seoskill with the URL ${mcpUrl}. Use T3 Code's own tool for MCP servers if you have it. If not, add \`"seoskill": { "url": "${mcpUrl}" }\` under "mcpServers" in ~/.t3/userdata/settings.json, keeping every other setting. Skip this if seoskill is already there.`,
      link,
      skill,
      'Ask me to run Restart agent session from the command palette so this session loads seoskill and the skill. Then ask me to choose Sign in on the seoskill notice and sign in with Google, which creates my free seoskill.dev account. If T3 Code asks for the address my browser ended on, I paste it into Finish sign-in. Wait until I say it is done.',
      'Check that you can call the seoskill tools. If you cannot, ask me what Settings, then Tools shows for seoskill and fix it with me.',
      sitesMcp,
    ],
    end: autopilotEnd(
      "a T3 Code scheduled task in my site's project, in one thread with a fresh session each run, that opens a pull request for each change. Remind me that runs only happen while the T3 Code server is on",
    ),
    summary:
      'The agent adds the hosted MCP server to T3 Code for every agent, walks you through the restart and Google sign-in, and saves the weekly run as a scheduled task.',
    guide: { label: 'T3 Code SEO guide', href: '/guides/t3-code-seo' },
    featured: false,
  },
]

/** The four prompts every setup box shows as tabs. */
export const setupPrompts = allSetupPrompts.filter((client) => client.featured)

/** The prompt for one AI client, when it can run setup itself. */
export const setupPromptFor = (id: string) =>
  [...allSetupPrompts, ...autopilotSetupPrompts].find(
    (client) => client.id === id,
  )

const keyNames = {
  dataforseo: 'DataForSEO login and password',
  ahrefs: 'Ahrefs API key',
  research: 'DataForSEO login and password, or my Ahrefs API key',
}
const keyBills = {
  dataforseo: 'DataForSEO bills',
  ahrefs: 'Ahrefs bills',
  research: 'The provider bills',
}

/** The step that has the person save a research key, never in the chat. */
export const researchKeyStep = (key: keyof typeof keyNames) =>
  `Call seo_account with connect "${key === 'research' ? 'dataforseo' : key}"${key === 'research' ? ' (or "ahrefs" if I say I use Ahrefs)' : ''} and give me the link it returns, so I can save my ${keyNames[key]} on seoskill.dev. ${keyBills[key]} my own account. Never ask me to paste a key into this chat. Wait until I say it is saved, then call seo_account to check.`

/**
 * The steps a data source's pages add to the prompt: saving a key on the
 * account page, which only the person can do, or connecting Bing.
 */
export const sourceSetupSteps = (source: Source): string[] => {
  if (source.connect === 'key')
    return [
      researchKeyStep(source.id === 'dataforseo' ? 'dataforseo' : 'ahrefs'),
    ]
  if (source.connect === 'clicky')
    return [
      'Call seo_account with connect "clicky" and give me the link it returns, so I can add my Clicky account, or one site with its site ID and sitekey, on seoskill.dev. Never ask me to paste them into this chat. Wait until I say it is saved, then call seo_account to check.',
    ]
  if (source.connect === 'bing')
    return [
      'Call seo_account with connect "bing" and give me the link it returns, so I can sign in to Bing Webmaster Tools with an account that has my site verified. To add a different Bing account, I sign out of Bing Webmaster Tools first. Wait until I say it is done, then check Bing comes through with seo_report and section bing for the site I picked.',
    ]
  return []
}

/**
 * A prompt for one task, for pages that show what the agent can do. It sets
 * SEO Skill up first when the tools are missing, and asks the person to save
 * a research key on their account when the task needs one. `crawl` adds the
 * CLI, which crawls run on.
 */
export const taskPrompt = (
  task: string,
  key?: 'dataforseo' | 'research',
  crawl = false,
) =>
  [
    'Use the seoskill MCP tools for this. If you do not have them yet, set up SEO Skill first with the prompt under "Set up SEO Skill" at https://seoskill.dev/index.md, then tell me to send this message again once the tools load.',
    ...(key
      ? [
          `This uses research data. Without my own key it runs on SEO Skill's DataForSEO account and uses my plan's usage or my free credit; with ${key === 'dataforseo' ? 'my own DataForSEO login' : 'my own DataForSEO login or Ahrefs API key'} saved on my seoskill.dev account, it runs on that instead. If a tool fails with USAGE_LIMIT, tell me and pass on the next step it gives, such as topping up, or saving my own key through seo_account with connect. Never ask me to paste a key into this chat.`,
        ]
      : []),
    ...(crawl
      ? [
          'Crawls run with the seo CLI on this machine. If `seo --version` fails, install it with `npm i -g seo`. A crawl needs no sign-in.',
        ]
      : []),
    task,
  ].join('\n\n')
