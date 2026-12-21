-- Each account's history for a site (seo_report section history,
-- packages/core/src/commands/history.ts): the day each page was published
-- and each redirect went live, so later checks can measure from those days.
-- One row per kind, URL, destination and source: agent (the day the agent
-- recorded it went live, checked live), page (the published date the page
-- states, read by the weekly crawl) or crawl (the weekly crawl first found
-- it; after is the day of the complete crawl before, which did not). At most
-- 20,000 rows a site (HISTORY_MAX). Kept for every site, audited or not, and
-- deleted with the account. The day a fix went live is kept on its issue in
-- site_issues instead.

CREATE TABLE site_history (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('published', 'redirect')),
  url TEXT NOT NULL,
  -- A redirect's destination; '' for a published page.
  to_url TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('agent', 'page', 'crawl')),
  -- YYYY-MM-DD.
  day TEXT NOT NULL,
  after TEXT,
  -- A redirect's status code, when it was checked.
  status INTEGER,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (user_id, property, kind, url, to_url, source)
);
CREATE INDEX site_history_day ON site_history (user_id, property, day);
