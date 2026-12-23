import { type Context, PROSE } from './engine.js'
import type { Sentence } from './types.js'

// Words and phrases from the rules that are fine when they are a name or
// meant literally: Jennifer Garner, a door key that unlocks, robust standard
// errors.

// Text before a word that starts a sentence, a heading or a quote, where a
// capital letter says nothing about whether the word is a name.
const SENTENCE_START = /(?:^|[.!?:;"\u201c'\u2018([\u2013\u2014-])$/

// Matches that the document's prose capitalises mid-sentence, in lower case,
// such as the company Profound. They are names there, so they are names
// everywhere in the document, including in a heading or title. Headings are
// not read for names, because Title Case capitalises every word.
export function capitalisedNames(
  ctx: Context,
  patterns: RegExp[],
): Set<string> {
  const names = new Set<string>()
  for (const block of ctx.blocks(PROSE)) {
    for (const pattern of patterns) {
      for (const found of block.norm.matchAll(pattern)) {
        const first = found[0][0] ?? ''
        if (first === first.toLowerCase()) continue
        const raw = block.norm.slice(0, found.index ?? 0)
        if (/\n\s*$/.test(raw) || SENTENCE_START.test(raw.trimEnd())) continue
        names.add(found[0].toLowerCase())
      }
    }
  }
  return names
}

type Literal = {
  match: RegExp
  // Any one of these that fits makes the use literal. before and after are
  // tested on the words around the match in its sentence.
  before?: RegExp
  after?: RegExp
  sentence?: RegExp
  // Rules out the literal reading, such as "tapestry of cultures".
  unless?: RegExp
}

const LITERAL: Literal[] = [
  {
    match: /^unlock/i,
    after:
      /^(?:\s[\w'-]+){0,3}\s(?:doors?|gates?|phones?|iphones?|screens?|cars?|bikes?|house|office|safe|cabinet|drawers?|padlocks?|bootloader|sim|pdfs?)\b|^[^,;:]*\swith (?:a|an|the|this|that|my|your|his|her|their) (?:[\w-]+ )?(?:key|passcode|password|pin|fingerprint)\b/i,
    // "unlock the door to growth"
    unless: /\bdoors? to\b|\bnew doors?\b/i,
  },
  {
    match: /^robust/i,
    after:
      /^(?:\s[\w-]+)?\s(?:standard errors?|estimat\w+|regressions?|statistics|variance|covariance|optimi[sz]ation|control theory|principle|wooden|steel)\b|^\s(?:to|against) (?:[\w-]+ )?(?:outliers|noise|heteroskedasticity|missing (?:data|values))\b/i,
  },
  {
    match: /^seamless/i,
    after:
      /^(?:\s[\w-]+)?\s(?:loops?|tiles?|textures?|patterns?|tubes?|tubing|pipes?|gutters?|leggings|knit\w*|steel)\b/i,
  },
  {
    // The noun: bargaining power, debt or a longer bar, where "use" would
    // not fit.
    match: /^leverage$/i,
    before:
      /\b(?:more|less|much|any|some|no|enough|only|little|have|has|had|of|for|huge|financial|operating|negotiating|bargaining)$/i,
    unless: /^\s(?:the|our|your|a|an|this|that|their|its|existing)\b/i,
  },
  {
    match: /^realms?$/i,
    sentence: /\b(?:kings?|queens?|princes?|crown|throne|knights?|medieval)\b/i,
    unless: /^\sthat\b/i,
  },
  {
    match: /tapestry$/i,
    sentence:
      /\b(?:museum|weavers?|wove|loom|wool|hangs?|hung|hanging|auction|embroider\w+|bayeux|medieval|sewn)\b/i,
    unless: /^\sof\b/i,
  },
  {
    match: /^embark/i,
    after: /^\s(?:at|from)\b/i,
    sentence: /\b(?:boats?|ships?|ferry|pier|port|aboard|passengers?)\b/i,
    unless:
      /^\s(?:up)?on (?:a|an|the|this|your|our|their) (?!(?:[\w-]+ )?(?:boat|ship|ferry|cruise))/i,
  },
  { match: /^level up$/i, before: /\b(?:a|the|one|two|next|each|every)$/i },
  {
    match: /^let's dive in/i,
    sentence: /\b(?:pool|sea|lake|ocean|shallow|bay|water|snorkels?)\b/i,
  },
  {
    match: /^buckle up$/i,
    after: /^\s(?:the|your|his|her|my|their)\b/i,
    sentence: /\b(?:seat ?belts?|car|engine|driver|driving|toddler)\b/i,
  },
  {
    match: /^at its core$/i,
    sentence:
      /\b(?:planets?|earth|stars?|iron|molten|pear|apple core|temperatures?|magma)\b/i,
  },
  {
    match: /double-edged sword$/i,
    sentence:
      /\b(?:bronze|skeleton|shields?|blades?|buried|museum|steel|medieval|forged)\b/i,
  },
  {
    match: /^secret sauce$/i,
    sentence:
      /\b(?:tastes?|mayo|mayonnaise|burgers?|pickles?|ketchup|recipe)\b/i,
  },
  {
    match: /^the power of$/i,
    after:
      /^\s(?:\d|(?:two|three|ten|attorney|veto)\b|the (?:motor|engine)\b)/i,
  },
  {
    match: /^here's the thing$/i,
    after:
      /^\s(?:I|you|he|she|we|they) (?:bought|left|ordered|made|found|wanted|lost|sent|asked for)\b/i,
  },
]

// True when the words around a match show it is meant literally.
export function literalUse(
  text: string,
  start: number,
  end: number,
  sentence: Sentence,
): boolean {
  const words = text.slice(start, end)
  for (const entry of LITERAL) {
    if (!entry.match.test(words)) continue
    const after = text.slice(end, sentence.end)
    if (entry.unless?.test(after)) continue
    if (
      entry.after?.test(after) ||
      entry.before?.test(text.slice(sentence.start, start).trimEnd()) ||
      entry.sentence?.test(sentence.text)
    ) {
      return true
    }
  }
  return false
}
