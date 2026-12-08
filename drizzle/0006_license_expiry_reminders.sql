-- Track which expiration timestamp already received a 7-day reminder
-- so each renewal cycle notifies exactly once (never spams).
ALTER TABLE product_licenses ADD COLUMN expiry_reminder_sent_for TEXT;
