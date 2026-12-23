import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { webhookDeliveries, webhookEndpoints } from "@/db/schema";
import { decryptWithSecret, hmacSha256Hex } from "./crypto";
import { requireEnv } from "./env";
import { validateWebhookTargetUrl } from "./url-safety";

export type OutboundWebhookEvent =
  | "order.paid"
  | "order.refunded"
  | "order.awaiting_verification"
  | "order.rejected"
  | "license.created"
  | "license.updated"
  | "license.revoked"
  | "license.reactivated"
  | "license.expiring_soon"
  | "license.recovery_requested"
  | "license.activated"
  | "license.deactivated"
  | "subscription.created"
  | "subscription.renewed"
  | "subscription.cancelled"
  | "pro_license.issued"
  | "auth.password_reset_requested";

export async function dispatchStoreWebhooks(
  storeId: string,
  eventType: OutboundWebhookEvent,
  data: Record<string, unknown>,
): Promise<void> {
  const db = await getDb();
  const endpoints = await db.query.webhookEndpoints.findMany({
    where: and(
      eq(webhookEndpoints.storeId, storeId),
      eq(webhookEndpoints.active, true),
    ),
  });
  if (endpoints.length === 0) return;

  const encSecret = await requireEnv("ENCRYPTION_KEY");
  const now = new Date().toISOString();
  const timestamp = Math.floor(Date.now() / 1000);

  await Promise.allSettled(
    endpoints.map(async (endpoint) => {
      let subscribedEvents: string[] = ["*"];
      try {
        subscribedEvents = JSON.parse(endpoint.eventsJson) as string[];
      } catch {
        subscribedEvents = ["*"];
      }

      if (
        !subscribedEvents.includes("*") &&
        !subscribedEvents.includes(eventType)
      ) {
        return;
      }

      const deliveryId = crypto.randomUUID();
      const payload = JSON.stringify({
        id: deliveryId,
        event: eventType,
        storeId,
        createdAt: now,
        data,
      });

      const signingSecret = await decryptWithSecret(
        endpoint.secretEncrypted,
        encSecret,
      );
      const signature = await hmacSha256Hex(`${timestamp}.${payload}`, signingSecret);

      let statusCode: number | null = null;
      let responseBody = "";
      let deliveredAt: string | null = null;

      try {
        const safe = validateWebhookTargetUrl(endpoint.url, {
          allowHttp: process.env.NODE_ENV !== "production",
        });
        if (!safe.valid || !safe.normalizedUrl) {
          throw new Error(safe.reason || "Blocked unsafe webhook target URL");
        }
        const res = await fetch(safe.normalizedUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Payments-Event": eventType,
            "X-Payments-Delivery": deliveryId,
            "X-Payments-Signature": `t=${timestamp},v1=${signature}`,
          },
          body: payload,
          signal: AbortSignal.timeout(10_000),
        });
        statusCode = res.status;
        responseBody = (await res.text()).slice(0, 1000);
        if (res.ok) {
          deliveredAt = new Date().toISOString();
        }
      } catch (err) {
        responseBody =
          err instanceof Error ? err.message : "Webhook delivery failed";
      }

      await db.insert(webhookDeliveries).values({
        id: deliveryId,
        endpointId: endpoint.id,
        storeId,
        eventType,
        payloadJson: payload,
        statusCode,
        responseBody,
        attemptCount: 1,
        deliveredAt,
        nextRetryAt: deliveredAt
          ? null
          : new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        createdAt: now,
      });
    }),
  );
}

export interface RetryWebhookDeliveryResult {
  ok: boolean;
  statusCode: number | null;
  responseBody: string;
  attemptCount: number;
  deliveredAt: string | null;
}

export async function retryWebhookDelivery(
  deliveryId: string,
  storeId: string,
): Promise<RetryWebhookDeliveryResult> {
  const db = await getDb();
  const delivery = await db.query.webhookDeliveries.findFirst({
    where: and(
      eq(webhookDeliveries.id, deliveryId),
      eq(webhookDeliveries.storeId, storeId),
    ),
  });
  if (!delivery) {
    throw new Error("Entrega de webhook no encontrada.");
  }

  const endpoint = await db.query.webhookEndpoints.findFirst({
    where: and(
      eq(webhookEndpoints.id, delivery.endpointId),
      eq(webhookEndpoints.storeId, storeId),
    ),
  });
  if (!endpoint) {
    throw new Error("El endpoint de webhook ya no existe.");
  }

  const encSecret = await requireEnv("ENCRYPTION_KEY");
  const signingSecret = await decryptWithSecret(
    endpoint.secretEncrypted,
    encSecret,
  );
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await hmacSha256Hex(
    `${timestamp}.${delivery.payloadJson}`,
    signingSecret,
  );

  let statusCode: number | null = null;
  let responseBody = "";
  let deliveredAt: string | null = null;
  let ok = false;

  try {
    const safe = validateWebhookTargetUrl(endpoint.url, {
      allowHttp: process.env.NODE_ENV !== "production",
    });
    if (!safe.valid || !safe.normalizedUrl) {
      throw new Error(safe.reason || "Blocked unsafe webhook target URL");
    }
    const res = await fetch(safe.normalizedUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Payments-Event": delivery.eventType,
        "X-Payments-Delivery": delivery.id,
        "X-Payments-Signature": `t=${timestamp},v1=${signature}`,
      },
      body: delivery.payloadJson,
      signal: AbortSignal.timeout(10_000),
    });
    statusCode = res.status;
    responseBody = (await res.text()).slice(0, 1000);
    ok = res.ok;
    if (res.ok) {
      deliveredAt = new Date().toISOString();
    }
  } catch (err) {
    responseBody =
      err instanceof Error ? err.message : "Webhook redelivery failed";
  }

  const nextAttemptCount = (delivery.attemptCount ?? 1) + 1;
  await db
    .update(webhookDeliveries)
    .set({
      statusCode,
      responseBody,
      attemptCount: nextAttemptCount,
      deliveredAt,
      nextRetryAt: deliveredAt
        ? null
        : new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    })
    .where(eq(webhookDeliveries.id, delivery.id));

  return {
    ok,
    statusCode,
    responseBody,
    attemptCount: nextAttemptCount,
    deliveredAt,
  };
}
