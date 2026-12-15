import "server-only";

import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { issuedProLicenses, stores } from "@/db/schema";
import { decryptWithSecret, encryptWithSecret } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

export interface IssuedProLicenseRecord {
  id: string;
  licenseKey: string;
  holderEmail: string;
  holderName: string;
  note: string;
  source: "manual" | "checkout";
  orderId: string | null;
  tokenPreview: string;
  token: string;
  maxStores: number | null;
  features: string[];
  expiresAt: string | null;
  createdAt: string;
}

function buildTokenPreview(token: string): string {
  if (token.length <= 28) return token;
  return `${token.slice(0, 18)}…${token.slice(-8)}`;
}

export async function recordIssuedProLicense(input: {
  licenseKey: string;
  holderEmail: string;
  holderName?: string;
  note?: string;
  source: "manual" | "checkout";
  orderId?: string | null;
  storeId?: string | null;
  token: string;
  maxStores: number | null;
  features: string[];
  expiresAt: string | null;
  issuedAt?: string;
}): Promise<void> {
  const db = await getDb();
  const encKey = await requireEnv("ENCRYPTION_KEY");
  const now = input.issuedAt || new Date().toISOString();
  const normalizedEmail = input.holderEmail.trim().toLowerCase();

  const tokenEncrypted = await encryptWithSecret(input.token, encKey);
  const id = `prol_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

  await db.insert(issuedProLicenses).values({
    id,
    licenseKey: input.licenseKey,
    holderEmail: normalizedEmail,
    holderName: (input.holderName || "").trim(),
    note: (input.note || "").trim(),
    source: input.source,
    orderId: input.orderId ?? null,
    tokenPreview: buildTokenPreview(input.token),
    tokenEncrypted,
    maxStores: input.maxStores,
    featuresJson: JSON.stringify(input.features),
    expiresAt: input.expiresAt,
    createdAt: now,
  });

  // Sync to any external control panel via signed HMAC webhook (`pro_license.issued`)
  try {
    const payload = {
      id,
      licenseKey: input.licenseKey,
      token: input.token,
      tokenPreview: buildTokenPreview(input.token),
      holderEmail: normalizedEmail,
      holderName: (input.holderName || "").trim(),
      note: (input.note || "").trim(),
      source: input.source,
      orderId: input.orderId ?? null,
      maxStores: input.maxStores,
      features: input.features,
      expiresAt: input.expiresAt,
      issuedAt: now,
    };

    if (input.storeId) {
      await dispatchStoreWebhooks(input.storeId, "pro_license.issued", payload);
    } else {
      // Manual emission: dispatch to PayFlan store if present, otherwise all stores with active webhooks
      const allStores = await db.query.stores.findMany({
        orderBy: [desc(stores.isDefault), desc(stores.createdAt)],
        columns: { id: true, slug: true, name: true },
      });
      const payflanStore = allStores.find(
        (s) =>
          s.slug.toLowerCase().includes("payflan") ||
          s.slug.toLowerCase().includes("pay-flan") ||
          s.name.toLowerCase().includes("payflan"),
      );
      const targets = payflanStore ? [payflanStore.id] : allStores.map((s) => s.id);
      await Promise.allSettled(
        targets.map((sid) =>
          dispatchStoreWebhooks(sid, "pro_license.issued", payload),
        ),
      );
    }
  } catch (err) {
    console.error("[PayFlan Pro Ledger] Webhook dispatch error:", err);
  }
}

export async function listIssuedProLicenses(opts?: {
  query?: string;
  limit?: number;
}): Promise<IssuedProLicenseRecord[]> {
  const db = await getDb();
  const encKey = await requireEnv("ENCRYPTION_KEY");
  const rows = await db.query.issuedProLicenses.findMany({
    orderBy: [desc(issuedProLicenses.createdAt)],
    limit: Math.min(Math.max(opts?.limit ?? 100, 1), 500),
  });

  const q = opts?.query?.trim().toLowerCase() || "";
  const filtered = q
    ? rows.filter(
        (r) =>
          r.holderEmail.toLowerCase().includes(q) ||
          r.holderName.toLowerCase().includes(q) ||
          r.licenseKey.toLowerCase().includes(q) ||
          r.note.toLowerCase().includes(q),
      )
    : rows;

  const result: IssuedProLicenseRecord[] = [];
  for (const r of filtered) {
    let token = r.tokenPreview;
    try {
      token = await decryptWithSecret(r.tokenEncrypted, encKey);
    } catch {
      // Keep preview if key rotated
    }
    let features: string[] = [];
    try {
      const parsed = JSON.parse(r.featuresJson);
      if (Array.isArray(parsed)) features = parsed.map(String);
    } catch {
      features = [];
    }
    result.push({
      id: r.id,
      licenseKey: r.licenseKey,
      holderEmail: r.holderEmail,
      holderName: r.holderName,
      note: r.note,
      source: r.source === "checkout" ? "checkout" : "manual",
      orderId: r.orderId,
      tokenPreview: r.tokenPreview,
      token,
      maxStores: r.maxStores,
      features,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
    });
  }
  return result;
}
