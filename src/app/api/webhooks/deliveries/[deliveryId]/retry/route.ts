import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores, webhookDeliveries } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { retryWebhookDelivery } from "@/lib/webhooks.service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ deliveryId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { deliveryId } = await context.params;
  if (!deliveryId) {
    return NextResponse.json({ error: "Missing deliveryId." }, { status: 400 });
  }

  const db = await getDb();
  const delivery = await db.query.webhookDeliveries.findFirst({
    where: eq(webhookDeliveries.id, deliveryId),
  });
  if (!delivery) {
    return NextResponse.json(
      { error: "Entrega de webhook no encontrada." },
      { status: 404 },
    );
  }

  const store = await db.query.stores.findFirst({
    where: and(
      eq(stores.id, delivery.storeId),
      eq(stores.ownerId, auth.user.id),
    ),
  });
  if (!store) {
    return NextResponse.json(
      { error: "Entrega de webhook no encontrada." },
      { status: 404 },
    );
  }

  try {
    const result = await retryWebhookDelivery(delivery.id, store.id);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo reenviar el webhook.",
      },
      { status: 400 },
    );
  }
}
