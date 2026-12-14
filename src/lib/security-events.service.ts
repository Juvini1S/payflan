import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { securityEvents } from "@/db/schema";
import { logSecurityEvent, type SecurityEventType } from "./security";

export type SecuritySeverity = "info" | "warning" | "critical";

const MAX_STORED_EVENTS = 500;

export function getSecurityEventSeverity(
  event: SecurityEventType,
): SecuritySeverity {
  if (
    event === "payment_mismatch" ||
    event === "webhook_sig_failed" ||
    event === "csrf_blocked"
  ) {
    return "critical";
  }
  if (
    event === "login_failed" ||
    event === "rate_limit_exceeded" ||
    event === "cors_blocked" ||
    event === "upload_rejected" ||
    event === "unauthorized_access" ||
    event === "portal_blocked"
  ) {
    return "warning";
  }
  return "info";
}

/**
 * Logs a structured `[SECURITY]` console event AND persists it to SQLite
 * for the Pro Security Audit viewer. Never throws into caller flows.
 */
export async function recordSecurityEvent(params: {
  event: SecurityEventType;
  ip?: string;
  path?: string;
  detail?: string;
  meta?: Record<string, string | number | boolean | null | undefined>;
}): Promise<void> {
  logSecurityEvent(params);
  try {
    const db = await getDb();
    const now = new Date().toISOString();
    await db.insert(securityEvents).values({
      id: crypto.randomUUID(),
      event: params.event,
      severity: getSecurityEventSeverity(params.event),
      ip: params.ip ?? "unknown",
      path: params.path ?? null,
      detail: params.detail?.slice(0, 500) ?? null,
      metaJson: JSON.stringify(params.meta ?? {}),
      createdAt: now,
    });

    // Periodically prune oldest rows beyond MAX_STORED_EVENTS
    if (Math.random() < 0.1) {
      const stale = await db
        .select({ id: securityEvents.id })
        .from(securityEvents)
        .orderBy(desc(securityEvents.createdAt))
        .offset(MAX_STORED_EVENTS)
        .limit(200);
      if (stale.length > 0) {
        await db.delete(securityEvents).where(
          inArray(
            securityEvents.id,
            stale.map((r) => r.id),
          ),
        );
      }
    }
  } catch {
    // Persistence failure must never interrupt auth or checkout flows
  }
}

export async function listSecurityEvents(options?: {
  limit?: number;
  severity?: SecuritySeverity;
  event?: string;
}) {
  const db = await getDb();
  const conditions = [];
  if (options?.severity) {
    conditions.push(eq(securityEvents.severity, options.severity));
  }
  if (options?.event) {
    conditions.push(eq(securityEvents.event, options.event));
  }

  return db.query.securityEvents.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    orderBy: [desc(securityEvents.createdAt)],
    limit: Math.min(200, Math.max(1, options?.limit ?? 100)),
  });
}

export async function getSecurityEventsSummary() {
  const db = await getDb();
  const recent = await db.query.securityEvents.findMany({
    orderBy: [desc(securityEvents.createdAt)],
    limit: MAX_STORED_EVENTS,
  });

  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  let critical = 0;
  let warning = 0;
  let failedLogins24h = 0;

  for (const row of recent) {
    if (row.severity === "critical") critical += 1;
    else if (row.severity === "warning") warning += 1;
    if (
      row.event === "login_failed" &&
      new Date(row.createdAt).getTime() >= cutoff24h
    ) {
      failedLogins24h += 1;
    }
  }

  return {
    total: recent.length,
    critical,
    warning,
    failedLogins24h,
  };
}

export async function clearSecurityEvents(): Promise<void> {
  const db = await getDb();
  await db.delete(securityEvents);
}
