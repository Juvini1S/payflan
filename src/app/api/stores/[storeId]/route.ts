import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { encryptWithSecret } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";
import { hasPlatformProFeature } from "@/lib/platform-license.service";
import { validateWebhookTargetUrl } from "@/lib/url-safety";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";

const updateStoreSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  storeType: z.enum(["digital", "physical", "hybrid"]).optional(),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and hyphens")
    .optional(),
  description: z.string().max(1000).optional(),
  logoUrl: z
    .string()
    .refine(
      (v) => v === "" || v.startsWith("/api/stores/") || /^https?:\/\//i.test(v),
      "Logo must be a valid http(s) URL or uploaded store logo path",
    )
    .nullable()
    .optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code like #0f766e")
    .optional(),
  defaultCurrency: z.string().length(3).optional(),
  supportEmail: z.string().email().nullable().optional().or(z.literal("")),
  whatsappNumber: z.string().max(32).nullable().optional().or(z.literal("")),
  whatsappGreeting: z.string().max(240).nullable().optional().or(z.literal("")),
  licenseApiUrl: z.string().max(300).nullable().optional(),
  allowedRedirectDomains: z.array(z.string().max(253)).optional(),
  currencyRates: z.record(z.string().length(3), z.number().positive()).optional(),
  telegramBotToken: z.string().max(200).optional(),
  clearTelegramBotToken: z.boolean().optional(),
  telegramChatId: z.string().max(80).nullable().optional(),
  telegramAlertsEnabled: z.boolean().optional(),
  whiteLabelEnabled: z.boolean().optional(),
  discordWebhookUrl: z.string().max(500).optional(),
  clearDiscordWebhook: z.boolean().optional(),
  slackWebhookUrl: z.string().max(500).optional(),
  clearSlackWebhook: z.boolean().optional(),
  emailCustomization: z
    .object({
      receiptSubject: z.string().max(160).optional(),
      receiptIntro: z.string().max(600).optional(),
      footerText: z.string().max(400).optional(),
      accentColor: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional()
        .or(z.literal("")),
    })
    .optional(),
  applePayDomainAssociation: z.string().max(50_000).nullable().optional(),
  metaPixelId: z
    .string()
    .trim()
    .regex(/^([0-9]{5,25})?$/, "Meta Pixel ID debe contener solo dígitos (5-25).")
    .nullable()
    .optional(),
  ga4MeasurementId: z
    .string()
    .trim()
    .regex(/^(G-[A-Z0-9]{4,20})?$/i, "GA4 Measurement ID debe tener formato G-XXXXXXXX.")
    .nullable()
    .optional(),
  tiktokPixelId: z
    .string()
    .trim()
    .regex(/^([A-Z0-9]{8,30})?$/i, "TikTok Pixel ID debe ser alfanumérico (8-30).")
    .nullable()
    .optional(),
  abandonedRecoveryEnabled: z.boolean().optional(),
  collectTaxId: z.boolean().optional(),
  freeShippingThresholdCents: z.number().int().min(0).nullable().optional(),
  isDefault: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { storeId } = await context.params;
    const body = updateStoreSchema.parse(await request.json());
    const db = await getDb();

    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const now = new Date().toISOString();

    if (body.isDefault === true) {
      await db
        .update(stores)
        .set({ isDefault: false, updatedAt: now })
        .where(eq(stores.ownerId, auth.user.id));
    }

    let encryptedTelegramToken: string | null | undefined;
    if (body.clearTelegramBotToken === true) {
      encryptedTelegramToken = null;
    } else if (body.telegramBotToken && body.telegramBotToken.trim().length > 0) {
      const encKey = await requireEnv("ENCRYPTION_KEY");
      encryptedTelegramToken = await encryptWithSecret(
        body.telegramBotToken.trim(),
        encKey,
      );
    }

    // Pro feature gates for white-label, multichannel alerts (Discord/Slack), and email templates
    if (body.whiteLabelEnabled === true) {
      const allowed = await hasPlatformProFeature("white_label");
      if (!allowed) {
        return NextResponse.json(
          { error: "El modo White-label requiere una licencia activa de PayFlan Pro." },
          { status: 403 },
        );
      }
    }

    let encryptedDiscordWebhook: string | null | undefined;
    if (body.clearDiscordWebhook === true) {
      encryptedDiscordWebhook = null;
    } else if (body.discordWebhookUrl && body.discordWebhookUrl.trim().length > 0) {
      const allowed = await hasPlatformProFeature("multichannel_alerts");
      if (!allowed) {
        return NextResponse.json(
          { error: "Las alertas en Discord requieren PayFlan Pro." },
          { status: 403 },
        );
      }
      const safety = validateWebhookTargetUrl(body.discordWebhookUrl.trim(), {
        allowHttp: false,
      });
      if (!safety.valid) {
        return NextResponse.json(
          { error: safety.reason || "URL de webhook de Discord inválida." },
          { status: 400 },
        );
      }
      const encKey = await requireEnv("ENCRYPTION_KEY");
      encryptedDiscordWebhook = await encryptWithSecret(
        body.discordWebhookUrl.trim(),
        encKey,
      );
    }

    let encryptedSlackWebhook: string | null | undefined;
    if (body.clearSlackWebhook === true) {
      encryptedSlackWebhook = null;
    } else if (body.slackWebhookUrl && body.slackWebhookUrl.trim().length > 0) {
      const allowed = await hasPlatformProFeature("multichannel_alerts");
      if (!allowed) {
        return NextResponse.json(
          { error: "Las alertas en Slack requieren PayFlan Pro." },
          { status: 403 },
        );
      }
      const safety = validateWebhookTargetUrl(body.slackWebhookUrl.trim(), {
        allowHttp: false,
      });
      if (!safety.valid) {
        return NextResponse.json(
          { error: safety.reason || "URL de webhook de Slack inválida." },
          { status: 400 },
        );
      }
      const encKey = await requireEnv("ENCRYPTION_KEY");
      encryptedSlackWebhook = await encryptWithSecret(
        body.slackWebhookUrl.trim(),
        encKey,
      );
    }

    let cleanEmailCustomizationJson: string | undefined;
    if (body.emailCustomization !== undefined) {
      const allowed = await hasPlatformProFeature("email_templates");
      if (!allowed) {
        return NextResponse.json(
          { error: "El editor de correos personalizados requiere PayFlan Pro." },
          { status: 403 },
        );
      }
      const cleanEmail: Record<string, string> = {};
      if (body.emailCustomization.receiptSubject?.trim()) {
        cleanEmail.receiptSubject = body.emailCustomization.receiptSubject.trim();
      }
      if (body.emailCustomization.receiptIntro?.trim()) {
        cleanEmail.receiptIntro = body.emailCustomization.receiptIntro.trim();
      }
      if (body.emailCustomization.footerText?.trim()) {
        cleanEmail.footerText = body.emailCustomization.footerText.trim();
      }
      if (body.emailCustomization.accentColor?.trim()) {
        cleanEmail.accentColor = body.emailCustomization.accentColor.trim();
      }
      cleanEmailCustomizationJson = JSON.stringify(cleanEmail);
    }

    let cleanWhatsAppNumber: string | null | undefined;
    if (body.whatsappNumber !== undefined) {
      const raw = (body.whatsappNumber || "").trim();
      if (!raw) {
        cleanWhatsAppNumber = null;
      } else {
        const normalized = normalizeWhatsAppNumber(raw);
        if (!normalized) {
          return NextResponse.json(
            {
              error:
                "Número de WhatsApp inválido. Usa código de país + número (ej. +502 5555-1234).",
            },
            { status: 400 },
          );
        }
        cleanWhatsAppNumber = normalized;
      }
    }

    let cleanLicenseApiUrl: string | null | undefined;
    if (body.licenseApiUrl !== undefined) {
      const trimmed = (body.licenseApiUrl || "").trim();
      if (!trimmed) {
        cleanLicenseApiUrl = null;
      } else {
        const check = validateWebhookTargetUrl(trimmed, {
          allowHttp: process.env.NODE_ENV !== "production",
        });
        if (!check.valid || !check.normalizedUrl) {
          return NextResponse.json(
            {
              error:
                check.reason ||
                "La URL de la API de Licencias debe ser un enlace https:// válido.",
            },
            { status: 400 },
          );
        }
        cleanLicenseApiUrl = check.normalizedUrl.replace(/\/+$/, "");
      }
    }

    let cleanRatesJson: string | undefined;
    if (body.currencyRates !== undefined) {
      const cleanRates: Record<string, number> = {};
      for (const [k, v] of Object.entries(body.currencyRates)) {
        const code = k.trim().toUpperCase();
        if (/^[A-Z]{3}$/.test(code) && Number.isFinite(v) && v > 0) {
          cleanRates[code] = v;
        }
      }
      cleanRatesJson = JSON.stringify(cleanRates);
    }

    await db
      .update(stores)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.storeType !== undefined ? { storeType: body.storeType } : {}),
        ...(body.slug !== undefined ? { slug: body.slug.trim().toLowerCase() } : {}),
        ...(body.description !== undefined
          ? { description: body.description.trim() }
          : {}),
        ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl || null } : {}),
        ...(body.primaryColor !== undefined
          ? { primaryColor: body.primaryColor }
          : {}),
        ...(body.defaultCurrency !== undefined
          ? { defaultCurrency: body.defaultCurrency.toUpperCase() }
          : {}),
        ...(body.supportEmail !== undefined
          ? { supportEmail: body.supportEmail || null }
          : {}),
        ...(cleanWhatsAppNumber !== undefined
          ? { whatsappNumber: cleanWhatsAppNumber }
          : {}),
        ...(body.whatsappGreeting !== undefined
          ? { whatsappGreeting: body.whatsappGreeting?.trim() || null }
          : {}),
        ...(cleanLicenseApiUrl !== undefined
          ? { licenseApiUrl: cleanLicenseApiUrl }
          : {}),
        ...(body.allowedRedirectDomains !== undefined
          ? {
              allowedRedirectDomainsJson: JSON.stringify(
                body.allowedRedirectDomains
                  .map((d) => d.trim().toLowerCase())
                  .filter(Boolean),
              ),
            }
          : {}),
        ...(cleanRatesJson !== undefined
          ? { currencyRatesJson: cleanRatesJson }
          : {}),
        ...(encryptedTelegramToken !== undefined
          ? { telegramBotTokenEncrypted: encryptedTelegramToken }
          : {}),
        ...(body.telegramChatId !== undefined
          ? { telegramChatId: body.telegramChatId?.trim() || null }
          : {}),
        ...(body.telegramAlertsEnabled !== undefined
          ? { telegramAlertsEnabled: body.telegramAlertsEnabled }
          : {}),
        ...(body.whiteLabelEnabled !== undefined
          ? { whiteLabelEnabled: body.whiteLabelEnabled }
          : {}),
        ...(encryptedDiscordWebhook !== undefined
          ? { discordWebhookEncrypted: encryptedDiscordWebhook }
          : {}),
        ...(encryptedSlackWebhook !== undefined
          ? { slackWebhookEncrypted: encryptedSlackWebhook }
          : {}),
        ...(body.applePayDomainAssociation !== undefined
          ? {
              applePayDomainAssociation:
                body.applePayDomainAssociation?.trim() || null,
            }
          : {}),
        ...(body.metaPixelId !== undefined
          ? { metaPixelId: body.metaPixelId?.trim() || null }
          : {}),
        ...(body.ga4MeasurementId !== undefined
          ? {
              ga4MeasurementId:
                body.ga4MeasurementId?.trim().toUpperCase() || null,
            }
          : {}),
        ...(body.tiktokPixelId !== undefined
          ? {
              tiktokPixelId: body.tiktokPixelId?.trim().toUpperCase() || null,
            }
          : {}),
        ...(body.abandonedRecoveryEnabled !== undefined
          ? { abandonedRecoveryEnabled: body.abandonedRecoveryEnabled }
          : {}),
        ...(body.collectTaxId !== undefined
          ? { collectTaxId: body.collectTaxId }
          : {}),
        ...(body.freeShippingThresholdCents !== undefined
          ? {
              freeShippingThresholdCents:
                body.freeShippingThresholdCents &&
                body.freeShippingThresholdCents > 0
                  ? body.freeShippingThresholdCents
                  : null,
            }
          : {}),
        ...(cleanEmailCustomizationJson !== undefined
          ? { emailCustomizationJson: cleanEmailCustomizationJson }
          : {}),
        ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
        updatedAt: now,
      })
      .where(eq(stores.id, store.id));

    const updated = await db.query.stores.findFirst({
      where: eq(stores.id, store.id),
    });
    return NextResponse.json({ store: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update store.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { storeId } = await context.params;
    const db = await getDb();

    const userStores = await db.query.stores.findMany({
      where: eq(stores.ownerId, auth.user.id),
    });
    const target = userStores.find((s) => s.id === storeId);
    if (!target) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }
    if (userStores.length <= 1) {
      return NextResponse.json(
        { error: "No puedes eliminar tu única tienda activa." },
        { status: 400 },
      );
    }

    // Delete orders first because orders.product_id has ON DELETE RESTRICT
    await db.delete(orders).where(eq(orders.storeId, target.id));
    await db.delete(stores).where(eq(stores.id, target.id));

    // If the deleted store was default, promote another store to default
    if (target.isDefault) {
      const fallback = userStores.find((s) => s.id !== target.id);
      if (fallback) {
        await db
          .update(stores)
          .set({ isDefault: true, updatedAt: new Date().toISOString() })
          .where(and(eq(stores.id, fallback.id), ne(stores.id, target.id)));
      }
    }

    const remaining = userStores.find((s) => s.id !== target.id);
    return NextResponse.json({ ok: true, nextStoreId: remaining?.id ?? null });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not delete store.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
