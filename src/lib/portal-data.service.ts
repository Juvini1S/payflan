import "server-only";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { getEnv } from "@/lib/env";
import {
  parseCartItemsSnapshot,
  parseOrderBumpSnapshot,
} from "@/lib/order-bump";
import {
  customers,
  licenseActivations,
  orders,
  productFiles,
  productLicenses,
  products,
  productVariants,
  stores,
  subscriptions,
} from "@/db/schema";

export const VERIFIED_PORTAL_STATUSES = [
  "paid",
  "refunded",
  "partially_refunded",
] as const;

export interface PortalDownloadItem {
  id: string;
  filename: string;
  sizeBytes: number;
  downloadUrl: string;
}

export interface PortalOrderItem {
  id: string;
  orderNumber: string;
  status: string;
  productName: string;
  variantName: string | null;
  gatewayProvider: string;
  totalCents: number;
  currency: string;
  paidAt: string | null;
  createdAt: string;
  deliveryContent: string | null;
  files: PortalDownloadItem[];
}

export interface PortalLicenseItem {
  id: string;
  licenseKey: string;
  status: string;
  productName: string;
  variantName: string | null;
  seatLimit: number | null;
  expiresAt: string | null;
  createdAt: string;
  store: {
    name: string;
    slug: string;
    logoUrl: string | null;
    primaryColor: string;
  } | null;
  activeInstance: {
    id: string;
    instanceId: string;
    instanceName: string;
    activatedAt: string;
    lastValidatedAt: string;
  } | null;
}

export interface PortalSubscriptionItem {
  id: string;
  productName: string;
  variantName: string | null;
  gatewayProvider: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  createdAt: string;
}

export interface PortalStoreBranding {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string;
  supportEmail: string | null;
}

export interface PortalDashboardData {
  email: string;
  customerName: string;
  customerPhone: string;
  customerCountry: string;
  store: PortalStoreBranding | null;
  orders: PortalOrderItem[];
  licenses: PortalLicenseItem[];
  subscriptions: PortalSubscriptionItem[];
  limitedSingleOrderMode: boolean;
}

