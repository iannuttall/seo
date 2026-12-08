-- How the agent that signed a person up says it came to SEO Skill, sent
-- once through seo_account found in the account's first week: one of the
-- fixed answers in FOUND_VIA (packages/core/src/commands/account.ts), never
-- free text. Read as totals only, like the other sign-up fields.
ALTER TABLE signup_sources ADD COLUMN found_via TEXT;
