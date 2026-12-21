-- What seo_research on the person's own DataForSEO key cost, as DataForSEO
-- reported it, by account, label and UTC day (src/included.ts). Recorded,
-- never charged. label is the one the agent passed with the call ('' for
-- none). shared is 1 when the key is SEO Skill's own DataForSEO login,
-- which is Ian's own and client work: the weekly cost report splits only
-- those by label, and gives other accounts' own keys as a total.
-- Deleted with the account.

CREATE TABLE own_research_costs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  label TEXT NOT NULL,
  shared INTEGER NOT NULL,
  microusd INTEGER NOT NULL,
  calls INTEGER NOT NULL,
  PRIMARY KEY (user_id, day, label)
);

CREATE INDEX own_research_costs_day ON own_research_costs (day);
