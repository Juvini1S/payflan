import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores, webhookDeliveries, webhookEndpoints } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { encryptWithSecret, generateToken } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";
import { validateWebhookTargetUrl } from "@/lib/url-safety";
import { invalidateStoreWebhookPresetsCache } from "@/lib/webhook-presets.service";

const createWebhookSchema = z.object({
  storeId: z.string().min(1),
  name: z.string().trim().max(80).optional().default(""),
  url: z.string().url(),
  events: z.array(z.string()).min(1).default(["*"]),
});

const renameWebhookSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().max(80),
});

export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId");
  const db = await getDb();
  const userStores = await db.query.stores.findMany({
    where: eq(stores.ownerId, auth.user.id),
  });
  const activeStore =
    (storeId ? userStores.find((s) => s.id === storeId) : userStores[0]) ?? null;
  if (!activeStore) {
    return NextResponse.json({ endpoints: [], deliveries: [] });
  }

  const [endpoints, deliveries] = await Promise.all([
    db.query.webhookEndpoints.findMany({
      where: eq(webhookEndpoints.storeId, activeStore.id),
      orderBy: [desc(webhookEndpoints.createdAt)],
    }),
    db.query.webhookDeliveries.findMany({
      where: eq(webhookDeliveries.storeId, activeStore.id),
      orderBy: [desc(webhookDeliveries.createdAt)],
      limit: 25,
    }),
  ]);

  return NextResponse.json({
    endpoints: endpoints.map((e) => ({
      id: e.id,
      name: e.name || "",
      url: e.url,
      events: JSON.parse(e.eventsJson || '["*"]'),
      active: e.active,
      createdAt: e.createdAt,
    })),
    deliveries,
  });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = createWebhookSchema.parse(await request.json());
    const urlCheck = validateWebhookTargetUrl(body.url, {
      allowHttp: process.env.NODE_ENV !== "production",
    });
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      return NextResponse.json(
        { error: urlCheck.reason || "Invalid webhook URL." },
        { status: 400 },
      );
    }

    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, body.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const encKey = await requireEnv("ENCRYPTION_KEY");
    const signingSecret = generateToken("whsec", 24);
    const secretEncrypted = await encryptWithSecret(signingSecret, encKey);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.insert(webhookEndpoints).values({
      id,
      storeId: store.id,
      name: body.name,
      url: urlCheck.normalizedUrl,
      secretEncrypted,
      eventsJson: JSON.stringify(body.events),
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    invalidateStoreWebhookPresetsCache(store.id);

    return NextResponse.json(
      {
        id,
        name: body.name,
        url: urlCheck.normalizedUrl,
        events: body.events,
        signingSecret,
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not create webhook.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = renameWebhookSchema.parse(await request.json());
    const db = await getDb();
    const endpoint = await db.query.webhookEndpoints.findFirst({
      where: eq(webhookEndpoints.id, body.id),
    });
    if (!endpoint) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const store = await db.query.stores.findFirst({
      where: and(
        eq(stores.id, endpoint.storeId),
        eq(stores.ownerId, auth.user.id),
      ),
    });
    if (!store) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await db
      .update(webhookEndpoints)
      .set({ name: body.name, updatedAt: new Date().toISOString() })
      .where(eq(webhookEndpoints.id, endpoint.id));

    return NextResponse.json({ ok: true, id: endpoint.id, name: body.name });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not rename webhook.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const endpointId = url.searchParams.get("id");
  if (!endpointId) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  const db = await getDb();
  const endpoint = await db.query.webhookEndpoints.findFirst({
    where: eq(webhookEndpoints.id, endpointId),
  });
  if (!endpoint) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, endpoint.storeId), eq(stores.ownerId, auth.user.id)),
  });
  if (!store) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, endpoint.id));
  invalidateStoreWebhookPresetsCache(endpoint.storeId);
  return NextResponse.json({ ok: true });
}