export async function loadCustomerPortalData(input: {
  customerId: string;
  storeId: string;
  email: string;
  /** When set (e.g. custom single-store domain), restrict results to this store only. */
  scopeToStoreId?: string | null;
}): Promise<PortalDashboardData> {
  const db = await getDb();
  const normalizedEmail = input.email.trim().toLowerCase();
  const scopedStoreId = input.scopeToStoreId?.trim() || null;

  // Find all customer records for this verified email (across all stores on shared hub, or scoped on custom domain)
  const matchingCustomerRows = await db.query.customers.findMany({
    where: scopedStoreId
      ? and(
          eq(customers.email, normalizedEmail),
          eq(customers.storeId, scopedStoreId),
        )
      : eq(customers.email, normalizedEmail),
  });
  const customerIds = Array.from(
    new Set([
      ...matchingCustomerRows.map((c) => c.id),
      ...(input.customerId && !input.customerId.startsWith("email:")
        ? [input.customerId]
        : []),
    ]),
  );

  const [storeRow, matchedOrders, matchedLicenses, matchedSubs] =
    await Promise.all([
      db.query.stores.findFirst({
        where: eq(stores.id, scopedStoreId || input.storeId),
      }),
      db.query.orders.findMany({
        where: scopedStoreId
          ? and(
              eq(orders.customerEmail, normalizedEmail),
              eq(orders.storeId, scopedStoreId),
              inArray(orders.status, [...VERIFIED_PORTAL_STATUSES]),
            )
          : and(
              eq(orders.customerEmail, normalizedEmail),
              inArray(orders.status, [...VERIFIED_PORTAL_STATUSES]),
            ),
        orderBy: [desc(orders.createdAt)],
        limit: 80,
      }),
      customerIds.length > 0
        ? db.query.productLicenses.findMany({
            where: scopedStoreId
              ? and(
                  inArray(productLicenses.customerId, customerIds),
                  eq(productLicenses.storeId, scopedStoreId),
                )
              : inArray(productLicenses.customerId, customerIds),
            orderBy: [desc(productLicenses.createdAt)],
            limit: 80,
          })
        : Promise.resolve([]),
      customerIds.length > 0
        ? db.query.subscriptions.findMany({
            where: scopedStoreId
              ? and(
                  inArray(subscriptions.customerId, customerIds),
                  eq(subscriptions.storeId, scopedStoreId),
                )
              : inArray(subscriptions.customerId, customerIds),
            orderBy: [desc(subscriptions.createdAt)],
            limit: 80,
          })
        : Promise.resolve([]),
    ]);

  const customerRow =
    matchingCustomerRows.find((c) => c.id === input.customerId) ??
    matchingCustomerRows[0] ??
    null;

  const bumpByOrderId = new Map<string, ReturnType<typeof parseOrderBumpSnapshot>>();
  const cartItemsByOrderId = new Map<string, ReturnType<typeof parseCartItemsSnapshot>>();
  const extraProductIds: string[] = [];
  for (const o of matchedOrders) {
    const bump = parseOrderBumpSnapshot(o.customDataJson);
    if (bump) {
      bumpByOrderId.set(o.id, bump);
      extraProductIds.push(bump.productId);
    }
    const cartItems = parseCartItemsSnapshot(o.customDataJson);
    if (cartItems.length > 0) {
      cartItemsByOrderId.set(o.id, cartItems);
      for (const ci of cartItems) extraProductIds.push(ci.productId);
    }
  }

  const productIds = Array.from(
    new Set([
      ...matchedOrders.map((o) => o.productId),
      ...extraProductIds,
      ...matchedLicenses.map((l) => l.productId),
      ...matchedSubs.map((s) => s.productId),
    ]),
  );
  const variantIds = Array.from(
    new Set(
      [
        ...matchedOrders.map((o) => o.variantId),
        ...matchedLicenses.map((l) => l.variantId),
        ...matchedSubs.map((s) => s.variantId),
      ].filter((v): v is string => Boolean(v)),
    ),
  );
  const licenseIds = matchedLicenses.map((l) => l.id);
  const licenseStoreIds = Array.from(
    new Set(matchedLicenses.map((l) => l.storeId).filter(Boolean)),
  );

  const [productRows, variantRows, fileRows, activationRows, licenseStoreRows] =
    await Promise.all([
      productIds.length > 0
        ? db.query.products.findMany({
            where: inArray(products.id, productIds),
          })
        : Promise.resolve([]),
      variantIds.length > 0
        ? db.query.productVariants.findMany({
            where: inArray(productVariants.id, variantIds),
          })
        : Promise.resolve([]),
      productIds.length > 0
        ? db.query.productFiles.findMany({
            where: inArray(productFiles.productId, productIds),
          })
        : Promise.resolve([]),
      licenseIds.length > 0
        ? db.query.licenseActivations.findMany({
            where: and(
              inArray(licenseActivations.licenseId, licenseIds),
              isNull(licenseActivations.deactivatedAt),
            ),
            orderBy: [desc(licenseActivations.lastValidatedAt)],
          })
        : Promise.resolve([]),
      licenseStoreIds.length > 0
        ? db.query.stores.findMany({
            where: inArray(stores.id, licenseStoreIds),
          })
        : Promise.resolve([]),
    ]);

  const productMap = new Map(productRows.map((p) => [p.id, p]));
  const variantMap = new Map(variantRows.map((v) => [v.id, v]));
  const licenseStoreMap = new Map(licenseStoreRows.map((s) => [s.id, s]));

  const filesByProduct = new Map<string, Array<typeof productFiles.$inferSelect>>();
  for (const f of fileRows) {
    const list = filesByProduct.get(f.productId) ?? [];
    list.push(f);
    filesByProduct.set(f.productId, list);
  }

  const activeActivationByLicense = new Map<
    string,
    typeof licenseActivations.$inferSelect
  >();
  for (const act of activationRows) {
    if (!activeActivationByLicense.has(act.licenseId)) {
      activeActivationByLicense.set(act.licenseId, act);
    }
  }

  // Optional live status lookup against external license vault (e.g. licenses.payflan.com)
  const defaultExternalApiUrl = (
    (await getEnv("EXTERNAL_LICENSE_API_URL")) || ""
  )
    .trim()
    .replace(/\/+$/, "");
  const externalAdminToken = (
    (await getEnv("EXTERNAL_LICENSE_ADMIN_TOKEN")) || ""
  ).trim();

  function extractPaylicKey(tokenOrKey: string): string {
    if (!tokenOrKey.startsWith("PAYLIC1.")) return tokenOrKey;
    try {
      const parts = tokenOrKey.split(".");
      if (parts.length >= 2) {
        const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
        const json = JSON.parse(
          Buffer.from(padded, "base64").toString("utf8"),
        ) as { licenseKey?: string; key?: string; id?: string };
        return json.licenseKey || json.key || json.id || tokenOrKey;
      }
    } catch {
      // fallback
    }
    return tokenOrKey;
  }

  const externalActiveByLicense = new Map<
    string,
    {
      id: string;
      instanceId: string;
      instanceName: string;
      activatedAt: string;
      lastValidatedAt: string;
    }
  >();

  await Promise.allSettled(
    matchedLicenses.map(async (l) => {
      if (activeActivationByLicense.has(l.id)) return;
      const licStore = licenseStoreMap.get(l.storeId);
      const isPaylic = l.licenseKey.startsWith("PAYLIC1.");
      const apiUrl = (
        licStore?.licenseApiUrl ||
        defaultExternalApiUrl ||
        (isPaylic ? "https://licenses.payflan.com" : "")
      )
        .trim()
        .replace(/\/+$/, "");
      if (!apiUrl) return;
      const lookupKey = extractPaylicKey(l.licenseKey);
      try {
        const res = await fetch(
          `${apiUrl}/api/v1/payflan/status?licenseKey=${encodeURIComponent(lookupKey)}`,
          {
            method: "GET",
            headers: {
              ...(externalAdminToken
                ? { Authorization: `Bearer ${externalAdminToken}` }
                : {}),
            },
            signal: AbortSignal.timeout(2_500),
          },
        );
        if (!res.ok) return;
        const payload = (await res.json()) as {
          activeInstance?: {
            instanceId?: string;
            instanceName?: string;
            activatedAt?: string;
            lastValidatedAt?: string;
          } | null;
          instanceId?: string;
          instanceName?: string;
          activatedAt?: string;
          lastValidatedAt?: string;
        };
        const inst = payload.activeInstance ?? (payload.instanceId ? payload : null);
        if (inst?.instanceId) {
          externalActiveByLicense.set(l.id, {
            id: `ext-${l.id}`,
            instanceId: inst.instanceId,
            instanceName: inst.instanceName || inst.instanceId,
            activatedAt: inst.activatedAt || l.createdAt,
            lastValidatedAt: inst.lastValidatedAt || inst.activatedAt || l.createdAt,
          });
        }
      } catch {
        // Silent fallback if external vault does not expose /status or times out
      }
    }),
  );

  return {
    email: normalizedEmail,
    customerName:
      customerRow?.name?.trim() ||
      matchedOrders.find((o) => o.customerName?.trim())?.customerName?.trim() ||
      "",
    customerPhone: customerRow?.phone?.trim() || "",
    customerCountry: customerRow?.country?.trim() || "",
    store: storeRow
      ? {
          id: storeRow.id,
          name: storeRow.name,
          slug: storeRow.slug,
          logoUrl: storeRow.logoUrl,
          primaryColor: storeRow.primaryColor,
          supportEmail: storeRow.supportEmail,
        }
      : null,
    orders: matchedOrders.map((o) => {
      const prod = productMap.get(o.productId);
      const variant = o.variantId ? variantMap.get(o.variantId) : undefined;
      const bump = bumpByOrderId.get(o.id) ?? null;
      const bumpProd = bump ? productMap.get(bump.productId) : undefined;
      const cartItems = cartItemsByOrderId.get(o.id) ?? [];
      const extraCartProductIds = cartItems
        .map((c) => c.productId)
        .filter((pid) => pid !== o.productId && pid !== bump?.productId);
      const productFilesList = filesByProduct.get(o.productId) ?? [];
      const bumpFilesList = bump ? (filesByProduct.get(bump.productId) ?? []) : [];
      const cartExtraFiles = extraCartProductIds.flatMap(
        (pid) => filesByProduct.get(pid) ?? [],
      );
      const eligibleFiles =
        o.status === "paid"
          ? [
              ...productFilesList
                .filter((f) => !f.variantId || f.variantId === o.variantId)
                .map((f) => ({
                  id: f.id,
                  filename: f.filename,
                  sizeBytes: f.sizeBytes,
                  downloadUrl: `/api/downloads/${f.id}?orderId=${encodeURIComponent(o.id)}`,
                })),
              ...[...bumpFilesList, ...cartExtraFiles]
                .filter((f) => !f.variantId)
                .map((f) => ({
                  id: f.id,
                  filename: f.filename,
                  sizeBytes: f.sizeBytes,
                  downloadUrl: `/api/downloads/${f.id}?orderId=${encodeURIComponent(o.id)}`,
                })),
            ]
          : [];

      const extraCartDeliveries = extraCartProductIds
        .map((pid) => productMap.get(pid))
        .filter((p): p is NonNullable<typeof p> => Boolean(p?.deliveryContent?.trim()))
        .map((p) => `--- ${p.name} ---\n${p.deliveryContent.trim()}`);

      const combinedDelivery =
        o.status === "paid"
          ? [
              prod?.deliveryContent?.trim() || "",
              bumpProd?.deliveryContent?.trim()
                ? `--- ${bumpProd.name} ---\n${bumpProd.deliveryContent.trim()}`
                : "",
              ...extraCartDeliveries,
            ]
              .filter(Boolean)
              .join("\n\n") || null
          : null;

      return {
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        productName: bump
          ? `${prod?.name ?? "Producto digital"} + ${bump.name}`
          : (prod?.name ?? "Producto digital"),
        variantName: variant?.name ?? null,
        gatewayProvider: o.gatewayProvider,
        totalCents: o.totalCents,
        currency: o.currency,
        paidAt: o.paidAt,
        createdAt: o.createdAt,
        deliveryContent: combinedDelivery,
        files: eligibleFiles,
      };
    }),
    licenses: matchedLicenses.map((l) => {
      const prod = productMap.get(l.productId);
      const variant = l.variantId ? variantMap.get(l.variantId) : undefined;
      const act = activeActivationByLicense.get(l.id);
      const extAct = externalActiveByLicense.get(l.id) ?? null;
      const licStore = licenseStoreMap.get(l.storeId);
      return {
        id: l.id,
        licenseKey: l.licenseKey,
        status: l.status,
        productName: prod?.name ?? "Licencia de software",
        variantName: variant?.name ?? null,
        seatLimit: l.seatLimit,
        expiresAt: l.expiresAt,
        createdAt: l.createdAt,
        store: licStore
          ? {
              name: licStore.name,
              slug: licStore.slug,
              logoUrl: licStore.logoUrl,
              primaryColor: licStore.primaryColor,
            }
          : null,
        activeInstance: act
          ? {
              id: act.id,
              instanceId: act.instanceId,
              instanceName: act.instanceName,
              activatedAt: act.activatedAt,
              lastValidatedAt: act.lastValidatedAt,
            }
          : extAct,
      };
    }),
    subscriptions: matchedSubs.map((s) => {
      const prod = productMap.get(s.productId);
      const variant = s.variantId ? variantMap.get(s.variantId) : undefined;
      return {
        id: s.id,
        productName: prod?.name ?? "Suscripción",
        variantName: variant?.name ?? null,
        gatewayProvider: s.gatewayProvider,
        status: s.status,
        currentPeriodEnd: s.currentPeriodEnd,
        cancelAtPeriodEnd: s.cancelAtPeriodEnd,
        cancelledAt: s.cancelledAt,
        createdAt: s.createdAt,
      };
    }),
    limitedSingleOrderMode: false,
  };
}
