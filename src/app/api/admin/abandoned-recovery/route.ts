import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { timingSafeEqualHex } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { runAbandonedCheckoutReminders } from "@/lib/abandoned-recovery.service";

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const cronSecret = (await getEnv("CRON_SECRET"))?.trim();
  const isCronAuthorized = Boolean(
    cronSecret && bearer && timingSafeEqualHex(bearer, cronSecret),
  );

  let storeId: string | undefined;

  if (!isCronAuthorized) {
    const auth = await requireSession();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      storeId?: string;
    };
    if (body.storeId) {
      const db = await getDb();
      const owned = await db.query.stores.findFirst({
        where: and(
          eq(stores.id, body.storeId),
          eq(stores.ownerId, auth.user.id),
        ),
      });
      if (!owned) {
        return NextResponse.json({ error: "Store not found." }, { status: 404 });
      }
      storeId = owned.id;
    } else if (auth.user.role !== "owner") {
      return NextResponse.json(
        { error: "storeId is required." },
        { status: 400 },
      );
    }
  }

  const result = await runAbandonedCheckoutReminders({ storeId });
  return NextResponse.json({ ok: true, ...result });
}
