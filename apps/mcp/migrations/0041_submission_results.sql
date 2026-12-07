-- Results of Google submissions sent on a usage plan (src/submissions.ts),
-- so they reach the account that sent the job: Index My Site emails only
-- the owner of SEO Skill's shared account.
--
-- key_id: a fingerprint of the Index My Site API key that sent the job, so
-- jobs sent before INDEXMYSITE_API_KEY changed accounts are read with
-- INDEXMYSITE_LEGACY_API_KEY. NULL for jobs sent before it was recorded;
-- the first read that works fills it in.
-- name and checking: the job's name and its URLs still being sent or
-- checked, as last read, for the results email.
ALTER TABLE included_submissions ADD COLUMN key_id TEXT;
ALTER TABLE included_submissions ADD COLUMN name TEXT;
ALTER TABLE included_submissions ADD COLUMN checking INTEGER NOT NULL DEFAULT 0;

-- One row per URL with a final result, recorded the first time a read of
-- its job shows it: indexed, or not_indexed by the final check (Index My
-- Site's refunded). reported_at is when it went into the account's daily
-- submission-results alert, so each result goes once. Deleted with the
-- account.
CREATE TABLE included_results (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  url_id TEXT NOT NULL,
  url TEXT NOT NULL,
  result TEXT NOT NULL,
  at INTEGER NOT NULL,
  reported_at INTEGER,
  PRIMARY KEY (job_id, url_id)
);
CREATE INDEX included_results_user ON included_results(user_id, reported_at);
CREATE INDEX included_results_due ON included_results(reported_at, user_id);
