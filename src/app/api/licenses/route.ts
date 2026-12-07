import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  customers,
  licenseActivations,
  orders,
  productLicenses,
  products,
  stores,
} from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { generateLicenseKey, sha256Hex } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import {
  PLATFORM_PRO_FEATURES,
  signPlatformLicense,
} from "@/lib/platform-license";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const createManualLicenseSchema = z.object({
  storeId: z.string().min(1),
  productId: z.string().min(1),
  customerEmail: z.string().email(),
  customerName: z.string().max(120).optional().default(""),
  seatLimit: z.number().int().min(1).max(10000).nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(300).optional().default(""),
});

export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId");
  if (!storeId) {
    return NextResponse.json({ error: "Missing storeId." }, { status: 400 });
  }

  const db = await getDb();
  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
  });
  if (!store) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  const [rows, storeProducts, storeCustomers, storeOrders, activeActivations] =
    await Promise.all([
      db.query.productLicenses.findMany({
        where: eq(productLicenses.storeId, storeId),
        orderBy: [desc(productLicenses.createdAt)],
        limit: 200,
      }),
      db.query.products.findMany({ where: eq(products.storeId, storeId) }),
      db.query.customers.findMany({ where: eq(customers.storeId, storeId) }),
      db.query.orders.findMany({ where: eq(orders.storeId, storeId) }),
      db.query.licenseActivations.findMany({
        where: and(
          eq(licenseActivations.storeId, storeId),
          isNull(licenseActivations.deactivatedAt),
        ),
      }),
    ]);

  const productMap = new Map(storeProducts.map((p) => [p.id, p]));
  const customerMap = new Map(storeCustomers.map((c) => [c.id, c]));
  const orderMap = new Map(storeOrders.map((o) => [o.id, o]));
  const activationCounts = new Map<string, number>();
  for (const act of activeActivations) {
    activationCounts.set(
      act.licenseId,
      (activationCounts.get(act.licenseId) ?? 0) + 1,
    );
  }

  return NextResponse.json({
    licenses: rows.map((lic) => {
      const prod = productMap.get(lic.productId);
      const cust = customerMap.get(lic.customerId);
      const ord = orderMap.get(lic.orderId);
      return {
        id: lic.id,
        licenseKey: lic.licenseKey,
        status: lic.status,
        seatLimit: lic.seatLimit,
        expiresAt: lic.expiresAt,
        createdAt: lic.createdAt,
        productId: lic.productId,
        productName: prod?.name ?? "Producto",
        licensePlan: prod?.licensePlan ?? null,
        externalProductId: prod?.externalProductId ?? null,
        customerEmail: cust?.email ?? ord?.customerEmail ?? "",
        customerName: cust?.name ?? ord?.customerName ?? "",
        orderNumber: ord?.orderNumber ?? "",
        activeInstances: activationCounts.get(lic.id) ?? 0,
      };
    }),
  });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = createManualLicenseSchema.parse(await request.json());
    const db = await getDb();

    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, body.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const product = await db.query.products.findFirst({
      where: and(
        eq(products.id, body.productId),
        eq(products.storeId, store.id),
      ),
    });
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const now = new Date().toISOString();
    const normalizedEmail = body.customerEmail.trim().toLowerCase();

    let customer = await db.query.customers.findFirst({
      where: and(
        eq(customers.storeId, store.id),
        eq(customers.email, normalizedEmail),
      ),
    });
    if (!customer) {
      const customerId = crypto.randomUUID();
      await db.insert(customers).values({
        id: customerId,
        storeId: store.id,
        email: normalizedEmail,
        name: body.customerName.trim() || normalizedEmail.split("@")[0],
        metadataJson: "{}",
        createdAt: now,
        updatedAt: now,
      });
      customer = await db.query.customers.findFirst({
        where: eq(customers.id, customerId),
      });
    }
    if (!customer) {
      throw new Error("Could not create customer.");
    }

    const orderId = crypto.randomUUID();
    const orderNumber = `MAN-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    await db.insert(orders).values({
      id: orderId,
      storeId: store.id,
      orderNumber,
      customerId: customer.id,
      customerEmail: normalizedEmail,
      customerName: customer.name,
      productId: product.id,
      gatewayProvider: "manual_grant",
      gatewayMode: "live",
      status: "paid",
      subtotalCents: 0,
      discountCents: 0,
      taxCents: 0,
      totalCents: 0,
      refundedCents: 0,
      currency: product.currency,
      extraSeats: 0,
      customDataJson: JSON.stringify({
        manualGrant: true,
        notes: body.notes.trim(),
      }),
      paidAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const prefix =
      (product.licensePrefix || "PAY")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8) || "PAY";

    const seatLimit =
      body.seatLimit !== undefined ? body.seatLimit : (product.baseSeatLimit ?? null);
    const expiresAt = body.expiresAt ?? null;

    let licenseKey = generateLicenseKey(prefix, product.licensePlan);
    if (product.licenseFormat === "ed25519_pro") {
      const issuerPrivateKey = await getEnv("LICENSE_ISSUER_PRIVATE_KEY");
      if (issuerPrivateKey) {
        licenseKey = await signPlatformLicense(
          {
            key: generateLicenseKey("PRO"),
            plan: "pro",
            email: normalizedEmail,
            features: [...PLATFORM_PRO_FEATURES],
            maxStores: seatLimit,
            issuedAt: now,
            expiresAt,
          },
          issuerPrivateKey,
        );
      }
    }

    const licenseKeyHash = await sha256Hex(licenseKey);
    const licenseId = crypto.randomUUID();

    await db.insert(productLicenses).values({
      id: licenseId,
      storeId: store.id,
      productId: product.id,
      orderId,
      customerId: customer.id,
      licenseKey,
      licenseKeyHash,
      status: "active",
      seatLimit,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    await dispatchStoreWebhooks(store.id, "license.created", {
      licenseId,
      licenseKey,
      licenseKeyHash,
      licensePrefix: prefix,
      orderId,
      orderNumber,
      productId: product.id,
      externalProductId: product.externalProductId ?? null,
      licensePlan: product.licensePlan ?? null,
      seatLimit,
      expiresAt,
      customerEmail: normalizedEmail,
      customerName: customer.name,
      manual: true,
      notes: body.notes.trim() || null,
    });

    return NextResponse.json(
      {
        license: {
          id: licenseId,
          licenseKey,
          status: "active",
          seatLimit,
          expiresAt,
          createdAt: now,
          productId: product.id,
          productName: product.name,
          licensePlan: product.licensePlan ?? null,
          externalProductId: product.externalProductId ?? null,
          customerEmail: normalizedEmail,
          customerName: customer.name,
          orderNumber,
          activeInstances: 0,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not issue license.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
