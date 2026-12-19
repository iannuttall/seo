import assert from 'node:assert/strict'
import test from 'node:test'
import {
  derivePaidToolIdentityFromRequest,
  hmacHex,
} from './paid-tool-guard-core.ts'
import { applyToolGate, TOOL_PASS_HEADER } from './tool-gate.ts'

const passKey = 'tool-pass-secret-with-at-least-32-characters'
const quotaKey = 'quota-hash-secret-with-at-least-32-characters'
const now = new Date('2026-12-19T12:00:00.000Z')
const userId = '0f6f0b9e-1d3a-4c55-9f0e-6a1b2c3d4e5f'

// The pass as the account server writes it (apps/mcp/src/tool-pages.ts).
async function passFor(account: string, expiry: number, key = passKey) {
  const encoded = btoa(account).replace(/=+$/, '')
  return `${encoded}.${expiry}.${await hmacHex(key, `tool-pass:v1\n${account}\n${expiry}`)}`
}

function gateEnv(allowed: boolean) {
  const calls: Record<string, unknown>[] = []
  return {
    calls,
    env: {
      TOOL_PASS_KEY: passKey,
      TOOL_QUOTA_HASH_KEY: quotaKey,
      PAID_TOOL_GUARD: {
        getByName(name: string) {
          return {
            async fetch(_url: RequestInfo | URL, init?: RequestInit) {
              const body = JSON.parse(String(init?.body))
              calls.push({ name, ...body })
              return Response.json({
                allowed,
                month: body.month,
                gate: body.gate,
              })
            },
          }
        },
      },
    },
  }
}

const post = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://seoskill.dev${path}`, {
    method: 'POST',
    headers: { 'cf-connecting-ip': '203.0.113.8', ...headers },
  })

test('a valid pass skips the monthly gate and counts daily limits per account', async () => {
  const later = Math.floor(now.getTime() / 1000) + 600
  const fixture = gateEnv(false)
  const request = post('/api/tools/backlinks', {
    [TOOL_PASS_HEADER]: await passFor(userId, later),
  })
  assert.equal(await applyToolGate(request, fixture.env, now), undefined)
  assert.equal(fixture.calls.length, 0)

  // Two people behind one office IP get separate daily allowances.
  const other = post('/api/tools/backlinks', {
    [TOOL_PASS_HEADER]: await passFor('another-account', later),
  })
  await applyToolGate(other, fixture.env, now)
  const day = '2026-12-19'
  const mine = await derivePaidToolIdentityFromRequest(request, day, quotaKey)
  const theirs = await derivePaidToolIdentityFromRequest(other, day, quotaKey)
  const byIp = await derivePaidToolIdentityFromRequest(
    post('/api/tools/backlinks'),
    day,
    quotaKey,
  )
  assert.notEqual(mine, theirs)
  assert.notEqual(mine, byIp)
})

test('an expired, forged or re-signed pass is treated as signed out', async () => {
  const later = Math.floor(now.getTime() / 1000) + 600
  const good = await passFor(userId, later)
  const [encoded, expiry, signature] = good.split('.')
  const passes = [
    await passFor(userId, Math.floor(now.getTime() / 1000) - 1),
    await passFor(userId, later, 'some-other-secret-with-32-characters-plus'),
    `${btoa('someone-else').replace(/=+$/, '')}.${expiry}.${signature}`,
    `${encoded}.${later + 3600}.${signature}`,
    'not-a-pass',
  ]
  for (const pass of passes) {
    const fixture = gateEnv(false)
    const response = await applyToolGate(
      post('/api/tools/backlinks', { [TOOL_PASS_HEADER]: pass }),
      fixture.env,
      now,
    )
    assert.equal(response?.status, 401, pass)
    assert.equal(fixture.calls.length, 1)
  }
})

test('signed out, a step of a tool shares its monthly run', async () => {
  const fixture = gateEnv(true)
  assert.equal(
    await applyToolGate(post('/api/tools/page-files'), fixture.env, now),
    undefined,
  )
  assert.equal(
    await applyToolGate(post('/api/tools/robots-txt'), fixture.env, now),
    undefined,
  )
  assert.deepEqual(
    fixture.calls.map((call) => [call.name, call.gate, call.kind]),
    [
      ['tool-gate:2026-12', 'robots-txt', 'signed-out'],
      ['tool-gate:2026-12', 'robots-txt', 'signed-out'],
    ],
  )
  assert.equal(fixture.calls[0]?.identityHash, fixture.calls[1]?.identityHash)

  const used = gateEnv(false)
  const response = await applyToolGate(
    post('/api/tools/robots-txt'),
    used.env,
    now,
  )
  assert.equal(response?.status, 401)
  assert.deepEqual(await response?.json(), {
    error: 'Sign in free to keep using this tool.',
    signIn: true,
  })
})
