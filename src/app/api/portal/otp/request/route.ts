import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, stores } from "@/db/schema";
import { setPortalOtpCookie } from "@/lib/auth";
import { sha256Hex } from "@/lib/crypto";
import { sendPortalOtpEmail } from "@/lib/email.service";
import { requireEnv } from "@/lib/env";
import { VERIFIED_PORTAL_STATUSES } from "@/lib/portal-data.service";
import { resolveCustomDomainStore } from "@/lib/store-resolver";

const requestSchema = z.object({
  email: z.string().email(),
});

const recentOtpRequests = new Map<string, number>();
const COOLDOWN_MS = 60_000;

function generateSixDigitCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] % 900000));
}

export async function POST(request: Request) {
  try {
    const body = requestSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();

    const nowMs = Date.now();
    const lastSent = recentOtpRequests.get(email) ?? 0;
    if (nowMs - lastSent < COOLDOWN_MS) {
      return NextResponse.json({
        ok: true,
        message:
          "Si tienes compras confirmadas con ese correo, ya te enviamos un código hace un momento. Revisa tu bandeja o spam.",
      });
    }
    recentOtpRequests.set(email, nowMs);
    if (recentOtpRequests.size > 500) {
      for (const [k, ts] of recentOtpRequests) {
        if (nowMs - ts > COOLDOWN_MS) recentOtpRequests.delete(k);
      }
    }

    const db = await getDb();
    const host = request.headers.get("host");
    const customStore = await resolveCustomDomainStore(host).catch(() => null);

    // Find the most recent verified paid order for this email (scoped to custom domain store if applicable)
    const latestOrder = await db.query.orders.findFirst({
      where: customStore
        ? and(
            eq(orders.customerEmail, email),
            eq(orders.storeId, customStore.id),
            inArray(orders.status, [...VERIFIED_PORTAL_STATUSES]),
          )
        : and(
            eq(orders.customerEmail, email),
            inArray(orders.status, [...VERIFIED_PORTAL_STATUSES]),
          ),
      orderBy: [desc(orders.createdAt)],
    });

    if (latestOrder) {
      const code = generateSixDigitCode();
      const authSecret = await requireEnv("AUTH_SECRET");
      const codeHash = await sha256Hex(`${authSecret}:portal-otp:${email}:${code}`);
      const storeRow =
        customStore ??
        (await db.query.stores.findFirst({
          where: eq(stores.id, latestOrder.storeId),
        }));

      await setPortalOtpCookie({
        email,
        storeId: latestOrder.storeId,
        customerId: latestOrder.customerId || `email:${email}`,
        codeHash,
        attempts: 0,
      });

      await sendPortalOtpEmail({
        toEmail: email,
        code,
        storeName: storeRow?.name || "PayFlan",
      });
    }

    return NextResponse.json({
      ok: true,
      message:
        "Si tienes compras confirmadas con ese correo, te enviamos un código de 6 dígitos. Revisa tu bandeja de entrada o spam.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Correo electrónico inválido.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
