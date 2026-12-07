-- Custom license prefix (e.g. QM-XXXX-...) and Ed25519 Pro auto-issuance format

ALTER TABLE products ADD COLUMN license_prefix TEXT NOT NULL DEFAULT 'PAY';
ALTER TABLE products ADD COLUMN license_format TEXT NOT NULL DEFAULT 'key';
