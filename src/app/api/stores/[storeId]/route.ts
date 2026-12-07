import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";

const updateStoreSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(1000).optional(),
  logoUrl: z.string().url().nullable().optional().or(z.literal("")),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code like #0f766e")
    .optional(),
  defaultCurrency: z.string().length(3).optional(),
  supportEmail: z.string().email().nullable().optional().or(z.literal("")),
  allowedRedirectDomains: z.array(z.string().max(253)).optional(),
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
    await db
      .update(stores)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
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
