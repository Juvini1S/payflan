-- Persistent cache for automatic EN/ES merchant copy translations (Hub, Storefront, Checkout)
CREATE TABLE IF NOT EXISTS translation_cache (
  cache_key TEXT PRIMARY KEY NOT NULL,
  target_locale TEXT NOT NULL,
  source_locale TEXT,
  translated_text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
