import { NextResponse } from "next/server";
import { desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { resolveCustomDomainStore } from "@/lib/store-resolver";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");

  try {
    // 1. If accessed via a verified Pro custom domain, serve that store's file
    const customStore = await resolveCustomDomainStore(host);
    if (customStore) {
      const content = customStore.applePayDomainAssociation?.trim();
      if (!content) {
        return new NextResponse("Not found", { status: 404 });
      }
      return new NextResponse(content, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
        },
      });
    }

    // 2. On the main hub domain, prefer default store's file, or any active store that configured one
    const db = await getDb();
    const candidates = await db.query.stores.findMany({
      where: isNotNull(stores.applePayDomainAssociation),
      orderBy: [desc(stores.isDefault), desc(stores.updatedAt)],
    });

    const match = candidates.find(
      (s) =>
        s.status === "active" &&
        typeof s.applePayDomainAssociation === "string" &&
        s.applePayDomainAssociation.trim().length > 0,
    );

    if (!match?.applePayDomainAssociation?.trim()) {
      return new NextResponse("Not found", { status: 404 });
    }

    return new NextResponse(match.applePayDomainAssociation.trim(), {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (error) {
    console.error("[apple-pay-domain-association] failed:", error);
    return new NextResponse("Not found", { status: 404 });
  }
}
