import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { customers } from "@/db/schema";
import { getCustomerSession } from "@/lib/auth";

const profileSchema = z.object({
  name: z.string().trim().min(1, "Ingresa tu nombre.").max(80),
  phone: z.string().trim().max(32).optional().default(""),
  country: z.string().trim().max(64).optional().default(""),
});

export async function PATCH(request: Request) {
  try {
    const session = await getCustomerSession();
    if (!session) {
      return NextResponse.json(
        { error: "Sesión expirada. Vuelve a iniciar sesión." },
        { status: 401 },
      );
    }

    const body = profileSchema.parse(await request.json());
    const db = await getDb();
    const now = new Date().toISOString();

    await db
      .update(customers)
      .set({
        name: body.name,
        phone: body.phone || null,
        country: body.country || null,
        updatedAt: now,
      })
      .where(
        and(
          eq(customers.id, session.customerId),
          eq(customers.storeId, session.storeId),
        ),
      );

    return NextResponse.json({
      ok: true,
      profile: {
        name: body.name,
        phone: body.phone,
        country: body.country,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "No se pudo actualizar tu perfil.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
