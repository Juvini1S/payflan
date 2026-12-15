-- Migration 0009: Add human-friendly label/name to outbound webhook endpoints
ALTER TABLE webhook_endpoints ADD COLUMN name TEXT NOT NULL DEFAULT '';
