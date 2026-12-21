import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { runAbandonedCheckoutReminders } from "@/lib/abandoned-recovery.service";

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  const cronSecret = (await getEnv("CRON_SECRET"))?.trim();
  const isCronAuthorized =
    Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;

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
    }
  }

  const result = await runAbandonedCheckoutReminders({ storeId });
  return NextResponse.json({ ok: true, ...result });
}
