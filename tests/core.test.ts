import test from "node:test";
import assert from "node:assert/strict";
import {
  decryptWithSecret,
  encryptWithSecret,
  generateLicenseKey,
  hmacSha256Hex,
  hmacSha512Hex,
  sha256Hex,
  timingSafeEqualHex,
} from "../src/lib/crypto";
import {
  generateLicenseKeyPair,
  signPlatformLicense,
  verifySignedPlatformLicense,
} from "../src/lib/platform-license";
import {
  calculateCheckoutPrice,
  formatMoney,
  validateReturnUrl,
} from "../src/lib/pricing";
import { verifyStripeSignature } from "../src/gateways/stripe";
import { manualBankGtGateway } from "../src/gateways/manual-bank-gt";
import {
  cyberSourceGateway,
  verifyCyberSourceSignature,
} from "../src/gateways/cybersource";
import { verifyMercadoPagoSignature } from "../src/gateways/mercadopago";
import {
  payuGateway,
  verifyPayUConfirmationSignature,
} from "../src/gateways/payu";
import { verifyDlocalWebhookSignature } from "../src/gateways/dlocal";
import { verifyNowPaymentsSignature } from "../src/gateways/crypto";
import { listAllGateways, listImplementedGateways } from "../src/gateways/catalog";
import { verifyWhopSignature, whopGateway } from "../src/gateways/whop";
import {
  convertAmountCents,
  getAvailableCheckoutCurrencies,
  parseCurrencyRates,
} from "../src/lib/currency";
import {
  extractEmailDomain,
  isDisposableEmailDomain,
  validateEmailAuthenticity,
} from "../src/lib/email-validation";
import { encodeS3Key, signS3Request } from "../src/lib/s3-r2";
import { buildCsv, escapeCsvCell } from "../src/lib/csv";
import { isLicenseDueForExpiryReminder } from "../src/lib/expiry-reminder";
import { validateWebhookTargetUrl } from "../src/lib/url-safety";
import { parseWebhookPresetsPayload } from "../src/lib/webhook-presets";

test("AES-256-GCM encrypts and decrypts gateway secrets safely", async () => {
  const secret = "super-secret-master-key-32-chars-min";
  const plaintext = JSON.stringify({ secretKey: "sk_live_gt_12345" });
  const encrypted = await encryptWithSecret(plaintext, secret);

  assert.ok(encrypted.startsWith("v1."));
  assert.notEqual(encrypted, plaintext);

  const decrypted = await decryptWithSecret(encrypted, secret);
  assert.equal(decrypted, plaintext);
});

test("Ed25519 self-hosted Pro licensing signs, verifies, and rejects tampered/expired tokens", async () => {
  const { publicKeyBase64Url, privateKeyBase64Url } =
    await generateLicenseKeyPair();

  const validToken = await signPlatformLicense(
    {
      key: generateLicenseKey("PRO"),
      plan: "pro",
      email: "cliente@empresa.gt",
      features: ["multi_store", "custom_domains"],
      maxStores: 10,
      issuedAt: new Date().toISOString(),
      expiresAt: null,
    },
    privateKeyBase64Url,
  );

  const verified = await verifySignedPlatformLicense(validToken, publicKeyBase64Url);
  assert.equal(verified.valid, true);
  assert.equal(verified.plan, "pro");
  assert.ok(verified.features.includes("multi_store"));
  assert.ok(verified.features.includes("custom_domains"));
  assert.ok(verified.features.includes("white_label"));
  assert.ok(verified.features.includes("security_audit"));
  assert.ok(verified.features.includes("multichannel_alerts"));
  assert.ok(verified.features.includes("email_templates"));
  assert.equal(verified.maxStores, 10);

  // Tamper check
  const tampered = `${validToken.slice(0, -4)}XXXX`;
  const failed = await verifySignedPlatformLicense(tampered, publicKeyBase64Url);
  assert.equal(failed.valid, false);
  assert.equal(failed.status, "invalid");

  // Expiry check
  const expiredToken = await signPlatformLicense(
    {
      key: generateLicenseKey("PRO"),
      plan: "pro",
      email: "expired@empresa.gt",
      features: ["multi_store"],
      maxStores: 5,
      issuedAt: "2024-01-01T00:00:00.000Z",
      expiresAt: "2024-06-01T00:00:00.000Z",
    },
    privateKeyBase64Url,
  );
  const expiredRes = await verifySignedPlatformLicense(
    expiredToken,
    publicKeyBase64Url,
    new Date("2026-01-01T00:00:00.000Z"),
  );
  assert.equal(expiredRes.valid, false);
  assert.equal(expiredRes.status, "expired");
});

