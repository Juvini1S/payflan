/**
 * Core security utilities: rate limiting, CSRF same-origin verification,
 * strict CORS validation, upload magic-byte & SVG XSS inspection,
 * safe resource IDs, and structured security audit logging.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

interface RateBucket {
  count: number;
  resetAtMs: number;
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_RATE_BUCKETS = 10_000;

export function resetRateLimitBuckets(): void {
  rateBuckets.clear();
}

export function checkRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): RateLimitResult {
  const now = params.nowMs ?? Date.now();
  const existing = rateBuckets.get(params.key);

  if (!existing || existing.resetAtMs <= now) {
    // Periodic pruning when map grows large
    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      for (const [k, v] of rateBuckets) {
        if (v.resetAtMs <= now) rateBuckets.delete(k);
      }
      if (rateBuckets.size >= MAX_RATE_BUCKETS) {
        const firstKey = rateBuckets.keys().next().value;
        if (firstKey) rateBuckets.delete(firstKey);
      }
    }
    const resetAtMs = now + params.windowMs;
    rateBuckets.set(params.key, { count: 1, resetAtMs });
    return {
      allowed: true,
      remaining: Math.max(0, params.limit - 1),
      resetAtMs,
      retryAfterSec: Math.ceil(params.windowMs / 1000),
    };
  }

  if (existing.count >= params.limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((existing.resetAtMs - now) / 1000),
    );
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: existing.resetAtMs,
      retryAfterSec,
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, params.limit - existing.count),
    resetAtMs: existing.resetAtMs,
    retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000)),
  };
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw.trim()).origin.toLowerCase();
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(rawEnv: string | undefined): string[] {
  if (!rawEnv) return [];
  return rawEnv
    .split(",")
    .map((entry) => normalizeOrigin(entry))
    .filter((origin): origin is string => Boolean(origin));
}

export function getExpectedRequestOrigins(
  request: Request,
  configuredAppUrl?: string,
  extraAllowedOrigins?: string[],
): string[] {
  const set = new Set<string>();

  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (request.url.startsWith("https://") ? "https" : "http");

  if (host) {
    set.add(`${proto}://${host}`.toLowerCase());
    // Also accept https variant of same host when behind TLS-terminating proxies
    set.add(`https://${host}`.toLowerCase());
  }

  const reqOrigin = normalizeOrigin(request.url);
  if (reqOrigin) set.add(reqOrigin);

  const appOrigin = normalizeOrigin(configuredAppUrl);
  if (appOrigin) set.add(appOrigin);

  for (const extra of extraAllowedOrigins ?? []) {
    const clean = normalizeOrigin(extra);
    if (clean) set.add(clean);
  }

  return Array.from(set);
}

/**
 * Verifies CSRF protection for state-changing browser API requests using
 * Fetch Metadata (`Sec-Fetch-Site`) + strict `Origin`/`Referer` comparison.
 */
export function verifySameOriginCsrf(params: {
  request: Request;
  configuredAppUrl?: string;
  extraAllowedOrigins?: string[];
}): { ok: boolean; reason?: string } {
  const method = params.request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const allowedOrigins = new Set(
    getExpectedRequestOrigins(
      params.request,
      params.configuredAppUrl,
      params.extraAllowedOrigins,
    ),
  );

  const secFetchSite = params.request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();
  if (secFetchSite === "cross-site") {
    // Allow only if Origin is explicitly in extraAllowedOrigins
    const origin = normalizeOrigin(params.request.headers.get("origin"));
    const explicitExtras = new Set(
      (params.extraAllowedOrigins ?? [])
        .map((o) => normalizeOrigin(o))
        .filter((o): o is string => Boolean(o)),
    );
    if (!origin || !explicitExtras.has(origin)) {
      return { ok: false, reason: "Cross-site request blocked (Sec-Fetch-Site)." };
    }
  }

  const originHeader = params.request.headers.get("origin");
  if (originHeader) {
    const parsedOrigin = normalizeOrigin(originHeader);
    if (!parsedOrigin || !allowedOrigins.has(parsedOrigin)) {
      return { ok: false, reason: `Disallowed Origin header: ${originHeader}` };
    }
    return { ok: true };
  }

  const refererHeader = params.request.headers.get("referer");
  if (refererHeader) {
    const parsedReferer = normalizeOrigin(refererHeader);
    if (!parsedReferer || !allowedOrigins.has(parsedReferer)) {
      return { ok: false, reason: "Disallowed Referer origin." };
    }
    return { ok: true };
  }

  // Allow non-browser same-host API/CLI calls only if they don't carry a session cookie
  // OR if no cross-site browser headers were sent; browser POSTs always send Origin or Sec-Fetch-Site.
  return { ok: true };
}

export function isSafeResourceId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

