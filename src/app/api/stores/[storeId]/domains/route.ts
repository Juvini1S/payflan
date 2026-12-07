import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { storeDomains, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { generateToken } from "@/lib/crypto";
import { hasPlatformProFeature } from "@/lib/platform-license.service";

const addDomainSchema = z.object({
  hostname: z
    .string()
    .min(4)
    .max(253)
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, "Enter a valid domain hostname"),
  isPrimary: z.boolean().default(false),
});

export async function GET(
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
  const domains = await db.query.storeDomains.findMany({
    where: eq(storeDomains.storeId, storeId),
  });
  return NextResponse.json({ domains });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const allowed = await hasPlatformProFeature("custom_domains");
  if (!allowed) {
    return NextResponse.json(
      {
        error: "Custom domains require an active Pro license.",
        code: "PRO_FEATURE_REQUIRED",
      },
      { status: 403 },
    );
  }

  try {
    const { storeId } = await context.params;
    const body = addDomainSchema.parse(await request.json());
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const hostname = body.hostname.trim().toLowerCase();
    const verificationToken = generateToken("payments-verify", 12);

    await db.insert(storeDomains).values({
      id,
      storeId,
      hostname,
      verificationToken,
      verifiedAt: null,
      isPrimary: body.isPrimary,
      createdAt: now,
      updatedAt: now,
    });

    return NextResponse.json(
      {
        domain: {
          id,
          storeId,
          hostname,
          verificationToken,
          dnsInstructions: {
            txtRecordName: `_payments-verify.${hostname}`,
            txtRecordValue: verificationToken,
            cnameTarget: "Your Cloudflare Worker custom hostname target",
          },
        },
      },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not add domain.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
