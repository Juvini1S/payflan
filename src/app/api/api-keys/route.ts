import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { apiKeys, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { generateToken, sha256Hex } from "@/lib/crypto";

const createApiKeySchema = z.object({
  storeId: z.string().min(1),
  name: z.string().min(2).max(80),
  scopes: z.array(z.string()).min(1).default(["products:read", "orders:read"]),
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
  if (!activeStore) return NextResponse.json({ apiKeys: [] });

  const rows = await db.query.apiKeys.findMany({
    where: and(eq(apiKeys.storeId, activeStore.id), isNull(apiKeys.revokedAt)),
    orderBy: [desc(apiKeys.createdAt)],
  });

  return NextResponse.json({
    apiKeys: rows.map((k) => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.keyPrefix,
      scopes: JSON.parse(k.scopesJson || "[]"),
      lastUsedAt: k.lastUsedAt,
      createdAt: k.createdAt,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = createApiKeySchema.parse(await request.json());
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, body.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const rawKey = generateToken("pk_live", 24);
    const keyHash = await sha256Hex(rawKey);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.insert(apiKeys).values({
      id,
      storeId: store.id,
      userId: auth.user.id,
      name: body.name.trim(),
      keyPrefix: `${rawKey.slice(0, 14)}…`,
      keyHash,
      scopesJson: JSON.stringify(body.scopes),
      createdAt: now,
    });

    return NextResponse.json(
      {
        id,
        name: body.name.trim(),
        rawKey,
        keyPrefix: `${rawKey.slice(0, 14)}…`,
        scopes: body.scopes,
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not create API key.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const keyId = url.searchParams.get("id");
  if (!keyId) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  const db = await getDb();
  const record = await db.query.apiKeys.findFirst({
    where: and(eq(apiKeys.id, keyId), eq(apiKeys.userId, auth.user.id)),
  });
  if (!record) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await db
    .update(apiKeys)
    .set({ revokedAt: new Date().toISOString() })
    .where(eq(apiKeys.id, record.id));

  return NextResponse.json({ ok: true });
}
