-- The one win-back email (src/win-back.ts), three days after sign-up, to an
-- account that has run no hosted tool and used no linked CLI since it
-- signed up: when it was sent or skipped, so each account gets it at most
-- once, and which of the two subjects it had (0 or 1), so the weekly
-- sign-up report can compare them. Accounts from before tool runs were
-- counted per account never get it (WIN_BACK_FROM).

ALTER TABLE users ADD COLUMN win_back_at INTEGER;
ALTER TABLE users ADD COLUMN win_back_subject INTEGER;
CREATE INDEX users_win_back ON users(created_at) WHERE win_back_at IS NULL;
