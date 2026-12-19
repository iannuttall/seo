// What the bot guides (/bots) show from real logs. Seven days of Cloudflare
// request logs from 71 sites on one Cloudflare account, all anonymous: no
// site is named and only totals leave the study. Every request whose user
// agent claimed a bot was checked against the owner's published IP list,
// and, for Google, Ahrefs and Bing, the reverse and forward DNS check they
// document. Semrush publishes neither, so its requests count as verified
// when the address resolves to a semrush.com name and back. Cloudflare
// samples busy traffic, so counts are its estimates.
// `requests` covers every request that sent the bot's user agent; the
// status shares and robots.txt fetches cover the verified ones only.

export type BotLog = {
  sites: number
  requests: number
  verified: number
  fakeRequests: number
  fakeIps: number
  // Distinct verified addresses seen.
  ips: number
  robotsFetches: number
  // Percentages of verified requests.
  status: { ok: number; redirect: number; clientError: number }
  // The busiest site's share of all requests, in percent.
  topSiteShare: number
  // Requests on each of the seven days, oldest first, real or fake.
  perDay?: readonly number[]
}

export const LOG_STUDY = {
  sites: 71,
  days: 7,
  bots: {
    Googlebot: {
      sites: 44,
      requests: 208_766,
      verified: 207_265,
      fakeRequests: 1_501,
      fakeIps: 440,
      ips: 564,
      robotsFetches: 8_407,
      status: { ok: 68.6, redirect: 20.3, clientError: 11.1 },
      topSiteShare: 21.1,
    },
    ClaudeBot: {
      sites: 33,
      requests: 6_504_880,
      verified: 6_504_718,
      fakeRequests: 162,
      fakeIps: 8,
      ips: 216,
      robotsFetches: 1_320,
      status: { ok: 99.9, redirect: 0, clientError: 0.1 },
      topSiteShare: 99.4,
    },
    'Claude-SearchBot': {
      sites: 19,
      requests: 1_489_899,
      verified: 1_489_838,
      fakeRequests: 61,
      fakeIps: 6,
      ips: 274,
      robotsFetches: 940,
      status: { ok: 56.9, redirect: 40.6, clientError: 2.5 },
      topSiteShare: 37.5,
    },
    'Claude-User': {
      sites: 30,
      requests: 66_975,
      verified: 12_600,
      fakeRequests: 54_375,
      fakeIps: 932,
      ips: 9,
      robotsFetches: 1_359,
      status: { ok: 50.1, redirect: 36.9, clientError: 13 },
      topSiteShare: 70.4,
    },
    GPTBot: {
      sites: 27,
      requests: 218_707,
      verified: 218_567,
      fakeRequests: 140,
      fakeIps: 6,
      ips: 235,
      robotsFetches: 0,
      status: { ok: 81.3, redirect: 16.9, clientError: 1.7 },
      topSiteShare: 95.3,
    },
    'OAI-SearchBot': {
      sites: 42,
      requests: 333_469,
      verified: 333_303,
      fakeRequests: 166,
      fakeIps: 9,
      ips: 566,
      robotsFetches: 2_242,
      status: { ok: 81.4, redirect: 12.9, clientError: 5.8 },
      topSiteShare: 35.8,
    },
    'ChatGPT-User': {
      sites: 40,
      requests: 22_632,
      verified: 22_052,
      fakeRequests: 580,
      fakeIps: 81,
      ips: 1_976,
      robotsFetches: 0,
      status: { ok: 46.9, redirect: 10.8, clientError: 42.3 },
      topSiteShare: 15.1,
    },
    AhrefsBot: {
      sites: 39,
      requests: 314_583,
      verified: 314_583,
      fakeRequests: 0,
      fakeIps: 0,
      ips: 8_273,
      robotsFetches: 1_138,
      status: { ok: 87.3, redirect: 12.7, clientError: 0 },
      topSiteShare: 25.8,
    },
    AhrefsSiteAudit: {
      sites: 10,
      requests: 631,
      verified: 631,
      fakeRequests: 0,
      fakeIps: 0,
      ips: 244,
      robotsFetches: 4,
      status: { ok: 84.5, redirect: 12, clientError: 3.5 },
      topSiteShare: 77.8,
    },
    Bingbot: {
      sites: 43,
      requests: 812_772,
      verified: 812_653,
      fakeRequests: 119,
      fakeIps: 55,
      ips: 1_273,
      robotsFetches: 935,
      status: { ok: 68.4, redirect: 20.7, clientError: 10.8 },
      topSiteShare: 19.5,
      perDay: [115_156, 111_637, 109_303, 110_210, 120_449, 118_056, 127_961],
    },
    Amazonbot: {
      sites: 28,
      requests: 168_087,
      verified: 167_978,
      fakeRequests: 109,
      fakeIps: 4,
      ips: 432,
      robotsFetches: 39,
      status: { ok: 98.2, redirect: 1.8, clientError: 0 },
      topSiteShare: 90,
      perDay: [24_783, 24_853, 24_254, 23_711, 23_613, 23_436, 23_437],
    },
    'Amzn-SearchBot': {
      sites: 20,
      requests: 98_627,
      verified: 98_627,
      fakeRequests: 0,
      fakeIps: 0,
      ips: 432,
      robotsFetches: 2,
      status: { ok: 86.3, redirect: 12.6, clientError: 1.1 },
      topSiteShare: 32.2,
      perDay: [12_312, 12_460, 13_036, 14_516, 14_916, 15_663, 15_724],
    },
    // Every Semrush bot together. SemrushBot's backlink crawler sent 99.6%
    // of the requests from Semrush's names.
    'Semrush bots': {
      sites: 39,
      requests: 371_359,
      verified: 371_245,
      fakeRequests: 114,
      fakeIps: 74,
      ips: 61,
      robotsFetches: 5_692,
      status: { ok: 63.5, redirect: 25.3, clientError: 11.2 },
      topSiteShare: 15.4,
      perDay: [58_502, 60_109, 61_688, 54_017, 44_573, 43_768, 48_702],
    },
  } satisfies Record<string, BotLog>,
} as const

