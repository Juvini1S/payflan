import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import {
  clearCustomerSessionCookie,
  clearPortalOtpCookie,
  createCustomerSessionCookie,
} from "@/lib/auth";
import {
  loadCustomerPortalData,
  VERIFIED_PORTAL_STATUSES,
} from "@/lib/portal-data.service";
import { resolveCustomDomainStore } from "@/lib/store-resolver";

const loginSchema = z.object({
  email: z.string().email(),
  orderNumber: z.string().min(3).max(64),
});

export async function POST(request: Request) {
  try {
    const body = loginSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();
    const orderNumber = body.orderNumber.trim().toUpperCase();

    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.orderNumber, orderNumber),
    });

    if (!order || order.customerEmail.toLowerCase() !== email) {
      return NextResponse.json(
        {
          error:
            "No encontramos una orden confirmada que coincida con ese correo y número de orden.",
        },
        { status: 401 },
      );
    }

    const isVerifiedPaidOrder = (
      VERIFIED_PORTAL_STATUSES as readonly string[]
    ).includes(order.status);

    if (!isVerifiedPaidOrder) {
      if (order.status === "awaiting_verification") {
        return NextResponse.json(
          {
            error:
              "Tu comprobante de transferencia está en verificación. En cuanto sea aprobado podrás entrar al portal completo.",
            orderUrl: `/order/${order.id}`,
          },
          { status: 403 },
        );
      }
      return NextResponse.json(
        {
          error:
            "Esta orden aún no tiene un pago confirmado. Usa el número de una orden pagada para acceder a tu portal.",
        },
        { status: 403 },
      );
    }

    const customerId = order.customerId || `email:${email}`;
    await createCustomerSessionCookie({
      customerId,
      storeId: order.storeId,
      email,
    });
    await clearPortalOtpCookie();

    const customStore = await resolveCustomDomainStore(
      request.headers.get("host"),
    ).catch(() => null);

    const data = await loadCustomerPortalData({
      customerId,
      storeId: order.storeId,
      email,
      scopeToStoreId: customStore?.id ?? null,
    });

    return NextResponse.json({ ok: true, portal: data });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "No se pudo iniciar sesión en el portal.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  await clearCustomerSessionCookie();
  await clearPortalOtpCookie();
  return NextResponse.json({ ok: true });
}
