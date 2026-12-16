import { NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, licenseActivations, productLicenses } from "@/db/schema";
import { getCustomerSession } from "@/lib/auth";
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

    if (activeList.length === 0) {
      return NextResponse.json({ ok: true, deactivated: 0 });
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
