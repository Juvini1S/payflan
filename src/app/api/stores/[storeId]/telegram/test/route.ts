import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { sendStoreTelegramAlert } from "@/lib/telegram.service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { storeId } = await context.params;
  const db = await getDb();
  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
  });
  if (!store) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  const res = await sendStoreTelegramAlert(store.id, {
    emoji: "✅",
    title: "Alerta de prueba desde Payments",
    storeName: store.name,
    lines: [
      { label: "Tienda", value: `${store.name} (/store/${store.slug})` },
      { label: "Moneda base", value: store.defaultCurrency },
      { label: "Fecha", value: new Date().toISOString() },
    ],
  });

  if (res.skipped) {
    return NextResponse.json(
      {
        error:
          "Configura y guarda tu Bot Token + Chat ID (o TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en .env) antes de probar.",
      },
      { status: 400 },
    );
  }

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "Telegram rechazó el mensaje de prueba." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
