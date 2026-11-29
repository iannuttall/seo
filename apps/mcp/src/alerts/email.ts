// Every SEO Skill email in one plain layout, copied from Ian's newsletter:
// default fonts, no colours, no tables, no images, so it reads like a plain
// message in every client. Each email is written as Markdown and drawn
// here as HTML, with a matching plain-text part. No open pixel or click
// tracking.

export function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
}

// Minimal HTML to plain text: links keep their URL, and each list item
// starts a line, indented two spaces a level.
export function htmlToText(html: string): string {
  let depth = 0
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(\/?)(ul|li)\b[^>]*>/gi, (_m, close: string, tag: string) => {
      if (tag.toLowerCase() === 'ul') {
        depth += close ? -1 : 1
        return close && !depth ? '\n\n' : ''
      }
      return close ? '' : `\n${'  '.repeat(Math.max(depth - 1, 0))}- `
    })
    .replace(
      /<a\b[^>]*\bhref=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi,
      (_m, href: string, text: string) =>
        `${text.replace(/<[^>]*>/g, '').trim()} (${href})`,
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\b[^>]*>/gi, '\n---\n\n')
    .replace(/<\/(p|div|h[1-6]|pre|blockquote|tr)>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(
      /&(amp|lt|gt|quot|#39);/g,
      (_m, name: string) => ENTITIES[name] ?? '',
    )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function previewText(value: string, limit = 150): string {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text
}

// Text that is not a link. Inside double quotes, such as a question
// quoted from Search Console, a zero-width space follows each dot that
// joins two words, so inboxes do not turn words such as "a.it" into a link
// nobody wrote.
function plain(text: string): string {
  return esc(
    text.replace(/"[^"]*"/g, (quote) =>
      quote.replace(/(\w)\.(?=\p{L})/gu, '$1.\u200B'),
    ),
  )
}

// One line of Markdown: [text](url) links; everything else is text.
function inline(text: string): string {
  let out = ''
  let at = 0
  for (const match of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
    out += plain(text.slice(at, match.index))
    out += `<a href="${esc(match[2] ?? '')}">${esc(match[1] ?? '')}</a>`
    at = (match.index ?? 0) + match[0].length
  }
  return out + plain(text.slice(at))
}

// A list item and the items indented under it.
type Item = { text: string; items: Item[] }

// Inline, as inboxes ignore head styles here: no default 40px indent, so
// bullets sit at the text edge in a narrow column.
const listHtml = (items: Item[], nested = false): string =>
  `<ul style="margin:${nested ? '4px' : '14px'} 0;padding:0 0 0 18px">${items
    .map(
      (item) =>
        `<li style="margin:0 0 4px">${inline(item.text)}${item.items.length ? listHtml(item.items, true) : ''}</li>`,
    )
    .join('')}</ul>`

// The Markdown the emails use: headings, paragraphs, "- " lists with items
// nested two spaces a level, ``` code blocks and --- rules.
export function markdownToHtml(markdown: string): string {
  const out: string[] = []
  const lines = markdown.split('\n')
  let paragraph: string[] = []
  let list: Item[] = []
  const flush = () => {
    if (paragraph.length) {
      out.push(`<p>${paragraph.map(inline).join('<br>')}</p>`)
    }
    if (list.length) out.push(listHtml(list))
    paragraph = []
    list = []
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    if (line.startsWith('```')) {
      flush()
      const code: string[] = []
      for (
        index += 1;
        index < lines.length && !lines[index]?.startsWith('```');
        index += 1
      ) {
        code.push(lines[index] ?? '')
      }
      out.push(`<pre>${esc(code.join('\n'))}</pre>`)
      continue
    }
    const heading = /^(#{1,4}) (.+)$/.exec(line)
    if (heading) {
      flush()
      const level = heading[1]?.length ?? 1
      out.push(`<h${level}>${inline(heading[2] ?? '')}</h${level}>`)
    } else if (line.trim() === '---') {
      flush()
      out.push('<hr>')
    } else if (/^ *- /.test(line) && (line.startsWith('- ') || list.length)) {
      if (paragraph.length) flush()
      // Under the last item one level up, or as deep as the list goes.
      let items = list
      const depth = Math.floor(line.indexOf('-') / 2)
      for (let level = 0; level < depth && items.length; level += 1) {
        items = (items.at(-1) as Item).items
      }
      items.push({ text: line.slice(line.indexOf('-') + 2), items: [] })
    } else if (!line.trim()) {
      flush()
    } else {
      if (list.length) flush()
      paragraph.push(line)
    }
  }
  flush()
  return out.join('\n')
}

// Fills the inbox preview after the preheader, so inboxes do not add body
// copy after it. Only characters with no width: an &nbsp; here shows as a
// row of spaces after the preheader. 200 pairs is more than any inbox
// preview shows.
const PREVIEW_PADDING = '&#847;&zwnj;'.repeat(200)

// The mailing address, with zero-width spaces so clients do not link it.
const ADDRESS =
  '2\u200B0-\u200B2\u200B2 W\u200Benlock R\u200Boad, L\u200Bond\u200Bon, N\u200B1 7\u200BG\u200BU'
const ADDRESS_TEXT = '20-22 Wenlock Road, London, N1 7GU'

// links is left out of an email sent once, such as the welcome email,
// which has no alert to change or turn off.
export type Footer = {
  why: string
  links?: { prefs: string; unsubscribe: string }
}

function footerHtml(footer: Footer): string {
  const plainLink = 'color:#777!important;text-decoration:none!important'
  const actionLink =
    'color:#777!important;text-decoration:underline!important;-webkit-text-fill-color:#777!important'
  const links = footer.links
    ? `<a class="footer-link" href="${esc(footer.links.prefs)}" style="${actionLink}">Change alerts</a> or <a class="footer-link" href="${esc(footer.links.unsubscribe)}" style="${actionLink}">unsubscribe</a><br>`
    : ''
  return `<p style="margin-top:32px;color:#777;font-size:13px;line-height:1.5;font-family:Arial,Helvetica,sans-serif">${esc(footer.why)}<br>${links}<span class="footer-address" x-apple-data-detectors="false" style="${plainLink};pointer-events:none;cursor:text">${ADDRESS}</span></p>`
}

function footerText(footer: Footer): string {
  const links = footer.links
    ? `Change alerts: ${footer.links.prefs}\nUnsubscribe: ${footer.links.unsubscribe}\n`
    : ''
  return `${footer.why}\n${links}${ADDRESS_TEXT}`
}

export function layout(input: {
  title: string
  preview: string
  body: string
  footer: string
}): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>${esc(input.title)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;-webkit-text-size-adjust:100%}
h1,h2,h3,h4{font-size:14px;line-height:1.5}
a{overflow-wrap:anywhere;word-break:break-word}
code,pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;background:none;border:0;padding:0}
hr{border:0;border-top:1px solid #ccc;margin:24px 0}
.footer-link,.footer-link:link,.footer-link:visited,.footer-link:hover,.footer-link:active{color:#777!important;text-decoration:underline!important;-webkit-text-fill-color:#777!important}
.footer-address,.footer-address a{color:#777!important;text-decoration:none!important;pointer-events:none!important;cursor:text!important}
@media only screen and (max-width:600px){
body,.email-content,h1,h2,h3,h4{font-size:16px!important}
}
</style></head>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;-webkit-text-size-adjust:100%">
<div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all">${esc(input.preview)}${PREVIEW_PADDING}</div>
<div class="email-content" style="max-width:450px;margin:0;padding:0;text-align:left">
${input.body}
${input.footer}
</div>
</body></html>`
}

// One email from its Markdown: the HTML and the matching plain text.
export function renderEmail(input: {
  subject: string
  preview: string
  markdown: string
  footer: Footer
}): { html: string; text: string } {
  const body = markdownToHtml(input.markdown)
  return {
    html: layout({
      title: input.subject,
      preview: previewText(input.preview),
      body,
      footer: footerHtml(input.footer),
    }),
    text: `${htmlToText(body)}\n\n${footerText(input.footer)}`,
  }
}
