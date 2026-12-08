import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { encryptWithSecret } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";

const updateStoreSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and hyphens")
    .optional(),
  description: z.string().max(1000).optional(),
  logoUrl: z
    .string()
    .refine(
      (v) => v === "" || v.startsWith("/api/stores/") || /^https?:\/\//i.test(v),
      "Logo must be a valid http(s) URL or uploaded store logo path",
    )
    .nullable()
    .optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code like #0f766e")
    .optional(),
  defaultCurrency: z.string().length(3).optional(),
  supportEmail: z.string().email().nullable().optional().or(z.literal("")),
  allowedRedirectDomains: z.array(z.string().max(253)).optional(),
  currencyRates: z.record(z.string().length(3), z.number().positive()).optional(),
  telegramBotToken: z.string().max(200).optional(),
  clearTelegramBotToken: z.boolean().optional(),
  telegramChatId: z.string().max(80).nullable().optional(),
  telegramAlertsEnabled: z.boolean().optional(),
  isDefault: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { storeId } = await context.params;
    const body = updateStoreSchema.parse(await request.json());
    const db = await getDb();

    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const now = new Date().toISOString();

    if (body.isDefault === true) {
      await db
        .update(stores)
        .set({ isDefault: false, updatedAt: now })
        .where(eq(stores.ownerId, auth.user.id));
    }

    let encryptedTelegramToken: string | null | undefined;
    if (body.clearTelegramBotToken === true) {
      encryptedTelegramToken = null;
    } else if (body.telegramBotToken && body.telegramBotToken.trim().length > 0) {
      const encKey = await requireEnv("ENCRYPTION_KEY");
      encryptedTelegramToken = await encryptWithSecret(
        body.telegramBotToken.trim(),
        encKey,
      );
    }

    let cleanRatesJson: string | undefined;
    if (body.currencyRates !== undefined) {
      const cleanRates: Record<string, number> = {};
      for (const [k, v] of Object.entries(body.currencyRates)) {
        const code = k.trim().toUpperCase();
        if (/^[A-Z]{3}$/.test(code) && Number.isFinite(v) && v > 0) {
          cleanRates[code] = v;
        }
      }
      cleanRatesJson = JSON.stringify(cleanRates);
    }

    await db
      .update(stores)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.slug !== undefined ? { slug: body.slug.trim().toLowerCase() } : {}),
        ...(body.description !== undefined
          ? { description: body.description.trim() }
          : {}),
        ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl || null } : {}),
        ...(body.primaryColor !== undefined
          ? { primaryColor: body.primaryColor }
          : {}),
        ...(body.defaultCurrency !== undefined
          ? { defaultCurrency: body.defaultCurrency.toUpperCase() }
          : {}),
        ...(body.supportEmail !== undefined
          ? { supportEmail: body.supportEmail || null }
          : {}),
        ...(body.allowedRedirectDomains !== undefined
          ? {
              allowedRedirectDomainsJson: JSON.stringify(
                body.allowedRedirectDomains
                  .map((d) => d.trim().toLowerCase())
                  .filter(Boolean),
              ),
            }
          : {}),
        ...(cleanRatesJson !== undefined
          ? { currencyRatesJson: cleanRatesJson }
          : {}),
        ...(encryptedTelegramToken !== undefined
          ? { telegramBotTokenEncrypted: encryptedTelegramToken }
          : {}),
        ...(body.telegramChatId !== undefined
          ? { telegramChatId: body.telegramChatId?.trim() || null }
          : {}),
        ...(body.telegramAlertsEnabled !== undefined
          ? { telegramAlertsEnabled: body.telegramAlertsEnabled }
          : {}),
        ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
        updatedAt: now,
      })
      .where(eq(stores.id, store.id));

    const updated = await db.query.stores.findFirst({
      where: eq(stores.id, store.id),
    });
    return NextResponse.json({ store: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update store.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { storeId } = await context.params;
    const db = await getDb();

    const userStores = await db.query.stores.findMany({
      where: eq(stores.ownerId, auth.user.id),
    });
    const target = userStores.find((s) => s.id === storeId);
    if (!target) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }
    if (userStores.length <= 1) {
      return NextResponse.json(
        { error: "No puedes eliminar tu única tienda activa." },
        { status: 400 },
      );
    }

    // Delete orders first because orders.product_id has ON DELETE RESTRICT
    await db.delete(orders).where(eq(orders.storeId, target.id));
    await db.delete(stores).where(eq(stores.id, target.id));

    // If the deleted store was default, promote another store to default
    if (target.isDefault) {
      const fallback = userStores.find((s) => s.id !== target.id);
      if (fallback) {
        await db
          .update(stores)
          .set({ isDefault: true, updatedAt: new Date().toISOString() })
          .where(and(eq(stores.id, fallback.id), ne(stores.id, target.id)));
      }
    }

    const remaining = userStores.find((s) => s.id !== target.id);
    return NextResponse.json({ ok: true, nextStoreId: remaining?.id ?? null });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not delete store.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
