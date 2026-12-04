// Helpers shared by the site's RSS 2.0 feeds, /rss.xml and /changelog/rss.xml.

/** Escapes element text. Quotes stay as they are, since HTML readers show `&apos;` as written. */
export function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** RFC 822 date for a YYYY-MM-DD date, read as a UTC calendar day. */
export function rfc822(date: string): string {
  return new Date(`${date}T00:00:00Z`).toUTCString()
}
