import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { decryptWithSecret } from "./crypto";
import { requireEnv } from "./env";
import { hasPlatformProFeature } from "./platform-license.service";
import type { TelegramAlertInput } from "./telegram.service";
import { validateWebhookTargetUrl } from "./url-safety";

export function buildDiscordAlertPayload(input: TelegramAlertInput) {
  const prefix = input.storeName ? `[${input.storeName}] ` : "";
  const fields = input.lines
    .filter(
      (l) =>
        l.value !== undefined &&
        l.value !== null &&
        String(l.value).trim() !== "",
    )
    .map((l) => ({
      name: l.label,
      value: String(l.value).slice(0, 1000),
      inline: true,
    }));

  return {
    embeds: [
      {
        title: `${input.emoji || "🔔"} ${prefix}${input.title}`.slice(0, 250),
        color: 0x059669, // Jade emerald
        fields,
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

export function buildSlackAlertPayload(input: TelegramAlertInput) {
  const prefix = input.storeName ? `[${input.storeName}] ` : "";
  const lines = input.lines
    .filter(
      (l) =>
        l.value !== undefined &&
        l.value !== null &&
        String(l.value).trim() !== "",
    )
    .map((l) => `*${l.label}:* ${String(l.value)}`);

  return {
    text: `${input.emoji || "🔔"} ${prefix}${input.title}`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `${input.emoji || "🔔"} ${prefix}${input.title}`.slice(0, 145),
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: lines.join("\n") || "Notificación de Payments",
        },
      },
    ],
  };
}

export async function sendDiscordWebhook(
  webhookUrl: string,
  input: TelegramAlertInput,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const safety = validateWebhookTargetUrl(webhookUrl, { allowHttp: false });
  if (!safety.valid) {
    return { ok: false, error: safety.reason || "Invalid Discord webhook URL." };
  }
  try {
    const res = await fetch(webhookUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildDiscordAlertPayload(input)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: txt.slice(0, 250) };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Discord request failed",
    };
  }
}

export async function sendSlackWebhook(
  webhookUrl: string,
  input: TelegramAlertInput,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const safety = validateWebhookTargetUrl(webhookUrl, { allowHttp: false });
  if (!safety.valid) {
    return { ok: false, error: safety.reason || "Invalid Slack webhook URL." };
  }
  try {
    const res = await fetch(webhookUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildSlackAlertPayload(input)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: txt.slice(0, 250) };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Slack request failed",
    };
  }
}

/**
 * Dispatches Discord & Slack alerts for a store when Pro `multichannel_alerts`
 * is active and webhook URLs are configured.
 */
export async function sendStoreMultichannelAlerts(
  storeId: string,
  input: TelegramAlertInput,
): Promise<void> {
  try {
    const proEnabled = await hasPlatformProFeature("multichannel_alerts");
    if (!proEnabled) return;

    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, storeId),
    });
    if (!store) return;
    if (!store.discordWebhookEncrypted && !store.slackWebhookEncrypted) return;

    const encKey = await requireEnv("ENCRYPTION_KEY");
    const enriched: TelegramAlertInput = {
      ...input,
      storeName: input.storeName || store.name || "Payments",
    };

    const tasks: Promise<unknown>[] = [];
    if (store.discordWebhookEncrypted) {
      const discordUrl = await decryptWithSecret(
        store.discordWebhookEncrypted,
        encKey,
      );
      if (discordUrl) tasks.push(sendDiscordWebhook(discordUrl, enriched));
    }
    if (store.slackWebhookEncrypted) {
      const slackUrl = await decryptWithSecret(
        store.slackWebhookEncrypted,
        encKey,
      );
      if (slackUrl) tasks.push(sendSlackWebhook(slackUrl, enriched));
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
  } catch {
    // Multichannel alerts must never break checkout or fulfillment
  }
}