test("Checkout pricing calculates variants, extra seats, PWYW, and coupons accurately", () => {
  const result = calculateCheckoutPrice({
    productId: "prod-1",
    pricingModel: "one_time",
    basePriceCents: 10000, // Q100.00
    currency: "GTQ",
    allowExtraSeats: true,
    extraSeats: 2,
    extraSeatPriceCents: 2500, // Q25.00 x 2 = Q50.00
    coupon: {
      type: "percent",
      value: 20,
      usedCount: 0,
      maxUses: 10,
      active: true,
    },
  });

  assert.equal(result.subtotalCents, 15000);
  assert.equal(result.discountCents, 3000);
  assert.equal(result.totalCents, 12000);
  assert.equal(result.couponApplied, true);
  assert.equal(formatMoney(3900, "GTQ"), "GTQ 39.00");
  assert.equal(formatMoney(234000, "GTQ"), "GTQ 2,340.00");
  assert.equal(formatMoney(500, "USD"), "USD 5.00");

  assert.throws(() =>
    calculateCheckoutPrice({
      productId: "prod-2",
      pricingModel: "pwyw",
      basePriceCents: 5000,
      minPriceCents: 2000,
      customAmountCents: 1000,
      currency: "GTQ",
    }),
  );
});

test("Return URL validator enforces allowlist and rejects unsafe URLs", () => {
  const allowlist = ["app.empresa.gt", "*.quetzal.dev"];
  assert.equal(
    validateReturnUrl("https://app.empresa.gt/gracias", allowlist),
    "https://app.empresa.gt/gracias",
  );
  assert.equal(
    validateReturnUrl("https://shop.quetzal.dev/ok", allowlist),
    "https://shop.quetzal.dev/ok",
  );
  assert.equal(validateReturnUrl("https://evil.com/phish", allowlist), null);
  assert.equal(
    validateReturnUrl("https://user:pass@app.empresa.gt/ok", allowlist),
    null,
  );
});

test("Stripe webhook signature verification validates HMAC-SHA256 + timestamp", async () => {
  const secret = "whsec_test_secret_123";
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const ts = Math.floor(Date.now() / 1000);
  const sig = await hmacSha256Hex(`${ts}.${body}`, secret);

  const valid = await verifyStripeSignature(body, `t=${ts},v1=${sig}`, secret);
  assert.equal(valid, true);

  const invalid = await verifyStripeSignature(
    body,
    `t=${ts},v1=deadbeef`,
    secret,
  );
  assert.equal(invalid, false);
  assert.equal(timingSafeEqualHex(sig, sig), true);
});

test("Manual Guatemala bank transfer gateway produces instructions filtered by currency", async () => {
  const checkout = await manualBankGtGateway.createCheckout(
    {
      orderId: "ord-1",
      orderNumber: "ORD-1234",
      storeId: "store-1",
      storeName: "Mi Tienda GT",
      productName: "Curso Next.js",
      pricingModel: "one_time",
      amountCents: 25000,
      currency: "GTQ",
      customerEmail: "comprador@correo.gt",
      successUrl: "https://shop.gt/order/ord-1",
      cancelUrl: "https://shop.gt/buy/curso",
      webhookUrl: "https://shop.gt/api/webhooks/gateway/manual_bank_gt/store-1",
    },
    {
      mode: "live",
      credentials: {},
      publicConfig: {
        bankAccounts: [
          {
            bankName: "Banco Industrial",
            accountType: "Monetaria",
            accountNumber: "123-456789-0",
            accountHolder: "Payments S.A.",
            currency: "GTQ",
          },
          {
            bankName: "BAC Credomatic",
            accountType: "Ahorro USD",
            accountNumber: "999-888777-1",
            accountHolder: "Payments S.A.",
            currency: "USD",
          },
        ],
      },
    },
  );

  assert.equal(checkout.flow, "manual_instructions");
  assert.equal(checkout.instructions?.referenceCode, "GT-ORD-1234");
  assert.equal(checkout.instructions?.bankAccounts.length, 1);
  assert.equal(checkout.instructions?.bankAccounts[0].bankName, "Banco Industrial");
});

