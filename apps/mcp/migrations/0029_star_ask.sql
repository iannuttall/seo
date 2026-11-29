-- When the account was first asked to star the GitHub repo, so it is asked
-- once: in the first seo_next reply or on the account page, whichever comes
-- first (claimStarAsk in src/store.ts). Null until then.

ALTER TABLE users ADD COLUMN star_asked_at INTEGER;
