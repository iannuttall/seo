import { spawnCommand } from '../spawn.js'

export type SkillInstallOutcome =
  | { status: 'installed' }
  | { status: 'failed'; error: string; cancelled?: boolean }

/**
 * Install the packaged router skill for coding agents through the skills
 * ecosystem. Used by guided setup and by `seo skill install`.
 */
export function installSeoSkill(
  options: { quiet?: boolean } = {},
): SkillInstallOutcome {
  const result = spawnCommand(
    'npx',
    ['-y', 'skills', 'add', 'iannuttall/seo'],
    {
      stdio: options.quiet ? 'ignore' : 'inherit',
    },
  )
  if (result.error) {
    return { status: 'failed', error: result.error.message }
  }
  if (result.status !== 0) {
    return {
      status: 'failed',
      error: `npx skills add exited with status ${result.status ?? 'unknown'}.`,
      // Ctrl+C at the installer's prompt: exit 130, or the signal itself.
      cancelled: result.status === 130 || result.signal === 'SIGINT',
    }
  }
  return { status: 'installed' }
}
