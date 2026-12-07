import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { platformLicenses } from "@/db/schema";
import { decryptWithSecret, encryptWithSecret } from "./crypto";
import { requireEnv } from "./env";
import {
  DEFAULT_LICENSE_PUBLIC_KEY,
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

  const encSecret = await requireEnv("ENCRYPTION_KEY");
  const token = await decryptWithSecret(row.licenseTokenEncrypted, encSecret);
  return verifySignedPlatformLicense(token, DEFAULT_LICENSE_PUBLIC_KEY);
}

export async function activatePlatformLicense(
  token: string,
): Promise<VerifiedLicenseResult> {
  const encSecret = await requireEnv("ENCRYPTION_KEY");
  const result = await verifySignedPlatformLicense(
    token,
    DEFAULT_LICENSE_PUBLIC_KEY,
  );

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
