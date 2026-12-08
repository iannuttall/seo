-- skills_daily.position is now the place in skills.sh's own search order,
-- as `npx skills find` prints it. Earlier rows re-sorted the top 50 by
-- installs, so they can't be compared; drop them. The install counts
-- (query "") stay.
DELETE FROM skills_daily WHERE query != '';