export function sanitizeDownloadFilename(filename: string): string {
  const base = filename
    .replace(/[/\\]/g, "_")
    .replace(/[\r\n\t\0"]/g, "")
    .trim();
  return base.slice(0, 180) || "download";
}

const RESERVED_CUSTOM_DATA_KEYS = new Set([
  "cart_items",
  "order_bump",
  "gateway_fee_cents",
  "github_username",
  "github_repo",
  "github_invited_at",
  "abandoned_reminder_sent_at",
  "rejectionreason",
  "rejectedat",
  "proof_uploads_count",
  "renew_license_id",
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * Strips reserved internal keys and bounds size/count on buyer-submitted checkout customData
 * to prevent inventory manipulation, fee falsification, and DB bloat.
 */
export function sanitizeCheckoutCustomData(
  raw: Record<string, string> | undefined,
): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const clean: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 10) break;
    const key = String(k || "").trim().slice(0, 40);
    if (!key) continue;
    if (RESERVED_CUSTOM_DATA_KEYS.has(key.toLowerCase())) continue;
    clean[key] = String(v ?? "").trim().slice(0, 200);
    count += 1;
  }
  return clean;
}

interface OtpAttemptRecord {
  attempts: number;
  burned: boolean;
  expiresAtMs: number;
}

const otpAttemptBuckets = new Map<string, OtpAttemptRecord>();
const MAX_OTP_BUCKETS = 5_000;

export function resetOtpAttemptBuckets(): void {
  otpAttemptBuckets.clear();
}

/**
 * Server-side OTP attempt & single-use burn guard keyed by `codeHash`.
 * Prevents stateless cookie replay from bypassing MAX_ATTEMPTS.
 */
export function checkOtpHashAllowed(
  codeHash: string,
  maxAttempts = 5,
  nowMs = Date.now(),
): { allowed: boolean; attempts: number } {
  const rec = otpAttemptBuckets.get(codeHash);
  if (!rec) return { allowed: true, attempts: 0 };
  if (rec.expiresAtMs <= nowMs) {
    otpAttemptBuckets.delete(codeHash);
    return { allowed: true, attempts: 0 };
  }
  if (rec.burned || rec.attempts >= maxAttempts) {
    return { allowed: false, attempts: rec.attempts };
  }
  return { allowed: true, attempts: rec.attempts };
}

export function recordOtpHashFailure(
  codeHash: string,
  maxAttempts = 5,
  ttlMs = 15 * 60_000,
  nowMs = Date.now(),
): { attempts: number; burned: boolean } {
  if (otpAttemptBuckets.size >= MAX_OTP_BUCKETS) {
    for (const [k, v] of otpAttemptBuckets) {
      if (v.expiresAtMs <= nowMs) otpAttemptBuckets.delete(k);
    }
    if (otpAttemptBuckets.size >= MAX_OTP_BUCKETS) {
      const oldest = otpAttemptBuckets.keys().next().value;
      if (oldest) otpAttemptBuckets.delete(oldest);
    }
  }
  const existing = otpAttemptBuckets.get(codeHash);
  const nextAttempts = (existing && existing.expiresAtMs > nowMs ? existing.attempts : 0) + 1;
  const burned = nextAttempts >= maxAttempts;
  otpAttemptBuckets.set(codeHash, {
    attempts: nextAttempts,
    burned,
    expiresAtMs: existing && existing.expiresAtMs > nowMs ? existing.expiresAtMs : nowMs + ttlMs,
  });
  return { attempts: nextAttempts, burned };
}

export function burnOtpHash(
  codeHash: string,
  ttlMs = 15 * 60_000,
  nowMs = Date.now(),
): void {
  const existing = otpAttemptBuckets.get(codeHash);
  otpAttemptBuckets.set(codeHash, {
    attempts: existing ? existing.attempts : 1,
    burned: true,
    expiresAtMs: nowMs + ttlMs,
  });
}

export function generateSecureOrderNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `ORD-${stamp}-${suffix}`;
}

