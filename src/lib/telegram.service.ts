import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { decryptWithSecret } from "./crypto";
import { getEnv, requireEnv } from "./env";
import { sendStoreMultichannelAlerts } from "./alerts.service";

export interface TelegramAlertLine {
  label: string;
  value: string | number | null | undefined;
}

export interface TelegramAlertInput {
  emoji?: string;
  title: string;
  storeName?: string;
  lines: TelegramAlertLine[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatTelegramAlertHtml(input: TelegramAlertInput): string {
  const prefix = input.storeName ? `[${escapeHtml(input.storeName)}] ` : "";
  const header = `${input.emoji || "🔔"} <b>${prefix}${escapeHtml(input.title)}</b>`;
  const bodyLines = input.lines
    .filter((l) => l.value !== undefined && l.value !== null && String(l.value).trim() !== "")
    .map((l) => `<b>${escapeHtml(l.label)}:</b> ${escapeHtml(String(l.value))}`);
  return [header, "", ...bodyLines].join("\n");
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  htmlMessage: string,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${botToken.trim()}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId.trim(),
          text: htmlMessage,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: txt.slice(0, 300) };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Telegram request failed",
    };
  }
}

export async function sendTelegramDocument(
  botToken: string,
  chatId: string,
  input: {
    filename: string;
    bytes: Uint8Array;
    caption: string;
    mimeType?: string;
  },
): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
    const copy = new Uint8Array(input.bytes.byteLength);
    copy.set(input.bytes);
    const form = new FormData();
    form.append("chat_id", chatId.trim());
    form.append("caption", input.caption);
    form.append(
      "document",
      new Blob([copy.buffer], {
        type: input.mimeType || "application/octet-stream",
      }),
      input.filename,
    );

    const res = await fetch(
      `https://api.telegram.org/bot${botToken.trim()}/sendDocument`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: txt.slice(0, 300) };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Telegram upload failed",
    };
  }
}

/**
 * Resolves Telegram credentials for a store:
 * 1) Store-level encrypted credentials (if telegramAlertsEnabled && configured)
 * 2) Global env fallback (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID)
 */
export async function resolveTelegramConfigForStore(storeId?: string): Promise<{
  botToken: string;
  chatId: string;
  source: "store" | "env";
} | null> {
  if (storeId) {
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, storeId),
    });
    if (
      store &&
      store.telegramAlertsEnabled &&
      store.telegramBotTokenEncrypted &&
      store.telegramChatId
    ) {
      try {
        const encKey = await requireEnv("ENCRYPTION_KEY");
        const botToken = await decryptWithSecret(
          store.telegramBotTokenEncrypted,
          encKey,
        );
        if (botToken && store.telegramChatId.trim()) {
          return {
            botToken,
            chatId: store.telegramChatId.trim(),
            source: "store",
          };
        }
      } catch (err) {
        console.error("[Payments Telegram] Failed to decrypt store bot token:", err);
      }
    }
    // If store explicitly disabled alerts while having store config, don't spam env fallback
    if (store && store.telegramBotTokenEncrypted && !store.telegramAlertsEnabled) {
      return null;
    }
  }

  const envToken = (await getEnv("TELEGRAM_BOT_TOKEN"))?.trim();
  const envChat = (await getEnv("TELEGRAM_CHAT_ID"))?.trim();
  if (envToken && envChat) {
    return { botToken: envToken, chatId: envChat, source: "env" };
  }
  return null;
}

export async function sendStoreTelegramAlert(
  storeId: string,
  input: TelegramAlertInput,
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  // Always dispatch Pro Discord/Slack alerts in parallel even if Telegram is disabled
  const multichannelPromise = sendStoreMultichannelAlerts(storeId, input);

  const cfg = await resolveTelegramConfigForStore(storeId);
  if (!cfg) {
    await multichannelPromise;
    return { ok: false, skipped: true };
  }

  let storeName = input.storeName;
  if (!storeName) {
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, storeId),
    });
    storeName = store?.name || "Payments";
  }

  const html = formatTelegramAlertHtml({ ...input, storeName });
  const [tgResult] = await Promise.all([
    sendTelegramMessage(cfg.botToken, cfg.chatId, html),
    multichannelPromise,
  ]);
  return tgResult;
}
