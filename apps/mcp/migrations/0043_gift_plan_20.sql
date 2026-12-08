-- Gifts can be the $20 plan too (src/meter.ts PLANS). SQLite can't change a
-- CHECK in place, so the table is rebuilt with the same rows. Nothing
-- references gifts, so dropping the old table is safe.

CREATE TABLE gifts_new (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan INTEGER NOT NULL CHECK (plan IN (10, 20, 50, 100, 200)),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER
);

INSERT INTO gifts_new (user_id, plan, starts_at, ends_at)
  SELECT user_id, plan, starts_at, ends_at FROM gifts;

DROP TABLE gifts;

ALTER TABLE gifts_new RENAME TO gifts;
