// Puts the setup prompt in the Markdown copy of every page, so an agent
// reading any page can set up SEO Skill. People get the setup box instead,
// whose tabs, buttons and sign-up form mean nothing in Markdown, so the box
// leaves a one-line marker in the page (setupMarker) that agentMarkdown keeps.
// After agentMarkdown has written the copies, each page's first marker becomes
// the prompt, with the box's task when it has one, and pages with no box get
// it at the end. Also fixes what the converter makes of linked cards. Keeps
// agent-routes.json's size, token and hash for each copy in step.
// llms-full.txt only loses the markers, so the prompt is not repeated once
// per page there.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {
  type AgentRouteManifest,
  renderAgentRouteManifest,
  sha256,
} from '@iannuttall/seo-graph-core'
import type { AstroIntegration } from 'astro'
import {
  promptText,
  setupPromptFor,
  setupPrompts,
  taskSetupText,
} from '../content/setup-prompts'

type Marker = { client?: string; task?: string; steps?: string[] }

const MARK = 'seoskill-setup:'
// encodeURIComponent's output, plus the backslashes Turndown may add.
const markerLine = /^.*seoskill-setup:([\w%.!~*'()\\-]+).*$/gm

/** The text a setup box leaves for the Markdown copy, in a hidden element
 * marked data-agent-markdown="only". `site` is the box's placeholder, read
 * as "my site" by an agent. */
export const setupMarker = ({
  site,
  ...marker
}: Marker & { site?: string }): string => {
  const task =
    site && marker.task ? marker.task.split(site).join('my site') : marker.task
  return MARK + encodeURIComponent(JSON.stringify({ ...marker, task }))
}

const readMarker = (encoded: string): Marker =>
  JSON.parse(decodeURIComponent(encoded.replaceAll('\\', '')))

const fence = (text: string) => `\`\`\`prompt\n${text}\n\`\`\``

const setupText = (site: string, marker: Marker = {}): string => {
  const client =
    (marker.client && setupPromptFor(marker.client)) ||
    setupPrompts.find((item) => item.id === 'other')
  if (!client) throw new Error('Missing the "Any agent" setup prompt')
  if (marker.task) {
    return [
      `Give this prompt to your AI agent. It sets up SEO Skill first if it isn't there yet, then does the task.`,
      fence(taskSetupText(client, marker.task)),
    ].join('\n\n')
  }
  const lines = [
    'Give this prompt to your AI agent to set up SEO Skill. It installs the `seo` CLI, adds the hosted MCP server, waits while you sign in with Google and checks it connects.',
    fence(promptText(client, marker.steps)),
  ]
  if (client.id === 'other') {
    const guides = setupPrompts
      .filter((item) => item.id !== 'other')
      .map((item) => `[${item.label}](${new URL(item.guide.href, site)})`)
    lines.push(
      `There are setup guides for ${guides.join(', ')} and [every other agent](${new URL(client.guide.href, site)}).`,
    )
  }
  return lines.join('\n\n')
}

// The first box gets the whole prompt. A later box adds only a task it
// hasn't given yet, since the agent is set up by then.
const placeSetup = (markdown: string, site: string): string => {
  const given = new Set<string>()
  let first = true
  const out = markdown.replace(markerLine, (_line, encoded: string) => {
    const marker = readMarker(encoded)
    if (first) {
      first = false
      if (marker.task) given.add(marker.task)
      return setupText(site, marker)
    }
    if (!marker.task || given.has(marker.task)) return ''
    given.add(marker.task)
    return `Once SEO Skill is set up, give your agent this task.\n\n${fence(marker.task)}`
  })
  return first ? `${out}\n## Set up SEO Skill\n\n${setupText(site)}\n` : out
}

// A link round a whole card comes out as "[" then the card's blocks then
// "](url)". The card keeps its text and only its label, the last line, is
// linked. A card with no short label links its heading instead.
const blockLink = /\[\n\n((?:(?!\]\()[\s\S])*?)\]\(([^)\s]+)\)/g
const fixCardLinks = (markdown: string): string =>
  markdown.replace(blockLink, (_all, inner: string, url: string) => {
    const parts = inner.trim().split(/\n{2,}/)
    const last = parts.at(-1) ?? ''
    const heading = parts.findIndex((part) => /^#{1,6} /.test(part))
    if (parts.length > 1 && !last.startsWith('#') && last.length <= 60) {
      parts[parts.length - 1] = `[${last}](${url})`
    } else if (heading >= 0) {
      parts[heading] = parts[heading].replace(
        /^(#{1,6}) (.*)$/,
        `$1 [$2](${url})`,
      )
    } else {
      parts[parts.length - 1] = `[${last}](${url})`
    }
    return `\n\n${parts.join('\n\n')}\n\n`
  })

const outsideFences = (markdown: string, fix: (text: string) => string) =>
  markdown
    .split(/(^```[\s\S]*?^```$)/m)
    .map((chunk, index) => (index % 2 ? chunk : fix(chunk)))
    .join('')

const tidy = (markdown: string, site: string): string => {
  const fixed = outsideFences(markdown, fixCardLinks)
  return `${placeSetup(fixed, site)
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`
}

export const setupPromptMarkdown = (): AstroIntegration => {
  let site = ''
  return {
    name: 'seoskill-setup-markdown',
    hooks: {
      'astro:config:done': ({ config }) => {
        site = config.site ?? ''
      },
      'astro:build:done': async ({ dir, logger }) => {
        const manifestFile = fileURLToPath(new URL('agent-routes.json', dir))
        const manifest = JSON.parse(
          await readFile(manifestFile, 'utf8'),
        ) as AgentRouteManifest
        for (const page of manifest.pages) {
          const file = fileURLToPath(new URL(page.markdownFile, dir))
          const markdown = tidy(await readFile(file, 'utf8'), site)
          await writeFile(file, markdown, 'utf8')
          page.bytes = Buffer.byteLength(markdown)
          page.tokens = Math.ceil(page.bytes / 4)
          page.sha256 = sha256(Buffer.from(markdown))
        }
        await writeFile(
          manifestFile,
          renderAgentRouteManifest(manifest.site, manifest.pages),
          'utf8',
        )
        const full = fileURLToPath(new URL('llms-full.txt', dir))
        const text = await readFile(full, 'utf8').catch(() => null)
        if (text !== null) {
          await writeFile(
            full,
            outsideFences(text, fixCardLinks)
              .replace(markerLine, '')
              .replace(/\n{3,}/g, '\n\n'),
            'utf8',
          )
        }
        logger.info(
          `Placed the setup prompt in ${manifest.pages.length} Markdown pages.`,
        )
      },
    },
  }
}
