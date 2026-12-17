// The SEO Skill spam score: the sum of every check's points, from the free
// site checks and the paid link checks, capped at 100. Bands use the cut-offs
// Moz and DataForSEO use. A run where the home page didn't load or the link
// data couldn't be read never shows the low band, because a partial check
// can't support an all-clear. Single checks that couldn't run are named.
import { glossaryFor } from '@/content/spam-score-glossary'

export type SpamLevel = 'fail' | 'warn' | 'pass' | 'info' | 'unknown'

export type SpamCheck = {
  id: string
  level: SpamLevel
  title: string
  detail: string
  points: number
  page?: string
}

export type SpamGroup = {
  id: 'site' | 'links'
  title: string
  // Why the group has no checks, when it couldn't run.
  missing?: string
  checks: SpamCheck[]
}

export type SpamBand = 'low' | 'medium' | 'high' | 'incomplete'

export type SpamScore = {
  score: number
  band: SpamBand
  sentence: string
}

export function spamScore(
  site: string,
  groups: SpamGroup[],
  complete: boolean,
): SpamScore {
  const checks = groups.flatMap((group) => group.checks)
  const score = Math.min(
    100,
    checks.reduce((sum, check) => sum + Math.max(0, check.points), 0),
  )
  const flags = checks.filter((check) => check.level === 'fail').length
  if (score >= 61)
    return {
      score,
      band: 'high',
      sentence: `${site} shows ${flags} of the practices Google’s spam policies name. Check each one before you link to it or work on it.`,
    }
  if (score >= 31)
    return {
      score,
      band: 'medium',
      sentence: `${site} has ${flags ? `${flags} serious ${flags === 1 ? 'sign' : 'signs'} and ` : ''}some traits spam sites share. Worth a closer look.`,
    }
  if (!complete)
    return {
      score,
      band: 'incomplete',
      sentence: `The checks that ran found little, but some couldn’t run, so we can’t call ${site} low risk.`,
    }
  const unknown = checks.filter((check) => check.level === 'unknown').length
  const gap = unknown
    ? ` We couldn’t run ${unknown === 1 ? 'one check' : `${unknown} checks`}, so look at ${unknown === 1 ? 'it' : 'them'} below.`
    : ''
  return {
    score,
    band: 'low',
    sentence: flags
      ? `${site} is low risk overall, with ${flags === 1 ? 'one thing' : `${flags} things`} to fix.${gap}`
      : `${site} shows none of the practices Google’s spam policies name in the pages and links we checked.${gap}`,
  }
}

const RANK: Partial<Record<SpamLevel, number>> = { fail: 0, warn: 1 }

// The Markdown prompt that hands every flagged check to the visitor's agent,
// with what it means, how to fix it and the sources from the glossary.
export function spamFixPrompt(
  site: string,
  groups: SpamGroup[],
  result: SpamScore,
): { text: string; count: number } | null {
  const items = groups
    .flatMap((group) => group.checks)
    .filter((check) => RANK[check.level] !== undefined)
    .sort(
      (a, b) =>
        (RANK[a.level] ?? 0) - (RANK[b.level] ?? 0) || b.points - a.points,
    )
  if (!items.length) return null
  const unchecked = groups.flatMap((group) => [
    ...(group.missing ? [`- ${group.title}. ${group.missing}`] : []),
    ...group.checks
      .filter((check) => check.level === 'unknown')
      .map((check) => `- ${check.title}. ${check.detail}`),
  ])
  const text = [
    `# Clear spam signals from ${site}`,
    '',
    `I ran the free spam score checker on seoskill.dev for ${site}. It scored ${result.score} out of 100 (our estimate, not a Google metric) and found ${items.length === 1 ? 'one thing' : `${items.length} things`} to fix or check, most serious first. Work through them with me.`,
    '',
    'For each item',
    '1. Confirm it on the live site and in the code first. The checker reads only a few pages, so it can be wrong.',
    '2. If it looks like a hack (hidden links, spam pages, redirects only some visitors get), find how it got in: plugins, themes, users and server files. Fix that, not only the symptom.',
    '3. Tell me what you would change and where, then make the change once I agree.',
    '4. Don’t disavow links unless we know they were bought or there is a manual action. Google ignores most junk links on its own.',
    ...items.map((check, index) => {
      const entry = glossaryFor(check.id)
      return [
        '',
        `## ${index + 1}. ${check.level === 'fail' ? 'Fix' : 'Check'} · ${check.title}`,
        '',
        check.detail,
        ...(check.page ? [`Page ${check.page}`] : []),
        ...(entry
          ? [
              '',
              `**What it is** ${entry.what}`,
              '',
              `**How to fix it** ${entry.fix}`,
              '',
              `**Sources** ${entry.sources.map((source) => `[${source.label}](${source.url})`).join(', ')}`,
            ]
          : []),
      ].join('\n')
    }),
    ...(unchecked.length
      ? [
          '',
          '## Not checked',
          '',
          'These couldn’t run, so check them by hand.',
          ...unchecked,
        ]
      : []),
  ].join('\n')
  return { text, count: items.length }
}