function startsWithBytes(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.byteLength < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

const DANGEROUS_SVG_PATTERNS = [
  /<\s*script\b/i,
  /<\s*foreignobject\b/i,
  /<\s*iframe\b/i,
  /<\s*object\b/i,
  /<\s*embed\b/i,
  /\bon[a-z]+\s*=/i,
  /\bjavascript\s*:/i,
  /\bvbscript\s*:/i,
  /\bdata\s*:\s*text\/html/i,
];

/**
 * Validates that uploaded image bytes genuinely match their declared MIME type
 * and rejects active XSS vectors inside SVG images.
 */
export function validateImageUpload(
  bytes: Uint8Array,
  declaredMime: string,
): { valid: boolean; reason?: string } {
  const mime = declaredMime.trim().toLowerCase();
  if (bytes.byteLength === 0) {
    return { valid: false, reason: "El archivo está vacío." };
  }

  if (mime === "image/png") {
    const ok = startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return ok
      ? { valid: true }
      : { valid: false, reason: "El archivo no es un PNG válido." };
  }

  if (mime === "image/jpeg") {
    const ok = startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
    return ok
      ? { valid: true }
      : { valid: false, reason: "El archivo no es un JPEG válido." };
  }

  if (mime === "image/gif") {
    const ok = startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38]);
    return ok
      ? { valid: true }
      : { valid: false, reason: "El archivo no es un GIF válido." };
  }

  if (mime === "image/webp") {
    const ok =
      bytes.byteLength >= 12 &&
      startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x50 &&
      bytes[11] === 0x42;
    return ok
      ? { valid: true }
      : { valid: false, reason: "El archivo no es un WEBP válido." };
  }

  if (mime === "image/svg+xml") {
    const text = new TextDecoder("utf-8", { fatal: false })
      .decode(bytes)
      .replace(/^\uFEFF/, "")
      .trim();
    if (!/^<(?:svg|\?xml)\b/i.test(text) || !/<svg\b/i.test(text)) {
      return { valid: false, reason: "El archivo no es un SVG válido." };
    }
    for (const pattern of DANGEROUS_SVG_PATTERNS) {
      if (pattern.test(text)) {
        return {
          valid: false,
          reason:
            "El SVG contiene scripts o eventos activos bloqueados por seguridad.",
        };
      }
    }
    return { valid: true };
  }

  return { valid: false, reason: "Formato de imagen no soportado." };
}

/**
 * Validates bank-transfer receipt uploads: allows PNG, JPEG, WEBP, or PDF
 * strictly verified by magic bytes (blocks HTML, SVG, JS, executables).
 */
export function validateProofUpload(
  bytes: Uint8Array,
  declaredMime: string,
): { valid: boolean; ext?: string; reason?: string } {
  const mime = declaredMime.trim().toLowerCase();
  if (mime === "image/png") {
    const res = validateImageUpload(bytes, mime);
    return res.valid ? { valid: true, ext: "png" } : res;
  }
  if (mime === "image/jpeg") {
    const res = validateImageUpload(bytes, mime);
    return res.valid ? { valid: true, ext: "jpg" } : res;
  }
  if (mime === "image/webp") {
    const res = validateImageUpload(bytes, mime);
    return res.valid ? { valid: true, ext: "webp" } : res;
  }
  if (mime === "application/pdf") {
    const ok = startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    return ok
      ? { valid: true, ext: "pdf" }
      : { valid: false, reason: "El archivo no es un PDF válido." };
  }
  return {
    valid: false,
    reason: "Solo se permiten comprobantes en PNG, JPG, WEBP o PDF.",
  };
}

export type SecurityEventType =
  | "login_failed"
  | "login_succeeded"
  | "password_reset_requested"
  | "password_reset_completed"
  | "csrf_blocked"
  | "cors_blocked"
  | "rate_limit_exceeded"
  | "webhook_sig_failed"
  | "payment_mismatch"
  | "upload_rejected"
  | "unauthorized_access"
  | "portal_blocked";

export function logSecurityEvent(params: {
  event: SecurityEventType;
  ip?: string;
  path?: string;
  detail?: string;
  meta?: Record<string, string | number | boolean | null | undefined>;
}): void {
  const payload = {
    ts: new Date().toISOString(),
    level: "security",
    event: params.event,
    ip: params.ip ?? "unknown",
    path: params.path,
    detail: params.detail,
    ...(params.meta ? { meta: params.meta } : {}),
  };
  console.warn(`[SECURITY] ${JSON.stringify(payload)}`);
}

export function buildContentSecurityPolicy(
  isDev: boolean,
  allowExternalEmbed = false,
): string {
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    "https://www.paypal.com",
    "https://www.sandbox.paypal.com",
    "https://*.paypalobjects.com",
    "https://js.whop.com",
    "https://cdn.whop.com",
    "https://*.whop.com",
    "https://connect.facebook.net",
    "https://www.googletagmanager.com",
    "https://analytics.tiktok.com",
  ].join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://api-m.paypal.com https://api-m.sandbox.paypal.com https://whop.com https://sandbox.whop.com https://*.whop.com https://js.whop.com https://cdn.whop.com https://www.google-analytics.com https://*.google-analytics.com https://www.facebook.com https://analytics.tiktok.com",
    "frame-src 'self' https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://app.recurrente.com https://checkout.recurrente.com https://js.stripe.com https://hooks.stripe.com https://whop.com https://sandbox.whop.com https://*.whop.com https://cdn.whop.com",
    "object-src 'none'",
    "base-uri 'self'",
    allowExternalEmbed
      ? "frame-ancestors https: http://localhost:* http://127.0.0.1:*"
      : "frame-ancestors 'self'",
  ].join("; ");
}
