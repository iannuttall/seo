import type { APIRoute } from 'astro'
import { changelogMonths } from '@/content/changelog'
import { escapeXml, rfc822 } from '@/lib/rss'
import { site } from '@/lib/site'
import { canonicalUrl } from '@/lib/urls'

// The changelog's RSS 2.0 feed, built with the site: every entry, newest
// first, in the order /changelog shows them. Ian's newsletter reads it and
// treats a New entry that links to /tools/ as a free tool launch, so keep
// the category to the entry's kind.

const plain = (text: string) => text.replace(/`/g, '')

const slug = (text: string) =>
  plain(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export const GET: APIRoute = () => {
  const changelogUrl = canonicalUrl('/changelog')
  const items = changelogMonths()
    .flatMap((month) => month.entries)
    .map((entry) => {
      // Two entries can share a link, so the guid is the date and title.
      const url = entry.link
        ? `${site.url}${entry.link.href}`
        : `${changelogUrl}#${entry.date}`
      return `    <item>
      <title>${escapeXml(plain(entry.title))}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="false">changelog-${entry.date}-${slug(entry.title)}</guid>
      <description>${escapeXml(plain(entry.text))}</description>
      <category>${entry.kind}</category>
      <pubDate>${rfc822(entry.date)}</pubDate>
    </item>`
    })
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(`${site.name} changelog`)}</title>
    <link>${changelogUrl}</link>
    <description>What changed in SEO Skill, newest first: new reports, free tools, improvements and fixes.</description>
    <language>en-gb</language>
    <atom:link href="${canonicalUrl('/changelog/rss.xml')}" rel="self" type="application/rss+xml" />
${items.join('\n')}
  </channel>
</rss>
`
  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  })
}
