import "server-only";

import { and, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customers,
  orders,
  productLicenses,
  products,
  stores,
} from "@/db/schema";
import { sendLicenseExpiryReminderEmail } from "./email.service";
import { getAppUrl, getEnv } from "./env";
import { isLicenseDueForExpiryReminder } from "./expiry-reminder";
import { sendStoreTelegramAlert } from "./telegram.service";
import { dispatchStoreWebhooks } from "./webhooks.service";

export interface ExpiryReminderResultItem {
  licenseId: string;
  licenseKey: string;
  customerEmail: string;
  productName: string;
  expiresAt: string;
  daysRemaining: number;
  emailSent: boolean;
  telegramSent: boolean;
}

export interface RunExpiryRemindersResult {
  ok: boolean;
  trigger: "auto" | "cron" | "manual";
  windowDays: number;
  checked: number;
  sent: number;
  items: ExpiryReminderResultItem[];
  errors: string[];
}

export async function runLicenseExpiryReminders(options?: {
  storeId?: string;
  ownerId?: string;
  windowDays?: number;
  trigger?: "auto" | "cron" | "manual";
}): Promise<RunExpiryRemindersResult> {
  const trigger = options?.trigger ?? "auto";
  const envWindow = Number((await getEnv("EXPIRY_REMINDER_DAYS")) || 7);
  const windowDays = Math.max(
    1,
    Math.min(
      60,
      Math.floor(
        options?.windowDays ?? (Number.isFinite(envWindow) ? envWindow : 7),
      ),
    ),
  );

  const db = await getDb();
  const appUrl = await getAppUrl();
  const now = new Date();
  const nowIso = now.toISOString();

  // Optional store scoping
  let allowedStoreIds: Set<string> | null = null;
  if (options?.storeId) {
    allowedStoreIds = new Set([options.storeId]);
  } else if (options?.ownerId) {
    const ownerStores = await db.query.stores.findMany({
      where: eq(stores.ownerId, options.ownerId),
    });
    allowedStoreIds = new Set(ownerStores.map((s) => s.id));
  }

  const candidateLicenses = await db.query.productLicenses.findMany({
    where: and(
      eq(productLicenses.status, "active"),
      isNotNull(productLicenses.expiresAt),
      ...(options?.storeId ? [eq(productLicenses.storeId, options.storeId)] : []),
    ),
  });

  const filtered = candidateLicenses.filter((lic) => {
    if (allowedStoreIds && !allowedStoreIds.has(lic.storeId)) return false;
    return true;
  });

  const items: ExpiryReminderResultItem[] = [];
  const errors: string[] = [];

  // Cache store/product/customer lookups for batch efficiency
  const storeCache = new Map<string, typeof stores.$inferSelect | undefined>();
  const productCache = new Map<string, typeof products.$inferSelect | undefined>();
  const customerCache = new Map<
    string,
    typeof customers.$inferSelect | undefined
  >();

  for (const lic of filtered) {
    const check = isLicenseDueForExpiryReminder(lic, now, windowDays);
    if (!check.due || !lic.expiresAt || check.daysRemaining === null) {
      continue;
    }

    try {
      let store = storeCache.get(lic.storeId);
      if (store === undefined && !storeCache.has(lic.storeId)) {
        store = await db.query.stores.findFirst({
          where: eq(stores.id, lic.storeId),
        });
        storeCache.set(lic.storeId, store);
      }

      let product = productCache.get(lic.productId);
      if (product === undefined && !productCache.has(lic.productId)) {
        product = await db.query.products.findFirst({
          where: eq(products.id, lic.productId),
        });
        productCache.set(lic.productId, product);
      }

      let customer = customerCache.get(lic.customerId);
      if (customer === undefined && !customerCache.has(lic.customerId)) {
        customer = await db.query.customers.findFirst({
          where: eq(customers.id, lic.customerId),
        });
        customerCache.set(lic.customerId, customer);
      }

      const order = await db.query.orders.findFirst({
        where: eq(orders.id, lic.orderId),
      });

      const customerEmail = customer?.email || order?.customerEmail || "";
      const customerName = customer?.name || order?.customerName || "";
      const storeName = store?.name || "PayFlan";
      const productName = product?.name || "Licencia";
      const renewParams = new URLSearchParams();
      if (store && !store.isDefault) {
        renewParams.set("store", store.slug);
      }
      renewParams.set("renew", lic.licenseKey);
      if (customerEmail) {
        renewParams.set("email", customerEmail);
      }
      const renewUrl = product
        ? `${appUrl}/buy/${product.slug}?${renewParams.toString()}`
        : `${appUrl}/portal`;
      const expiryFormatted = new Date(lic.expiresAt).toLocaleDateString(
        "es-GT",
        { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" },
      );

      let emailSent = false;
      if (customerEmail) {
        try {
          const emailRes = await sendLicenseExpiryReminderEmail({
            toEmail: customerEmail,
            customerName,
            storeName,
            storeLogoUrl: store?.logoUrl
              ? store.logoUrl.startsWith("http")
                ? store.logoUrl
                : `${appUrl}${store.logoUrl}`
              : null,
            accentColor: store?.primaryColor,
            supportEmail: store?.supportEmail,
            productName,
            licenseKey: lic.licenseKey,
            expiresAtFormatted: expiryFormatted,
            daysRemaining: check.daysRemaining,
            renewUrl,
          });
          emailSent = emailRes.sent;
          if (!emailRes.sent) {
            errors.push(
              `Email en modo "${emailRes.provider}" (configura RESEND_API_KEY y EMAIL_FROM en .env.docker).`,
            );
          }
        } catch (err) {
          errors.push(
            `Email error (${lic.licenseKey}): ${err instanceof Error ? err.message : "unknown"}`,
          );
        }
      }

      let telegramSent = false;
      try {
        const tg = await sendStoreTelegramAlert(lic.storeId, {
          emoji: "⏳",
          title: `Licencia vence en ${check.daysRemaining} día${check.daysRemaining === 1 ? "" : "s"}`,
          storeName,
          lines: [
            { label: "Producto", value: productName },
            { label: "Cliente", value: customerEmail || "—" },
            { label: "Licencia", value: lic.licenseKey },
            { label: "Vence", value: expiryFormatted },
            { label: "Correo enviado", value: emailSent ? "Sí" : "No" },
          ],
        });
        telegramSent = tg.ok;
      } catch (err) {
        errors.push(
          `Telegram error (${lic.licenseKey}): ${err instanceof Error ? err.message : "unknown"}`,
        );
      }

      await dispatchStoreWebhooks(lic.storeId, "license.expiring_soon", {
        licenseId: lic.id,
        licenseKey: lic.licenseKey,
        productId: lic.productId,
        externalProductId: product?.externalProductId ?? null,
        productName,
        customerEmail,
        customerName,
        expiresAt: lic.expiresAt,
        daysRemaining: check.daysRemaining,
      }).catch(() => undefined);

      // Only stamp this expiresAt when at least one notification channel succeeded
      if (emailSent || telegramSent) {
        await db
          .update(productLicenses)
          .set({
            expiryReminderSentFor: lic.expiresAt,
            updatedAt: nowIso,
          })
          .where(eq(productLicenses.id, lic.id));
      }

      items.push({
        licenseId: lic.id,
        licenseKey: lic.licenseKey,
        customerEmail,
        productName,
        expiresAt: lic.expiresAt,
        daysRemaining: check.daysRemaining,
        emailSent,
        telegramSent,
      });
    } catch (err) {
      errors.push(
        `License ${lic.licenseKey}: ${err instanceof Error ? err.message : "unexpected error"}`,
      );
    }
  }

  return {
    ok: true,
    trigger,
    windowDays,
    checked: filtered.length,
    sent: items.length,
    items,
    errors,
  };
}
