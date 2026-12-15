-- Migration 0010: Optional external License API URL per store (e.g. https://licenses.example.com)
ALTER TABLE stores ADD COLUMN license_api_url TEXT;
