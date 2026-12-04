-- Failures outside a tool call that the hosted server reports to the
-- maintainer by itself (src/feedback.ts reportProblem): a request or cron
-- job that threw, a background run that failed, or a billing step that
-- failed. One row per day, kind (where it failed), code (the error's fixed
-- reason, never its message) and version, counting how often it happened,
-- so the first of the day is sent and the weekly message counts the rest.
-- Never a site, URL, input or account. Rows are deleted after 400 days.

CREATE TABLE problems (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  code TEXT NOT NULL,
  version TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, kind, code, version)
);
