// The accuracy test behind /alternatives/ahrefs-vs-semrush. Each pair is one
// of our own sites in one country, anonymised (`site` only says which pairs
// share a site): Search Console clicks for the 30 days before the test, next
// to each tool's estimate of monthly organic traffic for the same country,
// read in the same week. `queries` counts the searches Search Console showed
// for the site in 28 days, and the keyword counts are what each tool lists.
// History is monthly clicks against each tool's monthly estimate for the
// site's main country; null means the tool's plan had no figure that month.
// The raw exports and the scripts that made this file are kept outside the
// repo, since they name the sites.

export type Tool = 'ahrefs' | 'semrush' | 'dataforseo'

export type TestPair = {
  site: number
  label: string
  band: string
  real: number
  ahrefs: number
  semrush: number
  dataforseo: number
  queries: number | null
  ahrefsKeywords: number
  semrushKeywords: number
}

export type HistorySite = {
  label: string
  real: number[]
  ahrefs: (number | null)[]
  semrush: (number | null)[]
}

export type PositionCheck = {
  sites: number
  keywords: number
  inSearchConsole: number
  compared: number
  within3: number
  bands: { band: string; compared: number; within3: number }[]
}

export const testPairs: TestPair[] = [
  {
    site: 1,
    label: 'UK local services site',
    band: 'over 10,000',
    real: 74627,
    ahrefs: 8832,
    semrush: 101000,
    dataforseo: 81386,
    queries: 32449,
    ahrefsKeywords: 2135,
    semrushKeywords: 73400,
  },
  {
    site: 2,
    label: 'US SaaS tool site',
    band: 'over 10,000',
    real: 17451,
    ahrefs: 34772,
    semrush: 31187,
    dataforseo: 24323,
    queries: 14676,
    ahrefsKeywords: 1017,
    semrushKeywords: 1691,
  },
  {
    site: 3,
    label: 'US data lookup site',
    band: 'over 10,000',
    real: 11189,
    ahrefs: 1259,
    semrush: 9947,
    dataforseo: 6832,
    queries: 44561,
    ahrefsKeywords: 296,
    semrushKeywords: 57955,
  },
  {
    site: 4,
    label: 'UK pay data site',
    band: '1,000 to 10,000',
    real: 6598,
    ahrefs: 1323,
    semrush: 3682,
    dataforseo: 3167,
    queries: 12884,
    ahrefsKeywords: 296,
    semrushKeywords: 3008,
  },
  {
    site: 2,
    label: 'UK SaaS tool site',
    band: '1,000 to 10,000',
    real: 5395,
    ahrefs: 7511,
    semrush: 9013,
    dataforseo: 5622,
    queries: 8440,
    ahrefsKeywords: 304,
    semrushKeywords: 252,
  },
  {
    site: 5,
    label: 'UK local services site',
    band: '1,000 to 10,000',
    real: 4017,
    ahrefs: 218,
    semrush: 485,
    dataforseo: 247,
    queries: 4564,
    ahrefsKeywords: 46,
    semrushKeywords: 475,
  },
  {
    site: 6,
    label: 'US site',
    band: '1,000 to 10,000',
    real: 3434,
    ahrefs: 5377,
    semrush: 14202,
    dataforseo: 5503,
    queries: 14241,
    ahrefsKeywords: 723,
    semrushKeywords: 2280,
  },
  {
    site: 7,
    label: 'US reference site',
    band: '1,000 to 10,000',
    real: 3105,
    ahrefs: 1715,
    semrush: 14751,
    dataforseo: 14281,
    queries: 40741,
    ahrefsKeywords: 2461,
    semrushKeywords: 42817,
  },
  {
    site: 8,
    label: 'UK local services site',
    band: '1,000 to 10,000',
    real: 1379,
    ahrefs: 120,
    semrush: 186,
    dataforseo: 227,
    queries: 1881,
    ahrefsKeywords: 50,
    semrushKeywords: 97,
  },
  {
    site: 9,
    label: 'UK local services site',
    band: '1,000 to 10,000',
    real: 1224,
    ahrefs: 7,
    semrush: 10,
    dataforseo: 95,
    queries: 1351,
    ahrefsKeywords: 7,
    semrushKeywords: 191,
  },
  {
    site: 10,
    label: 'UK tide and weather site',
    band: '1,000 to 10,000',
    real: 1006,
    ahrefs: 616,
    semrush: 8999,
    dataforseo: 5115,
    queries: 6172,
    ahrefsKeywords: 176,
    semrushKeywords: 5112,
  },
  {
    site: 11,
    label: 'UK local services site',
    band: 'under 1,000',
    real: 892,
    ahrefs: 528,
    semrush: 2456,
    dataforseo: 4504,
    queries: 21786,
    ahrefsKeywords: 194,
    semrushKeywords: 3214,
  },
  {
    site: 3,
    label: 'UK data lookup site',
    band: 'under 1,000',
    real: 728,
    ahrefs: 21,
    semrush: 1776,
    dataforseo: 474,
    queries: 33592,
    ahrefsKeywords: 14,
    semrushKeywords: 6043,
  },
  {
    site: 12,
    label: 'US site',
    band: 'under 1,000',
    real: 643,
    ahrefs: 200,
    semrush: 1632,
    dataforseo: 196,
    queries: 3039,
    ahrefsKeywords: 54,
    semrushKeywords: 362,
  },
  {
    site: 13,
    label: 'US business directory',
    band: 'under 1,000',
    real: 457,
    ahrefs: 13,
    semrush: 89,
    dataforseo: 1086,
    queries: 5379,
    ahrefsKeywords: 29,
    semrushKeywords: 5595,
  },
  {
    site: 14,
    label: 'US business directory',
    band: 'under 1,000',
    real: 324,
    ahrefs: 101,
    semrush: 342,
    dataforseo: 1551,
    queries: 12342,
    ahrefsKeywords: 90,
    semrushKeywords: 2454,
  },
  {
    site: 15,
    label: 'US SaaS tool site',
    band: 'under 1,000',
    real: 302,
    ahrefs: 973,
    semrush: 2259,
    dataforseo: 4682,
    queries: 6567,
    ahrefsKeywords: 314,
    semrushKeywords: 1288,
  },
  {
    site: 16,
    label: 'US reference site',
    band: 'under 1,000',
    real: 295,
    ahrefs: 89,
    semrush: 513,
    dataforseo: 339,
    queries: 1527,
    ahrefsKeywords: 44,
    semrushKeywords: 443,
  },
  {
    site: 17,
    label: 'US tide and weather site',
    band: 'under 1,000',
    real: 262,
    ahrefs: 352,
    semrush: 3758,
    dataforseo: 3362,
    queries: 15906,
    ahrefsKeywords: 241,
    semrushKeywords: 16110,
  },
  {
    site: 7,
    label: 'UK reference site',
    band: 'under 1,000',
    real: 237,
    ahrefs: 77,
    semrush: 3705,
    dataforseo: 3459,
    queries: 24191,
    ahrefsKeywords: 44,
    semrushKeywords: 6753,
  },
  {
    site: 17,
    label: 'UK tide and weather site',
    band: 'under 1,000',
    real: 148,
    ahrefs: 55,
    semrush: 2617,
    dataforseo: 3340,
    queries: 7754,
    ahrefsKeywords: 33,
    semrushKeywords: 4139,
  },
  {
    site: 18,
    label: 'US data lookup site',
    band: 'under 1,000',
    real: 146,
    ahrefs: 1786,
    semrush: 27313,
    dataforseo: 2926,
    queries: 43342,
    ahrefsKeywords: 305,
    semrushKeywords: 89052,
  },
  {
    site: 19,
    label: 'US data lookup site',
    band: 'under 1,000',
    real: 130,
    ahrefs: 27,
    semrush: 730,
    dataforseo: 158,
    queries: 6456,
    ahrefsKeywords: 23,
    semrushKeywords: 3490,
  },
  {
    site: 20,
    label: 'US site',
    band: 'under 1,000',
    real: 115,
    ahrefs: 9,
    semrush: 1132,
    dataforseo: 167,
    queries: 4060,
    ahrefsKeywords: 4,
    semrushKeywords: 525,
  },
  {
    site: 1,
    label: 'US local services site',
    band: 'under 1,000',
    real: 97,
    ahrefs: 2,
    semrush: 7,
    dataforseo: 21,
    queries: 3119,
    ahrefsKeywords: 6,
    semrushKeywords: 53,
  },
  {
    site: 21,
    label: 'US SaaS tool site',
    band: 'under 1,000',
    real: 85,
    ahrefs: 166,
    semrush: 65,
    dataforseo: 50,
    queries: 4089,
    ahrefsKeywords: 11,
    semrushKeywords: 327,
  },
  {
    site: 22,
    label: 'US tide and weather site',
    band: 'under 1,000',
    real: 74,
    ahrefs: 36,
    semrush: 2047,
    dataforseo: 447,
    queries: 5800,
    ahrefsKeywords: 66,
    semrushKeywords: 6090,
  },
  {
    site: 15,
    label: 'UK SaaS tool site',
    band: 'under 1,000',
    real: 70,
    ahrefs: 172,
    semrush: 935,
    dataforseo: 769,
    queries: 3547,
    ahrefsKeywords: 70,
    semrushKeywords: 203,
  },
  {
    site: 23,
    label: 'UK data lookup site',
    band: 'under 1,000',
    real: 66,
    ahrefs: 0,
    semrush: 4,
    dataforseo: 6,
    queries: 243,
    ahrefsKeywords: 0,
    semrushKeywords: 39,
  },
]

