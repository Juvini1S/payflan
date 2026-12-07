import "server-only";

import { hmacSha256Hex, timingSafeEqualHex } from "./crypto";
import { requireEnv } from "./env";

const RESET_TTL_SECONDS = 30 * 60; // 30 minutes

/**
 * Generates a 30-minute, single-use password reset token.
 * Including the user's current passwordHash in the HMAC automatically invalidates
 * the token the moment the password is changed.
 */
export async function createPasswordResetToken(
  userId: string,
  currentPasswordHash: string,
): Promise<string> {
  const secret = await requireEnv("AUTH_SECRET");
  const exp = Math.floor(Date.now() / 1000) + RESET_TTL_SECONDS;
  const payload = `${userId}.${exp}`;
  const sig = await hmacSha256Hex(
    `${payload}.${currentPasswordHash}`,
    secret,
  );
  return `prt_${payload}.${sig}`;
}

export function parsePasswordResetToken(token: string): {
  userId: string;
  exp: number;
  sig: string;
} | null {
  const clean = token.trim();
  if (!clean.startsWith("prt_")) return null;
  const body = clean.slice(4);
  const parts = body.split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!userId || !Number.isFinite(exp) || !sig) return null;
  return { userId, exp, sig };
}

export async function verifyPasswordResetToken(
  token: string,
  currentPasswordHash: string,
): Promise<{ valid: boolean; userId?: string }> {
  const parsed = parsePasswordResetToken(token);
  if (!parsed) return { valid: false };
  if (Math.floor(Date.now() / 1000) > parsed.exp) {
    return { valid: false };
  }
  const secret = await requireEnv("AUTH_SECRET");
  const expected = await hmacSha256Hex(
    `${parsed.userId}.${parsed.exp}.${currentPasswordHash}`,
    secret,
  );
  if (!timingSafeEqualHex(parsed.sig, expected)) {
    return { valid: false };
  }
  return { valid: true, userId: parsed.userId };
}
