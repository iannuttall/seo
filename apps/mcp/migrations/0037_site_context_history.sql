-- Earlier versions of each account's business context for a site, so a
-- save that replaced it by mistake can be put back (seo_next history and
-- restore). A save that changes the text keeps the one it replaces here;
-- only the newest 20 per account and property stay
-- (packages/core/src/commands/context.ts CONTEXT_VERSIONS). Deleted with
-- the account.

CREATE TABLE site_context_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property TEXT NOT NULL,
  text TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  replaced_at TEXT NOT NULL
);

CREATE INDEX site_context_history_site
  ON site_context_history (user_id, property, id);
