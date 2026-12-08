export interface LicenseExpiryCandidate {
  status: string;
  expiresAt: string | null;
  expiryReminderSentFor?: string | null;
}

export interface ExpiryReminderCheck {
  due: boolean;
  daysRemaining: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Pure check for whether a license should trigger an expiry reminder:
 * - status must be "active"
 * - expiresAt must be a valid future ISO timestamp within `windowDays` (default 7)
 * - expiryReminderSentFor must NOT match `expiresAt` (so each renewal cycle notifies once)
 */
export function isLicenseDueForExpiryReminder(
  license: LicenseExpiryCandidate,
  now: Date = new Date(),
  windowDays = 7,
): ExpiryReminderCheck {
  if (license.status !== "active" || !license.expiresAt) {
    return { due: false, daysRemaining: null };
  }

  const expiresMs = Date.parse(license.expiresAt);
  if (!Number.isFinite(expiresMs)) {
    return { due: false, daysRemaining: null };
  }

  const nowMs = now.getTime();
  const diffMs = expiresMs - nowMs;
  if (diffMs <= 0) {
    return { due: false, daysRemaining: 0 };
  }

  const safeWindowDays = Math.max(1, Math.min(60, Math.floor(windowDays)));
  const daysRemaining = Math.max(1, Math.ceil(diffMs / DAY_MS));

  if (diffMs > safeWindowDays * DAY_MS) {
    return { due: false, daysRemaining };
  }

  if (
    license.expiryReminderSentFor &&
    license.expiryReminderSentFor === license.expiresAt
  ) {
    return { due: false, daysRemaining };
  }

  return { due: true, daysRemaining };
}
