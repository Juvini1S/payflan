import test from "node:test";
import assert from "node:assert/strict";
import {
  decryptWithSecret,
  encryptWithSecret,
  generateLicenseKey,
  hmacSha256Hex,
  timingSafeEqualHex,
} from "../src/lib/crypto";
import {
  generateLicenseKeyPair,
  signPlatformLicense,
  verifySignedPlatformLicense,
} from "../src/lib/platform-license";
import { calculateCheckoutPrice, validateReturnUrl } from "../src/lib/pricing";
import { verifyStripeSignature } from "../src/gateways/stripe";
import { manualBankGtGateway } from "../src/gateways/manual-bank-gt";
import { listAllGateways, listImplementedGateways } from "../src/gateways/catalog";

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
  assert.deepEqual(verified.features, ["multi_store", "custom_domains"]);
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

test("Gateway registry exposes Wave 1 implemented adapters and Wave 2/3 roadmap", () => {
  const implemented = listImplementedGateways().map((g) => g.id);
  assert.deepEqual(implemented.sort(), [
    "manual_bank_gt",
    "paypal",
    "recurrente",
    "stripe",
  ]);
  const all = listAllGateways();
  assert.ok(all.length >= 14);
});
