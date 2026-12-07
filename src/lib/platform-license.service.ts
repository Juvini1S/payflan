import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { platformLicenses } from "@/db/schema";
import { decryptWithSecret, encryptWithSecret } from "./crypto";
import { getEnv, requireEnv } from "./env";
import {
  DEFAULT_LICENSE_PUBLIC_KEY,
  PLATFORM_PRO_FEATURES,
  verifySignedPlatformLicense,
  type PlatformProFeature,
  type VerifiedLicenseResult,
} from "./platform-license";

const SINGLETON_ID = "default";

export async function getPlatformLicenseStatus(): Promise<VerifiedLicenseResult> {
  const db = await getDb();
  const row = await db.query.platformLicenses.findFirst({
    where: eq(platformLicenses.id, SINGLETON_ID),
  });
  if (!row) {
    return {
      valid: false,
      status: "invalid",
      plan: "free",
      features: [],
      maxStores: 1,
    };
  }

  const publicKey = (await getEnv("LICENSE_PUBLIC_KEY")) || DEFAULT_LICENSE_PUBLIC_KEY || undefined;
  const encSecret = await requireEnv("ENCRYPTION_KEY");

  if (publicKey) {
    const token = await decryptWithSecret(row.licenseTokenEncrypted, encSecret);
    return verifySignedPlatformLicense(token, publicKey);
  }

  const expired =
    Boolean(row.expiresAt) && new Date(row.expiresAt as string).getTime() <= Date.now();
  if (expired || row.status !== "active") {
    return {
      valid: false,
      status: expired ? "expired" : "invalid",
      plan: "free",
      features: [],
      maxStores: 1,
      holderEmail: row.holderEmail ?? undefined,
      expiresAt: row.expiresAt,
      keyPrefix: row.licenseKeyPrefix,
      error: row.lastError ?? undefined,
    };
  }

  let parsedFeatures: PlatformProFeature[] = [];
  try {
    const raw = JSON.parse(row.featuresJson) as unknown;
    if (Array.isArray(raw)) {
      parsedFeatures = raw.filter((f): f is PlatformProFeature =>
        PLATFORM_PRO_FEATURES.includes(f as PlatformProFeature),
      );
    }
  } catch {
    parsedFeatures = [];
  }

  return {
    valid: true,
    status: "active",
    plan: "pro",
    features: parsedFeatures,
    maxStores: row.maxStores,
    holderEmail: row.holderEmail ?? undefined,
    expiresAt: row.expiresAt,
    keyPrefix: row.licenseKeyPrefix,
  };
}

export async function activatePlatformLicense(
  token: string,
): Promise<VerifiedLicenseResult> {
  const publicKey = (await getEnv("LICENSE_PUBLIC_KEY")) || DEFAULT_LICENSE_PUBLIC_KEY || undefined;
  const apiUrl = await getEnv("LICENSE_API_URL");
  const encSecret = await requireEnv("ENCRYPTION_KEY");

  let result: VerifiedLicenseResult;

  if (publicKey) {
    result = await verifySignedPlatformLicense(token, publicKey);
  } else if (apiUrl) {
    const res = await fetch(`${apiUrl.replace(/\/+$/, "")}/v1/licenses/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: token.trim() }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as Partial<VerifiedLicenseResult> & {
      error?: string;
    };
    result = {
      valid: Boolean(res.ok && data.valid),
      status: data.status ?? (res.ok && data.valid ? "active" : "invalid"),
      plan: data.valid ? "pro" : "free",
      features: Array.isArray(data.features) ? data.features : [],
      maxStores: data.maxStores ?? (data.valid ? null : 1),
      holderEmail: data.holderEmail,
      expiresAt: data.expiresAt ?? null,
      keyPrefix: token.trim().slice(0, 10),
      error: data.error,
    };
  } else {
    throw new Error(
      "Configure LICENSE_PUBLIC_KEY (Ed25519) or LICENSE_API_URL to activate Pro licenses.",
    );
  }

  if (!result.valid) {
    throw new Error(result.error || "License could not be activated.");
  }

  const now = new Date().toISOString();
  const db = await getDb();
  const encrypted = await encryptWithSecret(token.trim(), encSecret);

  const values = {
    id: SINGLETON_ID,
    licenseTokenEncrypted: encrypted,
    licenseKeyPrefix: result.keyPrefix ?? token.trim().slice(0, 10),
    plan: result.plan,
    status: result.status,
    featuresJson: JSON.stringify(result.features),
    holderEmail: result.holderEmail ?? null,
    maxStores: result.maxStores ?? 9999,
    expiresAt: result.expiresAt ?? null,
    lastVerifiedAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };

  await db
    .insert(platformLicenses)
    .values(values)
    .onConflictDoUpdate({
      target: platformLicenses.id,
      set: {
        licenseTokenEncrypted: values.licenseTokenEncrypted,
        licenseKeyPrefix: values.licenseKeyPrefix,
        plan: values.plan,
        status: values.status,
        featuresJson: values.featuresJson,
        holderEmail: values.holderEmail,
        maxStores: values.maxStores,
        expiresAt: values.expiresAt,
        lastVerifiedAt: values.lastVerifiedAt,
        lastError: null,
        updatedAt: now,
      },
    });

  return result;
}

export async function deactivatePlatformLicense(): Promise<void> {
  const db = await getDb();
  await db.delete(platformLicenses).where(eq(platformLicenses.id, SINGLETON_ID));
}

export async function hasPlatformProFeature(
  feature: PlatformProFeature,
): Promise<boolean> {
  const status = await getPlatformLicenseStatus();
  return status.valid && status.features.includes(feature);
}
