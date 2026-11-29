-- Usage held for research calls while they run (src/meter.ts reserve and
-- release), in micro-USD of usage. A call holds its worst-case cost before
-- it starts, so calls running at once can never together spend more than
-- the account has left. A hold is released once the call's real cost is
-- charged, and stops counting at expires_at if the call never finished.
CREATE TABLE holds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX holds_user ON holds(user_id, expires_at);