test("CyberSource Secure Acceptance signs and verifies HMAC-SHA256 Base64 hosted checkout form", async () => {
  const secretKey = "cybersource-test-secret-key-gt";
  const checkout = await cyberSourceGateway.createCheckout(
    {
      orderId: "ord-cs-1",
      orderNumber: "ORD-CS-1",
      storeId: "store-gt",
      storeName: "D TECH",
      productName: "Licencia Anual",
      pricingModel: "one_time",
      amountCents: 9900,
      currency: "GTQ",
      customerEmail: "buyer@ejemplo.com",
      successUrl: "https://pagos.ejemplo.com/order/ord-cs-1",
      cancelUrl: "https://pagos.ejemplo.com/buy/licencia",
      webhookUrl: "https://pagos.ejemplo.com/api/webhooks/gateway/cybersource/store-gt",
    },
    {
      mode: "sandbox",
      credentials: {
        profileId: "PROF-GT-1",
        accessKey: "ACC-GT-1",
        secretKey,
      },
      publicConfig: {},
    },
  );

  assert.equal(checkout.flow, "form_post");
  assert.equal(
    checkout.formPost?.actionUrl,
    "https://testsecureacceptance.cybersource.com/pay",
  );
  assert.ok(checkout.formPost?.fields.signature);

  const verified = await verifyCyberSourceSignature(
    checkout.formPost!.fields,
    secretKey,
  );
  assert.equal(verified, true);

  const tampered = await verifyCyberSourceSignature(
    { ...checkout.formPost!.fields, amount: "1.00" },
    secretKey,
  );
  assert.equal(tampered, false);
});

test("Mercado Pago webhook signature validates manifest HMAC-SHA256", async () => {
  const secret = "mp-webhook-secret-123";
  const ts = "1700000000";
  const reqId = "req-abc";
  const dataId = "987654321";
  const sig = await hmacSha256Hex(
    `id:${dataId};request-id:${reqId};ts:${ts};`,
    secret,
  );

  const valid = await verifyMercadoPagoSignature({
    xSignature: `ts=${ts},v1=${sig}`,
    xRequestId: reqId,
    dataId,
    webhookSecret: secret,
  });
  assert.equal(valid, true);

  const invalid = await verifyMercadoPagoSignature({
    xSignature: `ts=${ts},v1=0000`,
    xRequestId: reqId,
    dataId,
    webhookSecret: secret,
  });
  assert.equal(invalid, false);
});

test("PayU LatAm signs WebCheckout form and verifies trailing-zero confirmation webhook", async () => {
  const apiKey = "payu-api-key-test";
  const checkout = await payuGateway.createCheckout(
    {
      orderId: "ord-payu-1",
      orderNumber: "ORD-PAYU-1",
      storeId: "store-co",
      storeName: "D TECH",
      productName: "Plan Pro",
      pricingModel: "one_time",
      amountCents: 15000,
      currency: "USD",
      customerEmail: "buyer@latam.co",
      successUrl: "https://pagos.ejemplo.com/order/ord-payu-1",
      cancelUrl: "https://pagos.ejemplo.com/buy/pro",
      webhookUrl: "https://pagos.ejemplo.com/api/webhooks/gateway/payu/store-co",
    },
    {
      mode: "sandbox",
      credentials: { merchantId: "508029", accountId: "512321", apiKey },
      publicConfig: {},
    },
  );
  assert.equal(checkout.flow, "form_post");
  assert.equal(checkout.formPost?.fields.algorithmSignature, "SHA256");

  // PayU signs 150.00 as 150.0 in confirmation webhooks
  const expectedSign = await sha256Hex(`${apiKey}~508029~ord-payu-1~150.0~USD~4`);
  const verified = await verifyPayUConfirmationSignature({
    apiKey,
    merchantId: "508029",
    referenceSale: "ord-payu-1",
    value: "150.00",
    currency: "USD",
    statePol: "4",
    providedSign: expectedSign,
  });
  assert.equal(verified, true);
});

