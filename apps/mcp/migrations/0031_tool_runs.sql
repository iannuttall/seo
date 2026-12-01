-- How many times each account ran each tool a day, and how each run ended
-- (src/runs.ts), so failures can be traced to the accounts they hit and made
-- good. report is the run's usage-stats id, '' for tools that are not
-- audits. error is the fixed error code, '' for runs that worked. Never a
-- site, URL, input or result. Rows are deleted with the account and after
-- 400 days.

CREATE TABLE tool_runs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  tool TEXT NOT NULL,
  report TEXT NOT NULL,
  error TEXT NOT NULL,
  runs INTEGER NOT NULL,
  PRIMARY KEY (user_id, day, tool, report, error)
);
CREATE INDEX tool_runs_day ON tool_runs(day);

-- When the account's first audit finished, so the anonymous usage stats count
-- one first audit per hosted account, as they do per install. Accounts from
-- before this migration are marked counted, so the stats do not jump once.
ALTER TABLE users ADD COLUMN first_audit_at INTEGER;
UPDATE users SET first_audit_at = created_at;
