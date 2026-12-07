import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  customers,
  orders,
  productLicenses,
  products,
  webhookEndpoints,
} from "@/db/schema";
import { sendLicenseRecoveryEmail } from "@/lib/email.service";
import { getEnv } from "@/lib/env";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const recoverSchema = z.object({
  email: z.string().email(),
});

// Simple per-email cooldown (2 minutes) to avoid abuse
const recentRecoveryRequests = new Map<string, number>();
const COOLDOWN_MS = 2 * 60 * 1000;

export async function POST(request: Request) {
  try {
    const body = recoverSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();

    const nowMs = Date.now();
    const lastSent = recentRecoveryRequests.get(email) ?? 0;
    if (nowMs - lastSent < COOLDOWN_MS) {
      return NextResponse.json({
        ok: true,
        message:
          "Si existen licencias activas asociadas a ese correo, ya te enviamos un correo hace unos momentos. Revisa tu bandeja o spam.",
      });
    }
    recentRecoveryRequests.set(email, nowMs);
    if (recentRecoveryRequests.size > 500) {
      for (const [k, ts] of recentRecoveryRequests) {
        if (nowMs - ts > COOLDOWN_MS) recentRecoveryRequests.delete(k);
      }
    }

    const db = await getDb();
    const matchedCustomers = await db.query.customers.findMany({
      where: eq(customers.email, email),
    });

    let recoveryItems: Array<{
      productName: string;
      licensePlan: string | null;
      billingMode: string;
      licenseKey: string;
      orderNumber: string;
      orderId: string;
      seatLimit: number | null;
      expiresAt: string | null;
    }> = [];
    const customerName = matchedCustomers.find((c) => c.name?.trim())?.name?.trim() || "";

    if (matchedCustomers.length > 0) {
      const customerIds = matchedCustomers.map((c) => c.id);
      const activeLicenses = await db.query.productLicenses.findMany({
        where: and(
          inArray(productLicenses.customerId, customerIds),
          eq(productLicenses.status, "active"),
        ),
        orderBy: [desc(productLicenses.createdAt)],
        limit: 50,
      });

      if (activeLicenses.length > 0) {
        const productIds = Array.from(
          new Set(activeLicenses.map((l) => l.productId)),
        );
        const orderIds = Array.from(
          new Set(activeLicenses.map((l) => l.orderId)),
        );

        const [matchedProducts, matchedOrders] = await Promise.all([
          db.query.products.findMany({
            where: inArray(products.id, productIds),
          }),
          db.query.orders.findMany({
            where: inArray(orders.id, orderIds),
          }),
        ]);

        const prodMap = new Map(matchedProducts.map((p) => [p.id, p]));
        const ordMap = new Map(matchedOrders.map((o) => [o.id, o]));

        recoveryItems = activeLicenses.map((lic) => {
          const prod = prodMap.get(lic.productId);
          return {
            productName: prod?.name ?? "Producto",
            licensePlan: prod?.licensePlan ?? null,
            billingMode: lic.expiresAt
              ? prod?.billingInterval === "year"
                ? "yearly"
                : "monthly"
              : "lifetime",
            licenseKey: lic.licenseKey,
            orderNumber: ordMap.get(lic.orderId)?.orderNumber ?? "ORD",
            orderId: lic.orderId,
            seatLimit: lic.seatLimit,
            expiresAt: lic.expiresAt,
          };
        });
      }
    }

    const hasResendInPayments = Boolean(await getEnv("RESEND_API_KEY"));
    if (hasResendInPayments) {
      if (recoveryItems.length > 0) {
        await sendLicenseRecoveryEmail({
          toEmail: email,
          licenses: recoveryItems,
        });
      }
    } else {
      // Delegate email delivery to connected store webhook(s) (e.g. Cloudflare Worker with Resend + D1)
      const activeEndpoints = await db.query.webhookEndpoints.findMany({
        where: eq(webhookEndpoints.active, true),
      });
      const storeIds = Array.from(
        new Set(activeEndpoints.map((e) => e.storeId)),
      );
      await Promise.allSettled(
        storeIds.map((storeId) =>
          dispatchStoreWebhooks(storeId, "license.recovery_requested", {
            customerEmail: email,
            customerName,
            licenses: recoveryItems,
          }),
        ),
      );
    }

    return NextResponse.json({
      ok: true,
      message:
        "Si existen licencias activas asociadas a ese correo, te las enviamos en este momento. Revisa tu bandeja de entrada o carpeta de spam.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Correo electrónico inválido.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
