import "server-only";

import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, products, stores } from "@/db/schema";
import { getAppUrl } from "./env";
import { sendAbandonedCheckoutEmail } from "./email.service";
import { formatMoney } from "./pricing";

export interface AbandonedRecoveryResult {
  checked: number;
  sent: number;
  skippedAlreadyPaid: number;
  errors: string[];
}

/**
 * Finds pending orders older than `minAgeMinutes` (default 60 min) and newer than
 * `maxAgeHours` (default 48h) for stores with `abandonedRecoveryEnabled = true`,
 * skips buyers who subsequently completed a paid order for the same product,
 * and sends a single gentle recovery email per abandoned order.
 */
export async function runAbandonedCheckoutReminders(options?: {
  minAgeMinutes?: number;
  maxAgeHours?: number;
  storeId?: string;
}): Promise<AbandonedRecoveryResult> {
  const minAgeMinutes = Math.max(10, options?.minAgeMinutes ?? 60);
  const maxAgeHours = Math.max(2, options?.maxAgeHours ?? 48);

  const db = await getDb();
  const appUrl = await getAppUrl();

  const targetStores = options?.storeId
    ? await db.query.stores.findMany({
        where: eq(stores.id, options.storeId),
      })
    : await db.query.stores.findMany({
        where: and(
          eq(stores.status, "active"),
          eq(stores.abandonedRecoveryEnabled, true),
        ),
      });

  if (targetStores.length === 0) {
    return { checked: 0, sent: 0, skippedAlreadyPaid: 0, errors: [] };
  }

  const nowMs = Date.now();
  const olderThanIso = new Date(nowMs - minAgeMinutes * 60_000).toISOString();
  const newerThanIso = new Date(nowMs - maxAgeHours * 3_600_000).toISOString();

  let checked = 0;
  let sent = 0;
  let skippedAlreadyPaid = 0;
  const errors: string[] = [];

  for (const store of targetStores) {
    const pendingOrders = await db.query.orders.findMany({
      where: and(
        eq(orders.storeId, store.id),
        eq(orders.status, "pending"),
        isNull(orders.abandonedReminderSentAt),
        lt(orders.createdAt, olderThanIso),
        gt(orders.createdAt, newerThanIso),
      ),
    });

    if (pendingOrders.length === 0) continue;

    // Deduplicate by customerEmail+productId in this batch so a customer who clicked Pay twice gets only 1 email
    const seenKeys = new Set<string>();

    for (const ord of pendingOrders) {
      checked += 1;
      const email = ord.customerEmail.trim().toLowerCase();
      if (!email || !email.includes("@")) continue;

      const dedupeKey = `${email}:${ord.productId}`;
      if (seenKeys.has(dedupeKey)) {
        await db
          .update(orders)
          .set({ abandonedReminderSentAt: new Date().toISOString() })
          .where(eq(orders.id, ord.id));
        continue;
      }
      seenKeys.add(dedupeKey);

      // Skip if the buyer already paid for this product in the same store after starting this checkout
      const laterPaid = await db.query.orders.findFirst({
        where: and(
          eq(orders.storeId, store.id),
          eq(orders.productId, ord.productId),
          eq(orders.customerEmail, email),
          eq(orders.status, "paid"),
          gt(orders.createdAt, newerThanIso),
        ),
      });

      if (laterPaid) {
        skippedAlreadyPaid += 1;
        await db
          .update(orders)
          .set({ abandonedReminderSentAt: new Date().toISOString() })
          .where(eq(orders.id, ord.id));
        continue;
      }

      const product = await db.query.products.findFirst({
        where: eq(products.id, ord.productId),
      });
      if (!product || product.status !== "published") continue;

      const resumeUrl = `${appUrl}/buy/${encodeURIComponent(product.slug)}?store=${encodeURIComponent(store.slug)}&email=${encodeURIComponent(email)}`;

      try {
        const result = await sendAbandonedCheckoutEmail({
          toEmail: email,
          customerName: ord.customerName,
          storeName: store.name,
          productName: product.name,
          amountFormatted: formatMoney(ord.totalCents, ord.currency),
          resumeUrl,
          supportEmail: store.supportEmail,
          accentColor: store.primaryColor,
        });
        if (result.sent) {
          sent += 1;
          await db
            .update(orders)
            .set({ abandonedReminderSentAt: new Date().toISOString() })
            .where(eq(orders.id, ord.id));
        }
      } catch (err) {
        errors.push(
          `${ord.orderNumber}: ${err instanceof Error ? err.message : "Error enviando correo"}`,
        );
      }
    }
  }

  return { checked, sent, skippedAlreadyPaid, errors };
}
