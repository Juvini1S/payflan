"use client";

import { useState } from "react";
import { parseEmailCustomization } from "@/lib/email-templates";

export function StoreProSettingsPanel(props: {
  storeId: string;
  storeName: string;
  isPro: boolean;
  initialWhiteLabel: boolean;
  hasDiscordWebhook: boolean;
  hasSlackWebhook: boolean;
  initialEmailCustomizationJson: string;
  onGoToPro: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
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
              Marca Blanca, Alertas Multicanal &amp; Correos
            </h3>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200/80">
              PRO
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Personaliza la experiencia de tu marca, recibe alertas en Discord y
            Slack, y edita tus correos de compra.
          </p>
        </div>
        {!props.isPro && (
          <button
            type="button"
            onClick={props.onGoToPro}
            className="btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold transition"
          >
            Desbloquear con Pro →
          </button>
        )}
      </div>

      {/* 1. White-label Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
        <div className="max-w-lg">
          <p className="text-sm font-semibold text-slate-900">
            White-label completo (ocultar &quot;Powered by Payments&quot;)
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            En el plan gratuito aparece el sello discreto{" "}
            <strong>Powered by Payments</strong> al pie de tu storefront,
            checkout, recibos y correos. Activa este interruptor para ocultarlo.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={whiteLabel}
            disabled={!props.isPro}
            onChange={(e) => setWhiteLabel(e.target.checked)}
            className="h-4 w-4 rounded"
          />
          <span>{whiteLabel ? "Ocultar sello" : "Mostrar sello"}</span>
        </label>
      </div>

      {/* 2. Discord & Slack Multichannel Alerts */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-900">
              Webhook de Discord
            </p>
            {hasDiscord && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Configurado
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
                ? "Guardado (escribe para reemplazar)"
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
              {testing === "discord" ? "Enviando..." : "Probar Discord"}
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
                Borrar
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-900">
              Webhook de Slack
            </p>
            {hasSlack && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Configurado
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
                ? "Guardado (escribe para reemplazar)"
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
              {testing === "slack" ? "Enviando..." : "Probar Slack"}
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
                Borrar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. Custom Email Templates Editor */}
      <div className="space-y-3 rounded-xl border border-slate-200/80 p-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            Editor de correos de compra y licencias
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Variables disponibles:{" "}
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
              Asunto del correo de recibo
            </label>
            <input
              type="text"
              disabled={!props.isPro}
              value={receiptSubject}
              onChange={(e) => setReceiptSubject(e.target.value)}
              placeholder={`¡Gracias por tu compra {{orderNumber}} — {{storeName}}!`}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Color botón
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
            Mensaje de bienvenida personalizado (opcional)
          </label>
          <textarea
            rows={2}
            disabled={!props.isPro}
            value={receiptIntro}
            onChange={(e) => setReceiptIntro(e.target.value)}
            placeholder={`Hola {{customerName}}, ya activamos tu acceso a {{productName}} en {{storeName}}.`}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600">
            Pie de firma personalizado (opcional)
          </label>
          <input
            type="text"
            disabled={!props.isPro}
            value={footerText}
            onChange={(e) => setFooterText(e.target.value)}
            placeholder={`Equipo de ${props.storeName} · Gracias por confiar en nosotros.`}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-60"
          />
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
            {saving ? "Guardando..." : "Guardar ajustes Pro"}
          </button>
        </div>
      )}
    </div>
  );
}
