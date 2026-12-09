-- Which of SEO Skill's skills took the place for a search: "seo" from
-- iannuttall/seo, or one of the search-named skills in iannuttall/seo-skills
-- such as "search-console". Null when neither shows.
ALTER TABLE skills_daily ADD COLUMN skill TEXT;
