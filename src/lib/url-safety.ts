function isPrivateOrLocalIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p))) {
    return false;
  }
  const nums = parts.map(Number);
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local / Cloud metadata (AWS/GCP/Azure)
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isPrivateOrLocalIpv6(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!bare.includes(":")) return false;
  if (bare === "::1" || bare === "::") return true;
  if (bare.startsWith("fe80:") || bare.startsWith("fc") || bare.startsWith("fd")) {
    return true;
  }
  if (bare.startsWith("::ffff:")) {
    const mapped = bare.slice("::ffff:".length);
    return isPrivateOrLocalIpv4(mapped);
  }
  return false;
}

export interface WebhookUrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
}

/**
 * Validates outbound webhook URLs to prevent SSRF against localhost,
 * internal networks, and cloud metadata endpoints.
 */
export function validateWebhookTargetUrl(
  rawUrl: string,
  options?: { allowHttp?: boolean },
): WebhookUrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: "La URL del webhook no es válida." };
  }

  const allowHttp = options?.allowHttp ?? false;
  const isHttps = parsed.protocol === "https:";
  const isHttp = parsed.protocol === "http:";

  if (!isHttps && !(allowHttp && isHttp)) {
    return {
      valid: false,
      reason: "Los webhooks salientes deben usar HTTPS.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: "La URL del webhook no debe incluir credenciales embebidas.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isPrivateOrLocalIpv4(host) ||
    isPrivateOrLocalIpv6(host)
  ) {
    return {
      valid: false,
      reason:
        "No se permiten direcciones locales o redes privadas como destino de webhook.",
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}
