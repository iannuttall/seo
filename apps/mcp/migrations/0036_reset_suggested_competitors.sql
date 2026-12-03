-- Competitors suggested before the audit read the business context came
-- from sites sharing any keyword, which for a brand named after an ordinary
-- word matched the word's other meaning. Clear the suggestions, never a
-- list the person chose, so the next check suggests them again from the
-- site's buying searches.
UPDATE audit_sites SET competitors = NULL WHERE competitors_chosen = 0;
