-- The account page's first run for a new account (src/onboarding.ts): which
-- step it is on, the person's answers, the site they typed on the home page
-- and the Search Console property they picked. status is 'pending',
-- 'skipped' or 'completed'. agent_at is when an agent first signed in to the
-- account through the hosted MCP. Deleted with the account.

CREATE TABLE onboarding (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  step TEXT NOT NULL,
  answers TEXT NOT NULL DEFAULT '{}',
  site TEXT,
  property TEXT,
  agent_at INTEGER,
  updated_at INTEGER NOT NULL
);

-- The page and button a web sign-up started from, beside where the person
-- first came from. A path on seoskill.dev without its query, and a short
-- fixed button id such as 'home-site'.
ALTER TABLE signup_sources ADD COLUMN signup_path TEXT;
ALTER TABLE signup_sources ADD COLUMN signup_cta TEXT;
