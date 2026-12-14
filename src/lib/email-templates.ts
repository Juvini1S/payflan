export interface EmailCustomization {
  receiptSubject?: string;
  receiptIntro?: string;
  footerText?: string;
  accentColor?: string;
}

export function parseEmailCustomization(
  rawJson: string | null | undefined,
): EmailCustomization {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: EmailCustomization = {};
    if (typeof parsed.receiptSubject === "string" && parsed.receiptSubject.trim()) {
      out.receiptSubject = parsed.receiptSubject.trim().slice(0, 160);
    }
    if (typeof parsed.receiptIntro === "string" && parsed.receiptIntro.trim()) {
      out.receiptIntro = parsed.receiptIntro.trim().slice(0, 600);
    }
    if (typeof parsed.footerText === "string" && parsed.footerText.trim()) {
      out.footerText = parsed.footerText.trim().slice(0, 400);
    }
    if (
      typeof parsed.accentColor === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor.trim())
    ) {
      out.accentColor = parsed.accentColor.trim();
    }
    return out;
  } catch {
    return {};
  }
}

export function renderEmailTemplateVars(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : "";
  });
}
