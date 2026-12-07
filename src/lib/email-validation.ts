const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "10minutemail.com",
  "10minutemail.net",
  "dispostable.com",
  "fakeinbox.com",
  "getnada.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "maildrop.cc",
  "mailinator.com",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "sharklasers.com",
  "temp-mail.org",
  "tempail.com",
  "tempmail.com",
  "tempmail.net",
  "throwawaymail.com",
  "trashmail.com",
  "trashmail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
]);

export interface EmailValidationResult {
  valid: boolean;
  reason?: string;
  domain?: string;
}

export function extractEmailDomain(email: string): string | null {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.lastIndexOf("@");
  if (atIdx <= 0 || atIdx === clean.length - 1) return null;
  const domain = clean.slice(atIdx + 1);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  return domain;
}

export function isDisposableEmailDomain(domain: string): boolean {
  const clean = domain.trim().toLowerCase();
  if (DISPOSABLE_EMAIL_DOMAINS.has(clean)) return true;
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (clean.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

interface DohResponse {
  Status?: number;
  Answer?: Array<{ type?: number; data?: string }>;
}

async function queryCloudflareDoh(
  domain: string,
  recordType: "MX" | "A",
): Promise<DohResponse | null> {
  try {
    const res = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${recordType}`,
      {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as DohResponse;
  } catch {
    return null;
  }
}

/**
 * Validates that an email address belongs to a non-disposable domain
 * with valid MX (or RFC 5321 fallback A) DNS records via Cloudflare DoH.
 */
export async function validateEmailAuthenticity(
  email: string,
  options?: { skipMxCheck?: boolean },
): Promise<EmailValidationResult> {
  const domain = extractEmailDomain(email);
  if (!domain) {
    return { valid: false, reason: "El formato del correo electrónico no es válido." };
  }

  if (isDisposableEmailDomain(domain)) {
    return {
      valid: false,
      domain,
      reason: "No se permiten correos temporales o desechables.",
    };
  }

  if (options?.skipMxCheck || process.env.SKIP_EMAIL_MX_CHECK === "true") {
    return { valid: true, domain };
  }

  const mx = await queryCloudflareDoh(domain, "MX");
  if (!mx) {
    // DoH unreachable (e.g. offline local dev) — do not hard-block
    return { valid: true, domain };
  }

  // Status 3 = NXDOMAIN (domain does not exist at all)
  if (mx.Status === 3) {
    return {
      valid: false,
      domain,
      reason: `El dominio "${domain}" no existe. Verifica tu correo electrónico.`,
    };
  }

  const hasValidMx = (mx.Answer ?? []).some((ans) => {
    const data = String(ans.data || "").trim();
    // RFC 7505 null MX ("0 .") explicitly means domain does NOT accept email
    return ans.type === 15 && data.length > 0 && !data.endsWith(" .") && data !== "0 .";
  });
  if (hasValidMx) {
    return { valid: true, domain };
  }

  // RFC 5321 fallback: if no MX record exists, check A record (unless null MX was present)
  const hasNullMx = (mx.Answer ?? []).some((ans) => {
    const data = String(ans.data || "").trim();
    return ans.type === 15 && (data === "0 ." || data.endsWith(" ."));
  });
  if (hasNullMx) {
    return {
      valid: false,
      domain,
      reason: `El dominio "${domain}" no está configurado para recibir correos (MX nulo).`,
    };
  }

  const aRec = await queryCloudflareDoh(domain, "A");
  const hasA = (aRec?.Answer ?? []).some((ans) => ans.type === 1 && Boolean(ans.data));
  if (hasA) {
    return { valid: true, domain };
  }

  return {
    valid: false,
    domain,
    reason: `El dominio "${domain}" no tiene registros MX válidos para recibir correos.`,
  };
}
