import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { readTasks, sendTasks } from '@seo/core/commands'
import { postback, queueInbox } from './queue-inbox.ts'

// D1 on SQLite with every migration applied.
function database() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  // D1 reads a BLOB back as an array of numbers.
  const row = (found: unknown) =>
    found &&
    Object.fromEntries(
      Object.entries(found).map(([k, v]) => [
        k,
        v instanceof Uint8Array ? Array.from(v) : v,
      ]),
    )
  const statement = (sql: string, args: unknown[]) => ({
    first: async () => row(db.prepare(sql).get(...(args as never[]))) ?? null,
    all: async () => ({
      results: db
        .prepare(sql)
        .all(...(args as never[]))
        .map(row),
    }),
    run: async () => {
      const result = db.prepare(sql).run(...(args as never[]))
      return { meta: { changes: Number(result.changes) } }
    },
  })
  const d1 = {
    prepare: (sql: string) => ({
      ...statement(sql, []),
      bind: (...args: unknown[]) => {
        // D1's limit, which node:sqlite doesn't have.
        if (args.length > 100) {
          throw new Error('D1_ERROR: too many SQL variables: SQLITE_ERROR')
        }
        return statement(
          sql,
          args.map((a) => (a instanceof ArrayBuffer ? new Uint8Array(a) : a)),
        )
      },
    }),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      for (const item of list) await item.run()
    },
  }
  for (const id of ['u1', 'u2']) {
    db.prepare('INSERT INTO users (id, created_at) VALUES (?, 0)').run(id)
  }
  return d1 as unknown as D1Database
}

const env = {
  DB: database(),
  SEAL_KEY: Buffer.alloc(32, 7).toString('base64'),
  PUBLIC_URL: 'https://seoskill.example',
} as unknown as Env
// With the spend tag core puts before the sealed one (dataforseo-api.ts).
const keys = ['login', 'password', 'ss:research:0a1b2c3d4e5f']

test('queued tasks come back through the postback, for the account that queued them only', async () => {
  const realFetch = globalThis.fetch
  const sent: Record<string, unknown>[] = []
  const reads: string[] = []
  globalThis.fetch = (async (input: Request) => {
    if (input.method === 'POST') {
      const body = (await input.json()) as Record<string, unknown>[]
      sent.push(...body)
      return Response.json({
        tasks: body.map((_, i) => ({
          id: `00000000-0000-0000-0000-00000000000${i + 1}`,
          status_code: 20100,
          status_message: 'Task Created.',
          cost: 0.0006,
        })),
      })
    }
    reads.push(input.url)
    return Response.json({ tasks: [{ status_code: 40602 }] })
  }) as typeof fetch
  try {
    const inbox = queueInbox(env, 'u1')
    const done = await sendTasks(
      keys,
      'organic',
      [{ keyword: 'crm' }, { keyword: 'crm software' }],
      { mode: 'standard', inbox },
    )
    assert.equal(done.cost, 0.0012)
    assert.deepEqual(done.refs, [
      'organic:00000000-0000-0000-0000-000000000001',
      'organic:00000000-0000-0000-0000-000000000002',
    ])
    // Standard priority, with a postback to this Worker and a sealed tag.
    assert.equal(sent[0]?.priority, 1)
    assert.equal(sent[0]?.postback_data, 'advanced')
    const url = String(sent[0]?.postback_url)
    assert.match(
      url,
      /^https:\/\/seoskill\.example\/mcp\/dataforseo\/postback\?/,
    )
    const deliver = (ref: string, tag: string) => {
      const [queue, id] = ref.split(':')
      const body = gzipSync(
        JSON.stringify({
          tasks: [
            {
              id,
              status_code: 20000,
              status_message: 'Ok.',
              data: { keyword: 'crm' },
              result: [
                { items: [{ type: 'organic', url: 'https://example.com/' }] },
              ],
            },
          ],
        }),
      )
      return postback(
        new Request(
          `https://seoskill.example/mcp/dataforseo/postback?queue=${queue}&id=${id}&tag=${encodeURIComponent(tag)}`,
          { method: 'POST', body },
        ),
        env,
      )
    }
    const [first, second] = done.refs as string[]
    const tag = String(sent[0]?.tag)
    assert.match(tag, /^ss:research:0a1b2c3d4e5f:sk1\.[\w-]+$/)
    assert.equal((await deliver(first as string, tag)).status, 200)
    // Another account's tag can't fill this account's task.
    const other = String((await queueInbox(env, 'u2').postback('organic')).tag)
    assert.equal(
      await (await deliver(second as string, other)).text(),
      'Not queued here',
    )
    assert.equal((await deliver(second as string, 'forged')).status, 404)
    // The first reads back from D1, with no read from DataForSEO; the second
    // is still pending.
    const read = await readTasks(keys, done.refs as string[], {
      inbox,
      waitMs: 0,
    })
    assert.deepEqual(reads, [])
    assert.equal(read.ready.get(first as string)?.status_code, 20000)
    assert.deepEqual(read.pending, [second])
    // u2 can't read u1's result.
    const theirs = await queueInbox(env, 'u2').read([first as string])
    assert.equal(theirs.ready.size, 0)
    assert.deepEqual(theirs.overdue, [])
  } finally {
    globalThis.fetch = realFetch
  }
})

test('a cluster run of more than 100 searches reads back in one call', async () => {
  const inbox = queueInbox(env, 'u1')
  const refs = Array.from(
    { length: 150 },
    (_, i) => `organic:10000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
  )
  await inbox.queued(refs)
  const last = refs.at(-1) as string
  const tag = String((await inbox.postback('organic')).tag)
  const body = gzipSync(
    JSON.stringify({
      tasks: [{ id: last.slice(8), status_code: 20000, result: [] }],
    }),
  )
  const kept = await postback(
    new Request(
      `https://seoskill.example/mcp/dataforseo/postback?queue=organic&id=${last.slice(8)}&tag=${encodeURIComponent(tag)}`,
      { method: 'POST', body },
    ),
    env,
  )
  assert.equal(await kept.text(), 'Kept')
  const read = await inbox.read(refs)
  assert.deepEqual([...read.ready.keys()], [last])
  assert.deepEqual(read.overdue, [])
})
