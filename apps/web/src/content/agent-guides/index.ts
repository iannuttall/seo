// The autopilot guides, one file per agent. See types.ts.

import { amp } from './amp'
import { chatgptDots } from './chatgpt-dots'
import { claudeCodeRoutines } from './claude-code-routines'
import { claudeDuet } from './claude-duet'
import { cursorAutomations } from './cursor-automations'
import { grokBot } from './grok-bot'
import { hermes } from './hermes'
import { openclaw } from './openclaw'
import { t3Code } from './t3-code'

export type { AgentGuide, GuideStep } from './types'

export const agentGuides = [
  openclaw,
  hermes,
  grokBot,
  chatgptDots,
  claudeDuet,
  claudeCodeRoutines,
  cursorAutomations,
  amp,
  t3Code,
]

// Shown on the hub and every guide. Facts match /pricing; keep prices off.
export const usageFaq = {
  question: 'Does a scheduled run need an SEO Skill plan?',
  answer:
    'No. Search Console, Google Analytics, index checks and page checks are free, so a run that works from them uses nothing on SEO Skill. Research such as keywords, competitors and AI answers uses your plan’s usage, your free credit or your own DataForSEO key. When that runs out, the run says so and keeps going with the free tools. A plan also adds the weekly site audit, and a run never picks a plan or buys a top-up without your yes.',
}

export const agentGuideById = (id: string) => {
  const guide = agentGuides.find((item) => item.id === id)
  if (!guide) throw new Error(`No agent guide ${id}`)
  return guide
}
