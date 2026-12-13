import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { reviewLogin } from './demo.ts'
import { authorize, register, token } from './oauth.ts'
import { seal, sha256Base64Url, unseal } from './seal.ts'
import { revokeTokens } from './store.ts'

const env = {
  PUBLIC_URL: 'https://seoskill.example',
  SEAL_KEY: Buffer.alloc(32, 7).toString('base64'),
} as unknown as Env

test('a bad authorize request never redirects to a registered URI', async () => {
  const redirectUri = 'https://attacker.example/landing'
  const registered = await register(
    new Request('https://seoskill.example/oauth/register', {
      method: 'POST',
      body: JSON.stringify({ redirect_uris: [redirectUri] }),
    }),
    env,
  )
  const { client_id } = (await registered.json()) as { client_id: string }
  const goodPkce = {
    code_challenge: 'a'.repeat(43),
    code_challenge_method: 'S256',
  }
  for (const query of [
    { response_type: 'token', ...goodPkce },
    { response_type: 'code', code_challenge: 'short' },
    { response_type: 'code' },
  ]) {
    const url = new URL('https://seoskill.example/oauth/authorize')
    for (const [key, value] of Object.entries({
      client_id,
      redirect_uri: redirectUri,
      state: 's',
      ...query,
    })) {
      url.searchParams.set(key, value)
    }
    const response = await authorize(new Request(url), env)
    assert.equal(response.status, 400, JSON.stringify(query))
    assert.equal(response.headers.get('location'), null)
  }
})

test('OAuth codes are single-use and revoking tokens invalidates refresh tokens', async () => {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  db.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').run('u1', 0)
  const statement = (sql: string, args: unknown[]) => ({
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    run: async () => {
      const result = db.prepare(sql).run(...(args as never[]))
      return { meta: { changes: Number(result.changes) } }
    },
  })
  const dbEnv = {
    ...env,
    DB: {
      prepare: (sql: string) => ({
        ...statement(sql, []),
        bind: (...args: unknown[]) => statement(sql, args),
      }),
    } as unknown as D1Database,
  } as Env
  const clientId = await seal(dbEnv.SEAL_KEY, {
    k: 'client',
    redirectUris: ['https://client.example/cb'],
    name: 'Test Client',
  })
  const verifier = 'v'.repeat(43)
  const code = await seal(dbEnv.SEAL_KEY, {
    k: 'code',
    clientId,
    redirectUri: 'https://client.example/cb',
    challenge: await sha256Base64Url(verifier),
    userId: 'u1',
    jti: 'code-1',
    exp: Date.now() + 60_000,
  })
  const exchange = () => {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      redirect_uri: 'https://client.example/cb',
      code_verifier: verifier,
    })
    return token(
      new Request('https://seoskill.example/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      }),
      dbEnv,
    )
  }
  const first = await exchange()
  assert.equal(first.status, 200)
  const { refresh_token } = (await first.json()) as { refresh_token: string }
  const replay = await exchange()
  assert.equal(replay.status, 400)

  const refresh = () => {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token,
      client_id: clientId,
    })
    return token(
      new Request('https://seoskill.example/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      }),
      dbEnv,
    )
  }
  assert.equal((await refresh()).status, 200)
  await revokeTokens(dbEnv, 'u1')
  assert.equal((await refresh()).status, 400)
})

test('only a browser that signed in at /review-login skips Google, and only into the demo account', async () => {
  const reviewerEnv = {
    ...env,
    REVIEWER_PASSWORD: 'p'.repeat(40),
    DB: {
      prepare: () => ({ bind: () => ({}) }),
      batch: async () => [],
    },
  } as unknown as Env
  const login = async (username: string, password: string) => {
    const form = new FormData()
    form.set('username', username)
    form.set('password', password)
    return reviewLogin(
      new Request('https://seoskill.example/review-login', {
        method: 'POST',
        body: form,
      }),
      reviewerEnv,
    )
  }
  for (const [username, password] of [
    ['reviewer', 'p'.repeat(39)],
    ['admin', 'p'.repeat(40)],
  ]) {
    const refused = await login(username, password)
    assert.equal(refused.status, 401, username)
    assert.equal(refused.headers.get('set-cookie'), null)
  }
  const mark = (await login('reviewer', 'p'.repeat(40))).headers
    .get('set-cookie')
    ?.split(';')[0]
  assert.ok(mark?.startsWith('seo_reviewer='))

  const signIn = async (redirectUri: string, cookie?: string) => {
    const registered = await register(
      new Request('https://seoskill.example/oauth/register', {
        method: 'POST',
        body: JSON.stringify({ redirect_uris: [redirectUri] }),
      }),
      reviewerEnv,
    )
    const { client_id } = (await registered.json()) as { client_id: string }
    const url = new URL('https://seoskill.example/oauth/authorize')
    for (const [key, value] of Object.entries({
      client_id,
      redirect_uri: redirectUri,
      response_type: 'code',
      state: 's',
      code_challenge: 'c'.repeat(43),
      code_challenge_method: 'S256',
    })) {
      url.searchParams.set(key, value)
    }
    return authorize(
      new Request(url, cookie ? { headers: { cookie } } : {}),
      reviewerEnv,
    )
  }
  const chatgpt = 'https://chatgpt.com/connector_platform_oauth_redirect'
  // No mark, a forged mark, or another client: the normal Google page.
  for (const [redirectUri, cookie] of [
    [chatgpt, undefined],
    [chatgpt, 'seo_reviewer=forged'],
    ['https://attacker.example/landing', mark],
  ] as const) {
    const page = await signIn(redirectUri, cookie)
    assert.equal(page.headers.get('location'), null, `${redirectUri} ${cookie}`)
  }
  const skipped = await signIn(chatgpt, mark)
  assert.equal(skipped.status, 302)
  const back = new URL(skipped.headers.get('location') ?? '')
  assert.equal(`${back.origin}${back.pathname}`, chatgpt)
  const code = await unseal(
    reviewerEnv.SEAL_KEY,
    back.searchParams.get('code'),
    'code',
  )
  assert.equal(code?.userId, 'demo-reviewer')
})
