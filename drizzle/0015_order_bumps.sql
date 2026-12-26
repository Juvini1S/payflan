-- Order Bumps / 1-click checkout upsells on products
ALTER TABLE products ADD COLUMN order_bump_product_id TEXT;
ALTER TABLE products ADD COLUMN order_bump_price_cents INTEGER;
ALTER TABLE products ADD COLUMN order_bump_headline TEXT;
ALTER TABLE products ADD COLUMN order_bump_description TEXT;
