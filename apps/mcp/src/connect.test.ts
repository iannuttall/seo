import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { accountAccess, connectRoute } from './connect.ts'
import { seal } from './seal.ts'
import { keysOf } from './store.ts'

// D1 on SQLite with every migration applied.
function setup() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  const statement = (sql: string, args: (string | number | null)[]) => ({
    bind: (...next: (string | number | null)[]) => statement(sql, next),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({
      meta: { changes: Number(db.prepare(sql).run(...args).changes) },
    }),
  })
  for (const id of ['owner', 'other']) {
    db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run(
      id,
      Date.now(),
    )
  }
  const env = {
    DB: { prepare: (sql: string) => statement(sql, []) },
    PUBLIC_URL: 'https://seoskill.example',
    SEAL_KEY: Buffer.alloc(32, 7).toString('base64'),
  } as unknown as Env
  return { db, env }
}

async function browser(env: Env, userId: string | null) {
  const session = userId
    ? await seal(env.SEAL_KEY, {
        k: 'session',
        userId,
        exp: Date.now() + 60_000,
      })
    : null
  const form = userId
    ? await seal(env.SEAL_KEY, { k: 'form', userId, exp: Date.now() + 60_000 })
    : ''
  return (url: string, key?: string) => {
    const headers = new Headers(
      session ? { cookie: `seo_session=${session}` } : {},
    )
    const body = new FormData()
    body.set('form', form)
    if (key) body.set('x-ahrefs-key', key)
    const path = new URL(url).pathname
    return connectRoute(
      new Request(url, key ? { method: 'POST', headers, body } : { headers }),
      env,
      path,
    )
  }
}

test('a connect link saves a key only for its own account, once', async () => {
  const { env } = setup()
  const { url } = await accountAccess(env, 'owner').connect('ahrefs')

  // Someone else's browser, signed in or not, saves nothing.
  const other = await browser(env, 'other')
  assert.equal((await other(url, 'ahrefs-other')).status, 403)
  const signedOut = await browser(env, null)
  await signedOut(url, 'ahrefs-anon')
  assert.deepEqual(await keysOf(env, 'other'), {})
  assert.deepEqual(await keysOf(env, 'owner'), {})

  const owner = await browser(env, 'owner')
  assert.equal((await owner(url)).status, 200)
  await owner(url, 'ahrefs-first')
  assert.equal((await keysOf(env, 'owner'))['x-ahrefs-key'], 'ahrefs-first')

  // A second send of the same link changes nothing.
  await owner(url, 'ahrefs-second')
  assert.equal((await keysOf(env, 'owner'))['x-ahrefs-key'], 'ahrefs-first')
})

test('an expired connect link saves nothing', async () => {
  const { db, env } = setup()
  const { url } = await accountAccess(env, 'owner').connect('ahrefs')
  db.prepare('UPDATE connect_links SET created_at = ?').run(
    Date.now() - 2 * 60 * 60_000,
  )
  const owner = await browser(env, 'owner')
  await owner(url, 'ahrefs-late')
  assert.deepEqual(await keysOf(env, 'owner'), {})
})