export type LoggedBot = keyof typeof LOG_STUDY.bots

// Cloudflare Radar, across all of Cloudflare's network. Each bot's share of
// AI crawler requests, the monthly average of Radar's weekly figures, full
// months only.
// https://radar.cloudflare.com/ai-insights
export const RADAR_AI_SHARE = [
  {
    month: 'Jan',
    Googlebot: 38.5,
    ClaudeBot: 11.3,
    GPTBot: 12.7,
    'OAI-SearchBot': 1.8,
    Bingbot: 9.9,
    Amazonbot: 4.8,
  },
  {
    month: 'Feb',
    Googlebot: 35.8,
    ClaudeBot: 10.5,
    GPTBot: 12.7,
    'OAI-SearchBot': 2.6,
    Bingbot: 9.3,
    Amazonbot: 5.2,
  },
  {
    month: 'Mar',
    Googlebot: 31.6,
    ClaudeBot: 11.9,
    GPTBot: 11.7,
    'OAI-SearchBot': 2.3,
    Bingbot: 8.3,
    Amazonbot: 4.4,
  },
  {
    month: 'Apr',
    Googlebot: 29.8,
    ClaudeBot: 11.5,
    GPTBot: 10.1,
    'OAI-SearchBot': 1.8,
    Bingbot: 8.2,
    Amazonbot: 4.7,
  },
  {
    month: 'May',
    Googlebot: 27.1,
    ClaudeBot: 9.5,
    GPTBot: 11.6,
    'OAI-SearchBot': 1.6,
    Bingbot: 8.4,
    Amazonbot: 5.3,
  },
  {
    month: 'Jun',
    Googlebot: 25,
    ClaudeBot: 19.6,
    GPTBot: 9.3,
    'OAI-SearchBot': 1.5,
    Bingbot: 7.9,
    Amazonbot: 5.5,
  },
  {
    month: 'Jul',
    Googlebot: 24.6,
    ClaudeBot: 15.6,
    GPTBot: 9.8,
    'OAI-SearchBot': 1.6,
    Bingbot: 9,
    Amazonbot: 6,
  },
  {
    month: 'Aug',
    Googlebot: 23,
    ClaudeBot: 11.3,
    GPTBot: 7.7,
    'OAI-SearchBot': 3.3,
    Bingbot: 7.4,
    Amazonbot: 8.1,
  },
  {
    month: 'Sep',
    Googlebot: 23.8,
    ClaudeBot: 11.9,
    GPTBot: 6,
    'OAI-SearchBot': 3.6,
    Bingbot: 7.1,
    Amazonbot: 6,
  },
  {
    month: 'Oct',
    Googlebot: 23.2,
    ClaudeBot: 12.6,
    GPTBot: 5.5,
    'OAI-SearchBot': 4.4,
    Bingbot: 7.4,
    Amazonbot: 4.6,
  },
  {
    month: 'Nov',
    Googlebot: 27.3,
    ClaudeBot: 11.4,
    GPTBot: 7.7,
    'OAI-SearchBot': 5.7,
    Bingbot: 7.9,
    Amazonbot: 4.1,
  },
] as const

// Cloudflare Radar's pages crawled for each visit a company's AI or search
// product referred back, over 28 days.
export const RADAR_CRAWLS_PER_REFERRAL = [
  { label: 'Perplexity', value: 3_957 },
  { label: 'OpenAI', value: 825 },
  { label: 'Anthropic', value: 455 },
  { label: 'Microsoft', value: 36.7 },
  { label: 'Google', value: 3.5 },
] as const
