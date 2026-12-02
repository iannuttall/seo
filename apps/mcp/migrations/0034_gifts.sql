-- Usage plans a maintainer gifts to an account (scripts/gift.mjs, src/gift.ts):
-- the plan's included usage each month from starts_at, as if it were paid,
-- with no Stripe subscription. ends_at is when the gift stops, or NULL for
-- no end. An active Stripe plan in billing always comes first, so a gift
-- never adds to one. Nothing a person does on seoskill.dev writes here.

CREATE TABLE gifts (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan INTEGER NOT NULL CHECK (plan IN (10, 50, 100, 200)),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER
);