test("dLocal Go and NOWPayments verify HMAC-SHA256 and canonical HMAC-SHA512 webhooks", async () => {
  const rawBody = JSON.stringify({ payment_id: "DP-1", status: "PAID" });
  const dlocalSig = await hmacSha256Hex(`api_key_1${rawBody}`, "secret_1");
  assert.equal(
    await verifyDlocalWebhookSignature({
      authorizationHeader: `V2-HMAC-SHA256, Signature: ${dlocalSig}`,
      apiKey: "api_key_1",
      secretKey: "secret_1",
      rawBody,
    }),
    true,
  );

  const npPayload = { z_field: 2, a_field: "paid", order_id: "ord-crypto-1" };
  const canonical = JSON.stringify({
    a_field: "paid",
    order_id: "ord-crypto-1",
    z_field: 2,
  });
  const npSig = await hmacSha512Hex(canonical, "ipn-secret-999");
  assert.equal(
    await verifyNowPaymentsSignature(npPayload, npSig, "ipn-secret-999"),
    true,
  );
  assert.equal(
    await verifyNowPaymentsSignature(npPayload, "bad-sig", "ipn-secret-999"),
    false,
  );
});

test("SHA-256 licenseKeyHash and custom PREFIX-PLAN keys generate 8-4-4-8 format", async () => {
  const proKey = generateLicenseKey("QM", "pro");
  assert.match(
    proKey,
    /^QM-PRO-[A-Z2-9]{8}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{8}$/,
  );
  const teamKey = generateLicenseKey("QM", "team");
  assert.match(
    teamKey,
    /^QM-TEAM-[A-Z2-9]{8}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{8}$/,
  );
  const hash = await sha256Hex(proKey);
  assert.equal(hash.length, 64);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, await sha256Hex(proKey));
});

test("Gateway registry exposes all 15 implemented adapters across Waves 1, 2, and 3", () => {
  const implemented = listImplementedGateways().map((g) => g.id);
  assert.deepEqual(implemented.sort(), [
    "conekta",
    "crypto",
    "cybersource",
    "dlocal",
    "manual_bank_gt",
    "mercadopago",
    "openpay",
    "pagalo",
    "paypal",
    "payu",
    "qpaypro",
    "recurrente",
    "stripe",
    "tilopay",
    "whop",
  ]);
  assert.equal(listAllGateways().length, 15);
});

test("Whop gateway verifies Standard Webhooks ws_ signatures and parses payment.succeeded", async () => {
  const secret = "ws_test_whop_secret_1234567890abcdef";
  const webhookId = "msg_whop_test_001";
  const ts = String(Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify({
    id: webhookId,
    type: "payment.succeeded",
    data: {
      id: "pay_whop_999",
      final_amount: 29.99,
      currency: "usd",
      metadata: { orderId: "ord_whop_1", customerEmail: "buyer@example.com" },
      checkout_configuration: { id: "ch_whop_123" },
    },
  });

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBytes = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, enc.encode(`${webhookId}.${ts}.${rawBody}`)),
  );
  let bin = "";
  for (const b of sigBytes) bin += String.fromCharCode(b);
  const sigHeader = `v1,${btoa(bin)}`;

  const headers = new Headers({
    "webhook-id": webhookId,
    "webhook-timestamp": ts,
    "webhook-signature": sigHeader,
  });

  assert.equal(await verifyWhopSignature(rawBody, headers, secret), true);
  assert.equal(await verifyWhopSignature(rawBody + " ", headers, secret), false);
  assert.equal(await verifyWhopSignature(rawBody, headers, "ws_wrong"), false);

  const parsed = await whopGateway.verifyAndParseWebhook!(rawBody, headers, {
    mode: "sandbox",
    credentials: { apiKey: "apik_test", companyId: "biz_test", webhookSecret: secret },
    publicConfig: {},
  });
  assert.equal(parsed?.type, "payment.succeeded");
  assert.equal(parsed?.orderId, "ord_whop_1");
  assert.equal(parsed?.gatewaySessionId, "ch_whop_123");
  assert.equal(parsed?.gatewayPaymentId, "pay_whop_999");
  assert.equal(parsed?.amountCents, 2999);
  assert.equal(parsed?.currency, "USD");
});

