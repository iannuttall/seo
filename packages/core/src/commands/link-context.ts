// What kind of page a link sits on, from its URL and title alone. A guess,
// checked in order, so a casino page that calls itself a review is spam.
export type LinkContext =
  | 'spam'
  | 'app_store'
  | 'github_list'
  | 'github'
  | 'video'
  | 'social'
  | 'forum'
  | 'podcast'
  | 'listicle'
  | 'directory'
  | 'review'
  | 'article'

const CLASSES: [Exclude<LinkContext, 'article'>, RegExp][] = [
  [
    'spam',
    /\b(casino|slots?|betting|poker|porn|xxx|escort|payday|viagra|cbd|pbn|backlinks? for sale|buy backlinks?|guest ?post(ing)? (service|sites))\b|(^|\.)(bit\.ly|tinyurl\.com|t\.co|cutt\.ly|rb\.gy|shorturl\.at)\//,
  ],
  [
    'app_store',
    /(apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoft\.com\/[a-z-]+\/store|apps\.microsoft\.com|npmjs\.com|pypi\.org|formulae\.brew\.sh|setapp\.com\/apps)/,
  ],
  ['github_list', /github\.com\/[^/]+\/[^/]*awesome|awesome[- ]/],
  ['github', /(^|\/\/)(www\.)?(github\.com|gitlab\.com)\//],
  [
    'video',
    /(^|\/\/)(www\.|m\.)?(youtube\.com|youtu\.be|vimeo\.com|loom\.com)\//,
  ],
  [
    'social',
    /(^|\/\/)(www\.|[a-z]{2}\.)?(linkedin\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|tiktok\.com|threads\.net|bsky\.app)\//,
  ],
  [
    'forum',
    /(reddit\.com|news\.ycombinator\.com|quora\.com|stackexchange\.com|stackoverflow\.com|discourse\.|community\.|forum|\/t\/|\/threads?\/)/,
  ],
  ['podcast', /(podcast|episode|spotify\.com\/episode|podcasts\.apple\.com)/],
  [
    'listicle',
    /\b(best|top \d+|\d+ best|alternatives?|vs\.?|versus|compared?|comparison|roundup)\b/,
  ],
  [
    'directory',
    /(producthunt\.com|alternativeto\.net|saashub\.com|g2\.com|capterra\.|futurepedia|theresanaiforthat|toolify|\bdirector(y|ies)\b|\/tools?\/|\/apps?\/|\/products?\/)/,
  ],
  ['review', /\breviews?\b|hands[- ]on/],
]

export function linkContext(url: string, title: string): LinkContext {
  const haystack = `${url.toLowerCase()} ${title.toLowerCase()}`
  return CLASSES.find(([, test]) => test.test(haystack))?.[0] ?? 'article'
}
