import test from "node:test";
import assert from "node:assert/strict";
import {
  buildContentSecurityPolicy,
  checkRateLimit,
  isSafeResourceId,
  resetRateLimitBuckets,
  sanitizeDownloadFilename,
  validateImageUpload,
  validateProofUpload,
  verifySameOriginCsrf,
} from "../src/lib/security";
import { paypalGateway } from "../src/gateways/paypal";
import { stripeGateway } from "../src/gateways/stripe";
import { recurrenteGateway } from "../src/gateways/recurrente";
import { cyberSourceGateway } from "../src/gateways/cybersource";
import { dlocalGateway } from "../src/gateways/dlocal";
import { cryptoGateway } from "../src/gateways/crypto";
import { payuGateway } from "../src/gateways/payu";
import {
  parseEmailCustomization,
  renderEmailTemplateVars,
} from "../src/lib/email-templates";
import {
  generateLicenseKeyPair,
  PLATFORM_PRO_FEATURES,
  signPlatformLicense,
  verifySignedPlatformLicense,
} from "../src/lib/platform-license";

test("Rate limiter enforces window cap and resets cleanly after expiry", () => {
  resetRateLimitBuckets();
  const base = 1_700_000_000_000;
  const r1 = checkRateLimit({ key: "login:1.2.3.4", limit: 2, windowMs: 60_000, nowMs: base });
  const r2 = checkRateLimit({ key: "login:1.2.3.4", limit: 2, windowMs: 60_000, nowMs: base + 1000 });
  const r3 = checkRateLimit({ key: "login:1.2.3.4", limit: 2, windowMs: 60_000, nowMs: base + 2000 });
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSec >= 57);

  // Resets after window passes
  const r4 = checkRateLimit({ key: "login:1.2.3.4", limit: 2, windowMs: 60_000, nowMs: base + 61_000 });
  assert.equal(r4.allowed, true);
});

test("CSRF verifier allows same-origin requests and blocks cross-site attacks", () => {
  const sameOrigin = new Request("https://shop.example.com/api/products", {
    method: "POST",
    headers: {
      host: "shop.example.com",
      origin: "https://shop.example.com",
      "sec-fetch-site": "same-origin",
    },
  });
  assert.equal(
    verifySameOriginCsrf({
      request: sameOrigin,
      configuredAppUrl: "https://shop.example.com",
    }).ok,
    true,
  );

  const crossOrigin = new Request("https://shop.example.com/api/products", {
    method: "POST",
    headers: {
      host: "shop.example.com",
      origin: "https://evil.attacker.test",
      "sec-fetch-site": "cross-site",
    },
  });
  assert.equal(
    verifySameOriginCsrf({
      request: crossOrigin,
      configuredAppUrl: "https://shop.example.com",
    }).ok,
    false,
  );

  const badReferer = new Request("https://shop.example.com/api/products", {
    method: "DELETE",
    headers: {
      host: "shop.example.com",
      referer: "https://phishing.test/page",
    },
  });
  assert.equal(
    verifySameOriginCsrf({
      request: badReferer,
      configuredAppUrl: "https://shop.example.com",
    }).ok,
    false,
  );

  // Explicitly allowed extra origin passes
  const allowedExtra = new Request("https://shop.example.com/api/products", {
    method: "POST",
    headers: {
      host: "shop.example.com",
      origin: "https://admin.example.com",
      "sec-fetch-site": "cross-site",
    },
  });
  assert.equal(
    verifySameOriginCsrf({
      request: allowedExtra,
      configuredAppUrl: "https://shop.example.com",
      extraAllowedOrigins: ["https://admin.example.com"],
    }).ok,
    true,
  );
});

test("Image upload validator enforces real magic bytes and blocks SVG XSS", () => {
  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  assert.equal(validateImageUpload(validPng, "image/png").valid, true);

  const fakePngHtml = new TextEncoder().encode("<html><script>alert(1)</script></html>");
  assert.equal(validateImageUpload(fakePngHtml, "image/png").valid, false);

  const cleanSvg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>');
  assert.equal(validateImageUpload(cleanSvg, "image/svg+xml").valid, true);

  const xssSvgScript = new TextEncoder().encode('<svg><script>alert(1)</script></svg>');
  assert.equal(validateImageUpload(xssSvgScript, "image/svg+xml").valid, false);

  const xssSvgOnload = new TextEncoder().encode('<svg onload="fetch(1)"></svg>');
  assert.equal(validateImageUpload(xssSvgOnload, "image/svg+xml").valid, false);
});

test("Proof upload validator accepts real PDF/images and rejects scripts/HTML/SVG", () => {
  const validPdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n");
  assert.equal(validateProofUpload(validPdf, "application/pdf").valid, true);
  assert.equal(validateProofUpload(validPdf, "application/pdf").ext, "pdf");

  const fakePdf = new TextEncoder().encode("<html>not a pdf</html>");
  assert.equal(validateProofUpload(fakePdf, "application/pdf").valid, false);

  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  assert.equal(validateProofUpload(svg, "image/svg+xml").valid, false);
});

