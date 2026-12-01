-- Links an agent gives the person to connect a Google account, Bing,
-- Index My Site or a key (src/connect.ts). Each works once, for a few
-- minutes, and only in a browser signed in to the same account. Rows are
-- deleted a day after they were made.

CREATE TABLE connect_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  site TEXT,
  created_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX connect_links_user ON connect_links(user_id, created_at);