export const historyMonths: string[] = [
  '2025-12',
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
]

export const historySites: HistorySite[] = [
  {
    label: 'UK local services site',
    real: [0, 0, 0, 0, 0, 3267, 18278, 23078, 41455, 49040, 47217, 55998],
    ahrefs: [0, 0, 0, 0, 0, 93, 358, 959, 2300, 4151, 3704, 4823],
    semrush: [0, 0, 0, 0, 0, 2582, 10190, 20939, 30331, 53915, 61507, 85932],
  },
  {
    label: 'US reference site A',
    real: [
      14477, 36045, 29944, 28432, 20195, 18309, 12137, 8446, 9681, 14152, 14258,
      7621,
    ],
    ahrefs: [
      16417, 14493, 14906, 17738, 13207, 10547, 12258, 9000, 6877, 8607, 13421,
      8011,
    ],
    semrush: [
      35956, 44219, 44889, 49621, 42848, 37614, 35905, 43583, 34453, 31874,
      38581, 19330,
    ],
  },
  {
    label: 'US data lookup site A',
    real: [
      11796, 7539, 7124, 7103, 6757, 10270, 14821, 18595, 21457, 17470, 16761,
      12618,
    ],
    ahrefs: [2676, 1076, 882, 672, 525, 777, 874, 873, 811, 3718, 769, 255],
    semrush: [
      2752, 1738, 873, 995, 1079, 1122, 1348, 1587, 1467, 26782, 7193, 10314,
    ],
  },
  {
    label: 'US SaaS tool site A',
    real: [89, 101, 93, 86, 181, 657, 1175, 2531, 10423, 15337, 8160, 3596],
    ahrefs: [40, 32, 27, 47, 69, 243, 376, 566, 3461, 12866, 9252, 3573],
    semrush: [40, 29, 40, 47, 85, 251, 623, 1244, 7249, 14710, 9071, 3987],
  },
  {
    label: 'US SaaS tool site B',
    real: [0, 0, 0, 22, 8, 166, 2289, 4015, 1440, 258, 275, 6410],
    ahrefs: [0, 0, 0, 0, 0, 5, 268, 1480, 1431, 425, 244, 4533],
    semrush: [0, 0, 0, 1, 1, 243, 5565, 2629, 1029, 211, 143, 34115],
  },
  {
    label: 'US tide and weather site A',
    real: [415, 509, 658, 1049, 1193, 1425, 2425, 2096, 836, 886, 415, 196],
    ahrefs: [883, 1261, 1431, 1172, 857, 1194, 1560, 1919, 1434, 672, 367, 214],
    semrush: [
      4150, 5003, 3691, 3551, 4258, 3479, 3019, 3102, 2383, 2725, 2815, 2505,
    ],
  },
  {
    label: 'US tide and weather site B',
    real: [28, 66, 69, 72, 96, 136, 885, 2278, 2395, 2288, 1286, 483],
    ahrefs: [17, 23, 19, 27, 27, 29, 181, 1502, 1960, 2744, 2344, 1170],
    semrush: [50, 59, 45, 74, 89, 90, 485, 1652, 4199, 5218, 4549, 3984],
  },
  {
    label: 'US business directory',
    real: [0, 0, 0, 0, 514, 2319, 1980, 127, 759, 1143, 743, 696],
    ahrefs: [0, 0, 0, 0, 14, 178, 130, 101, 43, 69, 127, 183],
    semrush: [0, 0, 0, 0, 156, 191, 71, 38, 68, 192, 236, 385],
  },
  {
    label: 'UK pay data site',
    real: [0, 0, 0, 0, 0, 6, 3, 4, 10, 118, 723, 2519],
    ahrefs: [0, 0, 0, 0, 0, 0, 0, 0, 0, 178, 64, 123],
    semrush: [0, 0, 0, 0, 0, 0, 0, 3, 2, 5121, 336, 1180],
  },
  {
    label: 'US data lookup site B',
    real: [157, 61, 67, 75, 45, 65, 46, 52, 45, 75, 82, 594],
    ahrefs: [3, 1, 0, 0, 0, 0, 0, 7, 8, 69, 25, 606],
    semrush: [8, 7, 0, 0, 0, 17, 19, 124, 113, 608, 1027, 19531],
  },
  {
    label: 'US reference site B',
    real: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 279, 709],
    ahrefs: [
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    semrush: [183, 188, 197, 250, 467, 312, 215, 456, 361, 271, 405, 474],
  },
  {
    label: 'US data lookup site C',
    real: [26, 25, 28, 34, 37, 18, 19, 51, 64, 42, 67, 98],
    ahrefs: [1, 1, 1, 1, 0, 0, 0, 2, 2, 20, 6, 10],
    semrush: [0, 0, 0, 0, 0, 1, 1, 17, 8, 26, 41, 148],
  },
]