test("Resource IDs and download filenames reject path traversal and header injection", () => {
  assert.equal(isSafeResourceId("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isSafeResourceId("../../etc/passwd"), false);
  assert.equal(isSafeResourceId("abc/def"), false);
  assert.equal(isSafeResourceId(""), false);

  const sanitized = sanitizeDownloadFilename('../evil\r\nSet-Cookie: a=1"file.zip');
  assert.equal(sanitized.includes("\r"), false);
  assert.equal(sanitized.includes("\n"), false);
  assert.equal(sanitized.includes('"'), false);
  assert.equal(sanitized.includes("/"), false);
});

test("Production CSP forbids unsafe-eval and object-src while allowing PayPal & Recurrente", () => {
  const prodCsp = buildContentSecurityPolicy(false);
  assert.equal(prodCsp.includes("unsafe-eval"), false);
  assert.equal(prodCsp.includes("object-src 'none'"), true);
  assert.equal(prodCsp.includes("frame-ancestors 'self'"), true);
  assert.equal(prodCsp.includes("https://www.paypal.com"), true);
  assert.equal(prodCsp.includes("https://app.recurrente.com"), true);
});

test("Payment gateway webhooks reject unsigned or forged payloads", async () => {
  const emptyHeaders = new Headers();

  await assert.rejects(
    () =>
      paypalGateway.verifyAndParseWebhook!(
        JSON.stringify({ id: "EV1", event_type: "PAYMENT.CAPTURE.COMPLETED" }),
        emptyHeaders,
        { mode: "live", credentials: { clientId: "cid", clientSecret: "sec" }, publicConfig: {} },
      ),
    /signature|webhookId/i,
  );

  await assert.rejects(
    () =>
      stripeGateway.verifyAndParseWebhook!(
        JSON.stringify({ id: "evt_1", type: "checkout.session.completed" }),
        emptyHeaders,
        { mode: "live", credentials: { secretKey: "sk_test" }, publicConfig: {} },
      ),
    /webhook secret|signature/i,
  );

  await assert.rejects(
    () =>
      recurrenteGateway.verifyAndParseWebhook!(
        JSON.stringify({ id: "ev1", event_type: "checkout.completed" }),
        emptyHeaders,
        {
          mode: "live",
          credentials: { publicKey: "pk", secretKey: "sk", webhookSecret: "whsec_test" },
          publicConfig: {},
        },
      ),
    /signature/i,
  );

  await assert.rejects(
    () =>
      cyberSourceGateway.verifyAndParseWebhook!(
        JSON.stringify({ decision: "ACCEPT", req_reference_number: "ord_1" }),
        new Headers({ "content-type": "application/json" }),
        { mode: "live", credentials: { secretKey: "sec" }, publicConfig: {} },
      ),
    /signature/i,
  );

  await assert.rejects(
    () =>
      dlocalGateway.verifyAndParseWebhook!(
        JSON.stringify({ status: "PAID", order_id: "ord_1" }),
        emptyHeaders,
        { mode: "live", credentials: { apiKey: "ak", secretKey: "sk" }, publicConfig: {} },
      ),
    /signature/i,
  );

  await assert.rejects(
    () =>
      cryptoGateway.verifyAndParseWebhook!(
        JSON.stringify({ payment_status: "finished", order_id: "ord_1" }),
        emptyHeaders,
        { mode: "live", credentials: { apiKey: "ak" }, publicConfig: {} },
      ),
    /IPN secret|signature/i,
  );

  await assert.rejects(
    () =>
      payuGateway.verifyAndParseWebhook!(
        JSON.stringify({ state_pol: "4", reference_sale: "ord_1" }),
        new Headers({ "content-type": "application/json" }),
        { mode: "live", credentials: { apiKey: "ak", merchantId: "123" }, publicConfig: {} },
      ),
    /signature/i,
  );
});

test("Email template parser sanitizes accent colors and renders placeholders safely", () => {
  const parsed = parseEmailCustomization(
    JSON.stringify({
      receiptSubject: "Gracias {{customerName}} — {{orderNumber}}",
      receiptIntro: "Bienvenido a {{storeName}}",
      footerText: "Soporte {{storeName}}",
      accentColor: "#047857",
    }),
  );
  assert.equal(parsed.accentColor, "#047857");
  assert.equal(
    renderEmailTemplateVars(parsed.receiptSubject!, {
      customerName: "Dennis",
      orderNumber: "ORD-123",
    }),
    "Gracias Dennis — ORD-123",
  );

  // Invalid color is ignored
  const bad = parseEmailCustomization(JSON.stringify({ accentColor: "javascript:alert(1)" }));
  assert.equal(bad.accentColor, undefined);
});

test("Pro license tokens unlock all 6 Pro features including backwards-compatible legacy tokens", async () => {
  const pair = await generateLicenseKeyPair();
  const legacyToken = await signPlatformLicense(
    {
      key: "PRO-LEGACY-01",
      plan: "pro",
      email: "owner@example.com",
      features: ["multi_store", "custom_domains"],
      maxStores: null,
      issuedAt: new Date().toISOString(),
      expiresAt: null,
    },
    pair.privateKeyBase64Url,
  );
  const verified = await verifySignedPlatformLicense(
    legacyToken,
    pair.publicKeyBase64Url,
  );
  assert.equal(verified.valid, true);
  assert.equal(verified.plan, "pro");
  for (const feat of PLATFORM_PRO_FEATURES) {
    assert.equal(verified.features.includes(feat), true);
  }
});
