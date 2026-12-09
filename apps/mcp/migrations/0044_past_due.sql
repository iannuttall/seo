-- When the plan's renewal payment first failed (src/billing.ts), so tools
-- and emails can say when the plan ends if Stripe never takes a payment.
-- Set when the subscription turns past_due, cleared when it leaves it. A
-- row already past_due was last written when that happened.

ALTER TABLE billing ADD COLUMN past_due_at INTEGER;

UPDATE billing SET past_due_at = updated_at WHERE status = 'past_due';
