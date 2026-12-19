// The free tools' sign-in gate in the browser. A signed-out visitor gets one
// free run of each tool a month, lasting 30 minutes from its first use; after
// that the page opens the sign-in dialog (components/tools/ToolGate.astro).
// The server keeps the same count for tools that call /api/tools/*
// (worker/tools/tool-gate.ts); this copy shows the dialog before a request
// and covers the tools that run only in the browser. Signed-in pages send a
// short-lived pass from the account server with each tool request.

const RUN_MS = 30 * 60_000
const RUNS_KEY = 'seo_tool_runs'
const PASS_KEY = 'seo_tool_pass'
const PASS_HEADER = 'x-seo-tool-pass'
// Read by the account page's first run to link back to the tool.
export const TOOL_BACK_KEY = 'seo_tool_back'

type Runs = { month: string; runs: Record<string, number> }

const signedIn = () => /(?:^|; )seo_in=1/.test(document.cookie)
const thisMonth = () => new Date().toISOString().slice(0, 7)
const thisTool = () =>
  location.pathname.replace(/\/$/, '').split('/').pop() ?? ''

function readRuns(): Runs {
  try {
    const saved = JSON.parse(localStorage.getItem(RUNS_KEY) ?? '') as Runs
    if (saved?.month === thisMonth() && saved.runs) return saved
  } catch {}
  return { month: thisMonth(), runs: {} }
}

function writeRuns(runs: Runs): void {
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(runs))
  } catch {}
}

// Starts or continues this month's free run of the tool on this page; false
// once it has ended. Always true when signed in.
export function freeRun(): boolean {
  if (signedIn()) return true
  const runs = readRuns()
  const started = runs.runs[thisTool()]
  if (started === undefined) {
    runs.runs[thisTool()] = Date.now()
    writeRuns(runs)
    return true
  }
  return Date.now() - started < RUN_MS
}

function endFreeRun(): void {
  const runs = readRuns()
  runs.runs[thisTool()] = 0
  writeRuns(runs)
}

// The site the visitor typed, from a tool request's JSON body, to fill the
// sign-in box with.
function siteOf(body: unknown): string {
  if (typeof body !== 'string') return ''
  try {
    const value = JSON.parse(body) as Record<string, unknown>
    for (const key of [
      'site',
      'url',
      'domain',
      'target',
      'page',
      'domains',
      'urls',
    ]) {
      const field = Array.isArray(value[key]) ? value[key][0] : value[key]
      if (typeof field === 'string' && field.trim())
        return field.trim().slice(0, 200)
    }
  } catch {}
  return ''
}

export function openToolGate(site = ''): void {
  const dialog = document.querySelector<HTMLDialogElement>('[data-tool-gate]')
  if (!dialog) return
  const field = dialog.querySelector<HTMLInputElement>('input[name="site"]')
  if (field && site && !field.value) field.value = site
  if (!dialog.open) dialog.showModal()
}

// A gated tool request opens the dialog and never settles, so the tool
// behind it shows no error card. Closing the dialog reloads the page, which
// puts the tool back as it was before the click.
function gate(site: string): Promise<Response> {
  const dialog = document.querySelector<HTMLDialogElement>('[data-tool-gate]')
  if (!dialog) {
    return Promise.resolve(
      Response.json(
        { error: 'Sign in free to keep using this tool.', signIn: true },
        { status: 401 },
      ),
    )
  }
  if (!dialog.dataset.reloadOnClose) {
    dialog.dataset.reloadOnClose = 'true'
    dialog.addEventListener('close', () => location.reload(), { once: true })
  }
  openToolGate(site)
  return new Promise(() => {})
}

export function installToolGate(): void {
  const page = window as unknown as { toolGate?: boolean }
  if (page.toolGate) return
  page.toolGate = true
  const nativeFetch = window.fetch.bind(window)

  // A pass lasts 15 minutes; a fresh one is fetched a minute before then.
  // Session storage only keeps it across pages, as a best effort: when it is
  // full or blocked, the pass stays in this page's memory.
  type Pass = { pass: string; expiresAt: number }
  let held: Pass | null = null
  const pass = async (): Promise<string | null> => {
    try {
      held ??= JSON.parse(
        sessionStorage.getItem(PASS_KEY) ?? 'null',
      ) as Pass | null
    } catch {}
    if (held && held.expiresAt - Date.now() > 60_000) return held.pass
    try {
      const response = await nativeFetch('/account/tools/pass', {
        credentials: 'same-origin',
      })
      if (!response.ok) return null
      held = (await response.json()) as Pass
    } catch {
      return null
    }
    try {
      sessionStorage.setItem(PASS_KEY, JSON.stringify(held))
    } catch {}
    return held.pass
  }
  const dropPass = () => {
    held = null
    try {
      sessionStorage.removeItem(PASS_KEY)
    } catch {}
  }

  // Every tool request on the page goes through the gate, so a new tool
  // needs no code of its own. Other requests pass straight through.
  window.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      location.href,
    )
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase()
    if (
      url.origin !== location.origin ||
      !url.pathname.startsWith('/api/tools/') ||
      method !== 'POST'
    ) {
      return nativeFetch(input, init)
    }
    const site = siteOf(init?.body)
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    )
    if (signedIn()) {
      const value = await pass()
      if (value) headers.set(PASS_HEADER, value)
    } else if (!freeRun()) {
      return gate(site)
    }
    // A successful response, such as a streamed result, is returned as it
    // came; only a 401 is read.
    const response = await nativeFetch(input, { ...init, headers })
    if (response.status === 401) {
      const body = (await response
        .clone()
        .json()
        .catch(() => null)) as { signIn?: boolean } | null
      if (body?.signIn) {
        endFreeRun()
        dropPass()
        return gate(site)
      }
    }
    return response
  }

  // Tools that run only in the browser: the first touch starts the free run,
  // and once it has ended every touch opens the dialog instead.
  for (const root of document.querySelectorAll<HTMLElement>(
    '[data-browser-tool]',
  )) {
    const stop = (event: Event) => {
      if (freeRun()) return
      event.preventDefault()
      event.stopImmediatePropagation()
      openToolGate()
    }
    for (const type of [
      'pointerdown',
      'click',
      'keydown',
      'input',
      'change',
      'submit',
      'paste',
      'drop',
    ]) {
      root.addEventListener(type, stop, true)
    }
  }

  // Signing in from the dialog: the account page's first run links back here.
  const dialog = document.querySelector<HTMLDialogElement>('[data-tool-gate]')
  dialog
    ?.querySelector('form[data-signup-form]')
    ?.addEventListener('submit', () => {
      try {
        sessionStorage.setItem(
          TOOL_BACK_KEY,
          JSON.stringify({
            path: location.pathname,
            name: dialog.dataset.toolName ?? '',
          }),
        )
      } catch {}
    })
}
