import { NextResponse } from "next/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { licenseActivations, productLicenses, products } from "@/db/schema";
import { sha256Hex } from "@/lib/crypto";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const licenseActionSchema = z.object({
  licenseKey: z.string().min(4).optional(),
  licenseKeyHash: z.string().min(32).optional(),
  productId: z.string().min(1).optional(),
  instanceId: z.string().min(1).max(128).optional(),
  instanceName: z.string().max(120).optional(),
  instanceUrl: z.string().max(500).optional(),
  appVersion: z.string().max(64).optional(),
  deviceMeta: z.record(z.string(), z.unknown()).optional(),
});

function parseStringArray(jsonText: string | null | undefined): string[] {
  if (!jsonText) return [];
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function productMatches(
  product: typeof products.$inferSelect | undefined,
  requestedProductId: string | undefined,
): boolean {
  if (!requestedProductId) return true;
  if (!product) return false;
  return (
    product.id === requestedProductId ||
    product.externalProductId === requestedProductId
  );
}

/**
 * Universal Software License Authority API:
 *   POST /api/v1/licenses/activate
 *   POST /api/v1/licenses/validate
 *   POST /api/v1/licenses/deactivate
 *
 * Compatible with both generic apps (licenseKey) AND QuetzalMail's exact protocol:
 * - activate: { licenseKey, productId, instanceId, instanceUrl, appVersion }
 * - validate: { licenseKey | licenseKeyHash, productId, instanceId, instanceUrl, appVersion }
 * - deactivate: { productId, instanceId } or { licenseKey, instanceId }
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ action: string }> },
) {
  try {
    const { action } = await context.params;
    if (!["activate", "validate", "deactivate"].includes(action)) {
      return NextResponse.json(
        { valid: false, state: "invalid", error: "Unknown license action." },
        { status: 404 },
      );
    }

    const body = licenseActionSchema.parse(await request.json());
    const db = await getDb();
    const now = new Date();
    const nowIso = now.toISOString();

    // --- DEACTIVATE (supports QuetzalMail `{ productId, instanceId }` without licenseKey) ---
    if (action === "deactivate") {
      if (!body.instanceId) {
        return NextResponse.json(
          {
            valid: false,
            state: "invalid",
            error: "instanceId is required to deactivate a license.",
          },
          { status: 400 },
        );
      }

      let targetLicense: typeof productLicenses.$inferSelect | undefined;
      let targetProduct: typeof products.$inferSelect | undefined;

      if (body.licenseKey) {
        targetLicense = await db.query.productLicenses.findFirst({
          where: eq(
            productLicenses.licenseKey,
            body.licenseKey.trim().toUpperCase(),
          ),
        });
      } else if (body.licenseKeyHash) {
        targetLicense = await db.query.productLicenses.findFirst({
          where: eq(
            productLicenses.licenseKeyHash,
            body.licenseKeyHash.trim().toLowerCase(),
          ),
        });
      } else {
        // Lookup active activation by instanceId (+ optional productId)
        const activeRows = await db.query.licenseActivations.findMany({
          where: and(
            eq(licenseActivations.instanceId, body.instanceId),
            isNull(licenseActivations.deactivatedAt),
          ),
        });
        for (const row of activeRows) {
          const lic = await db.query.productLicenses.findFirst({
            where: eq(productLicenses.id, row.licenseId),
          });
          if (!lic) continue;
          const prod = await db.query.products.findFirst({
            where: eq(products.id, lic.productId),
          });
          if (productMatches(prod, body.productId)) {
            targetLicense = lic;
            targetProduct = prod;
            break;
          }
        }
      }

      if (targetLicense) {
        await db
          .update(licenseActivations)
          .set({ deactivatedAt: nowIso })
          .where(
            and(
              eq(licenseActivations.licenseId, targetLicense.id),
              eq(licenseActivations.instanceId, body.instanceId),
            ),
          );

        await dispatchStoreWebhooks(
          targetLicense.storeId,
          "license.deactivated",
          {
            licenseId: targetLicense.id,
            licenseKey: targetLicense.licenseKey,
            instanceId: body.instanceId,
          },
        );
      }

      return NextResponse.json({
        valid: false,
        state: "deactivated",
        deactivated: true,
        instanceId: body.instanceId,
        productId:
          targetProduct?.externalProductId ||
          body.productId ||
          targetLicense?.productId,
      });
    }

    // --- ACTIVATE / VALIDATE: Resolve license by licenseKey OR licenseKeyHash ---
    let license: typeof productLicenses.$inferSelect | undefined;

    if (body.licenseKey) {
      const normalizedKey = body.licenseKey.trim();
      license =
        (await db.query.productLicenses.findFirst({
          where: eq(productLicenses.licenseKey, normalizedKey),
        })) ??
        (await db.query.productLicenses.findFirst({
          where: eq(productLicenses.licenseKey, normalizedKey.toUpperCase()),
        }));

      // Backfill licenseKeyHash for older licenses created before migration 0002
      if (license && !license.licenseKeyHash) {
        const computedHash = await sha256Hex(license.licenseKey);
        await db
          .update(productLicenses)
          .set({ licenseKeyHash: computedHash, updatedAt: nowIso })
          .where(eq(productLicenses.id, license.id));
        license = { ...license, licenseKeyHash: computedHash };
      }
    } else if (body.licenseKeyHash) {
      const normalizedHash = body.licenseKeyHash.trim().toLowerCase();
      license = await db.query.productLicenses.findFirst({
        where: eq(productLicenses.licenseKeyHash, normalizedHash),
      });
      // Fallback scan strictly for legacy licenses that don't have licenseKeyHash yet
      if (!license) {
        const legacyLicenses = await db.query.productLicenses.findMany({
          where: isNull(productLicenses.licenseKeyHash),
          limit: 500,
        });
        for (const candidate of legacyLicenses) {
          const h = await sha256Hex(candidate.licenseKey);
          if (h === normalizedHash) {
            await db
              .update(productLicenses)
              .set({ licenseKeyHash: h, updatedAt: nowIso })
              .where(eq(productLicenses.id, candidate.id));
            license = { ...candidate, licenseKeyHash: h };
            break;
          }
        }
      }
    } else {
      return NextResponse.json(
        {
          valid: false,
          state: "invalid",
          error: "Provide licenseKey or licenseKeyHash.",
        },
        { status: 400 },
      );
    }

    if (!license) {
      return NextResponse.json(
        {
          valid: false,
          state: "invalid",
          status: "not_found",
          error: "License key not found.",
        },
        { status: 403 },
      );
    }

    const product = await db.query.products.findFirst({
      where: eq(products.id, license.productId),
    });

    if (!productMatches(product, body.productId)) {
      return NextResponse.json(
        {
          valid: false,
          state: "invalid",
          status: "product_mismatch",
          error: "This license key does not belong to this product.",
        },
        { status: 403 },
      );
    }

    const resolvedProductId = product?.externalProductId || license.productId;
    const resolvedPlan = product?.licensePlan || undefined;
    const resolvedFeatures = parseStringArray(product?.licenseFeaturesJson);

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
      const state = expired ? "expired" : "invalid";
      return NextResponse.json(
        {
          valid: false,
          state,
          status: state,
          productId: resolvedProductId,
          plan: resolvedPlan,
          features: [],
          seatLimit: license.seatLimit,
          seatsUsed: activeActivations.length,
          error: expired ? "License has expired." : "License is not active.",
        },
        { status: 200 },
      );
    }

    // --- VALIDATE ---
    if (action === "validate") {
      const matched = body.instanceId
        ? activeActivations.find((a) => a.instanceId === body.instanceId)
        : undefined;

      if (matched) {
        await db
          .update(licenseActivations)
          .set({
            lastValidatedAt: nowIso,
            ...(body.instanceUrl || body.appVersion
              ? {
                  deviceMetaJson: JSON.stringify({
                    ...body.deviceMeta,
                    ...(body.instanceUrl ? { instanceUrl: body.instanceUrl } : {}),
                    ...(body.appVersion ? { appVersion: body.appVersion } : {}),
                  }),
                }
              : {}),
          })
          .where(eq(licenseActivations.id, matched.id));
      }

      const valid = body.instanceId ? Boolean(matched) : true;
      return NextResponse.json({
        valid,
        state: valid ? "active" : "invalid",
        status: valid ? "active" : "not_activated",
        instanceId: body.instanceId,
        productId: resolvedProductId,
        plan: resolvedPlan,
        features: valid ? resolvedFeatures : [],
        seatLimit: license.seatLimit,
        seatsUsed: activeActivations.length,
        seatsRemaining:
          license.seatLimit === null
            ? null
            : Math.max(0, license.seatLimit - activeActivations.length),
        expiresAt: license.expiresAt,
      });
    }

    // --- ACTIVATE ---
    const instanceId = body.instanceId || crypto.randomUUID();
    const existing = activeActivations.find((a) => a.instanceId === instanceId);

    // Every license allows strictly 1 active instance/installation at a time
    // (can be deactivated and reactivated on another server). `seatLimit` tracks
    // included plan seats/accounts (e.g. mailbox accounts), not concurrent servers.
    const maxInstallations = 1;

    if (!existing && activeActivations.length >= maxInstallations) {
      return NextResponse.json(
        {
          valid: false,
          state: "invalid",
          status: "instance_limit_reached",
          productId: resolvedProductId,
          seatLimit: license.seatLimit,
          seatsUsed: activeActivations.length,
          maxInstances: maxInstallations,
          error:
            "This license is already active on another instance. Deactivate it first to activate on a new installation.",
        },
        { status: 409 },
      );
    }

    const meta = {
      ...(body.deviceMeta ?? {}),
      ...(body.instanceUrl ? { instanceUrl: body.instanceUrl } : {}),
      ...(body.appVersion ? { appVersion: body.appVersion } : {}),
    };

    await db
      .insert(licenseActivations)
      .values({
        id: crypto.randomUUID(),
        licenseId: license.id,
        storeId: license.storeId,
        instanceId,
        instanceName: body.instanceName || body.instanceUrl || "Instance",
        deviceMetaJson: JSON.stringify(meta),
        activatedAt: nowIso,
        lastValidatedAt: nowIso,
        deactivatedAt: null,
      })
      .onConflictDoUpdate({
        target: [licenseActivations.licenseId, licenseActivations.instanceId],
        set: {
          instanceName: body.instanceName || body.instanceUrl || "Instance",
          deviceMetaJson: JSON.stringify(meta),
          lastValidatedAt: nowIso,
          deactivatedAt: null,
        },
      });

    // Concurrency reconciliation: if two different servers raced in the same millisecond,
    // strictly keep the single earliest activation and reject any latecomer with 409.
    const postActive = await db.query.licenseActivations.findMany({
      where: and(
        eq(licenseActivations.licenseId, license.id),
        isNull(licenseActivations.deactivatedAt),
      ),
      orderBy: [asc(licenseActivations.activatedAt), asc(licenseActivations.id)],
    });
    if (postActive.length > maxInstallations) {
      const winner = postActive[0];
      if (winner && winner.instanceId !== instanceId) {
        await db
          .update(licenseActivations)
          .set({ deactivatedAt: nowIso })
          .where(
            and(
              eq(licenseActivations.licenseId, license.id),
              eq(licenseActivations.instanceId, instanceId),
            ),
          );
        return NextResponse.json(
          {
            valid: false,
            state: "invalid",
            status: "instance_limit_reached",
            productId: resolvedProductId,
            seatLimit: license.seatLimit,
            seatsUsed: maxInstallations,
            maxInstances: maxInstallations,
            error:
              "This license is already active on another instance. Deactivate it first to activate on a new installation.",
          },
          { status: 409 },
        );
      }
    }

    const seatsUsed = existing
      ? activeActivations.length
      : activeActivations.length + 1;

    await dispatchStoreWebhooks(license.storeId, "license.activated", {
      licenseId: license.id,
      licenseKey: license.licenseKey,
      instanceId,
      instanceUrl: body.instanceUrl,
      seatsUsed,
      seatLimit: license.seatLimit,
    });

    return NextResponse.json({
      valid: true,
      state: "active",
      status: "active",
      instanceId,
      productId: resolvedProductId,
      plan: resolvedPlan,
      features: resolvedFeatures,
      seatLimit: license.seatLimit,
      seatsUsed,
      seatsRemaining:
        license.seatLimit === null
          ? null
          : Math.max(0, license.seatLimit - seatsUsed),
      expiresAt: license.expiresAt,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "License request failed.";
    return NextResponse.json(
      { valid: false, state: "invalid", error: message },
      { status: 400 },
    );
  }
}
