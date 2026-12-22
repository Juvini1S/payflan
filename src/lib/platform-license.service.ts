import "server-only";

import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { platformLicenses, stores } from "@/db/schema";
import { decryptWithSecret, encryptWithSecret, sha256Hex } from "./crypto";
import { getAppUrl, getEnv, requireEnv } from "./env";
import {
  DEFAULT_LICENSE_PUBLIC_KEY,
  PLATFORM_PRO_FEATURES,
  verifySignedPlatformLicense,
  type PlatformProFeature,
  type VerifiedLicenseResult,
} from "./platform-license";
import { DEMO_EMAIL, isDemoMode } from "./demo-mode";

const SINGLETON_ID = "default";
const DEFAULT_PRO_LICENSE_API_URL = "https://licenses.payflan.com";

async function resolveProLicenseApiUrl(): Promise<string | null> {
  const configured = (await getEnv("PRO_LICENSE_API_URL"))?.trim();
  if (configured?.toLowerCase() === "off" || configured?.toLowerCase() === "none") {
    return null;
  }
  return (configured || DEFAULT_PRO_LICENSE_API_URL).replace(/\/+$/, "");
}

async function getInstallationInstanceId(): Promise<{
  instanceId: string;
  instanceUrl: string;
}> {
  const [authSecret, appUrl] = await Promise.all([
    requireEnv("AUTH_SECRET"),
    getAppUrl(),
  ]);
  const hash = await sha256Hex(`payflan-instance:${authSecret}:${appUrl}`);
  return {
    instanceId: `pf_${hash.slice(0, 24)}`,
    instanceUrl: appUrl,
  };
}

export async function getPlatformLicenseStatus(): Promise<VerifiedLicenseResult> {
  if (isDemoMode()) {
    return {
      valid: true,
      status: "active",
      plan: "pro",
      licenseKey: "DEMO-PRO-PREVIEW",
      holderEmail: DEMO_EMAIL,
      features: [...PLATFORM_PRO_FEATURES],
      maxStores: null,
      expiresAt: null,
    };
  }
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
  const cleanToken = token.trim();
  const result = await verifySignedPlatformLicense(
    cleanToken,
    DEFAULT_LICENSE_PUBLIC_KEY,
  );

  if (!result.valid) {
    throw new Error(result.error || "License could not be activated.");
  }

  // Enforce 1-instance active lock against the Pro License Authority
  const db = await getDb();
  const apiUrl = await resolveProLicenseApiUrl();
  if (apiUrl && result.licenseKey) {
    const [{ instanceId, instanceUrl }, primaryStore] = await Promise.all([
      getInstallationInstanceId(),
      db.query.stores.findFirst({
        orderBy: [desc(stores.isDefault), desc(stores.createdAt)],
        columns: { name: true, slug: true },
      }),
    ]);
    const storeName = primaryStore?.name?.trim() || "";
    let res: Response;
    try {
      res = await fetch(`${apiUrl}/api/v1/payflan/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: result.licenseKey,
          token: cleanToken,
          instanceId,
          instanceUrl,
          storeName,
          email: result.holderEmail || "",
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new Error(
        "No se pudo contactar el servidor de licencias para validar la instancia activa. Verifica tu conexión a internet e intenta de nuevo.",
      );
    }

    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(
        payload.error ||
          `No se pudo activar esta licencia en esta instancia (HTTP ${res.status}).`,
      );
    }
  }

  const now = new Date().toISOString();
  const encrypted = await encryptWithSecret(cleanToken, encSecret);

  const values = {
    id: SINGLETON_ID,
    licenseTokenEncrypted: encrypted,
    licenseKeyPrefix: result.keyPrefix ?? cleanToken.slice(0, 10),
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
  const row = await db.query.platformLicenses.findFirst({
    where: eq(platformLicenses.id, SINGLETON_ID),
  });

  if (row) {
    try {
      const apiUrl = await resolveProLicenseApiUrl();
      if (apiUrl) {
        const encSecret = await requireEnv("ENCRYPTION_KEY");
        const token = await decryptWithSecret(
          row.licenseTokenEncrypted,
          encSecret,
        );
        const verified = await verifySignedPlatformLicense(
          token,
          DEFAULT_LICENSE_PUBLIC_KEY,
        );
        if (verified.licenseKey) {
          const { instanceId } = await getInstallationInstanceId();
          await fetch(`${apiUrl}/api/v1/payflan/deactivate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              licenseKey: verified.licenseKey,
              instanceId,
            }),
            signal: AbortSignal.timeout(8_000),
          });
        }
      }
    } catch (err) {
      console.error("[PayFlan Pro] Remote deactivation notice:", err);
    }
  }

  await db.delete(platformLicenses).where(eq(platformLicenses.id, SINGLETON_ID));
}

export async function hasPlatformProFeature(
  feature: PlatformProFeature,
): Promise<boolean> {
  const status = await getPlatformLicenseStatus();
  return status.valid && status.features.includes(feature);
}
