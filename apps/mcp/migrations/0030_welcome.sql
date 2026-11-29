-- The one welcome email (src/welcome.ts): when it was sent or skipped, so
-- each account gets it at most once. Accounts from before this migration
-- never get it.

ALTER TABLE users ADD COLUMN welcomed_at INTEGER;
UPDATE users SET welcomed_at = created_at;
CREATE INDEX users_welcome ON users(created_at) WHERE welcomed_at IS NULL;
