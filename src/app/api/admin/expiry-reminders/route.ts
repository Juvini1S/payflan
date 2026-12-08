import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { timingSafeEqualHex } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { runLicenseExpiryReminders } from "@/lib/expiry-reminder.service";

export async function POST(request: Request) {
  const cronSecret = (await getEnv("CRON_SECRET"))?.trim();
  const authHeader = request.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const isCronAuthorized = Boolean(
    cronSecret && bearer && timingSafeEqualHex(bearer, cronSecret),
  );

  const body = (await request.json().catch(() => ({}))) as {
    storeId?: string;
    windowDays?: number;
  };

  let scopedStoreId: string | undefined = body.storeId;
  let scopedOwnerId: string | undefined;
  let trigger: "cron" | "manual" = "cron";

  if (!isCronAuthorized) {
    const auth = await requireSession();
    if (!auth || auth.user.role !== "owner") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    trigger = "manual";
    scopedOwnerId = auth.user.id;

    if (scopedStoreId) {
      const db = await getDb();
      const store = await db.query.stores.findFirst({
        where: and(
          eq(stores.id, scopedStoreId),
          eq(stores.ownerId, auth.user.id),
        ),
      });
      if (!store) {
        return NextResponse.json({ error: "Store not found." }, { status: 404 });
      }
    }
  }

  const result = await runLicenseExpiryReminders({
    storeId: scopedStoreId,
    ownerId: scopedOwnerId,
    windowDays:
      typeof body.windowDays === "number" ? body.windowDays : undefined,
    trigger,
  });

  return NextResponse.json(result);
}