test("Multi-currency conversion accurately converts USD <-> GTQ to the cent", () => {
  const usdBaseRates = parseCurrencyRates('{"GTQ": 7.8}');
  assert.deepEqual(
    getAvailableCheckoutCurrencies("USD", "USD", usdBaseRates),
    ["USD", "GTQ"],
  );
  assert.equal(convertAmountCents(500, "USD", "GTQ", "USD", usdBaseRates), 3900);
  assert.equal(convertAmountCents(150, "USD", "GTQ", "USD", usdBaseRates), 1170);
  assert.equal(convertAmountCents(30000, "USD", "GTQ", "USD", usdBaseRates), 234000);
  assert.equal(convertAmountCents(3900, "GTQ", "USD", "USD", usdBaseRates), 500);

  const gtqBaseRates = parseCurrencyRates(JSON.stringify({ USD: 1 / 7.8 }));
  assert.equal(convertAmountCents(3900, "GTQ", "USD", "GTQ", gtqBaseRates), 500);
  assert.equal(convertAmountCents(1170, "GTQ", "USD", "GTQ", gtqBaseRates), 150);
  assert.equal(convertAmountCents(234000, "GTQ", "USD", "GTQ", gtqBaseRates), 30000);
});

test("Email authenticity rejects invalid formats and disposable domains", async () => {
  assert.equal(extractEmailDomain("user@ejemplo.com"), "ejemplo.com");
  assert.equal(extractEmailDomain("not-an-email"), null);
  assert.equal(isDisposableEmailDomain("mailinator.com"), true);
  assert.equal(isDisposableEmailDomain("sub.yopmail.com"), true);
  assert.equal(isDisposableEmailDomain("ejemplo.com"), false);

  const disposable = await validateEmailAuthenticity("test@mailinator.com", {
    skipMxCheck: true,
  });
  assert.equal(disposable.valid, false);

  const ok = await validateEmailAuthenticity("admin@ejemplo.com", {
    skipMxCheck: true,
  });
  assert.equal(ok.valid, true);
});

test("Cloudflare R2 SigV4 signer builds valid path-style URL and AWS4-HMAC-SHA256 header", async () => {
  assert.equal(encodeS3Key("/logos/store 1/logo.png"), "logos/store%201/logo.png");
  const signed = await signS3Request({
    config: {
      endpoint: "https://acct123.r2.cloudflarestorage.com",
      region: "auto",
      bucket: "payments-storage",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "SECRETEXAMPLE",
    },
    method: "PUT",
    key: "logos/store-1.png",
    body: new TextEncoder().encode("png-bytes"),
    contentType: "image/png",
    now: new Date("2026-12-07T12:00:00.000Z"),
  });
  assert.equal(
    signed.url,
    "https://acct123.r2.cloudflarestorage.com/payments-storage/logos/store-1.png",
  );
  assert.match(
    signed.headers.Authorization,
    /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20261207\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
  );
  assert.equal(signed.headers["x-amz-date"], "20261207T120000Z");
});

