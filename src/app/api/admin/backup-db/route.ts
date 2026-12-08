import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import {
  hasBackupStoreOwner,
  runDatabaseBackupToTelegram,
} from "@/lib/backup.service";
import { timingSafeEqualHex } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

export async function POST(request: Request) {
  const cronSecret = (await getEnv("CRON_SECRET"))?.trim();
  const authHeader = request.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  const isCronAuthorized = Boolean(
    cronSecret && bearer && timingSafeEqualHex(bearer, cronSecret),
  );

  let preferredStoreId: string | undefined;
  let trigger: "manual" | "cron" = "cron";

  if (!isCronAuthorized) {
    const auth = await requireSession();
    if (!auth || auth.user.role !== "owner") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    trigger = "manual";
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
      preferredStoreId = owned.id;
    } else {
      preferredStoreId = await hasBackupStoreOwner(auth.user.id);
    }
  }

  const result = await runDatabaseBackupToTelegram({
    storeId: preferredStoreId,
    trigger,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || "Backup failed." },
      { status: 400 },
    );
  }

  return NextResponse.json(result);
}
