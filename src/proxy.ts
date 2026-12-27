import { NextResponse, type NextRequest } from "next/server";
import {
  buildContentSecurityPolicy,
  checkRateLimit,
  getClientIp,
  getExpectedRequestOrigins,
  logSecurityEvent,
  parseAllowedOrigins,
  verifySameOriginCsrf,
} from "@/lib/security";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function getRateLimitRule(pathname: string): {
  bucket: string;
  limit: number;
  windowMs: number;
} {
  if (pathname === "/api/auth/login") {
    return { bucket: "auth-login", limit: 10, windowMs: 5 * 60_000 };
  }
  if (pathname === "/api/auth/register") {
    return { bucket: "auth-register", limit: 5, windowMs: 15 * 60_000 };
  }
  if (
    pathname === "/api/auth/forgot-password" ||
    pathname === "/api/auth/reset-password"
  ) {
    return { bucket: "auth-reset", limit: 5, windowMs: 15 * 60_000 };
  }
  if (pathname.startsWith("/api/portal/")) {
    return { bucket: "portal", limit: 10, windowMs: 10 * 60_000 };
  }
  if (pathname.startsWith("/api/checkout/") && pathname.endsWith("/proof")) {
    return { bucket: "checkout-proof", limit: 5, windowMs: 10 * 60_000 };
  }
  if (pathname.startsWith("/api/checkout")) {
    return { bucket: "checkout", limit: 30, windowMs: 5 * 60_000 };
  }
  if (pathname.startsWith("/api/v1/licenses/")) {
    return { bucket: "v1-licenses", limit: 60, windowMs: 60_000 };
  }
  if (pathname.startsWith("/api/webhooks/gateway/")) {
    return { bucket: "gateway-webhooks", limit: 120, windowMs: 60_000 };
  }
  return { bucket: "api-general", limit: 180, windowMs: 60_000 };
}

function isCsrfExemptPath(pathname: string, request: NextRequest): boolean {
  // Machine-to-machine endpoints authenticated via HMAC signatures or Bearer API keys
  if (pathname.startsWith("/api/webhooks/gateway/")) return true;
  if (pathname.startsWith("/api/v1/")) return true;
  if (
    pathname.startsWith("/api/admin/") &&
    request.headers.get("authorization")?.toLowerCase().startsWith("bearer ")
  ) {
    return true;
  }
  return false;
}

