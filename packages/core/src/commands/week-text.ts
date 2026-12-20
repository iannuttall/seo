// Small text helpers the weekly summary's lines share.

// "3 Oct".
export const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

export const count = (n: number) => n.toLocaleString('en-US')
export const plural = (n: number, one: string, many = `${one}s`) =>
  `${count(n)} ${n === 1 ? one : many}`
export const list = (items: string[]) =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

// An error message that ends as a sentence.
export const sentence = (text: string) =>
  /[.!?]$/.test(text) ? text : `${text}.`

// A cited page as a Markdown link named by its path, or its host when the
// page is the home page.
export function pageLink(url: string): string {
  let name = url
  try {
    const { hostname, pathname, search } = new URL(url)
    name =
      pathname === '/' && !search
        ? hostname.replace(/^www\./, '')
        : decodeURI(pathname + search)
  } catch {}
  const short = name.length > 60 ? `${name.slice(0, 59)}…` : name
  return `[${short.replace(/[[\]]/g, '')}](${url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)})`
}
