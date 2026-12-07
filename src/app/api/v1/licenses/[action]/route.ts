import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { licenseActivations, productLicenses } from "@/db/schema";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const licenseActionSchema = z.object({
  licenseKey: z.string().min(4),
  instanceId: z.string().min(1).max(128).optional(),
  instanceName: z.string().max(120).optional(),
  deviceMeta: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ action: string }> },
) {
  try {
    const { action } = await context.params;
    if (!["activate", "validate", "deactivate"].includes(action)) {
      return NextResponse.json({ error: "Unknown license action." }, { status: 404 });
    }

    const body = licenseActionSchema.parse(await request.json());
    const db = await getDb();
    const license = await db.query.productLicenses.findFirst({
      where: eq(productLicenses.licenseKey, body.licenseKey.trim().toUpperCase()),
    });

    if (!license) {
      return NextResponse.json(
        { valid: false, status: "not_found", error: "License key not found." },
        { status: 404 },
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const expired =
      Boolean(license.expiresAt) &&
      new Date(license.expiresAt as string).getTime() <= now.getTime();
    const activeActivations = await db.query.licenseActivations.findMany({
      where: and(
        eq(licenseActivations.licenseId, license.id),
        isNull(licenseActivations.deactivatedAt),
      ),
    });

    if (license.status !== "active" || expired) {
      return NextResponse.json(
        {
          valid: false,
          status: expired ? "expired" : license.status,
          seatLimit: license.seatLimit,
          seatsUsed: activeActivations.length,
          error: expired ? "License has expired." : "License is not active.",
        },
        { status: 403 },
      );
    }

    if (action === "validate") {
      const matched = body.instanceId
        ? activeActivations.find((a) => a.instanceId === body.instanceId)
        : undefined;
      if (matched) {
        await db
          .update(licenseActivations)
          .set({ lastValidatedAt: nowIso })
          .where(eq(licenseActivations.id, matched.id));
      }

      const valid = body.instanceId ? Boolean(matched) : true;
      return NextResponse.json({
        valid,
        status: valid ? "active" : "not_activated",
        productId: license.productId,
        variantId: license.variantId,
        seatLimit: license.seatLimit,
        seatsUsed: activeActivations.length,
        seatsRemaining:
          license.seatLimit === null
            ? null
            : Math.max(0, license.seatLimit - activeActivations.length),
        expiresAt: license.expiresAt,
      });
    }

    const instanceId = body.instanceId || crypto.randomUUID();

    if (action === "activate") {
      const existing = activeActivations.find((a) => a.instanceId === instanceId);
      if (
        !existing &&
        license.seatLimit !== null &&
        activeActivations.length >= license.seatLimit
      ) {
        return NextResponse.json(
          {
            valid: false,
            status: "seat_limit_reached",
            seatLimit: license.seatLimit,
            seatsUsed: activeActivations.length,
            error: `License seat limit reached (${license.seatLimit}).`,
          },
          { status: 409 },
        );
      }

      await db
        .insert(licenseActivations)
        .values({
          id: crypto.randomUUID(),
          licenseId: license.id,
          storeId: license.storeId,
          instanceId,
          instanceName: body.instanceName || "Device",
          deviceMetaJson: JSON.stringify(body.deviceMeta ?? {}),
          activatedAt: nowIso,
          lastValidatedAt: nowIso,
          deactivatedAt: null,
        })
        .onConflictDoUpdate({
          target: [licenseActivations.licenseId, licenseActivations.instanceId],
          set: {
            instanceName: body.instanceName || "Device",
            lastValidatedAt: nowIso,
            deactivatedAt: null,
          },
        });

      const seatsUsed = existing
        ? activeActivations.length
        : activeActivations.length + 1;

      await dispatchStoreWebhooks(license.storeId, "license.activated", {
        licenseId: license.id,
        licenseKey: license.licenseKey,
        instanceId,
        seatsUsed,
        seatLimit: license.seatLimit,
      });

      return NextResponse.json({
        valid: true,
        status: "active",
        instanceId,
        seatLimit: license.seatLimit,
        seatsUsed,
        seatsRemaining:
          license.seatLimit === null
            ? null
            : Math.max(0, license.seatLimit - seatsUsed),
      });
    }

    // deactivate
    if (!body.instanceId) {
      return NextResponse.json(
        { error: "instanceId is required to deactivate a license." },
        { status: 400 },
      );
    }

    await db
      .update(licenseActivations)
      .set({ deactivatedAt: nowIso })
      .where(
        and(
          eq(licenseActivations.licenseId, license.id),
          eq(licenseActivations.instanceId, body.instanceId),
        ),
      );

    await dispatchStoreWebhooks(license.storeId, "license.deactivated", {
      licenseId: license.id,
      licenseKey: license.licenseKey,
      instanceId: body.instanceId,
    });

    return NextResponse.json({
      deactivated: true,
      instanceId: body.instanceId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "License request failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
