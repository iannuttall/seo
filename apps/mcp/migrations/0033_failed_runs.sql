-- Each hosted tool run that failed on our side or a provider's (OUR_SIDE in
-- src/runs.ts), so a failed run can be found and the account credited.
-- shape is what was asked without a site, URL, keyword or filter value
-- (src/runs.ts inputShape); reason is the error's fixed reason, with the
-- Search Console query's shape for a Google error. charged is what the run
-- took from the account's usage, in micro-USD. At most 50 rows per account
-- a day; rows are deleted with the account and after 400 days.

CREATE TABLE failed_runs (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  tool TEXT NOT NULL,
  error TEXT NOT NULL,
  reason TEXT,
  shape TEXT NOT NULL,
  charged INTEGER NOT NULL
);
CREATE INDEX failed_runs_user ON failed_runs(user_id, at);
CREATE INDEX failed_runs_at ON failed_runs(at);