function applySecurityHeaders(
  response: NextResponse,
  isHttps: boolean,
  isDev: boolean,
  pathname: string,
  allowExternalEmbed = false,
): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  if (!allowExternalEmbed) {
    response.headers.set("X-Frame-Options", "SAMEORIGIN");
  }
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    'camera=(), microphone=(), geolocation=(), payment=(self "https://www.paypal.com" "https://app.recurrente.com" "https://whop.com" "https://sandbox.whop.com")',
  );
  // Leave route-specific sandbox CSP untouched on binary/image endpoints
  const hasOwnSandboxCsp =
    pathname.endsWith("/logo") ||
    pathname.endsWith("/cover") ||
    pathname.startsWith("/api/downloads/");
  if (!hasOwnSandboxCsp) {
    response.headers.set(
      "Content-Security-Policy",
      pathname.startsWith("/api/")
        ? "default-src 'none'; frame-ancestors 'none'"
        : buildContentSecurityPolicy(isDev, allowExternalEmbed),
    );
  }
  if (isHttps && !isDev) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const appUrl = process.env.APP_URL?.trim();
  const isDev = process.env.NODE_ENV !== "production";
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim() ||
    "";
  const isLocalHost =
    host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const isHttps =
    forwardedProto === "https" ||
    request.nextUrl.protocol === "https:" ||
    Boolean(appUrl?.startsWith("https://"));

  // Note: HTTPS redirection is intentionally delegated to the edge / reverse proxy
  // (Cloudflare, Nginx, Caddy, aaPanel) to avoid infinite redirect loops when an
  // upstream proxy forwards X-Forwarded-Proto: http to the internal Docker container.

  const isApi = pathname.startsWith("/api/");
  const clientIp = getClientIp(request);
  const extraCorsOrigins = parseAllowedOrigins(
    process.env.CORS_ALLOWED_ORIGINS,
  );
  const allowedOrigins = new Set(
    getExpectedRequestOrigins(request, appUrl, extraCorsOrigins),
  );

  // 2. Strict CORS handling for API endpoints
  if (isApi) {
    // Live Demo Mode read-only guard: allow demo login/logout, checkout previews & portal lookup only
    const isDemoMode =
      String(process.env.DEMO_MODE || "").trim().toLowerCase() === "true";
    if (isDemoMode && STATE_CHANGING_METHODS.has(request.method)) {
      const demoAllowedWrite =
        pathname === "/api/auth/login" ||
        pathname === "/api/auth/logout" ||
        pathname === "/api/checkout/preview" ||
        pathname === "/api/portal/session";
      if (!demoAllowedWrite) {
        return applySecurityHeaders(
          NextResponse.json(
            {
              error:
                "Read-only in Live Demo Mode. Deploy your own PayFlan instance to save changes.",
            },
            { status: 403 },
          ),
          isHttps,
          isDev,
          pathname,
        );
      }
    }
    const requestOrigin = request.headers.get("origin")?.trim();
    const normalizedOrigin = requestOrigin
      ? (() => {
          try {
            return new URL(requestOrigin).origin.toLowerCase();
          } catch {
            return null;
          }
        })()
      : null;

    if (request.method === "OPTIONS") {
      if (normalizedOrigin && allowedOrigins.has(normalizedOrigin)) {
        const preflight = new NextResponse(null, { status: 204 });
        preflight.headers.set("Access-Control-Allow-Origin", requestOrigin!);
        preflight.headers.set(
          "Access-Control-Allow-Methods",
          "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        );
        preflight.headers.set(
          "Access-Control-Allow-Headers",
          "Content-Type, Authorization",
        );
        preflight.headers.set("Access-Control-Max-Age", "600");
        preflight.headers.set("Vary", "Origin");
        return applySecurityHeaders(preflight, isHttps, isDev, pathname);
      }
      logSecurityEvent({
        event: "cors_blocked",
        ip: clientIp,
        path: pathname,
        detail: `Blocked CORS preflight from ${requestOrigin || "unknown"}`,
      });
      return new NextResponse(null, { status: 403 });
    }

    // 3. Rate limiting on API routes (skip /api/health for Docker healthchecks)
    if (pathname !== "/api/health") {
      const rule = getRateLimitRule(pathname);
      const rl = checkRateLimit({
        key: `${rule.bucket}:${clientIp}`,
        limit: rule.limit,
        windowMs: rule.windowMs,
      });
      if (!rl.allowed) {
        logSecurityEvent({
          event: "rate_limit_exceeded",
          ip: clientIp,
          path: pathname,
          meta: { bucket: rule.bucket, retryAfterSec: rl.retryAfterSec },
        });
        const limited = NextResponse.json(
          {
            error:
              "Demasiadas solicitudes. Espera unos momentos e intenta de nuevo.",
          },
          { status: 429 },
        );
        limited.headers.set("Retry-After", String(rl.retryAfterSec));
        return applySecurityHeaders(limited, isHttps, isDev, pathname);
      }
    }

    // 4. CSRF protection on state-changing browser API calls
    if (
      STATE_CHANGING_METHODS.has(request.method.toUpperCase()) &&
      !isCsrfExemptPath(pathname, request)
    ) {
      const csrf = verifySameOriginCsrf({
        request,
        configuredAppUrl: appUrl,
        extraAllowedOrigins: extraCorsOrigins,
      });
      if (!csrf.ok) {
        logSecurityEvent({
          event: "csrf_blocked",
          ip: clientIp,
          path: pathname,
          detail: csrf.reason,
        });
        return applySecurityHeaders(
          NextResponse.json(
            { error: "Solicitud bloqueada por protección CSRF." },
            { status: 403 },
          ),
          isHttps,
          isDev,
          pathname,
        );
      }
    }

    const res = NextResponse.next();
    if (normalizedOrigin && allowedOrigins.has(normalizedOrigin)) {
      res.headers.set("Access-Control-Allow-Origin", requestOrigin!);
      res.headers.set("Vary", "Origin");
    }
    return applySecurityHeaders(res, isHttps, isDev, pathname);
  }

  const isEmbeddableCheckout =
    pathname.startsWith("/buy/") &&
    request.nextUrl.searchParams.get("embed") === "1";

  if (pathname === "/embed.js") {
    const embedRes = NextResponse.next();
    embedRes.headers.set("Access-Control-Allow-Origin", "*");
    embedRes.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    embedRes.headers.set("Cache-Control", "public, max-age=3600");
    return applySecurityHeaders(embedRes, isHttps, isDev, pathname);
  }

  return applySecurityHeaders(
    NextResponse.next(),
    isHttps,
    isDev,
    pathname,
    isEmbeddableCheckout,
  );
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
