import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { gatewayConfigs, stores } from "@/db/schema";
import { listAllGateways } from "@/gateways/catalog";
import type { GatewayProviderId } from "@/gateways/types";
import { requireSession } from "@/lib/auth";
import { saveStoreGatewayConfig } from "@/lib/gateways.service";

const saveGatewaySchema = z.object({
  storeId: z.string().min(1),
  provider: z.string().min(1),
  mode: z.enum(["sandbox", "live"]).default("sandbox"),
  enabled: z.boolean().default(true),
  displayName: z.string().min(1).max(80).optional(),
  supportedCurrencies: z.array(z.string().length(3)).default(["GTQ", "USD"]),
  credentials: z.record(z.string(), z.string()).default({}),
  publicConfig: z.record(z.string(), z.unknown()).default({}),
  webhookSecret: z.string().optional(),
});

export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId");

  const db = await getDb();
  const userStores = await db.query.stores.findMany({
    where: eq(stores.ownerId, auth.user.id),
  });
  const activeStore =
    (storeId ? userStores.find((s) => s.id === storeId) : userStores[0]) ?? null;

  const configs = activeStore
    ? await db.query.gatewayConfigs.findMany({
        where: eq(gatewayConfigs.storeId, activeStore.id),
      })
    : [];

  return NextResponse.json({
    storeId: activeStore?.id ?? null,
    catalog: listAllGateways(),
    configured: configs.map((c) => ({
      id: c.id,
      provider: c.provider,
      mode: c.mode,
      enabled: c.enabled,
      displayName: c.displayName,
      supportedCurrencies: JSON.parse(c.supportedCurrenciesJson || "[]"),
      publicConfig: JSON.parse(c.publicConfigJson || "{}"),
      hasWebhookSecret: Boolean(c.webhookSecretEncrypted),
      updatedAt: c.updatedAt,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = saveGatewaySchema.parse(await request.json());
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, body.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    await saveStoreGatewayConfig({
      storeId: body.storeId,
      provider: body.provider as GatewayProviderId,
      mode: body.mode,
      enabled: body.enabled,
      displayName: body.displayName ?? body.provider,
      supportedCurrencies: body.supportedCurrencies,
      credentials: body.credentials,
      publicConfig: body.publicConfig,
      webhookSecret: body.webhookSecret,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save gateway.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

const patchGatewayFeeSchema = z.object({
  id: z.string().min(1),
  storeId: z.string().min(1),
  feePercent: z.number().min(0).max(25).default(0),
  feeFixedCents: z.number().int().min(0).max(100_000).default(0),
});

export async function PATCH(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = patchGatewayFeeSchema.parse(await request.json());
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, body.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const existing = await db.query.gatewayConfigs.findFirst({
      where: and(
        eq(gatewayConfigs.id, body.id),
        eq(gatewayConfigs.storeId, store.id),
      ),
    });
    if (!existing) {
      return NextResponse.json({ error: "Gateway not found." }, { status: 404 });
    }

    let currentPublic: Record<string, unknown> = {};
    try {
      currentPublic = JSON.parse(existing.publicConfigJson || "{}") as Record<
        string,
        unknown
      >;
    } catch {
      currentPublic = {};
    }

    const nextPublic: Record<string, unknown> = {
      ...currentPublic,
      feePercent: Math.round(body.feePercent * 100) / 100,
      feeFixedCents: Math.round(body.feeFixedCents),
    };

    await db
      .update(gatewayConfigs)
      .set({
        publicConfigJson: JSON.stringify(nextPublic),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(gatewayConfigs.id, existing.id));

    return NextResponse.json({ ok: true, publicConfig: nextPublic });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update gateway fee.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
