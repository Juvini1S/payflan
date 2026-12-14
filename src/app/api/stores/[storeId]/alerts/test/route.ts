import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { sendDiscordWebhook, sendSlackWebhook } from "@/lib/alerts.service";
import { requireSession } from "@/lib/auth";
import { decryptWithSecret } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";
import { hasPlatformProFeature } from "@/lib/platform-license.service";

const testAlertSchema = z.object({
  channel: z.enum(["discord", "slack"]),
  webhookUrl: z.string().url().max(500).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const proEnabled = await hasPlatformProFeature("multichannel_alerts");
  if (!proEnabled) {
    return NextResponse.json(
      { error: "Las alertas en Discord y Slack requieren Payments Pro." },
      { status: 403 },
    );
  }

  try {
    const { storeId } = await context.params;
    const body = testAlertSchema.parse(await request.json());
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    let targetUrl = body.webhookUrl?.trim() || "";
    if (!targetUrl) {
      const encrypted =
        body.channel === "discord"
          ? store.discordWebhookEncrypted
          : store.slackWebhookEncrypted;
      if (encrypted) {
        const encKey = await requireEnv("ENCRYPTION_KEY");
        targetUrl = await decryptWithSecret(encrypted, encKey);
      }
    }

    if (!targetUrl) {
      return NextResponse.json(
        {
          error: `Ingresa o guarda primero la URL del webhook de ${body.channel === "discord" ? "Discord" : "Slack"}.`,
        },
        { status: 400 },
      );
    }

    const alertPayload = {
      emoji: "✅",
      title: `Alerta de prueba (${body.channel === "discord" ? "Discord" : "Slack"})`,
      storeName: store.name,
      lines: [
        { label: "Tienda", value: store.name },
        { label: "Estado", value: "Conectado correctamente" },
        { label: "Plan", value: "Payments Pro" },
      ],
    };

    const result =
      body.channel === "discord"
        ? await sendDiscordWebhook(targetUrl, alertPayload)
        : await sendSlackWebhook(targetUrl, alertPayload);

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "No se pudo enviar la alerta de prueba." },
        { status: 400 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error enviando alerta de prueba.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
