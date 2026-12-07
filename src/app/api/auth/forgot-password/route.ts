import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores, users, webhookEndpoints } from "@/db/schema";
import { sendPasswordResetEmail } from "@/lib/email.service";
import { getAppUrl, getEnv } from "@/lib/env";
import { createPasswordResetToken } from "@/lib/password-reset";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const forgotSchema = z.object({
  email: z.string().email(),
});

const recentResetRequests = new Map<string, number>();
const COOLDOWN_MS = 2 * 60 * 1000;

export async function POST(request: Request) {
  try {
    const body = forgotSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();

    const nowMs = Date.now();
    const last = recentResetRequests.get(email) ?? 0;
    if (nowMs - last < COOLDOWN_MS) {
      return NextResponse.json({
        ok: true,
        message:
          "Si existe una cuenta con ese correo, te enviamos un enlace para restablecer tu contraseña.",
      });
    }
    recentResetRequests.set(email, nowMs);

    const db = await getDb();
    const user = await db.query.users.findFirst({
      where: eq(users.email, email),
    });

    if (user) {
      const token = await createPasswordResetToken(user.id, user.passwordHash);
      const appUrl = await getAppUrl(request.url);
      const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;

      const userStore = await db.query.stores.findFirst({
        where: eq(stores.ownerId, user.id),
      });
      const appName = userStore?.name || "Payments";

      const hasResendInPayments = Boolean(await getEnv("RESEND_API_KEY"));
      if (hasResendInPayments) {
        await sendPasswordResetEmail({
          toEmail: user.email,
          userName: user.name,
          resetUrl,
          appName,
          supportEmail: userStore?.supportEmail,
        });
      } else {
        const activeEndpoints = await db.query.webhookEndpoints.findMany({
          where: eq(webhookEndpoints.active, true),
        });
        const storeIds = Array.from(
          new Set(activeEndpoints.map((e) => e.storeId)),
        );
        await Promise.allSettled(
          storeIds.map((storeId) =>
            dispatchStoreWebhooks(storeId, "auth.password_reset_requested", {
              email: user.email,
              name: user.name,
              resetUrl,
              appName,
            }),
          ),
        );
      }
    }

    return NextResponse.json({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, te enviamos un enlace para restablecer tu contraseña (válido por 30 minutos).",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Correo electrónico inválido.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
