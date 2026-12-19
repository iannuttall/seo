import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { account, bingCallback } from './account.ts'
import { freshAccess } from './google.ts'
import { seal } from './seal.ts'
import { accountsOf } from './store.ts'

// Bing's token endpoint as it behaves: every refresh returns a new refresh
// token, but only the token from the sign-in works for the next refresh.
// https://learn.microsoft.com/en-us/answers/questions/5659086

const SEAL_KEY = Buffer.alloc(32, 7).toString('base64')

type Row = {
  provider: 'bing'
  subject: string
  label: string
  refresh: string
  access: string | null
  access_exp: number
}

// Just enough of D1 for accountsOf and saveAccess on one account row.
function fakeDb(row: Row) {
  return {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async all() {
              return { results: [{ ...row }] }
            },
            async run() {
              assert.match(sql, /^UPDATE accounts SET/)
              row.access = args[0] as string
              row.access_exp = args[1] as number
              if (/refresh = \?/.test(sql)) row.refresh = args[2] as string
              return {}
            },
          }
        },
      }
    },
  }
}

test('a Bing account keeps refreshing after Bing sends a new refresh token', async () => {
  const original = 'refresh-from-sign-in'
  const row: Row = {
    provider: 'bing',
    subject: 's1',
    label: 'example.com',
    refresh: await seal(SEAL_KEY, { k: 'secret', value: original }),
    access: await seal(SEAL_KEY, { k: 'secret', value: 'expired-access' }),
    access_exp: Date.now() - 1,
  }
  const env = {
    PUBLIC_URL: 'https://seoskill.example',
    SEAL_KEY,
    BING_CLIENT_ID: 'client',
    BING_CLIENT_SECRET: 'secret',
    DB: fakeDb(row),
  } as unknown as Env

  let issued = 0
  const sent: string[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    const body = new URLSearchParams(String(init.body))
    sent.push(body.get('refresh_token') ?? '')
    if (body.get('refresh_token') !== original) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 })
    }
    issued += 1
    return Response.json({
      access_token: `access-${issued}`,
      expires_in: 3599,
      refresh_token: `rotated-${issued}`,
    })
  }) as typeof fetch
  try {
    for (const expected of ['access-1', 'access-2', 'access-3']) {
      const [account] = await accountsOf(env, 'u1')
      assert.ok(account)
      account.accessExp = Date.now() - 1
      assert.equal((await freshAccess(env, account)).token, expected)
    }
  } finally {
    globalThis.fetch = realFetch
  }
  assert.deepEqual(sent, [original, original, original])
  const [account] = await accountsOf(env, 'u1')
  assert.equal(account?.refresh, original)
  assert.equal(account?.access, 'access-3')
})

