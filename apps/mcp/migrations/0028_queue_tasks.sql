-- DataForSEO tasks queued on SEO Skill's account (src/queue-inbox.ts). A row
-- is added when the task is set, and its result is kept when DataForSEO
-- posts it back: the gzip body as sent, so a later call reads it back at no
-- cost. Rows are deleted after 7 days.
CREATE TABLE queue_tasks (
  ref TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  queued_at INTEGER NOT NULL,
  result BLOB,
  ready_at INTEGER
);
CREATE INDEX queue_tasks_queued ON queue_tasks(queued_at);
