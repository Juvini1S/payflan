import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores, users, webhookEndpoints } from "@/db/schema";
import { sendPasswordResetEmail } from "@/lib/email.service";
import { getAppUrl, getEnv } from "@/lib/env";
import { createPasswordResetToken } from "@/lib/password-reset";
import { getClientIp } from "@/lib/security";
import { recordSecurityEvent } from "@/lib/security-events.service";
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
    if (recentResetRequests.size > 500) {
      for (const [k, ts] of recentResetRequests) {
        if (nowMs - ts > COOLDOWN_MS) recentResetRequests.delete(k);
      }
    }

    void recordSecurityEvent({
      event: "password_reset_requested",
      ip: getClientIp(request),
      path: "/api/auth/forgot-password",
    });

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
      } else if (userStore) {
        // Only dispatch reset token to webhook endpoints owned by this user's own store
        const ownedEndpoints = await db.query.webhookEndpoints.findMany({
          where: and(
            eq(webhookEndpoints.storeId, userStore.id),
            eq(webhookEndpoints.active, true),
          ),
        });
        if (ownedEndpoints.length > 0) {
          await dispatchStoreWebhooks(
            userStore.id,
            "auth.password_reset_requested",
            {
              email: user.email,
              name: user.name,
              resetUrl,
              appName,
            },
          );
        }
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
