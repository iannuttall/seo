// When DataForSEO refuses a person's own key (saved or sent as a header)
// for a reason on their DataForSEO account, such as an IP allowlist or no
// balance. The agent gets a message to pass on word for word instead of a
// provider error reported to the maintainer.

type Refusal = {
  // What is wrong, as a clause after "DataForSEO refused your key: ".
  what: string
  // What to change, as an imperative clause without a full stop.
  fix: string
}

const PANEL = 'https://app.dataforseo.com'
const LOGIN: Refusal = {
  what: 'the saved login and password are wrong',
  fix: `Copy them again from ${PANEL}/api-access`,
}
const FUNDS: Refusal = {
  what: 'your balance is empty',
  fix: `Add funds at ${PANEL}`,
}

// DataForSEO's account status codes (docs.dataforseo.com/v3/appendix/errors)
// and HTTP statuses, by the reason core gives them (dataforseo-api.ts).
const REFUSALS: Record<string, Refusal> = {
  '40100': LOGIN,
  'HTTP 401': LOGIN,
  '40104': {
    what: "your account isn't verified yet",
    fix: `Verify it at ${PANEL}`,
  },
  '40200': FUNDS,
  '40210': FUNDS,
  'HTTP 402': FUNDS,
  '40201': {
    what: 'DataForSEO paused your account',
    fix: 'Email support@dataforseo.com',
  },
  '40203': {
    what: 'you reached your spending limit',
    fix: `Raise it at ${PANEL}/api-settings`,
  },
  '40204': {
    what: 'backlink research needs the Backlinks subscription',
    fix: `Turn it on at ${PANEL}/backlinks-subscription`,
  },
  '40207': {
    what: 'your IP allowlist blocks SEO Skill, which has no fixed IP to add',
    fix: `Turn the allowlist off at ${PANEL}/api-access`,
  },
}

export function ownKeyRefusal(reason: string | undefined): Refusal | null {
  const code = reason?.match(/^dataforseo (?:list )?(\d{5}|HTTP 40[12])\b/)?.[1]
  return (code && REFUSALS[code]) || null
}

// The text the agent reads: a quote to pass on as written, then what the
// agent itself should and shouldn't do.
export function refusalMessage(refusal: Refusal): string {
  return `DataForSEO refused the person's own key. Pass this on word for word:

"DataForSEO refused your key: ${refusal.what}. ${refusal.fix}, or I can remove your key so research runs on your SEO Skill usage instead. You weren't charged."

Remove the key only if they ask (seo_account with remove "dataforseo"). Not a bug: don't send seo_feedback or retry until they've changed it.`
}
