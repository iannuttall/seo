// The own-site results on /results, strongest first. Types, rules and
// the checks each entry must pass live in results.ts.
import type { ResultSite } from './results.ts'

export const ownSites: ResultSite[] = [
  {
    slug: 'seoskill-dev',
    name: 'seoskill.dev',
    url: 'https://seoskill.dev',
    heading: 'seoskill.dev grew after its free tools went live',
    summary:
      'Clicks from Google searches that don’t mention seoskill.dev reached 203 a week, Google AI Overviews and AI Mode impressions rose to 788, and Clicky visits from ChatGPT grew from 2 to 29 a week.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-07-13',
        values: [
          1, 5, 1, 2, 8, 12, 13, 10, 29, 26, 93, 43, 25, 33, 78, 64, 98, 150,
          134, 112, 203,
        ],
        from: '2026-10-12',
        to: '2026-11-30',
        sentence:
          'seoskill.dev got 203 Google clicks in the week of 30 November from searches that don’t mention it, up from 33 in the week before five more free tools went live on 21 October.',
        markers: [
          {
            date: '2026-08-08',
            text: 'The first free SEO tool pages went live, including the llms.txt generator.',
          },
          {
            date: '2026-10-21',
            text: 'Five more free tools went live, including the backlink checker and the Open Graph checker.',
          },
          {
            date: '2026-11-03',
            text: 'Pages comparing SEO Skill with other SEO tools went live.',
          },
          {
            date: '2026-11-21',
            text: 'Free AI visibility, AI Overview, query fan-out and keyword clustering tools went live.',
          },
          {
            date: '2026-11-30',
            text: 'New titles on the algorithm update checker and the GSC Wizard alternatives page.',
          },
        ],
        context:
          'These are Google’s own count of searches that don’t mention the site, so searches for SEO Skill are left out. No change is marked in the week of 21 September, and its spike came back down the week after. Google’s November core update ran from 10 to 24 November.',
      },
      {
        kind: 'weekly',
        id: 'chatgpt',
        category: 'chatgpt',
        title: 'Visits from ChatGPT',
        metric: 'Clicky visits a week from ChatGPT',
        unit: 'visits',
        start: '2026-08-03',
        values: [6, 0, 1, 1, 2, 1, 1, 3, 0, 0, 2, 3, 40, 12, 18, 10, 17, 29],
        from: '2026-10-12',
        to: '2026-11-30',
        sentence:
          'seoskill.dev got 29 Clicky visits from ChatGPT in the week of 30 November, up from 2 in the week before five more free tools went live on 21 October.',
        markers: [
          {
            date: '2026-08-08',
            text: 'The first free SEO tool pages went live, including the llms.txt generator.',
          },
          {
            date: '2026-10-21',
            text: 'Five more free tools went live, including the backlink checker and the Open Graph checker.',
          },
          {
            date: '2026-11-03',
            text: 'Pages comparing SEO Skill with other SEO tools went live.',
          },
          {
            date: '2026-11-21',
            text: 'Free AI visibility, AI Overview, query fan-out and keyword clustering tools went live.',
          },
          {
            date: '2026-11-30',
            text: 'New titles on the algorithm update checker and the GSC Wizard alternatives page.',
          },
        ],
        context:
          'Measured as visits from chatgpt.com in seoskill.dev’s own Clicky analytics, Monday to Sunday. Visits spiked to 40 in the week of 26 October after the new tools went live, stayed between 10 and 18 through November, and reached 29 in the week of 30 November. Clicky counts people who click a link in ChatGPT and send a referrer, not answers read without clicking.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Impressions in Google AI Overviews and AI Mode',
        metric: 'Impressions a week in Google AI Overviews and AI Mode',
        unit: 'impressions',
        start: '2026-07-13',
        values: [
          0, 0, 2, 5, 27, 12, 41, 37, 62, 81, 154, 123, 72, 111, 239, 226, 431,
          590, 697, 604, 788,
        ],
        from: '2026-10-12',
        to: '2026-11-30',
        sentence:
          'seoskill.dev got 788 impressions in Google AI Overviews and AI Mode in the week of 30 November, up from 111 in the week before five more free tools went live on 21 October.',
        markers: [
          {
            date: '2026-08-08',
            text: 'The first free SEO tool pages went live, including the llms.txt generator.',
          },
          {
            date: '2026-10-21',
            text: 'Five more free tools went live, including the backlink checker and the Open Graph checker.',
          },
          {
            date: '2026-11-03',
            text: 'Pages comparing SEO Skill with other SEO tools went live.',
          },
          {
            date: '2026-11-21',
            text: 'Free AI visibility, AI Overview, query fan-out and keyword clustering tools went live.',
          },
          {
            date: '2026-11-30',
            text: 'New titles on the algorithm update checker and the GSC Wizard alternatives page.',
          },
        ],
        context:
          'Clicks from Google AI Overviews and AI Mode went from 1 to 25 a week over the same weeks. Google counts these inside web search, so they are not added on top of the clicks above. Impressions fell to 604 in the week of 23 November before climbing again, and Google’s November core update ran from 10 to 24 November.',
      },
    ],
  },
  {
    slug: 'keep-md',
    name: 'keep.md',
    url: 'https://keep.md',
    heading: 'keep.md’s clicks came back with its X tools',
    summary:
      'After its X tools moved to ilo.so in August and came back in November, Google clicks from searches that don’t mention keep.md reached 16,632 a week, Google AI clicks reached 1,814, Clicky visits from ChatGPT rose from 266 to 816, and Bing clicks climbed from 23 to 60 after peaking at 113.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-06-01',
        values: [
          924, 1331, 2070, 3219, 2946, 2985, 2767, 2464, 2009, 2509, 174, 172,
          203, 232, 266, 356, 471, 429, 528, 586, 581, 571, 570, 2178, 10222,
          11587, 16632,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 16,632 Google clicks in the week of 30 November from searches that don’t mention it, up from 570 in the week before its X tools came back from ilo.so.',
        markers: [
          {
            date: '2026-08-04',
            text: 'The X tools moved from keep.md to ilo.so as a test, with redirects to their new addresses.',
          },
          {
            date: '2026-11-13',
            text: 'The X tools came back to keep.md at their old addresses, with six more from ilo.so.',
          },
        ],
        context:
          'These are Google’s own count of searches that don’t mention keep.md (16,709 total Google clicks in the week of 30 November). The tools had their own clicks on ilo.so from August, so the chart shows where that traffic landed as much as how much new traffic the move made. Google’s November core update ran from 10 to 24 November, the same weeks, and can explain part of the rise.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Clicks from Google AI Overviews and AI Mode',
        metric: 'Clicks a week from Google AI Overviews and AI Mode',
        unit: 'clicks',
        start: '2026-06-01',
        values: [
          201, 237, 306, 404, 342, 519, 418, 339, 241, 378, 61, 56, 93, 107,
          111, 149, 167, 187, 208, 211, 206, 167, 144, 324, 1381, 1303, 1814,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 1,814 clicks from Google AI Overviews and AI Mode in the week of 30 November, up from 144 in the week before its X tools came back from ilo.so.',
        markers: [
          {
            date: '2026-08-04',
            text: 'The X tools moved from keep.md to ilo.so as a test, with redirects to their new addresses.',
          },
          {
            date: '2026-11-13',
            text: 'The X tools came back to keep.md at their old addresses, with six more from ilo.so.',
          },
        ],
        context:
          'Impressions in Google AI Overviews and AI Mode went from 7,191 to 61,595 a week over the same weeks. Google counts these inside web search (16,709 total Google clicks that week), so they are not added on top of the clicks above. The jump came the same week the X tools returned from ilo.so on 13 November, and those tools had their own clicks on ilo.so from August, so the chart shows where that traffic landed as much as how much new traffic the move made. Google’s November core update ran from 10 to 24 November, the same weeks, and can explain part of the rise.',
      },
      {
        kind: 'weekly',
        id: 'chatgpt',
        category: 'chatgpt',
        title: 'Visits from ChatGPT',
        metric: 'Clicky visits a week from ChatGPT',
        unit: 'visits',
        start: '2026-06-01',
        values: [
          266, 459, 603, 270, 382, 241, 164, 121, 110, 72, 51, 61, 73, 120, 112,
          162, 102, 128, 104, 58, 251, 389, 266, 402, 686, 794, 816,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 816 Clicky visits from ChatGPT in the week of 30 November, up from 266 in the week before its X tools came back from ilo.so and above its earlier June high of 603.',
        markers: [
          {
            date: '2026-08-04',
            text: 'The X tools moved from keep.md to ilo.so as a test, with redirects to their new addresses.',
          },
          {
            date: '2026-11-13',
            text: 'The X tools came back to keep.md at their old addresses, with six more from ilo.so.',
          },
        ],
        context:
          'Measured as visits from chatgpt.com in keep.md’s own Clicky analytics, Monday to Sunday (827 total Clicky AI visits that week including 9 from Gemini and 1 from Perplexity). Visits had already climbed from 58 in mid-October to 389 in late October before the X tools returned on 13 November, and moved past the June high of 603 afterward. Clicky counts people who click a link in ChatGPT and send a referrer, not answers read without clicking.',
      },
      {
        kind: 'weekly',
        id: 'bing',
        category: 'bing',
        title: 'Bing clicks a week',
        metric: 'Bing clicks a week',
        unit: 'clicks',
        start: '2026-10-19',
        values: [12, 14, 23, 8, 73, 113, 60],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'keep.md got 60 Bing clicks in the week of 30 November, after peaking at 113 the week before, up from 23 in the week before its X tools came back from ilo.so.',
        markers: [
          {
            date: '2026-11-13',
            text: 'The X tools came back to keep.md at their old addresses, with six more from ilo.so.',
          },
        ],
        context:
          'Bing impressions rose from 1,808 to 3,083 a week over the same weeks, peaking at 4,724 in the week of 23 November. Bing Webmaster Tools lists only its top pages, grouped by week, so pages missing from Bing’s list are unknown rather than zero. Most of the Bing clicks went to the X tools moved back from ilo.so on 13 November.',
      },
    ],
  },
  {
    slug: 'indexmysite-app',
    name: 'indexmysite.app',
    url: 'https://indexmysite.app',
    heading: 'indexmysite.app’s clicks after its indexing guides went live',
    summary:
      'Weekly Google clicks climbed from 12 to 41 after its indexing guides and free tools went live, Google AI impressions rose from 12 to 68, and Bing impressions reached 134 a week.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Google clicks a week',
        metric: 'Google clicks a week',
        unit: 'clicks',
        start: '2026-09-21',
        values: [18, 32, 7, 5, 5, 12, 6, 19, 33, 35, 41],
        from: '2026-10-26',
        to: '2026-11-30',
        sentence:
          'indexmysite.app got 41 Google clicks in the week of 30 November, up from 12 in the week before its indexing guides went live on 4 November.',
        markers: [
          {
            date: '2026-11-04',
            text: 'Pages for Search Console’s indexing statuses and the indexing API, and a free Google index checker, went live.',
          },
          {
            date: '2026-11-15',
            text: 'Pages on Bing, IndexNow and indexing for AI search, and a free AI crawler checker, went live.',
          },
          {
            date: '2026-11-23',
            text: 'A new home page title and description for searches like “index your website”.',
          },
          {
            date: '2026-11-30',
            text: 'Pages on website indexers and the best URL indexers went live.',
          },
        ],
        context:
          'Impressions went from 352 to 2,208 a week over the same weeks. Google does not yet separate searches that mention this site from searches that don’t, so that split is missing here rather than zero. 41 clicks is still a small number, so one good or bad week moves the line a lot. Its first weeks in September got more clicks than October, with no change marked against them, and Google’s November core update ran from 10 to 24 November.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Impressions in Google AI Overviews and AI Mode',
        metric: 'Impressions a week in Google AI Overviews and AI Mode',
        unit: 'impressions',
        start: '2026-09-21',
        values: [1, 35, 10, 6, 4, 12, 10, 17, 44, 50, 68],
        from: '2026-10-26',
        to: '2026-11-30',
        sentence:
          'indexmysite.app got 68 impressions in Google AI Overviews and AI Mode in the week of 30 November, up from 12 in the week before its indexing guides went live on 4 November.',
        markers: [
          {
            date: '2026-11-04',
            text: 'Pages for Search Console’s indexing statuses and the indexing API, and a free Google index checker, went live.',
          },
          {
            date: '2026-11-15',
            text: 'Pages on Bing, IndexNow and indexing for AI search, and a free AI crawler checker, went live.',
          },
          {
            date: '2026-11-23',
            text: 'A new home page title and description for searches like “index your website”.',
          },
          {
            date: '2026-11-30',
            text: 'Pages on website indexers and the best URL indexers went live.',
          },
        ],
        context:
          'Clicks from Google AI Overviews and AI Mode stayed between 0 and 5 a week, which is too few to judge yet, so this chart shows impressions instead. Google counts these inside web search, so they are already included in the total above, and Google’s November core update ran from 10 to 24 November.',
      },
      {
        kind: 'weekly',
        id: 'bing',
        category: 'bing',
        title: 'Bing impressions a week',
        metric: 'Bing impressions a week',
        unit: 'impressions',
        start: '2026-10-19',
        values: [0, 8, 3, 31, 50, 96, 134],
        from: '2026-10-26',
        to: '2026-11-30',
        sentence:
          'indexmysite.app got 134 Bing impressions in the week of 30 November, up from 8 in the week before its indexing guides went live on 4 November.',
        markers: [
          {
            date: '2026-11-04',
            text: 'Pages for Search Console’s indexing statuses and the indexing API, and a free Google index checker, went live.',
          },
          {
            date: '2026-11-15',
            text: 'Pages on Bing, IndexNow and indexing for AI search, and a free AI crawler checker, went live.',
          },
          {
            date: '2026-11-23',
            text: 'A new home page title and description for searches like “index your website”.',
          },
          {
            date: '2026-11-30',
            text: 'Pages on website indexers and the best URL indexers went live.',
          },
        ],
        context:
          'Clicks from Bing stayed between 0 and 4 a week across these seven weeks, which is too few to judge yet, so this chart shows impressions instead. Bing Webmaster Tools lists only its top pages, grouped by week; pages missing from Bing’s list are unknown, not zero.',
      },
    ],
  },
  {
    slug: 'site-a',
    name: 'Site A',
    anonymous: true,
    type: 'B2C healthcare tool',
    heading: 'Site A’s clicks jumped after its main pages were rebuilt',
    summary:
      'A healthcare tool, kept anonymous here. Clicks from searches that don’t mention it reached 1,809 a week, and 797 of its 1,823 Google clicks that week came from Google AI Overviews and AI Mode.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          5, 1, 3, 0, 0, 0, 1, 36, 155, 140, 180, 191, 179, 166, 213, 372, 1471,
          1809,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'Site A got 1,809 Google clicks in the week of 30 November from searches that don’t mention it, up from 166 in the week of 2 November.',
        markers: [
          {
            date: '2026-11-21',
            text: 'The main pages were rebuilt, new tool pages went live and titles and short answers were rewritten.',
          },
          {
            date: '2026-11-26',
            text: 'New pages went live for topics competing sites ranked for.',
          },
        ],
        context:
          'These are Google’s own count of searches that don’t mention the site (1,823 total Google clicks in the week of 30 November). Clicks had already risen from 1 to 191 a week in late September with no change marked on those dates, and Google’s November core update ran from 10 to 24 November alongside the 21 November rebuild.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Clicks from Google AI Overviews and AI Mode',
        metric: 'Clicks a week from Google AI Overviews and AI Mode',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          0, 1, 0, 0, 0, 0, 0, 10, 37, 24, 39, 46, 49, 40, 72, 129, 501, 797,
        ],
        from: '2026-11-02',
        to: '2026-11-30',
        sentence:
          'Site A got 797 clicks from Google AI Overviews and AI Mode in the week of 30 November, up from 40 in the week of 2 November.',
        markers: [
          {
            date: '2026-11-21',
            text: 'The main pages were rebuilt, new tool pages went live and titles and short answers were rewritten.',
          },
          {
            date: '2026-11-26',
            text: 'New pages went live for topics competing sites ranked for.',
          },
        ],
        context:
          'Impressions in Google AI Overviews and AI Mode rose from 3,087 to 26,528 a week over the same weeks, and AI features accounted for 44% of its 1,823 Google clicks in the week of 30 November. Google counts these inside web search, so they are not added on top of the clicks above, and Google’s November core update ran from 10 to 24 November.',
      },
    ],
  },
  {
    slug: 'site-b',
    name: 'Site B',
    anonymous: true,
    type: 'B2B property compliance tool',
    heading: 'Site B’s clicks climbed after new pages went live',
    summary:
      'A property compliance tool for landlords and letting agents, kept anonymous here. Clicks from searches that don’t mention it rose from 85 to 368 a week, and 208 of its 370 Google clicks that week came from Google AI Overviews and AI Mode.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from searches that don’t mention it',
        metric: 'Google clicks a week from searches that don’t mention it',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          106, 81, 115, 100, 90, 135, 128, 135, 145, 76, 94, 85, 176, 201, 207,
          324, 289, 368,
        ],
        from: '2026-10-19',
        to: '2026-11-30',
        sentence:
          'Site B got 368 Google clicks in the week of 30 November from searches that don’t mention it, up from 85 in the week of 19 October.',
        markers: [
          {
            date: '2026-09-02',
            text: 'New pages went live and the page layout was updated.',
          },
          {
            date: '2026-10-19',
            text: 'New guide pages went live and site checks were added.',
          },
          {
            date: '2026-11-19',
            text: 'Page copy was updated and a new feature went live.',
          },
        ],
        context:
          'These are Google’s own count of searches that don’t mention the site (370 total Google clicks in the week of 30 November). Clicks fell in early October and again in the week of 23 November before reaching 368. Google’s November core update ran from 10 to 24 November.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Clicks from Google AI Overviews and AI Mode',
        metric: 'Clicks a week from Google AI Overviews and AI Mode',
        unit: 'clicks',
        start: '2026-08-03',
        values: [
          27, 20, 24, 19, 20, 55, 33, 56, 41, 20, 33, 26, 93, 112, 114, 180,
          170, 208,
        ],
        from: '2026-10-19',
        to: '2026-11-30',
        sentence:
          'Site B got 208 clicks from Google AI Overviews and AI Mode in the week of 30 November, up from 26 in the week of 19 October.',
        markers: [
          {
            date: '2026-09-02',
            text: 'New pages went live and the page layout was updated.',
          },
          {
            date: '2026-10-19',
            text: 'New guide pages went live and site checks were added.',
          },
          {
            date: '2026-11-19',
            text: 'Page copy was updated and a new feature went live.',
          },
        ],
        context:
          'Impressions in Google AI Overviews and AI Mode rose from 787 to 4,156 a week over the same weeks, and AI features accounted for 56% of its 370 Google clicks in the week of 30 November. Google counts these inside web search, so they are not added on top of the clicks above, and Google’s November core update ran from 10 to 24 November.',
      },
    ],
  },
  {
    slug: 'site-c',
    name: 'Site C',
    anonymous: true,
    type: 'UK local services lookup',
    heading: 'Site C’s share of clicks from Google AI rose to 24%',
    summary:
      'A UK local services lookup, kept anonymous here. Google AI Overviews and AI Mode brought 24% of its Google clicks in the week of 7 December, up from 14% when daily SEO Skill checks and fixes started, and its Google clicks rose from 9,640 to 20,244 a week. Both were already rising before the checks started.',
    wins: [
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Share of Google clicks from AI Overviews and AI Mode',
        metric: 'Share of Google clicks from Google AI Overviews and AI Mode',
        unit: '% of Google clicks',
        percent: true,
        start: '2026-07-06',
        values: [
          5, 6, 7, 10, 15, 16, 13, 14, 13, 16, 14, 14, 16, 12, 20, 20, 20, 20,
          20, 26, 25, 25, 24,
        ],
        from: '2026-07-06',
        to: '2026-12-07',
        sentence:
          'Google AI Overviews and AI Mode brought 24% of Site C’s Google clicks in the week of 7 December (4,934 of 20,244), up from 5% in the week of 6 July (227 of 5,030).',
        markers: [
          { date: '2026-09-21', text: 'Daily SEO checks and fixes started.' },
        ],
        context:
          'The share was already rising before the daily checks started, from 5% in early July to 14% in the week of 21 September (1,355 of 9,640). Google counts these clicks inside web search, so they are part of the clicks below, not added to them. The last weeks overlap seasonal demand and Google’s November (10 to 24 November) and December (2 to 18 December) core updates.',
      },
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from Google search',
        metric: 'Google clicks a week',
        unit: 'clicks',
        start: '2026-07-06',
        values: [
          5030, 4778, 5296, 6774, 8569, 8323, 8342, 10756, 19107, 10305, 9420,
          9640, 9402, 9100, 10242, 14006, 12481, 11332, 11031, 12986, 15646,
          18129, 20244,
        ],
        from: '2026-09-21',
        to: '2026-12-07',
        sentence:
          'Site C got 20,244 Google clicks in the week of 7 December, up from 9,640 in the week of 21 September, when the daily checks started.',
        markers: [
          { date: '2026-09-21', text: 'Daily SEO checks and fixes started.' },
        ],
        context:
          'Clicks were already rising before the checks started: from about 5,000 to 9,500 a week in the 10 weeks before, then from 9,402 to 20,244 in the 11 weeks after, with a one-week spike to 19,107 in the week of 31 August. Almost all of them come from searches that don’t mention the site (20,053 in the week of 7 December). The last weeks overlap seasonal demand and Google’s November (10 to 24 November) and December (2 to 18 December) core updates, so this chart can’t separate the checks from those.',
      },
    ],
  },
  {
    slug: 'site-d',
    name: 'Site D',
    anonymous: true,
    type: 'Local service directory',
    heading: 'Site D’s clicks rose after new local pages and guides went live',
    summary:
      'A local service directory, kept anonymous here. Google clicks rose from 465 to 1,663 a week after about 340 local area pages and two guides went live, and 817 of those clicks came from Google AI Overviews and AI Mode. The guide topics came from questions people searched for, found in Search Console with SEO Skill.',
    wins: [
      {
        kind: 'weekly',
        id: 'search',
        category: 'search',
        title: 'Clicks from Google search',
        metric: 'Google clicks a week',
        unit: 'clicks',
        start: '2026-09-14',
        values: [
          335, 284, 201, 284, 305, 296, 410, 350, 362, 473, 465, 1164, 1663,
        ],
        from: '2026-11-23',
        to: '2026-12-07',
        sentence:
          'Site D got 1,663 Google clicks in the week of 7 December, up from 465 in the week of 23 November.',
        markers: [
          {
            date: '2026-12-02',
            text: 'About 340 local area pages and two guides answering common questions went live.',
          },
        ],
        context:
          'Clicks were about 60 to 100 a day before the change and settled at about 180 a day after it. Only about two weeks of data follow the change, a weekend spike on 6 and 7 December (398 and 379 clicks) carries part of the 1,663, and Google’s December core update ran from 2 to 18 December, starting the same day the pages went live, so it was running for the whole rise. Search Console has no data for 14 September, so the first column covers six days.',
      },
      {
        kind: 'weekly',
        id: 'ai',
        category: 'ai',
        title: 'Clicks from Google AI Overviews and AI Mode',
        metric: 'Clicks a week from Google AI Overviews and AI Mode',
        unit: 'clicks',
        start: '2026-09-14',
        values: [0, 3, 19, 5, 42, 41, 75, 62, 93, 173, 212, 546, 817],
        from: '2026-11-23',
        to: '2026-12-07',
        sentence:
          'Site D got 817 clicks from Google AI Overviews and AI Mode in the week of 7 December, up from 212 in the week of 23 November.',
        markers: [
          {
            date: '2026-12-02',
            text: 'About 340 local area pages and two guides answering common questions went live.',
          },
        ],
        context:
          'Impressions in Google AI Overviews and AI Mode rose from 3,056 to 9,750 a week over the same weeks, and AI features accounted for 49% of its 1,663 Google clicks in the week of 7 December. That share had already climbed from 14% in October to 46% in the week of 23 November, before the change. Google counts these inside web search, so they are not added on top of the clicks above. The same limits apply: two weeks of data, one weekend spike and the December core update.',
      },
    ],
  },
]
