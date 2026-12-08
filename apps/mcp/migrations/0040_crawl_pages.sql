-- Pages a site's weekly crawl reads at most, chosen by the person with
-- seo_account add and crawl_pages (CRAWL_PAGES in @seo/core/commands). A
-- usage plan pays for it by size each week (src/audit/schedule.ts).
ALTER TABLE audit_sites ADD COLUMN crawl_pages INTEGER NOT NULL DEFAULT 5000;
