import {
  boundedText,
  type JsOnlyContent,
  jsOnlyContent,
  pageText,
} from '@seo/core/commands'
import { addUnmetered } from '../usage.ts'
import { MAX_HTML_BYTES } from './extract.ts'
import type { Meter } from './meter.ts'
import { renderHtml } from './render.ts'

// Once a run, after the AI agent check and on the same key pages (the start
// page and the conversion or buyer pages): each page loaded raw and in
// Browser Run, and the text only the rendered page has. Crawlers that don't
// run JavaScript never see that text. Up to six pages, so up to six browser
// loads a site a week.

const FETCH_TIMEOUT_MS = 15_000

// content null: checked, and nothing that matters is missing. error: not
// checked, so its earlier finding stands.
export type JsOnlyPage =
  | { url: string; content: JsOnlyContent | null }
  | { url: string; error: string }

export async function checkJsOnly(
  meter: Meter,
  browser: BrowserRun | undefined,
  pages: string[],
  userAgent: string,
  gap: () => Promise<void>,
): Promise<JsOnlyPage[]> {
  const checked: JsOnlyPage[] = []
  let requests = 0
  for (const url of pages) {
    if (checked.length) await gap()
    let raw: string
    try {
      requests += 1
      const response = await fetch(url, {
        redirect: 'follow',
        headers: { 'user-agent': userAgent, accept: 'text/html' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (response.status !== 200) {
        await response.body?.cancel()
        checked.push({ url, error: `The page returned ${response.status}` })
        continue
      }
      raw = (await boundedText(response, MAX_HTML_BYTES)).slice(
        0,
        MAX_HTML_BYTES,
      )
    } catch (caught) {
      checked.push({
        url,
        error: caught instanceof Error ? caught.message : String(caught),
      })
      continue
    }
    const rendered = await renderHtml(browser, url, userAgent)
    if (rendered.browserMs > 0) {
      addUnmetered(meter, 'browser_run_ms', rendered.browserMs)
      meter.run(
        'UPDATE run SET browser_ms = browser_ms + ?',
        rendered.browserMs,
      )
    }
    if (browser) addUnmetered(meter, 'browser_run_pages', 1)
    if (rendered.kind !== 'rendered') {
      checked.push({
        url,
        error:
          rendered.kind === 'busy'
            ? 'Browser Run was busy'
            : rendered.error.slice(0, 300),
      })
      continue
    }
    checked.push({
      url,
      content: jsOnlyContent(pageText(raw), pageText(rendered.html)),
    })
  }
  meter.run(
    'UPDATE run SET js_only = ?, requests = requests + ?',
    JSON.stringify(checked),
    requests,
  )
  return checked
}

// The key pages with text that only appears after JavaScript, with the
// missing sections.
export function jsOnlyFindings(
  checked: JsOnlyPage[],
): { subject: string; details: string }[] {
  return checked
    .flatMap((page) =>
      'content' in page && page.content
        ? [{ subject: page.url, details: JSON.stringify(page.content) }]
        : [],
    )
    .sort((a, b) => a.subject.localeCompare(b.subject))
}
