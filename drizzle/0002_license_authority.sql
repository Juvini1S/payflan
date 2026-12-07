-- License Authority enhancements (QuetzalMail & external app compatibility)

ALTER TABLE products ADD COLUMN external_product_id TEXT;
ALTER TABLE products ADD COLUMN license_plan TEXT;
ALTER TABLE products ADD COLUMN license_features_json TEXT NOT NULL DEFAULT '[]';
CREATE INDEX IF NOT EXISTS idx_products_external_id ON products(external_product_id);

ALTER TABLE product_licenses ADD COLUMN license_key_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_product_licenses_hash ON product_licenses(license_key_hash);