test("CSV serializer adds UTF-8 BOM, escapes quotes/commas, and blocks formula injection", () => {
  assert.equal(escapeCsvCell('Hola, "Mundo"'), '"Hola, ""Mundo"""');
  assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
  assert.equal(escapeCsvCell("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(escapeCsvCell("@evil"), "'@evil");
  assert.equal(escapeCsvCell(-42), "-42");
  assert.equal(escapeCsvCell(null), "");

  const csv = buildCsv(
    ["order", "customer", "amount"],
    [
      ["ORD-1", "María José", "99.00"],
      ["ORD-2", "=HYPERLINK(\"https://evil.test\")", "15.50"],
    ],
  );
  assert.ok(csv.startsWith("\uFEFForder,customer,amount\r\n"));
  assert.ok(csv.includes("ORD-1,María José,99.00\r\n"));
  assert.ok(csv.includes('ORD-2,"\'=HYPERLINK(""https://evil.test"")",15.50\r\n'));
});

test("License expiry reminder window triggers once per cycle within 7 days and resets on renewal", () => {
  const now = new Date("2026-12-07T12:00:00.000Z");

  // Active & expiring in 5 days -> due
  const due5d = isLicenseDueForExpiryReminder(
    {
      status: "active",
      expiresAt: "2026-12-12T12:00:00.000Z",
      expiryReminderSentFor: null,
    },
    now,
    7,
  );
  assert.equal(due5d.due, true);
  assert.equal(due5d.daysRemaining, 5);

  // Already notified for the exact same expiresAt -> skipped
  const alreadySent = isLicenseDueForExpiryReminder(
    {
      status: "active",
      expiresAt: "2026-12-12T12:00:00.000Z",
      expiryReminderSentFor: "2026-12-12T12:00:00.000Z",
    },
    now,
    7,
  );
  assert.equal(alreadySent.due, false);

  // Renewed to a new expiry date within window -> due again
  const renewed = isLicenseDueForExpiryReminder(
    {
      status: "active",
      expiresAt: "2026-12-10T12:00:00.000Z",
      expiryReminderSentFor: "2026-11-10T12:00:00.000Z",
    },
    now,
    7,
  );
  assert.equal(renewed.due, true);
  assert.equal(renewed.daysRemaining, 3);

  // Too far (> 7 days), already expired, revoked, or lifetime -> not due
  assert.equal(
    isLicenseDueForExpiryReminder(
      { status: "active", expiresAt: "2026-12-25T12:00:00.000Z" },
      now,
      7,
    ).due,
    false,
  );
  assert.equal(
    isLicenseDueForExpiryReminder(
      { status: "active", expiresAt: "2026-12-01T12:00:00.000Z" },
      now,
      7,
    ).due,
    false,
  );
  assert.equal(
    isLicenseDueForExpiryReminder(
      { status: "revoked", expiresAt: "2026-12-10T12:00:00.000Z" },
      now,
      7,
    ).due,
    false,
  );
  assert.equal(
    isLicenseDueForExpiryReminder({ status: "active", expiresAt: null }, now, 7)
      .due,
    false,
  );
});

test("Outbound webhook URL validator blocks SSRF targets (localhost, metadata, private IPs)", () => {
  assert.equal(
    validateWebhookTargetUrl("https://api.ejemplo.com/webhooks/payments").valid,
    true,
  );
  assert.equal(
    validateWebhookTargetUrl("http://api.ejemplo.com/webhooks").valid,
    false,
  );
  assert.equal(
    validateWebhookTargetUrl("http://127.0.0.1:8080/hook", { allowHttp: true }).valid,
    false,
  );
  assert.equal(
    validateWebhookTargetUrl("https://169.254.169.254/latest/meta-data").valid,
    false,
  );
  assert.equal(
    validateWebhookTargetUrl("https://10.0.0.5/internal").valid,
    false,
  );
  assert.equal(
    validateWebhookTargetUrl("https://192.168.1.10/hook").valid,
    false,
  );
  assert.equal(
    validateWebhookTargetUrl("https://localhost/hook").valid,
    false,
  );
  assert.equal(
    validateWebhookTargetUrl("https://[::1]/hook").valid,
    false,
  );
  assert.equal(
    validateWebhookTargetUrl("https://user:pass@api.ejemplo.com/hook").valid,
    false,
  );
});

test("Webhook preset discovery parser accepts valid payloads and rejects malformed ones", () => {
  const valid = parseWebhookPresetsPayload(
    {
      providerName: "MiApp",
      installAllLabel: "Auto-crear catálogo",
      presets: [
        {
          id: "pro",
          buttonLabel: "Plantilla Pro",
          name: "MiApp Pro",
          slug: "miapp-pro",
          pricingModel: "subscription",
          billingInterval: "month",
          basePriceCents: 3900,
          currency: "GTQ",
          licensePrefix: "MA",
          baseSeatLimit: 2,
          allowExtraSeats: true,
          maxExtraSeats: 6,
          extraSeatPriceCents: 1170,
        },
      ],
    },
    "ep-1",
  );
  assert.ok(valid);
  assert.equal(valid.providerName, "MiApp");
  assert.equal(valid.presets.length, 1);
  assert.equal(valid.presets[0].slug, "miapp-pro");

  // Rejects invalid slugs or empty presets
  assert.equal(parseWebhookPresetsPayload({ providerName: "X", presets: [] }, "ep-1"), null);
  assert.equal(
    parseWebhookPresetsPayload(
      {
        providerName: "X",
        presets: [{ id: "1", buttonLabel: "A", name: "A", slug: "INVALID SLUG!", basePriceCents: 100 }],
      },
      "ep-1",
    ),
    null,
  );
});
