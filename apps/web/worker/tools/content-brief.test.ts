import assert from 'node:assert/strict'
import test from 'node:test'
import { outlineToken, readToken } from './content-brief.ts'

// The outlines token is the only thing that lets a page read a queued
// search on the site's DataForSEO account, so a changed, re-signed or
// expired token must never read one.
const secret = 'k'.repeat(40)
const ticket = {
  ref: 'organic:01291721-1535-0066-0000-8f0635c0dc89',
  keyword: 'invoice software for freelancers',
  exp: 2_000_000_000,
}

test('only an unchanged, unexpired token from this secret reads its search', async () => {
  const token = await outlineToken(secret, ticket)
  assert.deepEqual(await readToken(secret, token, 1_900_000_000_000), ticket)

  const [payload, mac] = token.split('.') as [string, string]
  const other = btoa(
    JSON.stringify({
      ...ticket,
      ref: 'organic:ffffffff-ffff-ffff-ffff-ffffffffffff',
    }),
  )
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  assert.equal(
    await readToken(secret, `${other}.${mac}`, 1_900_000_000_000),
    null,
  )
  assert.equal(await readToken('j'.repeat(40), token, 1_900_000_000_000), null)
  assert.equal(
    await readToken(secret, `${payload}.${mac}.x`, 1_900_000_000_000),
    null,
  )
  assert.equal(await readToken(secret, token, 2_000_000_001_000), null)
})
