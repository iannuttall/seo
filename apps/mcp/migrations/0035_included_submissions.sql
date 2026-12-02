-- Google submissions sent on a usage plan (src/submissions.ts): each Index
-- My Site job SEO Skill sent for an account through SEO Skill's own Index
-- My Site account, one row per request, so each job is read back only by
-- the account that sent it and charged once. request_key is the job's
-- Idempotency-Key, so a retried send keeps its row. credits is the URLs
-- the job is charged for: those Index My Site sent or is still checking;
-- skipped, failed and unapproved URLs are not charged. charged is what the
-- account's usage was charged for them, in micro-USD.
-- settled is 1 once every URL was sent, skipped or failed. Rows are
-- deleted with the account.

CREATE TABLE included_submissions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  job_id TEXT,
  at INTEGER NOT NULL,
  urls INTEGER NOT NULL,
  credits INTEGER NOT NULL DEFAULT 0,
  charged INTEGER NOT NULL DEFAULT 0,
  settled INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0,
  from_credit INTEGER NOT NULL DEFAULT 0,
  from_plan INTEGER NOT NULL DEFAULT 0,
  from_topup INTEGER NOT NULL DEFAULT 0,
  period_end INTEGER,
  checked_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, request_key)
);
CREATE UNIQUE INDEX included_submissions_job ON included_submissions(job_id);
CREATE INDEX included_submissions_open ON included_submissions(settled, checked_at, at);
