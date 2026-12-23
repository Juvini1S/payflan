import "server-only";

import { getAppUrl, getEnv } from "./env";
import {
  renderEmailTemplateVars,
  type EmailCustomization,
} from "./email-templates";
import { linkifyToSafeHtml } from "./linkify";
import { formatMoney } from "./pricing";

export interface SendOrderReceiptInput {
  toEmail: string;
  customerName: string;
  storeName: string;
  supportEmail?: string | null;
  orderId: string;
  orderNumber: string;
  productName: string;
  totalCents: number;
  currency: string;
  licenseKey?: string | null;
  deliveryContent?: string | null;
  isRenewal?: boolean;
  expiresAtFormatted?: string | null;
  whiteLabel?: boolean;
  emailCustomization?: EmailCustomization;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function resolveGreetingName(
  customerName: string | null | undefined,
  toEmail: string,
): string {
  const clean = (customerName || "").trim();
  if (!clean) return "";
  const localPart = toEmail.trim().toLowerCase().split("@")[0] || "";
  // Avoid awkward greetings like "Hola djuvinysanchez" when name was auto-derived from email
  if (localPart && clean.toLowerCase() === localPart) {
    return "";
  }
  return clean;
}

export async function sendOrderReceiptEmail(
  input: SendOrderReceiptInput,
): Promise<void> {
  const apiKey = await getEnv("RESEND_API_KEY");
  const configuredProvider = (await getEnv("EMAIL_PROVIDER"))?.trim().toLowerCase();
  const provider = configuredProvider || (apiKey ? "resend" : "console");
  const from = (await getEnv("EMAIL_FROM")) || "no-reply@example.com";
  const appUrl = await getAppUrl();
  const orderUrl = `${appUrl}/order/${input.orderId}`;
  const amountLabel = formatMoney(input.totalCents, input.currency);

  const isProToken = Boolean(input.licenseKey?.startsWith("PAYLIC1."));
  const greetingName = resolveGreetingName(input.customerName, input.toEmail);
  const custom = input.emailCustomization ?? {};
  const templateVars = {
    storeName: input.storeName,
    productName: input.productName,
    orderNumber: input.orderNumber,
    customerName: greetingName || "cliente",
  };
  const accent = custom.accentColor || "#059669";
  const subject = custom.receiptSubject
    ? renderEmailTemplateVars(custom.receiptSubject, templateVars)
    : input.isRenewal
      ? `Renovación confirmada ${input.orderNumber} — ${input.storeName}`
      : `Confirmación de compra ${input.orderNumber} — ${input.storeName}`;
  const customIntroHtml = custom.receiptIntro
    ? `<p style="color: #334155; margin: 12px 0 18px;">${escapeHtml(
        renderEmailTemplateVars(custom.receiptIntro, templateVars),
      )}</p>`
    : "";
  const customFooterHtml = custom.footerText
    ? `<p style="font-size: 12px; color: #64748b; margin-top: 20px; border-top: 1px solid #e2e8f0; padding-top: 14px;">${escapeHtml(
        renderEmailTemplateVars(custom.footerText, templateVars),
      )}</p>`
    : "";
  const poweredByHtml = input.whiteLabel
    ? ""
    : `<p style="font-size: 11px; color: #94a3b8; margin-top: 24px; text-align: center;">Powered by <strong>PayFlan</strong></p>`;

  const logoUrl = `${appUrl}/brand/favicon.png`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="background-color:#f4f4f5;padding:32px 16px;text-align:center;">
    <div style="max-width:560px;width:100%;margin:0 auto;text-align:left;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 18px;border-bottom:1px solid #f4f4f5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" style="padding-right:10px;">
                          <img src="${escapeHtml(logoUrl)}" alt="" width="28" height="28" style="display:block;border:0;border-radius:6px;" />
                        </td>
                        <td valign="middle" style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#09090b;">
                          ${escapeHtml(input.storeName)}
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right">
                    <span style="display:inline-block;background-color:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700;">
                      &#10003; ${input.isRenewal ? "Renovación confirmada" : "Pago confirmado"}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px 28px;color:#0f172a;line-height:1.6;">
              <h2 style="margin:0 0 6px;font-size:20px;font-weight:800;color:#09090b;">${
                input.isRenewal
                  ? `¡Tu licencia ha sido renovada${greetingName ? `, ${escapeHtml(greetingName)}` : ""}!`
                  : `¡Gracias por tu compra${greetingName ? `, ${escapeHtml(greetingName)}` : ""}!`
              }</h2>
              <p style="color:#64748b;margin:0 0 18px;font-size:13px;">Orden <strong>${escapeHtml(input.orderNumber)}</strong> en <strong>${escapeHtml(input.storeName)}</strong></p>
              ${customIntroHtml}
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:18px 0;">
                <p style="margin:0 0 6px;font-size:14px;"><strong>Producto:</strong> ${escapeHtml(input.productName)}</p>
                <p style="margin:0;font-size:14px;"><strong>Total pagado:</strong> ${escapeHtml(amountLabel)}</p>
              </div>
              ${
                input.licenseKey
                  ? `<div style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:12px;padding:16px;margin:18px 0;">
                      <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#115e59;font-weight:700;">${
                        isProToken
                          ? "Tu token oficial PayFlan Pro (Ed25519)"
                          : input.isRenewal
                            ? "Tu llave de licencia (misma clave extendida)"
                            : "Tu llave de licencia"
                      }</p>
                      <p style="margin:0;font-family:monospace;font-size:${isProToken ? "12px" : "17px"};font-weight:700;color:#134e4a;word-break:break-all;">${escapeHtml(input.licenseKey)}</p>
                      ${
                        isProToken
                          ? `<p style="margin:12px 0 0;font-size:12px;color:#0f766e;"><strong>Cómo activar:</strong> Abre tu instancia de PayFlan → <em>Dashboard → Multi-tienda &amp; Pro</em>, pega el token completo y haz clic en <strong>Activar Licencia Pro</strong>.</p>`
                          : input.isRenewal
                            ? `<p style="margin:10px 0 0;font-size:12px;color:#0f766e;">Tu clave sigue siendo exactamente la misma — no necesitas volver a activarla.${input.expiresAtFormatted ? ` <strong>Nueva vigencia:</strong> ${escapeHtml(input.expiresAtFormatted)}.` : ""}</p>`
                            : `<p style="margin:10px 0 0;font-size:12px;color:#0f766e;">Activación válida para 1 instancia activa a la vez (puedes desactivarla para moverla a otra instalación).</p>`
                      }
                    </div>`
                  : ""
              }
              ${
                input.deliveryContent?.trim()
                  ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:16px;margin:18px 0;">
                      <p style="margin:0 0 8px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#0f766e;font-weight:700;">Entrega y enlaces de acceso</p>
                      <div style="margin:0;font-size:13px;line-height:1.6;color:#334155;word-break:break-word;">${linkifyToSafeHtml(input.deliveryContent.trim(), accent)}</div>
                    </div>`
                  : ""
              }
              <p style="margin:22px 0 0;">
                <a href="${escapeHtml(orderUrl)}" style="display:inline-block;background:${escapeHtml(accent)};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;">
                  Ver mi orden y descargas
                </a>
              </p>
              ${
                input.supportEmail
                  ? `<p style="font-size:12px;color:#64748b;margin-top:22px;">¿Necesitas ayuda? Responde a ${escapeHtml(input.supportEmail)}</p>`
                  : ""
              }
              ${customFooterHtml}
              ${poweredByHtml}
            </td>
          </tr>
        </table>
    </div>
  </div>
</body>
</html>`.trim();

  if (provider === "resend") {
    if (!apiKey) {
      console.warn("[Payments Email] EMAIL_PROVIDER=resend but RESEND_API_KEY is missing.");
      return;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
        ...(input.supportEmail ? { reply_to: input.supportEmail } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[Payments Email] Resend error:", res.status, await res.text());
    }
    return;
  }

  // Default console mode for local/self-hosted setups without email credentials
  console.log(
    `[Payments Email] Receipt for ${input.toEmail} | ${subject} | ${orderUrl}${input.licenseKey ? ` | License: ${input.licenseKey}` : ""}`,
  );
}

export interface RecoveryLicenseItem {
  productName: string;
  licenseKey: string;
  orderNumber: string;
  orderId: string;
  seatLimit: number | null;
  expiresAt: string | null;
}

export async function sendLicenseRecoveryEmail(input: {
  toEmail: string;
  licenses: RecoveryLicenseItem[];
}): Promise<void> {
  const apiKey = await getEnv("RESEND_API_KEY");
  const configuredProvider = (await getEnv("EMAIL_PROVIDER"))?.trim().toLowerCase();
  const provider = configuredProvider || (apiKey ? "resend" : "console");
  const from = (await getEnv("EMAIL_FROM")) || "no-reply@example.com";
  const appUrl = await getAppUrl();

  const subject = `Tus licencias activas (${input.licenses.length}) — Recuperación`;
  const rowsHtml = input.licenses
    .map(
      (lic) => `
      <div style="background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 12px; padding: 14px; margin: 12px 0;">
        <p style="margin: 0 0 4px; font-size: 13px; font-weight: 700; color: #0f172a;">
          ${escapeHtml(lic.productName)} <span style="color: #64748b; font-weight: 400;">(${escapeHtml(lic.orderNumber)})</span>
        </p>
        <p style="margin: 0 0 6px; font-family: monospace; font-size: 15px; font-weight: 700; color: #134e4a; word-break: break-all;">
          ${escapeHtml(lic.licenseKey)}
        </p>
        <p style="margin: 0; font-size: 12px; color: #475569;">
          Asientos: ${lic.seatLimit === null ? "Ilimitados" : lic.seatLimit} ·
          Vigencia: ${lic.expiresAt ? escapeHtml(lic.expiresAt.slice(0, 10)) : "Vitalicia"} ·
          <a href="${escapeHtml(`${appUrl}/order/${lic.orderId}`)}" style="color: #0f766e;">Ver orden</a>
        </p>
      </div>`,
    )
    .join("");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; color: #0f172a; line-height: 1.6;">
      <h2 style="margin-bottom: 6px;">Recuperación de licencias</h2>
      <p style="color: #475569; margin-top: 0;">
        Aquí tienes las licencias activas asociadas a <strong>${escapeHtml(input.toEmail)}</strong>:
      </p>
      ${rowsHtml}
      <p style="font-size: 12px; color: #64748b; margin-top: 20px;">
        También puedes consultar tus compras y descargas en cualquier momento en
        <a href="${escapeHtml(`${appUrl}/portal`)}" style="color: #0f766e;">${escapeHtml(`${appUrl}/portal`)}</a>.
      </p>
    </div>
  `.trim();

  if (provider === "resend") {
    if (!apiKey) {
      console.warn(
        "[Payments Email] EMAIL_PROVIDER=resend but RESEND_API_KEY is missing.",
      );
      return;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error(
        "[Payments Email] Resend recovery error:",
        res.status,
        await res.text(),
      );
    }
    return;
  }

  console.log(
    `[Payments Email] License recovery for ${input.toEmail} | ${input.licenses.map((l) => `${l.productName}: ${l.licenseKey}`).join(" | ")}`,
  );
}

export async function sendPasswordResetEmail(input: {
  toEmail: string;
  userName: string;
  resetUrl: string;
  appName?: string;
  supportEmail?: string | null;
}): Promise<void> {
  const apiKey = await getEnv("RESEND_API_KEY");
  const configuredProvider = (await getEnv("EMAIL_PROVIDER"))?.trim().toLowerCase();
  const provider = configuredProvider || (apiKey ? "resend" : "console");
  const from = (await getEnv("EMAIL_FROM")) || "no-reply@example.com";
  const appName = input.appName || "PayFlan";
  const support = input.supportEmail || "soporte@ejemplo.com";
  const safeName = input.userName.trim() ? escapeHtml(input.userName.trim()) : "";
  const greetingLine = safeName
    ? `Hola <strong>${safeName}</strong>, alguien ha solicitado restablecer la contraseña de <strong>${escapeHtml(input.toEmail)}</strong> en ${escapeHtml(appName)}.`
    : `Hola, alguien ha solicitado restablecer la contraseña de <strong>${escapeHtml(input.toEmail)}</strong> en ${escapeHtml(appName)}.`;

  const subject = `Restablece tu contraseña de ${appName}`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="560" align="center" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:30px 32px;">
              <div style="font-size:19px;font-weight:800;letter-spacing:-0.02em;color:#09090b;margin-bottom:20px;">
                ${escapeHtml(appName)}
              </div>
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#18181b;">
                ${greetingLine}
              </p>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#52525b;">
                Abre este enlace en los próximos 30 minutos para elegir una contraseña nueva:
              </p>
              <div style="margin-bottom:22px;">
                <a href="${escapeHtml(input.resetUrl)}" style="display:inline-block;background-color:#047857;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:13px 26px;border-radius:999px;">
                  Restablece tu contraseña de ${escapeHtml(appName)}
                </a>
              </div>
              <p style="margin:0 0 22px;font-size:13px;line-height:1.5;word-break:break-all;">
                <a href="${escapeHtml(input.resetUrl)}" style="color:#059669;text-decoration:underline;">${escapeHtml(input.resetUrl)}</a>
              </p>
              <hr style="border:none;border-top:1px solid #e4e4e7;margin:20px 0 16px;" />
              <p style="margin:0;font-size:13px;line-height:1.5;color:#71717a;">
                Si no fuiste tú, puedes ignorar este mensaje; la contraseña seguirá igual.
              </p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
          <tr>
            <td align="center" style="padding:18px 16px 0;font-size:12px;line-height:1.5;color:#52525b;">
              ¿Necesitas ayuda? Escribe a <a href="mailto:${escapeHtml(support)}" style="color:#047857;">${escapeHtml(support)}</a>.<br />
              ${escapeHtml(appName)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  if (provider === "resend" && apiKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[Payments Email] Resend reset error:", res.status, await res.text());
    }
    return;
  }

  console.log(`[Payments Email] Password reset for ${input.toEmail} | ${input.resetUrl}`);
}

export interface SendLicenseExpiryReminderInput {
  toEmail: string;
  customerName?: string;
  storeName: string;
  storeLogoUrl?: string | null;
  accentColor?: string | null;
  supportEmail?: string | null;
  productName: string;
  licenseKey: string;
  expiresAtFormatted: string;
  daysRemaining: number;
  renewUrl: string;
}

export async function sendLicenseExpiryReminderEmail(
  input: SendLicenseExpiryReminderInput,
): Promise<{ sent: boolean; provider: string }> {
  const apiKey = await getEnv("RESEND_API_KEY");
  const configuredProvider = (await getEnv("EMAIL_PROVIDER"))?.trim().toLowerCase();
  const provider = configuredProvider || (apiKey ? "resend" : "console");
  const from = (await getEnv("EMAIL_FROM")) || "no-reply@example.com";
  const appUrl = await getAppUrl();
  const portalUrl = `${appUrl}/portal`;
  const daysText =
    input.daysRemaining === 1 ? "1 día" : `${input.daysRemaining} días`;
  const isProToken = input.licenseKey.startsWith("PAYLIC1.");
  const accent =
    input.accentColor && /^#[0-9a-fA-F]{6}$/.test(input.accentColor.trim())
      ? input.accentColor.trim()
      : "#059669";
  const logoUrl =
    input.storeLogoUrl && /^https?:\/\//i.test(input.storeLogoUrl)
      ? input.storeLogoUrl
      : `${appUrl}/brand/favicon.png`;

  const greetingName = resolveGreetingName(input.customerName, input.toEmail);
  const subject = `Tu licencia de ${input.productName} vence en ${daysText} — ${input.storeName}`;
  const text = [
    `Hola${greetingName ? ` ${greetingName}` : ""},`,
    "",
    `Tu licencia de ${input.productName} en ${input.storeName} vence en ${daysText} (${input.expiresAtFormatted}).`,
    "",
    `Licencia: ${input.licenseKey}`,
    `Fecha de vencimiento: ${input.expiresAtFormatted}`,
    "",
    "Si tienes una suscripción con renovación automática no necesitas hacer nada. Si deseas renovar anticipadamente, entra aquí:",
    `Renovar licencia: ${input.renewUrl}`,
    `Portal de Clientes: ${portalUrl}`,
    input.supportEmail ? `\n¿Necesitas ayuda? Responde a ${input.supportEmail}` : "",
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="background-color:#f4f4f5;padding:32px 16px;text-align:center;">
    <div style="max-width:560px;width:100%;margin:0 auto;text-align:left;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 18px;border-bottom:1px solid #f4f4f5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" style="padding-right:10px;">
                          <img src="${escapeHtml(logoUrl)}" alt="" width="28" height="28" style="display:block;border:0;border-radius:7px;object-fit:cover;" />
                        </td>
                        <td valign="middle" style="font-size:17px;font-weight:800;letter-spacing:-0.02em;color:#09090b;">
                          ${escapeHtml(input.storeName)}
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right">
                    <span style="display:inline-block;background-color:#fffbeb;color:#b45309;border:1px solid #fde68a;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700;">
                      Vence en ${escapeHtml(daysText)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px 28px;color:#0f172a;line-height:1.6;">
              <h2 style="margin:0 0 8px;font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#09090b;">
                Tu licencia está próxima a vencer
              </h2>
              <p style="color:#475569;margin:0 0 20px;font-size:14px;">
                Hola${greetingName ? ` <strong>${escapeHtml(greetingName)}</strong>` : ""}, te avisamos con anticipación que tu licencia de <strong>${escapeHtml(input.productName)}</strong> vence el <strong>${escapeHtml(input.expiresAtFormatted)}</strong>.
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin:0 0 20px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;font-weight:700;">
                      Producto
                    </p>
                    <p style="margin:0 0 14px;font-size:15px;font-weight:700;color:#0f172a;">
                      ${escapeHtml(input.productName)}
                    </p>
                    <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;font-weight:700;">
                      Llave de licencia
                    </p>
                    <div style="background-color:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:${isProToken ? "11px" : "15px"};font-weight:700;color:#0f172a;word-break:break-all;">
                      ${escapeHtml(input.licenseKey)}
                    </div>
                    <p style="margin:12px 0 0;font-size:12px;color:#475569;">
                      Vence el <strong style="color:#b45309;">${escapeHtml(input.expiresAtFormatted)}</strong> (${escapeHtml(daysText)} restantes)
                    </p>
                  </td>
                </tr>
              </table>

              <p style="color:#64748b;font-size:13px;margin:0 0 22px;">
                Si tienes una suscripción con renovación automática, no necesitas hacer nada. Si pagaste de forma manual o deseas renovar antes de la fecha, puedes hacerlo en un clic:
              </p>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding-right:10px;padding-bottom:8px;">
                    <a href="${escapeHtml(input.renewUrl)}" style="display:inline-block;background-color:${escapeHtml(accent)};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
                      Renovar licencia &rarr;
                    </a>
                  </td>
                  <td style="padding-bottom:8px;">
                    <a href="${escapeHtml(portalUrl)}" style="display:inline-block;background-color:#f1f5f9;color:#0f172a;border:1px solid #e2e8f0;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:10px;">
                      Portal de Clientes
                    </a>
                  </td>
                </tr>
              </table>

              ${
                input.supportEmail
                  ? `<p style="font-size:12px;color:#64748b;margin:24px 0 0;border-top:1px solid #f1f5f9;padding-top:16px;">¿Necesitas ayuda con tu renovación? Responde a <strong>${escapeHtml(input.supportEmail)}</strong></p>`
                  : ""
              }
            </td>
          </tr>
        </table>
      <p style="font-size:11px;color:#94a3b8;margin:18px 0 0;text-align:center;">
        Enviado por <strong>${escapeHtml(input.storeName)}</strong> · Powered by <strong>PayFlan</strong>
      </p>
    </div>
  </div>
</body>
</html>`;

  if (provider === "resend" && apiKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
        text,
        ...(input.supportEmail ? { reply_to: input.supportEmail } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const errBody = await res.text();
      console.error(
        "[Payments Email] Resend expiry reminder error:",
        res.status,
        errBody,
      );
      throw new Error(`Resend HTTP ${res.status}: ${errBody.slice(0, 140)}`);
    }
    return { sent: true, provider: "resend" };
  }

  console.log(
    `[Payments Email] Expiry reminder for ${input.toEmail} | ${input.productName} | ${input.licenseKey} | expires ${input.expiresAtFormatted}`,
  );
  return { sent: false, provider };
}

export async function sendPortalOtpEmail(input: {
  toEmail: string;
  code: string;
  storeName?: string;
}): Promise<boolean> {
  const provider = (await getEnv("EMAIL_PROVIDER")) || "console";
  const from = (await getEnv("EMAIL_FROM")) || "noreply@localhost";
  const brand = input.storeName || "PayFlan";
  const subject = `Tu código de acceso al Portal de Clientes (${input.code}) — ${brand}`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a; line-height: 1.6;">
      <h2 style="margin-bottom: 6px;">Código de acceso al Portal de Clientes</h2>
      <p style="color: #475569; margin-top: 0;">Usa este código de 6 dígitos para consultar tus compras, descargas, licencias y suscripciones en <strong>${escapeHtml(brand)}</strong>.</p>
      <div style="background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 14px; padding: 20px; margin: 22px 0; text-align: center;">
        <p style="margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.14em; color: #0f766e; font-weight: 700;">Tu código de verificación</p>
        <p style="margin: 0; font-family: monospace; font-size: 32px; letter-spacing: 0.25em; font-weight: 800; color: #134e4a;">${escapeHtml(input.code)}</p>
        <p style="margin: 10px 0 0; font-size: 12px; color: #0f766e;">Válido durante 15 minutos.</p>
      </div>
      <p style="font-size: 12px; color: #64748b;">Si no solicitaste este código, puedes ignorar este mensaje.</p>
      <p style="font-size: 11px; color: #94a3b8; margin-top: 24px; text-align: center;">Powered by <strong>PayFlan</strong></p>
    </div>
  `;

  if (provider === "resend") {
    const apiKey = await getEnv("RESEND_API_KEY");
    if (!apiKey) {
      console.warn(
        "[PayFlan Email] EMAIL_PROVIDER=resend but RESEND_API_KEY is missing.",
      );
      return false;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error(
        "[PayFlan Email] Resend portal OTP error:",
        res.status,
        await res.text(),
      );
      return false;
    }
    return true;
  }

  console.log(
    `[PayFlan Email] Portal OTP for ${input.toEmail} (${brand}): ${input.code}`,
  );
  return true;
}

export async function sendOrderShippedEmail(input: {
  toEmail: string;
  customerName?: string | null;
  storeName: string;
  supportEmail?: string | null;
  accentColor?: string | null;
  orderId: string;
  orderNumber: string;
  productName: string;
  quantity: number;
  trackingCarrier?: string | null;
  trackingNumber?: string | null;
}): Promise<void> {
  const apiKey = await getEnv("RESEND_API_KEY");
  const configuredProvider = (await getEnv("EMAIL_PROVIDER"))?.trim().toLowerCase();
  const provider = configuredProvider || (apiKey ? "resend" : "console");
  const from = (await getEnv("EMAIL_FROM")) || "no-reply@example.com";
  const appUrl = await getAppUrl();
  const orderUrl = `${appUrl}/order/${input.orderId}`;
  const greetingName = resolveGreetingName(input.customerName, input.toEmail);
  const accent =
    input.accentColor && /^#[0-9a-fA-F]{6}$/.test(input.accentColor.trim())
      ? input.accentColor.trim()
      : "#059669";

  const subject = `¡Tu pedido ${input.orderNumber} va en camino! — ${input.storeName}`;
  const text = [
    `Hola${greetingName ? ` ${greetingName}` : ""},`,
    "",
    `Tu pedido ${input.orderNumber} (${input.productName} x${input.quantity}) en ${input.storeName} ya fue despachado.`,
    input.trackingCarrier ? `Paquetería: ${input.trackingCarrier}` : "",
    input.trackingNumber ? `Número de guía: ${input.trackingNumber}` : "",
    "",
    `Ver estado de tu pedido: ${orderUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="background-color:#f4f4f5;padding:32px 16px;text-align:center;">
    <div style="max-width:560px;width:100%;margin:0 auto;text-align:left;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
        <tr>
          <td style="padding:24px 28px 18px;border-bottom:1px solid #f4f4f5;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="font-size:17px;font-weight:800;color:#09090b;">${escapeHtml(input.storeName)}</td>
                <td align="right">
                  <span style="display:inline-block;background-color:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700;">
                    Pedido enviado
                  </span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:26px 28px 28px;color:#0f172a;line-height:1.6;">
            <h2 style="margin:0 0 8px;font-size:20px;font-weight:800;color:#09090b;">¡Tu pedido va en camino${greetingName ? `, ${escapeHtml(greetingName)}` : ""}!</h2>
            <p style="color:#475569;margin:0 0 18px;font-size:14px;">
              Hemos despachado tu orden <strong>${escapeHtml(input.orderNumber)}</strong> de <strong>${escapeHtml(input.productName)}</strong> (×${input.quantity}).
            </p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:0 0 20px;font-size:14px;">
              ${input.trackingCarrier ? `<p style="margin:0 0 6px;"><strong>Paquetería / Envío:</strong> ${escapeHtml(input.trackingCarrier)}</p>` : ""}
              ${input.trackingNumber ? `<p style="margin:0;"><strong>Número de guía:</strong> <span style="font-family:monospace;font-weight:700;">${escapeHtml(input.trackingNumber)}</span></p>` : `<p style="margin:0;color:#64748b;">El comercio coordinará la entrega a tu dirección registrada.</p>`}
            </div>
            <p style="margin:0;">
              <a href="${escapeHtml(orderUrl)}" style="display:inline-block;background:${escapeHtml(accent)};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
                Ver mi pedido &rarr;
              </a>
            </p>
            ${input.supportEmail ? `<p style="font-size:12px;color:#64748b;margin:22px 0 0;">¿Dudas sobre tu envío? Responde a <strong>${escapeHtml(input.supportEmail)}</strong></p>` : ""}
          </td>
        </tr>
      </table>
      <p style="font-size:11px;color:#94a3b8;margin:18px 0 0;text-align:center;">
        Enviado por <strong>${escapeHtml(input.storeName)}</strong> · Powered by <strong>PayFlan</strong>
      </p>
    </div>
  </div>
</body>
</html>`;

  if (provider === "resend" && apiKey) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
        text,
        ...(input.supportEmail ? { reply_to: input.supportEmail } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return;
  }

  console.log(`[PayFlan Email] Order shipped for ${input.toEmail} | ${input.orderNumber} | ${input.trackingCarrier || ""} ${input.trackingNumber || ""}`);
}

export async function sendAbandonedCheckoutEmail(input: {
  toEmail: string;
  customerName?: string | null;
  storeName: string;
  productName: string;
  amountFormatted: string;
  resumeUrl: string;
  supportEmail?: string | null;
  accentColor?: string | null;
}): Promise<{ sent: boolean; provider: string }> {
  const provider = (await getEnv("EMAIL_PROVIDER")) || "console";
  const from = (await getEnv("EMAIL_FROM")) || "noreply@localhost";
  const apiKey = await getEnv("RESEND_API_KEY");
  const accent = input.accentColor || "#0f766e";
  const greeting = resolveGreetingName(input.customerName, input.toEmail);
  const subject = `Tu pedido en ${input.storeName} te espera — ${input.productName}`;
  const text = [
    `${greeting ? `Hola ${greeting},` : "Hola,"}`,
    ``,
    `Notamos que dejaste pendiente tu compra de ${input.productName} (${input.amountFormatted}) en ${input.storeName}.`,
    `Si tuviste algún inconveniente o deseas completarla ahora, puedes retomar tu checkout aquí:`,
    input.resumeUrl,
    ``,
    input.supportEmail
      ? `¿Necesitas ayuda? Responde a ${input.supportEmail}.`
      : "",
    `— ${input.storeName}`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="text-align:center;padding:28px 16px;background-color:#f1f5f9;">
    <div style="max-width:560px;margin:0 auto;text-align:left;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
        <tr>
          <td style="padding:24px 28px;border-bottom:1px solid #f1f5f9;">
            <strong style="font-size:17px;color:#0f172a;">${escapeHtml(input.storeName)}</strong>
          </td>
        </tr>
        <tr>
          <td style="padding:26px 28px;line-height:1.6;">
            <h1 style="margin:0 0 10px;font-size:20px;font-weight:800;color:#0f172a;">¿Olvidaste completar tu compra?</h1>
            <p style="margin:0 0 16px;font-size:14px;color:#475569;">
              ${greeting ? `Hola <strong>${escapeHtml(greeting)}</strong>,` : "Hola,"} notamos que dejaste pendiente tu pedido en <strong>${escapeHtml(input.storeName)}</strong>.
            </p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:0 0 22px;font-size:14px;">
              <p style="margin:0 0 4px;font-weight:700;color:#0f172a;">${escapeHtml(input.productName)}</p>
              <p style="margin:0;font-size:13px;color:#475569;">Monto: <strong>${escapeHtml(input.amountFormatted)}</strong></p>
            </div>
            <p style="margin:0;">
              <a href="${escapeHtml(input.resumeUrl)}" style="display:inline-block;background:${escapeHtml(accent)};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
                Retomar mi compra &rarr;
              </a>
            </p>
            ${input.supportEmail ? `<p style="font-size:12px;color:#64748b;margin:22px 0 0;">¿Tuviste algún problema al pagar? Responde a <strong>${escapeHtml(input.supportEmail)}</strong></p>` : ""}
          </td>
        </tr>
      </table>
      <p style="font-size:11px;color:#94a3b8;margin:18px 0 0;text-align:center;">
        Enviado por <strong>${escapeHtml(input.storeName)}</strong> · Powered by <strong>PayFlan</strong>
      </p>
    </div>
  </div>
</body>
</html>`;

  if (provider === "resend" && apiKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
        text,
        ...(input.supportEmail ? { reply_to: input.supportEmail } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Resend HTTP ${res.status}: ${errBody.slice(0, 140)}`);
    }
    return { sent: true, provider: "resend" };
  }

  console.log(
    `[PayFlan Email] Abandoned checkout reminder for ${input.toEmail} | ${input.productName} | ${input.resumeUrl}`,
  );
  return { sent: false, provider };
}
