import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { gatewayConfigs } from "@/db/schema";
import { getGatewayAdapter } from "@/gateways/catalog";
import type {
  GatewayMode,
  GatewayProviderId,
  GatewayRuntimeContext,
  PaymentGatewayAdapter,
} from "@/gateways/types";
import { decryptWithSecret, encryptWithSecret } from "./crypto";
import { requireEnv } from "./env";

export async function saveStoreGatewayConfig(input: {
  storeId: string;
  provider: GatewayProviderId;
  mode: GatewayMode;
  enabled: boolean;
  displayName: string;
  supportedCurrencies: string[];
  credentials: Record<string, string>;
  publicConfig?: Record<string, unknown>;
  webhookSecret?: string;
}) {
  const adapter = getGatewayAdapter(input.provider);
  if (!adapter) {
    throw new Error(`Gateway provider "${input.provider}" is not implemented yet.`);
  }

  const secret = await requireEnv("ENCRYPTION_KEY");
  const encryptedCredentials = await encryptWithSecret(
    JSON.stringify(input.credentials),
    secret,
  );
  const webhookSecretEncrypted = input.webhookSecret
    ? await encryptWithSecret(input.webhookSecret, secret)
    : null;

  const db = await getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  await db
    .insert(gatewayConfigs)
    .values({
      id,
      storeId: input.storeId,
      provider: input.provider,
      mode: input.mode,
      enabled: input.enabled,
      displayName: input.displayName || adapter.metadata.name,
      supportedCurrenciesJson: JSON.stringify(
        input.supportedCurrencies.map((c) => c.toUpperCase()),
      ),
      encryptedCredentials,
      publicConfigJson: JSON.stringify(input.publicConfig ?? {}),
      webhookSecretEncrypted,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        gatewayConfigs.storeId,
        gatewayConfigs.provider,
        gatewayConfigs.mode,
      ],
      set: {
        enabled: input.enabled,
        displayName: input.displayName || adapter.metadata.name,
        supportedCurrenciesJson: JSON.stringify(
          input.supportedCurrencies.map((c) => c.toUpperCase()),
        ),
        encryptedCredentials,
        publicConfigJson: JSON.stringify(input.publicConfig ?? {}),
        webhookSecretEncrypted,
        updatedAt: now,
      },
    });
}

export async function loadStoreGatewayRuntime(
  storeId: string,
  provider: GatewayProviderId,
  mode?: GatewayMode,
): Promise<{
  adapter: PaymentGatewayAdapter;
  context: GatewayRuntimeContext;
  configRow: typeof gatewayConfigs.$inferSelect;
}> {
  const adapter = getGatewayAdapter(provider);
  if (!adapter) {
    throw new Error(`Gateway provider "${provider}" is not implemented.`);
  }

  const db = await getDb();
  const rows = await db.query.gatewayConfigs.findMany({
    where: and(
      eq(gatewayConfigs.storeId, storeId),
      eq(gatewayConfigs.provider, provider),
      ...(mode ? [eq(gatewayConfigs.mode, mode)] : [eq(gatewayConfigs.enabled, true)]),
    ),
  });

  // Prefer live if enabled, otherwise sandbox
  const configRow =
    rows.find((r) => r.mode === "live" && r.enabled) ??
    rows.find((r) => r.enabled) ??
    rows[0];

  if (!configRow) {
    throw new Error(`Gateway "${provider}" is not configured for this store.`);
  }

  const encSecret = await requireEnv("ENCRYPTION_KEY");
  const credentials = JSON.parse(
    await decryptWithSecret(configRow.encryptedCredentials, encSecret),
  ) as Record<string, string>;

  const publicConfig = JSON.parse(configRow.publicConfigJson || "{}") as Record<
    string,
    unknown
  >;
  const webhookSecret = configRow.webhookSecretEncrypted
    ? await decryptWithSecret(configRow.webhookSecretEncrypted, encSecret)
    : undefined;

  return {
    adapter,
    configRow,
    context: {
      mode: configRow.mode === "live" ? "live" : "sandbox",
      credentials,
      publicConfig,
      webhookSecret,
    },
  };
}
