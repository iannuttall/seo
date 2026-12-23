import { ALL, type Context, insideQuotes, type RuleInfo } from './engine.js'
import { sentenceAt, verbless, words } from './text.js'
import type { Block, BlockKind } from './types.js'

// Colons and semicolons that join two full clauses where a full stop would
// do: "You don't need to ask for it: it arrives with the step." A house
// style rule, not an AI signal: people write these about as often as models.

export const JOIN_RULES: Record<string, RuleInfo> = {
  joinedClauses: {
    id: 'joined-clauses',
    family: 'copy',
    level: 'warning',
    description:
      'A colon or semicolon that joins two full clauses: "It works differently: your agent runs the research". A colon before a list, a quotation or a label\'s value is left alone.',
  },
}

export type Mark = { block: Block; at: number; lead: string; after: string }

// Each colon inside a sentence, with the text before it in its sentence and
// all the text after it in its block. Left out: a colon that ends its block
// (it introduces a list or table), a short label with no verb ("The fix:"),
// a bold label, one before a quotation, and one inside quotes or link text,
// such as a cited title.
export function midSentenceColons(ctx: Context, kinds: BlockKind[]): Mark[] {
  const found: Mark[] = []
  for (const mark of marks(ctx, kinds, /:\s+(?=\S)/g)) {
    const { block, at, lead, after } = mark
    if (/^["'(]/.test(after)) continue
    // A short label with no verb, such as "The fix:" or "Volume and
    // difficulty:", names what follows. "Rendering isn't the problem:" is
    // a pause.
    if (words(lead).length <= 4 && verbless(lead)) continue
    // A bold label, "**Check:**" or "**The fix**:", even when the label
    // is a verb.
    const source = block.map[at] ?? -1
    if (
      /^(?:\*\*|__)/.test(ctx.doc.source.slice(source + 1, source + 3)) ||
      /(?:\*\*|__)$/.test(ctx.doc.source.slice(source - 2, source))
    ) {
      continue
    }
    found.push(mark)
  }
  return found
}

function marks(ctx: Context, kinds: BlockKind[], pattern: RegExp): Mark[] {
  const found: Mark[] = []
  for (const block of ctx.blocks(kinds)) {
    const sentences = ctx.sentences(block)
    for (const match of block.norm.matchAll(pattern)) {
      const at = match.index ?? 0
      if (block.links.some((link) => link.start <= at && link.end > at)) {
        continue
      }
      if (insideQuotes(block.norm, at, at + 1)) continue
      found.push({
        block,
        at,
        lead: block.norm.slice(sentenceAt(sentences, at).start, at),
        after: block.norm.slice(at + match[0].length),
      })
    }
  }
  return found
}

// The words from a mark to the end of its sentence, up to max characters.
export function clauseAfter(after: string, max: number): string {
  return (
    after.match(new RegExp(`^(?:[^.!?;]|[.!?](?=\\S)){0,${max}}`))?.[0] ?? ''
  ).trimEnd()
}

const PRONOUN = "(?:I|you|we|they|he|she|it|there)(?:'(?:s|re|ve|ll|d|m))?"
// "it arrives", "you sign in", "they're the ones".
const PRONOUN_CLAUSE = new RegExp(`^${PRONOUN}\\s+[a-z]`, 'i')
// Verbs that are rarely also nouns, so they show that a noun phrase before
// them is a subject.
const VERB =
  "(?:is|are|was|were|has|have|had|does|do|did|can|could|will|would|should|may|might|must|cannot|\\w+n't|says?|said|gives?|gets?|makes?|takes?|keeps?|goes|comes?|becomes?|means|seems?|finds?|sees?|sends?|tells?|wants?|lets?|adds?|knows?|brings?|puts?|turns|holds?|runs|reads|shows|asks|needs|works|starts|stops|stays|costs|pays|counts|ends|helps|uses|covers|applies|matters|includes|loads)"
const DEMONSTRATIVE = new RegExp(
  `^(?:this|that|these|those)(?:'s| (?:[\\w-]+ ){0,3}${VERB})\\b`,
  'i',
)
// A subject opens with a determiner, a capital ("Google says") or an -ing
// word ("submitting a redirect doesn't help").
const NOUN_SUBJECT = new RegExp(
  `^(?:(?:[Tt]he|[Aa]n?|[Yy]our|[Oo]ur|[Tt]heir|[Ii]ts|[Hh]is|[Hh]er|[Mm]y|[Ee]ach|[Ee]very|[Nn]o|[Ss]ome|[Mm]ost|[Mm]any|[Bb]oth|nobody|everyone|people|[a-z]+ing)\\b|[A-Z])[^,.;:]*?(?<!\\bto )\\b${VERB}\\b`,
)
// Inside a noun phrase these start a relative clause, so the verb after them
// is not the phrase's own: "the pages that are missing", "the questions
// people bring", "an index an agent can follow".
const RELATIVE =
  /^\S+(?:\s\S+)*?\s(?:that|which|who|whose|where|when|why|how|what|if|I|you|we|they|he|she|it|their|people|buyers|customers|visitors|users)\b|^(?:the|an?)\s(?:\S+\s)+?an?\b/i
// "if the page is blocked, that engine can't cite it".
const CONDITIONAL =
  /^(?:if|when|once(?! as\b)|because|since|while|although|unless|until|after|before)\s[^.;:]+,\s+(?!(?:and|or|which|what|how|who)\b)\S+/i
const COMMAND =
  /^(?:don't|do not|never|always|(?:add|ask|build|change|check|choose|compare|copy|cut|enter|fix|find|get|give|go|keep|look|make|move|open|pick|put|read|remove|rewrite|run|send|set|show|sign|start|submit|tell|test|try|turn|use|write)\s+(?:the|a|an|it|them|your|one|each|every|this|that|these|those|in|up|at|for|with|only|to))\b/i

// True when the text opens with a full clause: a subject with its own verb,
// or a command.
function clause(text: string): boolean {
  const first = text
    .replace(
      /^(?:and|but|so|then|however|therefore|instead|otherwise),?\s+/i,
      '',
    )
    .split(/[,;]\s/)[0] as string
  if (words(first).length < 2) return false
  if (PRONOUN_CLAUSE.test(first) || DEMONSTRATIVE.test(first)) return true
  if (COMMAND.test(first)) return true
  const verb = NOUN_SUBJECT.exec(first)
  if (verb && !RELATIVE.test(verb[0])) return true
  return CONDITIONAL.test(text)
}

const COUNT =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|\d+|these|following|several)\b/i

function joinsWithColon({ lead, after }: Mark): boolean {
  if (words(lead).length < 3) return false
  if (verbless(lead) && !COMMAND.test(lead) && !clause(lead)) return false
  // A lead that introduces words or an example, as a quotation mark would.
  if (
    /\b(?:say|says|said|saying|asks?|asked|wrote|writes|reads?|told|example|examples|question|site)$/i.test(
      lead,
    )
  ) {
    return false
  }
  const tail = clauseAfter(after, 400)
  const items = tail.split(/,\s/).length
  // A list: "The plan has three steps: fix the links, publish the pages,
  // and ask the authors."
  if (
    items >= 3 &&
    /,?\s(?:and|or)\s/.test(tail) &&
    (COUNT.test(lead) || COMMAND.test(tail))
  ) {
    return false
  }
  return clause(tail)
}

export function joinedClauses(ctx: Context) {
  const rule = JOIN_RULES.joinedClauses as RuleInfo
  if (ctx.level(rule) === 'off') return
  const colons = midSentenceColons(ctx, ALL).filter(joinsWithColon)
  const semicolons = marks(ctx, ALL, /;\s+(?=\S)/g).filter(({ after }) =>
    clause(clauseAfter(after, 400)),
  )
  for (const { block, at, lead, after } of [...colons, ...semicolons]) {
    const mark = block.norm[at] === ':' ? 'colon' : 'semicolon'
    ctx.hit(
      rule,
      block,
      // The last words before the mark in its sentence, from a word start.
      lead.length <= 40
        ? at - lead.length
        : block.norm.lastIndexOf(' ', at - 40) + 1,
      block.norm.length - after.length + clauseAfter(after, 60).length,
      `A ${mark} joins two full clauses here. The house style gives each its own sentence.`,
      'Use a full stop, or join the two with a plain word such as "because" or "so".',
    )
  }
}
