import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { storeDomains, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { hasPlatformProFeature } from "@/lib/platform-license.service";

interface DnsJsonResponse {
  Status?: number;
  Answer?: Array<{ data?: string }>;
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ storeId: string; domainId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await hasPlatformProFeature("custom_domains"))) {
    return NextResponse.json(
      { error: "Custom domains require an active Pro license." },
      { status: 403 },
    );
  }

  try {
    const { storeId, domainId } = await context.params;
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const domain = await db.query.storeDomains.findFirst({
      where: and(
        eq(storeDomains.id, domainId),
        eq(storeDomains.storeId, storeId),
      ),
    });
    if (!domain) {
      return NextResponse.json({ error: "Domain not found." }, { status: 404 });
    }

    const txtHost = `_payments-verify.${domain.hostname}`;
    const dohRes = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(txtHost)}&type=TXT`,
      {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const dnsData = (await dohRes.json()) as DnsJsonResponse;
    const records = (dnsData.Answer ?? []).map((a) =>
      String(a.data || "").replace(/^"|"$/g, ""),
    );

    if (!records.some((r) => r.includes(domain.verificationToken))) {
      return NextResponse.json(
        {
          verified: false,
          error: `TXT record not found yet on ${txtHost}. Expected value: ${domain.verificationToken}`,
        },
        { status: 422 },
      );
    }

    const now = new Date().toISOString();
    await db
      .update(storeDomains)
      .set({ verifiedAt: now, updatedAt: now })
      .where(eq(storeDomains.id, domain.id));

    return NextResponse.json({ verified: true, verifiedAt: now });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not verify domain.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
