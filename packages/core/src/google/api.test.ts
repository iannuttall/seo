import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { CommandError, commandErrorFrom } from '../commands/types.js'
import { type GoogleFetch, googleQueue, searchAnalyticsRows } from './api.js'

const options = { signIn: 'Reconnect.' }
const body = { startDate: '2026-11-01', endDate: '2026-11-28' }

// Answers each call with the next status in turn; a 200 returns one row.
function google(statuses: number[]): GoogleFetch & { calls: number } {
  const gfetch = Object.assign(
    async () => {
      const status = statuses[gfetch.calls++] ?? 200
      return status === 200
        ? Response.json({ rows: [{ keys: ['shoes'], clicks: 3 }] })
        : new Response('{"error":{"message":"Backend Error"}}', { status })
    },
    { calls: 0 },
  )
  return gfetch
}

// Runs a call while moving mocked timers on, so the retry pause takes no time.
async function settle<T>(run: Promise<T>): Promise<T> {
  let done = false
  const result = run.finally(() => {
    done = true
  })
  result.catch(() => {})
  while (!done) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(1_000)
  }
  return result
}

test('a Google 5xx is tried once more and the second answer is used', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const gfetch = google([503])
    const result = await settle(
      searchAnalyticsRows(gfetch, 'sc-domain:example.com', body, options),
    )
    assert.equal(gfetch.calls, 2)
    assert.equal(result.rows.length, 1)
  } finally {
    mock.timers.reset()
  }
})

test('a second 5xx fails as a Google error that reports its HTTP status and no site', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const gfetch = google([500, 503])
    const thrown = await settle(
      searchAnalyticsRows(gfetch, 'sc-domain:example.com', body, options),
    ).catch((error: unknown) => commandErrorFrom(error))
    assert.equal(gfetch.calls, 2)
    assert.ok(thrown instanceof CommandError)
    assert.equal(thrown.code, 'GOOGLE_ERROR')
    assert.equal(
      thrown.reason,
      'HTTP 503; Search Console web by query,page, 28 days, all rows, 0 filters',
    )
  } finally {
    mock.timers.reset()
  }
})

test('access, quota and input errors are not retried', async () => {
  for (const status of [400, 401, 403, 404, 429]) {
    const gfetch = google([status])
    await assert.rejects(
      searchAnalyticsRows(gfetch, 'sc-domain:example.com', body, options),
    )
    assert.equal(gfetch.calls, 1, `HTTP ${status}`)
  }
})

test('a queue sends at most its size at once, and a queued request gets its full timeout from when it is sent', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    // Google takes 44 seconds for the first two requests and 10 for the
    // third, which waits 44 seconds for a slot: 54 seconds in all, more
    // than the 45-second timeout if it counted the wait.
    const delays = [44_000, 44_000, 10_000]
    let open = 0
    let most = 0
    const gfetch: GoogleFetch = () => {
      const delay = delays.shift() ?? 0
      open += 1
      most = Math.max(most, open)
      return new Promise((resolve) =>
        setTimeout(() => {
          open -= 1
          resolve(Response.json({ rows: [{ keys: ['shoes'], clicks: 3 }] }))
        }, delay),
      )
    }
    const queued = { ...options, queue: googleQueue(2) }
    const results = await settle(
      Promise.all(
        [1, 2, 3].map(() =>
          searchAnalyticsRows(gfetch, 'sc-domain:example.com', body, queued),
        ),
      ),
    )
    assert.equal(most, 2)
    assert.deepEqual(
      results.map((result) => result.rows.length),
      [1, 1, 1],
    )
  } finally {
    mock.timers.reset()
  }
})
