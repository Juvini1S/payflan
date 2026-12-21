-- Conversion pixels per store (Meta Pixel, GA4, TikTok Pixel) & abandoned checkout recovery
ALTER TABLE stores ADD COLUMN meta_pixel_id TEXT;
ALTER TABLE stores ADD COLUMN ga4_measurement_id TEXT;
ALTER TABLE stores ADD COLUMN tiktok_pixel_id TEXT;
ALTER TABLE stores ADD COLUMN abandoned_recovery_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN abandoned_reminder_sent_at TEXT;