// Bing blocks this server, so a sign-in cannot list its sites and every
// link once got the same name, which made each new link replace the first.
test('a second Bing sign-in adds an account, and Reconnect replaces only its own', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
    CREATE TABLE accounts (provider TEXT NOT NULL, subject TEXT NOT NULL,
      user_id TEXT NOT NULL, label TEXT NOT NULL, refresh TEXT NOT NULL,
      access TEXT, access_exp INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, PRIMARY KEY (provider, subject));
    INSERT INTO users VALUES ('u1', 1);`)
  // Just enough of D1 over SQLite.
  const DB = {
    prepare(sql: string) {
      const statement = db.prepare(sql)
      let args: never[] = []
      const bound = {
        bind(...values: never[]) {
          args = values
          return bound
        },
        first: async () => statement.get(...args) ?? null,
        all: async () => ({ results: statement.all(...args) }),
        run: async () => ({
          meta: { changes: Number(statement.run(...args).changes) },
        }),
      }
      return bound
    },
  }
  const env = {
    PUBLIC_URL: 'https://seoskill.example',
    SEAL_KEY,
    BING_CLIENT_ID: 'client',
    BING_CLIENT_SECRET: 'secret',
    DB,
  } as unknown as Env
  let signIns = 0
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    if (!String(url).includes('/oauth/token')) {
      return new Response('Forbidden', { status: 403 })
    }
    signIns += 1
    return Response.json({
      access_token: `access-${signIns}`,
      expires_in: 3599,
      refresh_token: `refresh-${signIns}`,
    })
  }) as typeof fetch
  const sessionCookie = `seo_session=${await seal(SEAL_KEY, {
    k: 'session',
    userId: 'u1',
    exp: Date.now() + 60_000,
  })}`
  const signIn = async (subject?: string) => {
    const form = await seal(SEAL_KEY, {
      k: 'form',
      userId: 'u1',
      exp: Date.now() + 60_000,
    })
    const start = await account(
      new Request('https://seoskill.example/account/bing', {
        method: 'POST',
        headers: { cookie: sessionCookie },
        body: new URLSearchParams({ form, ...(subject ? { subject } : {}) }),
      }),
      env,
      '/account/bing',
    )
    const state = new URL(start.headers.get('location') ?? '').searchParams.get(
      'state',
    )
    assert.ok(state)
    const response = await bingCallback(
      new Request(
        `https://seoskill.example/account/bing/done?code=c&state=${encodeURIComponent(state)}`,
        { headers: { cookie: sessionCookie } },
      ),
      env,
    )
    assert.equal(response.status, 303)
  }
  const bing = async () =>
    (await accountsOf(env, 'u1'))
      .map(({ subject, label, refresh }) => ({ subject, label, refresh }))
      .sort((a, b) => a.label.localeCompare(b.label))
  let second: string | undefined
  try {
    await signIn()
    await signIn()
    second = (await bing())[1]?.subject
    assert.ok(second)
    await signIn(second)
  } finally {
    globalThis.fetch = realFetch
  }
  const accounts = await bing()
  assert.deepEqual(
    accounts.map(({ label, refresh }) => ({ label, refresh })),
    [
      { label: 'Bing Webmaster account 1', refresh: 'refresh-1' },
      { label: 'Bing Webmaster account 2', refresh: 'refresh-3' },
    ],
  )
  assert.equal(accounts[1]?.subject, second)

  // An outage must not turn a linked account into a rejected sign-in.
  db.exec('UPDATE accounts SET access_exp = 1')
  const [linked] = await accountsOf(env, 'u1')
  assert.ok(linked)
  try {
    globalThis.fetch = async () => new Response('Unavailable', { status: 503 })
    await assert.rejects(freshAccess(env, linked), { code: 'PROVIDER_ERROR' })
    assert.equal((await accountsOf(env, 'u1'))[0]?.access, 'access-1')
    globalThis.fetch = async () =>
      Response.json({ error: 'invalid_grant' }, { status: 400 })
    await assert.rejects(freshAccess(env, linked), { code: 'NOT_CONNECTED' })
    const [rejected, other] = await accountsOf(env, 'u1')
    assert.equal(rejected?.access, null)
    assert.equal(rejected?.refresh, 'refresh-1')
    assert.equal(other?.access, 'access-3')

    // A delayed rejection must not undo a successful retry.
    globalThis.fetch = async () => Response.json({ access_token: 'restored' })
    assert.ok(rejected)
    await freshAccess(env, rejected)
    globalThis.fetch = async () =>
      Response.json({ error: 'invalid_grant' }, { status: 400 })
    await assert.rejects(freshAccess(env, linked), { code: 'NOT_CONNECTED' })
    assert.equal((await accountsOf(env, 'u1'))[0]?.access, 'restored')
  } finally {
    globalThis.fetch = realFetch
  }

  // A Bing callback without a matching seo_session cookie must not link.
  const attackerState = await seal(SEAL_KEY, {
    k: 'bing',
    userId: 'u1',
    exp: Date.now() + 60_000,
  })
  const csrf = await bingCallback(
    new Request(
      `https://seoskill.example/account/bing/done?code=c&state=${encodeURIComponent(attackerState)}`,
    ),
    env,
  )
  assert.notEqual(csrf.status, 303)
  assert.equal((await bing()).length, 2)
})