// Each tool's top 100 keywords by its own traffic estimate, for 8 sites, checked
// against Search Console's average position for the same search and country
// over 28 days. Positions are compared only where the search had at least 10
// impressions. Bands are Search Console's position.
export const positionCheck: Record<'ahrefs' | 'semrush', PositionCheck> = {
  ahrefs: {
    sites: 8,
    keywords: 785,
    inSearchConsole: 662,
    compared: 454,
    within3: 265,
    bands: [
      { band: 'top3', compared: 41, within3: 37 },
      { band: '4-10', compared: 339, within3: 214 },
      { band: '11-20', compared: 65, within3: 14 },
      { band: '21+', compared: 9, within3: 0 },
    ],
  },
  semrush: {
    sites: 8,
    keywords: 753,
    inSearchConsole: 529,
    compared: 330,
    within3: 173,
    bands: [
      { band: 'top3', compared: 18, within3: 18 },
      { band: '4-10', compared: 235, within3: 135 },
      { band: '11-20', compared: 47, within3: 18 },
      { band: '21+', compared: 30, within3: 2 },
    ],
  },
}

export const toolNames: Record<Tool, string> = {
  ahrefs: 'Ahrefs',
  semrush: 'Semrush',
  dataforseo: 'DataForSEO',
}

/** How far an estimate is from the real number, as a multiple: 2 is double or half. */
export const missFactor = (estimate: number, real: number) => {
  const ratio = Math.max(estimate, 1) / real
  return ratio >= 1 ? ratio : 1 / ratio
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Spearman rank correlation, ties broken by position so input order is stable. */
const rankCorrelation = (a: number[], b: number[]) => {
  const ranks = (values: number[]) => {
    const order = values
      .map((value, index) => ({ value, index }))
      .sort((x, y) => x.value - y.value || x.index - y.index)
    const result: number[] = []
    order.forEach((item, rank) => {
      result[item.index] = rank
    })
    return result
  }
  const ra = ranks(a)
  const rb = ranks(b)
  const n = a.length
  const sum = ra.reduce(
    (total, rank, index) => total + (rank - rb[index]) ** 2,
    0,
  )
  return 1 - (6 * sum) / (n * (n * n - 1))
}

/** Accuracy of one tool's traffic estimates across the test pairs. */
export function trafficAccuracy(tool: Tool, pairs: TestPair[] = testPairs) {
  const within2x = pairs.filter(
    (pair) => missFactor(pair[tool], pair.real) <= 2,
  ).length
  const over = pairs.filter((pair) => pair[tool] > pair.real * 2).length
  const under = pairs.filter((pair) => pair[tool] * 2 < pair.real).length
  return {
    pairs: pairs.length,
    within2x,
    over,
    under,
    medianShare: median(
      pairs.map((pair) => Math.max(pair[tool], 1) / pair.real),
    ),
    total: pairs.reduce((sum, pair) => sum + pair[tool], 0),
    rankCorrelation: rankCorrelation(
      pairs.map((pair) => pair.real),
      pairs.map((pair) => pair[tool]),
    ),
  }
}

/** Pairs where one tool came closer than the other, by the size of the miss. */
export function closerCount(first: Tool, second: Tool) {
  let a = 0
  let b = 0
  for (const pair of testPairs) {
    const missA = missFactor(pair[first], pair.real)
    const missB = missFactor(pair[second], pair.real)
    if (missA < missB) a++
    else if (missB < missA) b++
  }
  return { [first]: a, [second]: b } as Record<Tool, number>
}

/**
 * Keywords the tool lists for a site, per Search Console query the site had,
 * as the median across pairs. It divides two counts and doesn't check that
 * the keywords are the site's real queries.
 */
export function keywordShare(tool: 'ahrefs' | 'semrush') {
  const key = tool === 'ahrefs' ? 'ahrefsKeywords' : 'semrushKeywords'
  const shares = testPairs
    .filter((pair) => (pair.queries ?? 0) >= 200)
    .map((pair) => pair[key] / (pair.queries as number))
  return { pairs: shares.length, median: median(shares) }
}

/**
 * How many keywords Semrush lists for each one Ahrefs lists, as the median
 * across pairs. Counts only, so it says nothing about which keywords are real.
 */
export function keywordRatio() {
  return median(
    testPairs
      .filter((pair) => pair.ahrefsKeywords > 0)
      .map((pair) => pair.semrushKeywords / pair.ahrefsKeywords),
  )
}

/**
 * Months where real clicks rose or fell by at least a quarter, from a month
 * with at least 50 clicks, and how often the tool's estimate moved the same way.
 */
export function trendMatches(tool: 'ahrefs' | 'semrush') {
  let moves = 0
  let matched = 0
  for (const site of historySites) {
    for (let index = 1; index < site.real.length; index++) {
      const before = site.real[index - 1]
      const after = site.real[index]
      if (before < 50 || Math.abs(after - before) / before < 0.25) continue
      const was = site[tool][index - 1]
      const now = site[tool][index]
      if (!was || now === null) continue
      moves++
      if (after > before === now > was) matched++
    }
  }
  return { moves, matched }
}

export const sitesTested = new Set(testPairs.map((pair) => pair.site)).size
export const clicksCompared = testPairs.reduce(
  (sum, pair) => sum + pair.real,
  0,
)
