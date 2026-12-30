"use client";

import { useState } from "react";
import { parseEmailCustomization } from "@/lib/email-templates";

export function StoreProSettingsPanel(props: {
  storeId: string;
  storeName: string;
  locale?: "es" | "en";
  isPro: boolean;
  initialWhiteLabel: boolean;
  hasDiscordWebhook: boolean;
  hasSlackWebhook: boolean;
  initialEmailCustomizationJson: string;
  onGoToPro: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const isEs = props.locale !== "en";
  const initialEmail = parseEmailCustomization(
    props.initialEmailCustomizationJson,
  );
  const [whiteLabel, setWhiteLabel] = useState(props.initialWhiteLabel);
  const [discordUrl, setDiscordUrl] = useState("");
  const [hasDiscord, setHasDiscord] = useState(props.hasDiscordWebhook);
  const [slackUrl, setSlackUrl] = useState("");
  const [hasSlack, setHasSlack] = useState(props.hasSlackWebhook);

  const [receiptSubject, setReceiptSubject] = useState(
    initialEmail.receiptSubject || "",
  );
  const [receiptIntro, setReceiptIntro] = useState(
    initialEmail.receiptIntro || "",
  );
  const [footerText, setFooterText] = useState(initialEmail.footerText || "");
  const [accentColor, setAccentColor] = useState(
    initialEmail.accentColor || "#059669",
  );

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<"discord" | "slack" | null>(null);
  const [previewMode, setPreviewMode] = useState<"pro" | "core">("pro");

  function renderPreviewVars(template: string, fallback: string) {
    const raw = (template || "").trim() || fallback;
    return raw
      .replaceAll("{{storeName}}", props.storeName || (isEs ? "Tu Marca" : "Your Brand"))
      .replaceAll("{{productName}}", isEs ? "Plan Pro (Licencia)" : "Pro Plan (License)")
      .replaceAll("{{orderNumber}}", "ORD-8F2K9P")
      .replaceAll("{{customerName}}", "Alex Rivera");
  }

  const previewIsPro = previewMode === "pro";
  const previewHideBranding = previewIsPro;
  const previewAccent = previewIsPro ? accentColor || "#059669" : "#059669";
  const previewSubject = previewIsPro
    ? renderPreviewVars(
        receiptSubject,
        isEs
          ? `¡Gracias por tu compra {{orderNumber}} — {{storeName}}!`
          : `Thanks for your order {{orderNumber}} — {{storeName}}!`,
      )
    : isEs
      ? `Recibo de compra ORD-8F2K9P — ${props.storeName}`
      : `Order receipt ORD-8F2K9P — ${props.storeName}`;
  const previewIntro = previewIsPro
    ? renderPreviewVars(
        receiptIntro,
        isEs
          ? `Hola {{customerName}}, ya activamos tu acceso a {{productName}} en {{storeName}}.`
          : `Hi {{customerName}}, your access to {{productName}} from {{storeName}} is now active.`,
      )
    : isEs
      ? `Hola Alex Rivera, recibimos tu pago correctamente. Aquí tienes los detalles de tu orden.`
      : `Hi Alex Rivera, we received your payment. Here are your order details.`;
  const previewFooter = previewIsPro
    ? renderPreviewVars(
        footerText,
        isEs
          ? `Equipo de ${props.storeName} · Gracias por confiar en nosotros.`
          : `${props.storeName} Team · Thanks for trusting us.`,
      )
    : "";

  async function handleToggleWhiteLabel() {
    if (!props.isPro || saving) return;
    const next = !whiteLabel;
    setWhiteLabel(next);
    setSaving(true);
    try {
      const res = await fetch(`/api/stores/${props.storeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whiteLabelEnabled: next }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setWhiteLabel(!next);
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo actualizar White-label."
              : "Could not update White-label."),
        );
      }
      props.onSaved(
        next
          ? isEs
            ? "White-label activado en tienda, recibos y correos."
            : "White-label enabled on storefront, receipts & emails."
          : isEs
            ? "White-label desactivado."
            : "White-label disabled.",
      );
    } catch (err) {
      props.onError(
        err instanceof Error
          ? err.message
          : isEs
            ? "Error actualizando White-label."
            : "Error updating White-label.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveProSettings(overrides?: {
    clearDiscordWebhook?: boolean;
    clearSlackWebhook?: boolean;
  }) {
    if (!props.isPro) {
      props.onGoToPro();
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/stores/${props.storeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          whiteLabelEnabled: whiteLabel,
          ...(overrides?.clearDiscordWebhook
            ? { clearDiscordWebhook: true }
            : discordUrl.trim()
              ? { discordWebhookUrl: discordUrl.trim() }
              : {}),
          ...(overrides?.clearSlackWebhook
            ? { clearSlackWebhook: true }
            : slackUrl.trim()
              ? { slackWebhookUrl: slackUrl.trim() }
              : {}),
          emailCustomization: {
            receiptSubject,
            receiptIntro,
            footerText,
            accentColor,
          },
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo guardar la configuración Pro.");
      }
      if (overrides?.clearDiscordWebhook) setHasDiscord(false);
      else if (discordUrl.trim()) {
        setHasDiscord(true);
        setDiscordUrl("");
      }
      if (overrides?.clearSlackWebhook) setHasSlack(false);
      else if (slackUrl.trim()) {
        setHasSlack(true);
        setSlackUrl("");
      }
      props.onSaved("Configuración Pro guardada correctamente.");
    } catch (err) {
      props.onError(
        err instanceof Error ? err.message : "Error guardando configuración Pro.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function testChannel(channel: "discord" | "slack") {
    if (!props.isPro) {
      props.onGoToPro();
      return;
    }
    setTesting(channel);
    try {
      const res = await fetch(`/api/stores/${props.storeId}/alerts/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          webhookUrl:
            channel === "discord"
              ? discordUrl.trim() || undefined
              : slackUrl.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Error enviando alerta de prueba.");
      }
      props.onSaved(
        `Alerta de prueba enviada a ${channel === "discord" ? "Discord" : "Slack"}.`,
      );
    } catch (err) {
      props.onError(err instanceof Error ? err.message : "Error de prueba.");
    } finally {
      setTesting(null);
    }
  }

  return (
    <div className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-950">
              {isEs
                ? "Marca Blanca, Alertas Multicanal & Correos"
                : "White-Label, Multichannel Alerts & Emails"}
            </h3>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200/80">
              PRO
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEs
              ? "Personaliza la experiencia de tu marca, recibe alertas en Discord y Slack, y edita tus correos de compra."
              : "Customize your brand experience, receive Discord & Slack alerts, and tailor your order emails."}
          </p>
        </div>
        {!props.isPro && (
          <button
            type="button"
            onClick={props.onGoToPro}
            className="btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold transition"
          >
            {isEs ? "Desbloquear con Pro →" : "Unlock with Pro →"}
          </button>
        )}
      </div>

      {/* 1. White-label Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
        <div className="max-w-lg">
          <p className="text-sm font-semibold text-slate-900">
            {isEs ? "White-label en tienda, recibos y correos" : "White-label storefront, receipts & emails"}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEs ? (
              <>
                Oculta el sello <strong>Powered by PayFlan</strong> en tu tienda pública, recibos de orden y correos de compra (solo permanece sutil en el checkout).
              </>
            ) : (
              <>
                Removes the <strong>Powered by PayFlan</strong> badge from your storefront, order receipts, and customer emails (stays subtle on checkout only).
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
              whiteLabel
                ? "bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/30 dark:text-emerald-400"
                : "bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
            }`}
          >
            {whiteLabel
              ? isEs ? "Activo" : "Enabled"
              : isEs ? "Desactivado" : "Off"}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={whiteLabel}
            disabled={!props.isPro || saving}
            onClick={() => void handleToggleWhiteLabel()}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
              whiteLabel ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                whiteLabel ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>

      {/* 2. Discord & Slack Multichannel Alerts */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-900">
              {isEs ? "Webhook de Discord" : "Discord Webhook"}
            </p>
            {hasDiscord && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                {isEs ? "Configurado" : "Configured"}
              </span>
            )}
          </div>
          <input
            type="password"
            disabled={!props.isPro}
            value={discordUrl}
            onChange={(e) => setDiscordUrl(e.target.value)}
            placeholder={
              hasDiscord
                ? isEs ? "Guardado (escribe para reemplazar)" : "Saved (type to replace)"
                : "https://discord.com/api/webhooks/..."
            }
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!props.isPro || testing === "discord"}
              onClick={() => void testChannel("discord")}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {testing === "discord"
                ? isEs ? "Enviando..." : "Sending..."
                : isEs ? "Probar Discord" : "Test Discord"}
            </button>
            {hasDiscord && props.isPro && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void saveProSettings({ clearDiscordWebhook: true })
                }
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100/90"
              >
                {isEs ? "Borrar" : "Clear"}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-900">
              {isEs ? "Webhook de Slack" : "Slack Webhook"}
            </p>
            {hasSlack && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                {isEs ? "Configurado" : "Configured"}
              </span>
            )}
          </div>
          <input
            type="password"
            disabled={!props.isPro}
            value={slackUrl}
            onChange={(e) => setSlackUrl(e.target.value)}
            placeholder={
              hasSlack
                ? isEs ? "Guardado (escribe para reemplazar)" : "Saved (type to replace)"
                : "https://hooks.slack.com/services/..."
            }
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!props.isPro || testing === "slack"}
              onClick={() => void testChannel("slack")}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {testing === "slack"
                ? isEs ? "Enviando..." : "Sending..."
                : isEs ? "Probar Slack" : "Test Slack"}
            </button>
            {hasSlack && props.isPro && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void saveProSettings({ clearSlackWebhook: true })
                }
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100/90"
              >
                {isEs ? "Borrar" : "Clear"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. Custom Email Templates Editor */}
      <div className="space-y-3 rounded-xl border border-slate-200/80 p-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            {isEs
              ? "Editor de correos de compra y licencias"
              : "Order receipt & license email editor"}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEs ? "Variables disponibles:" : "Available variables:"}{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              {"{{storeName}}"}
            </code>{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              {"{{productName}}"}
            </code>{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              {"{{orderNumber}}"}
            </code>{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              {"{{customerName}}"}
            </code>
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600">
              {isEs ? "Asunto del correo de recibo" : "Receipt email subject"}
            </label>
            <input
              type="text"
              disabled={!props.isPro}
              value={receiptSubject}
              onChange={(e) => setReceiptSubject(e.target.value)}
              placeholder={
                isEs
                  ? `¡Gracias por tu compra {{orderNumber}} — {{storeName}}!`
                  : `Thanks for your order {{orderNumber}} — {{storeName}}!`
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              {isEs ? "Color botón" : "Button color"}
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                disabled={!props.isPro}
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="h-9 w-11 cursor-pointer rounded border border-slate-200 disabled:opacity-60"
              />
              <span className="font-mono text-xs text-slate-500">
                {accentColor}
              </span>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600">
            {isEs
              ? "Mensaje de bienvenida personalizado (opcional)"
              : "Custom welcome message (optional)"}
          </label>
          <textarea
            rows={2}
            disabled={!props.isPro}
            value={receiptIntro}
            onChange={(e) => setReceiptIntro(e.target.value)}
            placeholder={
              isEs
                ? `Hola {{customerName}}, ya activamos tu acceso a {{productName}} en {{storeName}}.`
                : `Hi {{customerName}}, your access to {{productName}} from {{storeName}} is now active.`
            }
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600">
            {isEs
              ? "Pie de firma personalizado (opcional)"
              : "Custom footer signature (optional)"}
          </label>
          <input
            type="text"
            disabled={!props.isPro}
            value={footerText}
            onChange={(e) => setFooterText(e.target.value)}
            placeholder={
              isEs
                ? `Equipo de ${props.storeName} · Gracias por confiar en nosotros.`
                : `${props.storeName} Team · Thanks for trusting us.`
            }
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
          />
        </div>

        {/* Live Email Preview: PayFlan Pro (White-Label) vs Core */}
        <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <p className="text-xs font-bold text-slate-900">
                {isEs
                  ? "Vista previa en vivo del correo al cliente"
                  : "Live customer email preview"}
              </p>
              <p className="text-[11px] text-slate-500">
                {isEs
                  ? "Compara cómo recibe el recibo tu comprador con PayFlan Pro (White-Label) vs plan Core."
                  : "Compare how your buyer receives the receipt with PayFlan Pro (White-Label) vs Core plan."}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setPreviewMode("pro")}
                className={`rounded-md px-2.5 py-1 transition ${
                  previewIsPro
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {isEs ? "Con PayFlan Pro" : "With PayFlan Pro"}
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("core")}
                className={`rounded-md px-2.5 py-1 transition ${
                  !previewIsPro
                    ? "bg-slate-800 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {isEs ? "Sin Pro (Core)" : "Without Pro (Core)"}
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            {/* Simulated email client header */}
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-600">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-slate-800">
                    {isEs ? "De:" : "From:"}
                  </strong>{" "}
                  {props.storeName} &lt;{isEs ? "hola@tumarca.com" : "hello@yourbrand.com"}&gt;
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    previewHideBranding
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {previewHideBranding
                    ? "100% White-Label"
                    : isEs
                      ? "Con sello Powered by PayFlan"
                      : "With Powered by PayFlan badge"}
                </span>
              </div>
              <p className="mt-1 truncate text-slate-800">
                <strong>{isEs ? "Asunto:" : "Subject:"}</strong> {previewSubject}
              </p>
            </div>

            {/* Email body */}
            <div className="space-y-3 p-5 text-xs text-slate-700">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-sm font-extrabold text-slate-950">
                  {props.storeName}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                  ORD-8F2K9P · {isEs ? "PAGADA" : "PAID"}
                </span>
              </div>

              <p className="leading-relaxed text-slate-700">{previewIntro}</p>

              <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>{isEs ? "Plan Pro (Licencia)" : "Pro Plan (License)"}</span>
                  <span>USD 25.00</span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  {isEs ? "Llave:" : "Key:"} LIC-PRO-8F4A-9B2C-4D1E
                </p>
              </div>

              <div className="pt-1">
                <span
                  style={{ backgroundColor: previewAccent }}
                  className="inline-block rounded-lg px-4 py-2 text-xs font-bold text-white shadow-2xs"
                >
                  {isEs
                    ? "Abrir mi Portal y Recibo PDF →"
                    : "Open My Portal & PDF Receipt →"}
                </span>
              </div>

              <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                {previewFooter && <p>{previewFooter}</p>}
                {!previewHideBranding && (
                  <p className="mt-1.5 font-medium text-slate-400">
                    Powered by{" "}
                    <span className="font-semibold text-slate-500">PayFlan</span>{" "}
                    · Self-hosted commerce
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {props.isPro && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveProSettings()}
            className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold transition disabled:opacity-50"
          >
            {saving
              ? isEs ? "Guardando..." : "Saving..."
              : isEs ? "Guardar ajustes Pro" : "Save Pro settings"}
          </button>
        </div>
      )}
    </div>
  );
}
