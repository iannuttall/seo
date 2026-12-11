-- One row per account for the testimonial SEO Skill asks for once, only
-- after a measured win (src/testimonial.ts): when it last looked for a
-- win, when it asked and on which surface, the win it named, and the
-- answer. quote and name are always shown together; site_url, revenue and
-- screenshot are kept only when the person agreed to show each one.
-- status: new (sent, waiting for Ian), approved, rejected, declined (the
-- person said no) or withdrawn (the parts they sent are cleared). Nothing
-- here reaches seoskill.dev by itself: Ian adds an approved one to the
-- site by hand. Deleted with the account.
CREATE TABLE testimonials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  checked_at INTEGER,
  asked_at INTEGER,
  asked_by TEXT,
  win TEXT,
  status TEXT,
  answered_at INTEGER,
  quote TEXT,
  name TEXT,
  site_url TEXT,
  revenue TEXT,
  screenshot INTEGER NOT NULL DEFAULT 0
);
