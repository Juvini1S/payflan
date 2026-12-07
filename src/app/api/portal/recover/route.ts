import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { customers, orders, productLicenses, products } from "@/db/schema";
import { sendLicenseRecoveryEmail } from "@/lib/email.service";

const recoverSchema = z.object({
  email: z.string().email(),
});

// Simple per-email cooldown (3 minutes) to avoid abuse
const recentRecoveryRequests = new Map<string, number>();
const COOLDOWN_MS = 3 * 60 * 1000;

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
    // Keep map bounded
    if (recentRecoveryRequests.size > 500) {
      for (const [k, ts] of recentRecoveryRequests) {
        if (nowMs - ts > COOLDOWN_MS) recentRecoveryRequests.delete(k);
      }
    }

    const db = await getDb();
    const matchedCustomers = await db.query.customers.findMany({
      where: eq(customers.email, email),
    });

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

        await sendLicenseRecoveryEmail({
          toEmail: email,
          licenses: activeLicenses.map((lic) => ({
            productName: prodMap.get(lic.productId)?.name ?? "Producto",
            licenseKey: lic.licenseKey,
            orderNumber: ordMap.get(lic.orderId)?.orderNumber ?? "ORD",
            orderId: lic.orderId,
            seatLimit: lic.seatLimit,
            expiresAt: lic.expiresAt,
          })),
        });
      }
    }

    // Always return neutral message to prevent email enumeration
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
