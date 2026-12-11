// Testimonials people sent through their agent, for Ian to review:
// pnpm --filter @seo/hosted-mcp run testimonials
// pnpm --filter @seo/hosted-mcp run testimonials -- --approve <user_id>
// pnpm --filter @seo/hosted-mcp run testimonials -- --reject <user_id>
// Reads the remote seo-mcp D1 database with wrangler (add --local for the
// local one). Lists new and approved ones with the win SEO Skill asked
// about and only the parts each person agreed to show. Approving one only
// marks it: it goes on seoskill.dev when it is added to
// apps/web/src/content/testimonials.ts in a pull request.

import { spawnSync } from 'node:child_process'

const args = process.argv.slice(2)
const where = args.includes('--local') ? '--local' : '--remote'
const flag = (name) => {
  const at = args.indexOf(name)
  return at === -1 ? undefined : args[at + 1]
}

function d1(sql) {
  const run = spawnSync(
    'wrangler',
    ['d1', 'execute', 'seo-mcp', where, '--json', '--command', sql],
    { encoding: 'utf8' },
  )
  if (run.status !== 0) {
    process.stderr.write(run.stderr || run.stdout || 'wrangler failed\n')
    process.exit(run.status ?? 1)
  }
  return JSON.parse(run.stdout)[0]?.results ?? []
}

const id = flag('--approve') ?? flag('--reject')
if (id !== undefined) {
  if (!/^[\w-]{1,80}$/.test(id)) {
    process.stderr.write('Give the user_id this script lists.\n')
    process.exit(1)
  }
  const status = flag('--approve') ? 'approved' : 'rejected'
  const changed = d1(
    `UPDATE testimonials SET status = '${status}'
     WHERE user_id = '${id}' AND status IN ('new', 'approved', 'rejected')
     RETURNING user_id`,
  )
  console.log(
    changed.length
      ? `Marked ${id} ${status}.${status === 'approved' ? ' Add it to apps/web/src/content/testimonials.ts with only the parts listed.' : ''}`
      : `No testimonial to mark for ${id}.`,
  )
  process.exit(0)
}

const rows = d1(
  `SELECT user_id, status, date(answered_at / 1000, 'unixepoch') AS sent,
     quote, name, site_url, revenue, screenshot, win
   FROM testimonials WHERE status IN ('new', 'approved')
   ORDER BY status DESC, answered_at DESC, user_id LIMIT 100`,
)
if (!rows.length) console.log('No testimonials to review.')
for (const row of rows) {
  console.log(
    [
      '',
      `${row.status} ${row.user_id} (sent ${row.sent})`,
      `  "${row.quote}"`,
      `  Name: ${row.name}`,
      `  Site: ${row.site_url ?? 'not shared'}`,
      `  Revenue: ${row.revenue ?? 'not shared'}`,
      `  Screenshot: ${row.screenshot ? 'agreed, by email to support@seoskill.dev' : 'not shared'}`,
      `  Win asked about: ${row.win ?? 'none (sent without an ask)'}`,
    ].join('\n'),
  )
}
