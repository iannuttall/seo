// The Markdown prompt the agent readiness checker hands to the visitor's
// agent. It lists every problem and thing to check, step by step, with what
// each means, how to fix it and where the rule comes from, from the glossary.
import {
  GLOSSARY_STEPS,
  type GlossaryStep,
  glossaryFor,
} from '@/content/agent-readiness-glossary'

type Level = 'pass' | 'warn' | 'fail' | 'info' | 'unknown'

export type PromptSnapshot = {
  site: string
  checkedAt?: string
  steps: Array<{
    id: string
    title: string
    checks: Array<{
      level: Level
      title: string
      detail: string
      page?: string
    }>
  }>
}

const RANK: Partial<Record<Level, number>> = { fail: 0, warn: 1 }

export function fixPrompt(
  snapshot: PromptSnapshot,
): { text: string; count: number } | null {
  const sections: string[] = []
  const unchecked: string[] = []
  let count = 0
  for (const step of snapshot.steps) {
    const items = step.checks
      .filter((check) => RANK[check.level] !== undefined)
      .sort((a, b) => (RANK[a.level] ?? 0) - (RANK[b.level] ?? 0))
    for (const check of step.checks)
      if (check.level === 'unknown')
        unchecked.push(`- ${check.title}. ${check.detail}`)
    if (!items.length) continue
    const title = GLOSSARY_STEPS[step.id as GlossaryStep] ?? step.title
    sections.push(
      [
        `## ${title}`,
        ...items.map((check) => {
          count += 1
          const entry = glossaryFor(check.title)
          return [
            '',
            `### ${count}. ${check.level === 'fail' ? 'Fix' : 'Check'} · ${check.title}`,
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
      ].join('\n'),
    )
  }
  if (!count) return null
  const day = snapshot.checkedAt?.slice(0, 10)
  const text = [
    `# Make ${snapshot.site} easier for AI agents to use`,
    '',
    `I ran the free agent readiness checker on seoskill.dev for ${snapshot.site}${day ? ` on ${day}` : ''}. It follows an AI agent that browses, books and buys for a person through the site. It found ${count === 1 ? 'one thing' : `${count} things`} to fix or check, listed below in the order an agent meets them. Work through them with me.`,
    '',
    'For each item',
    '1. Confirm it on the live site and in the code first. The checker reads only a few pages, so it can be wrong.',
    '2. Tell me what you would change and where, then make the change once I agree.',
    '3. Never hide content from people or show agents something different from what people see.',
    '4. Ask me before you change sign-in, payments, robots.txt, firewall or CDN rules.',
    '5. Skip anything that does not fit this site, and tell me why.',
    '',
    ...sections.flatMap((section) => [section, '']),
    ...(unchecked.length
      ? ['## What the checker could not check', '', ...unchecked, '']
      : []),
    `When you are done, run the check again at https://seoskill.dev/tools/agent-readiness-checker?url=${encodeURIComponent(snapshot.site)} and tell me what changed.`,
  ].join('\n')
  return { text, count }
}
