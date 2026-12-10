-- When SEO Skill asked the agent how it found SEO Skill: once, in the first
-- thing the agent hears back after sign-up (a hosted tool result or the
-- seo login output), so it is never asked again in a later conversation.
ALTER TABLE signup_sources ADD COLUMN found_asked_at INTEGER;
