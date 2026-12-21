-- Signed-out use of the free tools, counted per UTC day and tool: requests
-- allowed on a free run (a tool with several steps sends several) and
-- requests refused for sign-in. "page" is a
-- request from the tool's own page on seoskill.dev; "direct" is any other
-- caller, such as an AI agent or a script. Counts only: no IP, hash or
-- visitor id, so a row can't be tied to a person.
CREATE TABLE free_tool_runs (
  day TEXT NOT NULL
    CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  tool TEXT NOT NULL CHECK (length(tool) BETWEEN 1 AND 64),
  outcome TEXT NOT NULL CHECK (outcome IN ('allowed', 'refused')),
  caller TEXT NOT NULL CHECK (caller IN ('page', 'direct')),
  count INTEGER NOT NULL CHECK (count >= 0),
  PRIMARY KEY (day, tool, outcome, caller)
) WITHOUT ROWID;
