import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores, users } from "@/db/schema";
import { createSessionCookie, hashPassword } from "@/lib/auth";

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  storeName: z.string().min(2).max(100).optional(),
  defaultCurrency: z.string().length(3).default("GTQ"),
});

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || `store-${Date.now()}`
  );
}

export async function POST(request: Request) {
  try {
    const body = registerSchema.parse(await request.json());
    const db = await getDb();
    const email = body.email.trim().toLowerCase();

    const existing = await db.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const now = new Date().toISOString();
    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(body.password);

    await db.insert(users).values({
      id: userId,
      email,
      passwordHash,
      name: body.name.trim(),
      role: "owner",
      timezone: "America/Guatemala",
      createdAt: now,
      updatedAt: now,
    });

    const storeId = crypto.randomUUID();
    const storeName = (body.storeName || `${body.name.trim()}'s Store`).trim();
    const slugBase = slugify(storeName);
    const existingSlug = await db.query.stores.findFirst({
      where: eq(stores.slug, slugBase),
    });
    const slug = existingSlug ? `${slugBase}-${storeId.slice(0, 6)}` : slugBase;

    await db.insert(stores).values({
      id: storeId,
      ownerId: userId,
      slug,
      name: storeName,
      description: "",
      defaultCurrency: body.defaultCurrency.toUpperCase(),
      isDefault: true,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    await createSessionCookie({ userId, email, role: "owner" });

    return NextResponse.json(
      { user: { id: userId, email, name: body.name.trim() }, store: { id: storeId, slug, name: storeName } },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Registration failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
