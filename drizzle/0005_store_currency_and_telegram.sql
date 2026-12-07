-- Multi-currency checkout conversion rates & native per-store Telegram alerts
ALTER TABLE stores ADD COLUMN currency_rates_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE stores ADD COLUMN telegram_bot_token_encrypted TEXT;
ALTER TABLE stores ADD COLUMN telegram_chat_id TEXT;
ALTER TABLE stores ADD COLUMN telegram_alerts_enabled INTEGER NOT NULL DEFAULT 0;
