import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getSeoCliPaths } from '@seo/core'

// One-time notices, each recorded by id in notices.json in the config
// folder so it is never shown twice on this machine.

const NOTICE = '0.4'

const TEXT = `SEO Skill 0.4: eight commands replace the old reports, and projects are gone: every command takes --site (run \`seo sites\` to list yours). Old command names print what to use instead.
Free hosted MCP server, nothing to install: https://seoskill.dev/docs/mcp
To stay on the old version: npm i -g seo@0.2.41
What changed: https://github.com/iannuttall/seo/blob/main/CHANGELOG.md
`

// True the first time it is called for an id on this machine, and records
// it before the notice shows. False once seen, or when the folder can't be
// read or written: a notice is never worth failing a command.
export function firstNotice(id: string): boolean {
  try {
    const marker = join(getSeoCliPaths().configDir, 'notices.json')
    const seen = existsSync(marker)
      ? (JSON.parse(readFileSync(marker, 'utf8')) as string[])
      : []
    if (seen.includes(id)) return false
    writeFileSync(marker, JSON.stringify([...seen, id]), { mode: 0o600 })
    return true
  } catch {
    return false
  }
}

// For people who used 0.2 and now run a later version, in a terminal only.
export function showUpgradeNotice(argv: string[]): void {
  if (!process.stderr.isTTY || process.env.CI) return
  if (argv.includes('--json') || argv[0] === 'mcp') return
  // Only people who used an older version have a config file already.
  if (!existsSync(getSeoCliPaths().configFile)) return
  if (firstNotice(NOTICE)) process.stderr.write(`\n${TEXT}\n`)
}
