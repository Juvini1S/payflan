import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { clearSessionCookie, hashPassword } from "@/lib/auth";
import {
  parsePasswordResetToken,
  verifyPasswordResetToken,
} from "@/lib/password-reset";
import { getClientIp } from "@/lib/security";
import { recordSecurityEvent } from "@/lib/security-events.service";

const resetSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres.").max(128),
});

export async function POST(request: Request) {
  try {
    const body = resetSchema.parse(await request.json());
    const parsed = parsePasswordResetToken(body.token);
    if (!parsed) {
      return NextResponse.json(
        { error: "Enlace inválido o expirado." },
        { status: 400 },
      );
    }

    const db = await getDb();
    const user = await db.query.users.findFirst({
      where: eq(users.id, parsed.userId),
    });
    if (!user) {
      return NextResponse.json(
        { error: "Enlace inválido o expirado." },
        { status: 400 },
      );
    }

    const verified = await verifyPasswordResetToken(
      body.token,
      user.passwordHash,
    );
    if (!verified.valid) {
      return NextResponse.json(
        { error: "El enlace expiró o ya fue utilizado. Solicita uno nuevo." },
        { status: 400 },
      );
    }

    const newHash = await hashPassword(body.password);
    await db
      .update(users)
      .set({
        passwordHash: newHash,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, user.id));

    await clearSessionCookie();
    void recordSecurityEvent({
      event: "password_reset_completed",
      ip: getClientIp(request),
      path: "/api/auth/reset-password",
      meta: { userId: user.id },
    });

    return NextResponse.json({
      ok: true,
      message: "Contraseña actualizada correctamente. Ya puedes iniciar sesión.",
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "No se pudo restablecer la contraseña.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
