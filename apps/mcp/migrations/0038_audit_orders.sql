-- The one-off paid audit (src/audit-order.ts): one row per order. The
-- person writes the brief and picks the Search Console property before
-- Checkout; Stripe's signed webhook marks it paid. status: checkout (brief
-- in, not paid), paid (waiting for the handoff to Ian's intake), sent
-- (handed off). checkout is the Stripe Checkout session id. started_at is
-- when the crawl and Search Console copy started in the property's site
-- object; data_deleted_at is when that research was deleted (90 days after
-- payment). Times are unix ms. Card details stay with Stripe.

CREATE TABLE audit_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property TEXT NOT NULL,
  brief TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'checkout',
  checkout TEXT UNIQUE,
  email TEXT,
  name TEXT,
  amount INTEGER,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  sent_at INTEGER,
  started_at INTEGER,
  data_deleted_at INTEGER,
  handoff_attempts INTEGER NOT NULL DEFAULT 0,
  handoff_error TEXT
);
CREATE INDEX audit_orders_user ON audit_orders (user_id, created_at);
CREATE INDEX audit_orders_to_send ON audit_orders (status) WHERE status = 'paid';
