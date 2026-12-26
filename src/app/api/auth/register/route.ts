import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores, users } from "@/db/schema";
import { createSessionCookie, hashPassword } from "@/lib/auth";
import { validateEmailAuthenticity } from "@/lib/email-validation";
import { getEnv } from "@/lib/env";

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  storeName: z.string().min(2).max(100).optional(),
  storeType: z.enum(["digital", "physical", "hybrid"]).default("digital"),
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

    // Check if instance already has an owner (self-hosted security guard)
    const anyExistingUser = await db.query.users.findFirst();
    const isFirstOwner = !anyExistingUser;
    const allowPublicSignup =
      String((await getEnv("ALLOW_PUBLIC_SIGNUP")) || "").toLowerCase() === "true";

    if (!isFirstOwner && !allowPublicSignup) {
      return NextResponse.json(
        {
          error:
            "El registro público está desactivado en esta instancia. El administrador puede habilitarlo con ALLOW_PUBLIC_SIGNUP=true.",
        },
        { status: 403 },
      );
    }

    // Basic email format + disposable domain check (MX validation is not enforced on signup)
    const emailCheck = await validateEmailAuthenticity(email, {
      skipMxCheck: true,
    });
    if (!emailCheck.valid) {
      return NextResponse.json(
        { error: emailCheck.reason || "Correo electrónico no válido." },
        { status: 400 },
      );
    }

    const existing = await db.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (existing) {
      return NextResponse.json(
        { error: "Ya existe una cuenta registrada con este correo." },
        { status: 409 },
      );
    }

    const now = new Date().toISOString();
    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(body.password);
    let role: "owner" | "member" = isFirstOwner ? "owner" : "member";
    let effectiveFirstOwner = isFirstOwner;

    await db.insert(users).values({
      id: userId,
      email,
      passwordHash,
      name: body.name.trim(),
      role,
      timezone: "America/Guatemala",
      createdAt: now,
      updatedAt: now,
    });

    // Reconcile concurrent first-user bootstrap registrations so parallel requests
    // can never mint two "owner" accounts or bypass ALLOW_PUBLIC_SIGNUP=false.
    if (isFirstOwner) {
      const earliest = await db.query.users.findFirst({
        orderBy: [asc(users.createdAt), asc(users.id)],
      });
      if (earliest && earliest.id !== userId) {
        if (!allowPublicSignup) {
          await db.delete(users).where(eq(users.id, userId));
          return NextResponse.json(
            {
              error:
                "El registro público está desactivado en esta instancia. El administrador puede habilitarlo con ALLOW_PUBLIC_SIGNUP=true.",
            },
            { status: 403 },
          );
        }
        role = "member";
        effectiveFirstOwner = false;
        await db
          .update(users)
          .set({ role: "member", updatedAt: new Date().toISOString() })
          .where(eq(users.id, userId));
      }
    }

    const storeId = crypto.randomUUID();
    const storeName = (body.storeName || `Tienda de ${body.name.trim()}`).trim();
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
      storeType: body.storeType,
      description: "",
      defaultCurrency: body.defaultCurrency.toUpperCase(),
      isDefault: effectiveFirstOwner,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    await createSessionCookie({ userId, email, role });

    return NextResponse.json(
      {
        user: { id: userId, email, name: body.name.trim(), role },
        store: { id: storeId, slug, name: storeName },
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo completar el registro.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
