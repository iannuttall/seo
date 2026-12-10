-- Secondary indexes for recurring hourly/weekly D1 scans, plus tracking of
-- properties that have an InternalLinks Durable Object so account deletion
-- only wakes objects that actually exist.

CREATE INDEX IF NOT EXISTS research_cache_expires ON research_cache(expires_at);
CREATE INDEX IF NOT EXISTS alerts_created ON alerts(created_at);
CREATE INDEX IF NOT EXISTS credit_ips_week ON credit_ips(week);
CREATE INDEX IF NOT EXISTS audit_sites_last_requested ON audit_sites(last_requested_at);
CREATE INDEX IF NOT EXISTS audit_orders_unstarted
  ON audit_orders(paid_at, id)
  WHERE status != 'checkout' AND started_at IS NULL;
CREATE INDEX IF NOT EXISTS audit_orders_expiring
  ON audit_orders(paid_at, id)
  WHERE data_deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS included_results_user_at
  ON included_results(user_id, at);

CREATE TABLE IF NOT EXISTS internal_links_sites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, property)
);
