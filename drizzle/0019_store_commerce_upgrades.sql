-- Compare-at (strikethrough) price on products + free shipping threshold on stores
ALTER TABLE products ADD COLUMN compare_at_price_cents INTEGER;
ALTER TABLE stores ADD COLUMN free_shipping_threshold_cents INTEGER;
