import { NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customers,
  licenseActivations,
  productLicenses,
  stores,
} from "@/db/schema";
import { getCustomerSession } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ licenseId: string }> },
) {
  try {
    const session = await getCustomerSession();
    if (!session) {
      return NextResponse.json(
        { error: "Sesión de cliente expirada. Vuelve a iniciar sesión." },
        { status: 401 },
      );
    }

    const { licenseId } = await context.params;
    const db = await getDb();

    const customerRows = await db.query.customers.findMany({
      where: eq(customers.email, session.email.trim().toLowerCase()),
    });
    const allowedCustomerIds = Array.from(
      new Set([...customerRows.map((c) => c.id), session.customerId]),
    );

    const license = await db.query.productLicenses.findFirst({
      where: and(
        eq(productLicenses.id, licenseId),
        inArray(productLicenses.customerId, allowedCustomerIds),
      ),
    });

    if (!license) {
      return NextResponse.json(
        { error: "Licencia no encontrada." },
        { status: 404 },
      );
    }

    const activeList = await db.query.licenseActivations.findMany({
      where: and(
        eq(licenseActivations.licenseId, license.id),
        isNull(licenseActivations.deactivatedAt),
      ),
    });

    let remoteDeactivated = false;
    const storeRow = await db.query.stores.findFirst({
      where: eq(stores.id, license.storeId),
    });
    const isPaylic = license.licenseKey.startsWith("PAYLIC1.");
    const defaultExternalApiUrl = (
      (await getEnv("EXTERNAL_LICENSE_API_URL")) || ""
    )
      .trim()
      .replace(/\/+$/, "");
    const externalAdminToken = (
      (await getEnv("EXTERNAL_LICENSE_ADMIN_TOKEN")) || ""
    ).trim();
    const externalApiUrl = (
      storeRow?.licenseApiUrl ||
      defaultExternalApiUrl ||
      (isPaylic ? "https://licenses.payflan.com" : "")
    )
      .trim()
      .replace(/\/+$/, "");

    if (externalApiUrl && (isPaylic || activeList.length === 0)) {
      let lookupKey = license.licenseKey;
      if (isPaylic) {
        try {
          const parts = license.licenseKey.split(".");
          if (parts.length >= 2) {
            const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
            const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
            const parsed = JSON.parse(
              Buffer.from(padded, "base64").toString("utf8"),
            ) as { licenseKey?: string; key?: string; id?: string };
            lookupKey = parsed.licenseKey || parsed.key || parsed.id || lookupKey;
          }
        } catch {
          // fallback
        }
      }
      try {
        const res = await fetch(`${externalApiUrl}/api/v1/payflan/deactivate`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(externalAdminToken
              ? { Authorization: `Bearer ${externalAdminToken}` }
              : {}),
          },
          body: JSON.stringify({
            licenseKey: lookupKey,
            force: true,
            deactivatedBy: "customer_portal",
          }),
          signal: AbortSignal.timeout(6_000),
        });
        if (res.ok) remoteDeactivated = true;
      } catch {
        // Non-fatal if external vault is unreachable
      }
    }

    if (activeList.length === 0) {
      return NextResponse.json({
        ok: true,
        deactivated: remoteDeactivated ? 1 : 0,
      });
    }

    const now = new Date().toISOString();
    await db
      .update(licenseActivations)
      .set({ deactivatedAt: now })
      .where(
        and(
          eq(licenseActivations.licenseId, license.id),
          isNull(licenseActivations.deactivatedAt),
        ),
      );

    await dispatchStoreWebhooks(license.storeId, "license.deactivated", {
      licenseId: license.id,
      licenseKey: license.licenseKey,
      customerEmail: session.email,
      deactivatedBy: "customer_portal",
      instances: activeList.map((a) => ({
        instanceId: a.instanceId,
        instanceName: a.instanceName,
      })),
    });

    return NextResponse.json({ ok: true, deactivated: activeList.length });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "No se pudo liberar la instancia.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
