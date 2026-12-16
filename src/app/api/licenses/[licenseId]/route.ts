import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  customers,
  licenseActivations,
  productLicenses,
  products,
  stores,
} from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const updateLicenseSchema = z.object({
  status: z.enum(["active", "revoked"]).optional(),
  seatLimit: z.number().int().min(1).max(10000).nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  resetInstances: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ licenseId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { licenseId } = await context.params;
    const body = updateLicenseSchema.parse(await request.json());
    const db = await getDb();

    const existing = await db.query.productLicenses.findFirst({
      where: eq(productLicenses.id, licenseId),
    });
    if (!existing) {
      return NextResponse.json({ error: "License not found." }, { status: 404 });
    }

    const store = await db.query.stores.findFirst({
      where: and(
        eq(stores.id, existing.storeId),
        eq(stores.ownerId, auth.user.id),
      ),
    });
    if (!store) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const now = new Date().toISOString();
    const nextStatus = body.status ?? existing.status;
    const nextSeatLimit =
      body.seatLimit !== undefined ? body.seatLimit : existing.seatLimit;
    const nextExpiresAt =
      body.expiresAt !== undefined ? body.expiresAt : existing.expiresAt;

    await db
      .update(productLicenses)
      .set({
        status: nextStatus,
        seatLimit: nextSeatLimit,
        expiresAt: nextExpiresAt,
        ...(body.expiresAt !== undefined ? { expiryReminderSentFor: null } : {}),
        updatedAt: now,
      })
      .where(eq(productLicenses.id, existing.id));

    if (body.resetInstances) {
      await db
        .update(licenseActivations)
        .set({ deactivatedAt: now })
        .where(
          and(
            eq(licenseActivations.licenseId, existing.id),
            isNull(licenseActivations.deactivatedAt),
          ),
        );
    }

    const [product, customer] = await Promise.all([
      db.query.products.findFirst({ where: eq(products.id, existing.productId) }),
      db.query.customers.findFirst({ where: eq(customers.id, existing.customerId) }),
    ]);

    const webhookPayload = {
      licenseId: existing.id,
      licenseKey: existing.licenseKey,
      licenseKeyHash: existing.licenseKeyHash,
      orderId: existing.orderId,
      productId: existing.productId,
      externalProductId: product?.externalProductId ?? null,
      licensePlan: product?.licensePlan ?? null,
      status: nextStatus,
      seatLimit: nextSeatLimit,
      expiresAt: nextExpiresAt,
      resetInstances: Boolean(body.resetInstances),
      customerEmail: customer?.email ?? null,
    };

    const eventsToSend: Promise<void>[] = [];
    if (body.status && body.status !== existing.status) {
      eventsToSend.push(
        dispatchStoreWebhooks(
          store.id,
          body.status === "revoked" ? "license.revoked" : "license.reactivated",
          webhookPayload,
        ),
      );
    }

    if (
      body.seatLimit !== undefined ||
      body.expiresAt !== undefined ||
      body.resetInstances
    ) {
      eventsToSend.push(
        dispatchStoreWebhooks(store.id, "license.updated", webhookPayload),
      );
    }

    await Promise.allSettled(eventsToSend);

    return NextResponse.json({
      ok: true,
      license: {
        id: existing.id,
        licenseKey: existing.licenseKey,
        status: nextStatus,
        seatLimit: nextSeatLimit,
        expiresAt: nextExpiresAt,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update license.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
