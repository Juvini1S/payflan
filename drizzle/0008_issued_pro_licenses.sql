-- Migration 0008: Persistent ledger for all issued PayFlan Pro Ed25519 tokens (manual & checkout)
CREATE TABLE IF NOT EXISTS issued_pro_licenses (
  id TEXT PRIMARY KEY NOT NULL,
  license_key TEXT NOT NULL UNIQUE,
  holder_email TEXT NOT NULL,
  holder_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  order_id TEXT,
  token_preview TEXT NOT NULL,
  token_encrypted TEXT NOT NULL,
  max_stores INTEGER,
  features_json TEXT NOT NULL DEFAULT '[]',
  expires_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_issued_pro_email ON issued_pro_licenses(holder_email);
CREATE INDEX IF NOT EXISTS idx_issued_pro_created ON issued_pro_licenses(created_at);
