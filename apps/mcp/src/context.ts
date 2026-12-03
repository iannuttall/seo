import {
  CONTEXT_VERSIONS,
  type ContextStore,
  type ContextVersion,
  type SiteContext,
} from '@seo/core/commands'

// The account's business context for each site, one row per property in D1
// (migrations/0019_site_context.sql). Unlike the issues list it is kept for
// every site, audited or not: the person's agent wrote it, and seo_next needs
// it to work on any site. A save that changes the text keeps the one it
// replaces in site_context_history (0037), the newest CONTEXT_VERSIONS per
// site, in the same batch. Deleted with the account.
export function siteContext(env: Env, userId: string): ContextStore {
  return {
    read: async (property) =>
      (await env.DB.prepare(
        'SELECT text, updated_at FROM site_context WHERE user_id = ? AND property = ?',
      )
        .bind(userId, property)
        .first<SiteContext>()) ?? null,
    write: async (property, context) => {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO site_context_history
             (user_id, property, text, updated_at, replaced_at)
           SELECT user_id, property, text, updated_at, ?
           FROM site_context
           WHERE user_id = ? AND property = ? AND text != ?`,
        ).bind(new Date().toISOString(), userId, property, context.text),
        env.DB.prepare(
          `INSERT INTO site_context (user_id, property, text, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT (user_id, property) DO UPDATE SET
             text = excluded.text, updated_at = excluded.updated_at`,
        ).bind(userId, property, context.text, context.updated_at),
        env.DB.prepare(
          `DELETE FROM site_context_history
           WHERE user_id = ? AND property = ? AND id <= (
             SELECT id FROM site_context_history
             WHERE user_id = ? AND property = ?
             ORDER BY id DESC LIMIT 1 OFFSET ?
           )`,
        ).bind(userId, property, userId, property, CONTEXT_VERSIONS),
      ])
    },
    versions: async (property) =>
      (
        await env.DB.prepare(
          `SELECT id, text, updated_at, replaced_at FROM site_context_history
           WHERE user_id = ? AND property = ?
           ORDER BY id DESC LIMIT ?`,
        )
          .bind(userId, property, CONTEXT_VERSIONS)
          .all<ContextVersion>()
      ).results,
  }
}
