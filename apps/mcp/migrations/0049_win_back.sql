-- The one win-back email (src/win-back.ts), three days or more after
-- sign-up, to an account that shows no sign of using SEO Skill: when it was
-- sent or skipped, so each account gets it at most once, and which of the
-- two subjects it had (0 or 1, NULL when skipped), so the weekly sign-up
-- report can compare them.

ALTER TABLE users ADD COLUMN win_back_at INTEGER;
ALTER TABLE users ADD COLUMN win_back_subject INTEGER;
CREATE INDEX users_win_back ON users(created_at) WHERE win_back_at IS NULL;
