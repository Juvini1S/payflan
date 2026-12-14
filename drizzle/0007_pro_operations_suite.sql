-- Pro Operations Suite: White-label, Multichannel Alerts (Discord/Slack),
-- Custom Email Templates, and Security Audit Event Log.

ALTER TABLE stores ADD COLUMN white_label_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stores ADD COLUMN discord_webhook_encrypted TEXT;
ALTER TABLE stores ADD COLUMN slack_webhook_encrypted TEXT;
ALTER TABLE stores ADD COLUMN email_customization_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY NOT NULL,
  event TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  ip TEXT NOT NULL DEFAULT 'unknown',
  path TEXT,
  detail TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at);
CREATE INDEX IF NOT EXISTS idx_security_events_event ON security_events(event);
