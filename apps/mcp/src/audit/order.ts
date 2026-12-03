import { searchConsoleCopy } from '../audit-order.ts'
import type { Meter } from './meter.ts'

// A one-off paid audit's part of a site object (audit-order.ts): the order,
// and the saved copy of the property's Search Console data (schema.ts
// audit_order and gsc_rows). The object's alarm saves the copy; the
// drafting agent reads it with the crawl.

const MAX_CAPTURE_ATTEMPTS = 5
const RETRY_MS = 10 * 60_000

type Site = { user_id: string; property: string }

// Records the order. An object that already held a site (the weekly
// audit) keeps running its background checks; a new one does not.
export function addOrder(meter: Meter, orderId: string): void {
  const weekly = Boolean(meter.one('SELECT 1 AS n FROM site'))
  meter.run(
    'INSERT INTO audit_order (id, one_off) VALUES (?, ?) ON CONFLICT (id) DO NOTHING',
    orderId,
    weekly ? 0 : 1,
  )
}

// Whether the object exists only for a one-off audit, so it runs no
// background checks, which a plan would otherwise pay for.
export const oneOff = (meter: Meter) =>
  Boolean(meter.one('SELECT 1 AS n FROM audit_order WHERE one_off = 1'))

// Saves the Search Console copy for an order still waiting for one. A
// failure tries again in RETRY_MS, up to MAX_CAPTURE_ATTEMPTS.
export async function captureOrders(
  env: Env,
  meter: Meter,
  storage: DurableObjectStorage,
  site: Site,
): Promise<void> {
  const order = meter.one<{ id: string; attempts: number }>(
    'SELECT id, attempts FROM audit_order WHERE captured_at IS NULL AND attempts < ? ORDER BY id LIMIT 1',
    MAX_CAPTURE_ATTEMPTS,
  )
  if (!order) return
  try {
    const copy = await searchConsoleCopy(env, site.user_id, site.property)
    meter.transaction(() => {
      meter.run('DELETE FROM gsc_rows')
      for (const [name, dataset] of Object.entries(copy.datasets)) {
        for (const [n, row] of dataset.rows.entries()) {
          meter.run(
            'INSERT INTO gsc_rows (dataset, n, row) VALUES (?, ?, ?)',
            name,
            n,
            JSON.stringify(row),
          )
        }
      }
      const datasets = Object.fromEntries(
        Object.entries(copy.datasets).map(([name, { rows, ...info }]) => [
          name,
          { ...info, count: rows.length },
        ]),
      )
      meter.run(
        'UPDATE audit_order SET captured_at = ?, error = NULL, meta = ? WHERE captured_at IS NULL',
        Date.now(),
        JSON.stringify({ columns: copy.columns, datasets }),
      )
    })
  } catch (caught) {
    const error = caught instanceof Error ? caught.message : String(caught)
    meter.run(
      'UPDATE audit_order SET attempts = attempts + 1, error = ? WHERE id = ?',
      error.slice(0, 300),
      order.id,
    )
    if (order.attempts + 1 < MAX_CAPTURE_ATTEMPTS) {
      const at = Date.now() + RETRY_MS
      const current = await storage.getAlarm()
      if (current === null || at < current) await storage.setAlarm(at)
    }
  }
}

// The order's saved copy, or why there is none yet; null for an order this
// object does not hold.
export function orderCopy(meter: Meter, orderId: string) {
  const order = meter.one<{
    captured_at: number | null
    attempts: number
    error: string | null
    meta: string | null
  }>(
    'SELECT captured_at, attempts, error, meta FROM audit_order WHERE id = ?',
    orderId,
  )
  if (!order) return null
  if (!order.captured_at || !order.meta) {
    return {
      searchConsole: null,
      searchConsoleProblem: order.error
        ? `Not saved after ${order.attempts} tries: ${order.error}`
        : 'Not saved yet. It is saved within a few minutes of payment.',
    }
  }
  const rows = new Map<string, unknown[]>()
  for (const row of meter.all<{ dataset: string; row: string }>(
    'SELECT dataset, row FROM gsc_rows ORDER BY dataset, n',
  )) {
    const list = rows.get(row.dataset) ?? []
    list.push(JSON.parse(row.row))
    rows.set(row.dataset, list)
  }
  const meta = JSON.parse(order.meta) as {
    columns: string
    datasets: Record<string, Record<string, unknown>>
  }
  const datasets = Object.fromEntries(
    Object.entries(meta.datasets).map(([name, info]) => [
      name,
      { ...info, rows: rows.get(name) ?? [] },
    ]),
  )
  return {
    searchConsole: {
      capturedAt: order.captured_at,
      columns: meta.columns,
      ...datasets,
    },
    searchConsoleProblem: null,
  }
}

// Deletes the order and, with no order left, the copy. Returns true when
// the object existed only for this order, so the caller deletes it all.
export function dropOrder(meter: Meter, orderId: string): boolean {
  const order = meter.one<{ one_off: number }>(
    'SELECT one_off FROM audit_order WHERE id = ?',
    orderId,
  )
  if (!order) return false
  if (order.one_off) return true
  meter.run('DELETE FROM audit_order WHERE id = ?', orderId)
  if (!meter.one('SELECT 1 AS n FROM audit_order')) {
    meter.run('DELETE FROM gsc_rows')
  }
  return false
}
