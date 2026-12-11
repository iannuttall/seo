-- What each ai_answers task queued on included usage charged the account,
-- in micro-USD (src/included.ts). When the engine fails on a task after
-- the call that paid for it, DataForSEO gives SEO Skill the cost back, and
-- the read-back that finds the failure gives the account its charge back
-- as a top-up, once: refunded_at is the receipt. task is <engine>:<id>.
-- Rows are deleted after 31 days, past DataForSEO's 30 days for reading a
-- task back.

CREATE TABLE answer_charges (
  task TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  micro INTEGER NOT NULL,
  at INTEGER NOT NULL,
  refunded_at INTEGER
);
CREATE INDEX answer_charges_at ON answer_charges(at);
