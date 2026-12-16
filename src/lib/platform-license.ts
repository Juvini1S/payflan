export type PlatformProFeature =
  | "multi_store"
  | "custom_domains"
  | "white_label"
  | "security_audit"
  | "multichannel_alerts"
  | "email_templates"
  | "github_delivery";

export const PLATFORM_PRO_FEATURES: readonly PlatformProFeature[] = [
  "multi_store",
  "custom_domains",
  "white_label",
  "security_audit",
  "multichannel_alerts",
  "email_templates",
  "github_delivery",
] as const;

export const PLATFORM_PRO_FEATURE_LABELS: Record<
  PlatformProFeature,
  { title: string; description: string }
> = {
  multi_store: {
    title: "Multi-tienda ilimitada",
    description:
      "Crea y administra múltiples tiendas, marcas y monedas desde una sola instancia.",
  },
  custom_domains: {
    title: "Dominios personalizados",
    description:
      "Conecta tu propio dominio con verificación DNS para cada tienda.",
  },
  white_label: {
    title: "White-label en recibos y correos",
    description:
      "Oculta 'Powered by PayFlan' en recibos de orden y correos (permanece en tienda y checkout).",
  },
  security_audit: {
    title: "Visor de Seguridad y Auditoría",
    description:
      "Monitorea logins fallidos, bloqueos CSRF/rate limit, webhooks rechazados e IPs desde el panel.",
  },
  multichannel_alerts: {
    title: "Alertas en Discord y Slack",
    description:
      "Recibe notificaciones en tiempo real de ventas, boletas y vencimientos en Discord y Slack.",
  },
  email_templates: {
    title: "Editor de Correos",
    description:
      "Personaliza asunto, mensaje de bienvenida y firma de los correos transaccionales por tienda.",
  },
  github_delivery: {
    title: "Entrega de Repos Privados (GitHub)",
    description:
      "Invita automáticamente a tus compradores como colaboradores de lectura en un repositorio privado de GitHub.",
  },
};

/**
 * Optional built-in vendor public key (base64url SPKI Ed25519).
 * Set this when distributing commercial Docker builds so self-hosted customers
 * can activate your signed `PAYLIC1...` tokens without configuring env vars.
 * An explicit `LICENSE_PUBLIC_KEY` env var always overrides this default.
 */
export const DEFAULT_LICENSE_PUBLIC_KEY =
  "MCowBQYDK2VwAyEANbxiw_7I8TeNOtp22BR-331HLC-0K4MQyagvzkPNSVw";

export interface SignedLicenseClaims {
  /** License ID or human-readable key */
  key: string;
  /** Plan name */
  plan: "pro";
  /** Email of the licensee */
  email: string;
  /** Enabled Pro features */
  features: PlatformProFeature[];
  /** Maximum stores allowed (null = unlimited) */
  maxStores: number | null;
  /** ISO-8601 issued date */
  issuedAt: string;
  /** Optional ISO-8601 expiration date (null = perpetual) */
  expiresAt: string | null;
}

export interface VerifiedLicenseResult {
  valid: boolean;
  status: "active" | "expired" | "invalid";
  plan: "free" | "pro";
  features: PlatformProFeature[];
  maxStores: number | null;
  holderEmail?: string;
  expiresAt?: string | null;
  licenseKey?: string;
  keyPrefix?: string;
  error?: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Generates an Ed25519 keypair (base64url-encoded SPKI public / PKCS8 private)
 * for signing and verifying your own self-hosted Pro licenses.
 */
export async function generateLicenseKeyPair(): Promise<{
  publicKeyBase64Url: string;
  privateKeyBase64Url: string;
}> {
  const keyPair = (await crypto.subtle.generateKey(
    { name: "Ed25519" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const pub = new Uint8Array(
    await crypto.subtle.exportKey("spki", keyPair.publicKey),
  );
  const priv = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", keyPair.privateKey),
  );
  return {
    publicKeyBase64Url: bytesToBase64Url(pub),
    privateKeyBase64Url: bytesToBase64Url(priv),
  };
}

/**
 * Signs license claims into a compact token: `PAYLIC1.<payloadB64Url>.<sigB64Url>`
 * Used by your licensing portal / CLI when selling Pro licenses.
 */
export async function signPlatformLicense(
  claims: SignedLicenseClaims,
  privateKeyBase64Url: string,
): Promise<string> {
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    toArrayBuffer(base64UrlToBytes(privateKeyBase64Url)),
    { name: "Ed25519" },
    false,
    ["sign"],
  );
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(claims)));
  const signingInput = `PAYLIC1.${payloadB64}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "Ed25519" },
      privateKey,
      encoder.encode(signingInput),
    ),
  );
  return `${signingInput}.${bytesToBase64Url(signature)}`;
}

/**
 * Verifies a signed Ed25519 license token offline with zero external dependency.
 */
export async function verifySignedPlatformLicense(
  token: string,
  publicKeyBase64Url: string,
  now = new Date(),
): Promise<VerifiedLicenseResult> {
  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== "PAYLIC1") {
    return {
      valid: false,
      status: "invalid",
      plan: "free",
      features: [],
      maxStores: 1,
      error: "Invalid license token format.",
    };
  }

  try {
    const publicKey = await crypto.subtle.importKey(
      "spki",
      toArrayBuffer(base64UrlToBytes(publicKeyBase64Url)),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    const signingInput = `${parts[0]}.${parts[1]}`;
    const signature = base64UrlToBytes(parts[2]);
    const signatureOk = await crypto.subtle.verify(
      { name: "Ed25519" },
      publicKey,
      toArrayBuffer(signature),
      encoder.encode(signingInput),
    );
    if (!signatureOk) {
      return {
        valid: false,
        status: "invalid",
        plan: "free",
        features: [],
        maxStores: 1,
        error: "License signature verification failed.",
      };
    }

    const claims = JSON.parse(
      decoder.decode(base64UrlToBytes(parts[1])),
    ) as SignedLicenseClaims;

    const expired =
      Boolean(claims.expiresAt) &&
      new Date(claims.expiresAt as string).getTime() <= now.getTime();
    const rawValidFeatures = Array.isArray(claims.features)
      ? claims.features.filter((f): f is PlatformProFeature =>
          PLATFORM_PRO_FEATURES.includes(f),
        )
      : [];
    // Full Pro licenses automatically include all current Pro suite capabilities
    // (preserves backwards compatibility with earlier PAYLIC1 tokens).
    const validFeatures: PlatformProFeature[] =
      claims.plan === "pro" && rawValidFeatures.length > 0
        ? Array.from(new Set([...rawValidFeatures, ...PLATFORM_PRO_FEATURES]))
        : rawValidFeatures;

    if (expired) {
      return {
        valid: false,
        status: "expired",
        plan: "free",
        features: [],
        maxStores: 1,
        holderEmail: claims.email,
        expiresAt: claims.expiresAt,
        licenseKey: claims.key,
        keyPrefix: claims.key.slice(0, 10),
        error: "License has expired.",
      };
    }

    return {
      valid: true,
      status: "active",
      plan: "pro",
      features: validFeatures,
      maxStores: claims.maxStores ?? null,
      holderEmail: claims.email,
      expiresAt: claims.expiresAt,
      licenseKey: claims.key,
      keyPrefix: claims.key.slice(0, 10),
    };
  } catch (error) {
    return {
      valid: false,
      status: "invalid",
      plan: "free",
      features: [],
      maxStores: 1,
      error:
        error instanceof Error ? error.message : "Failed to verify license.",
    };
  }
}
