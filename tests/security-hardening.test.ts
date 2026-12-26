import test from "node:test";
import assert from "node:assert/strict";
import {
  burnOtpHash,
  checkOtpHashAllowed,
  generateSecureOrderNumber,
  recordOtpHashFailure,
  resetOtpAttemptBuckets,
  sanitizeCheckoutCustomData,
} from "../src/lib/security";
import {
  computeOrderBumpPrices,
  parseOrderBumpSnapshot,
} from "../src/lib/order-bump";

test("sanitizeCheckoutCustomData strips reserved internal keys and bounds payload size", () => {
  const dirty: Record<string, string> = {
    cart_items: '[{"productId":"victim","quantity":999}]',
    order_bump: '{"productId":"victim","priceCents":0}',
    gateway_fee_cents: "999999",
    github_username: "attacker",
    github_repo: "owner/private",
    abandoned_reminder_sent_at: "2026-01-01",
    renew_license_id: "lic-other-user",
    proof_uploads_count: "0",
    marketing_opt_in: "true",
    note: "a".repeat(500),
  };
  for (let i = 0; i < 15; i++) {
    dirty[`extra_${i}`] = `val_${i}`;
  }

  const clean = sanitizeCheckoutCustomData(dirty);
  assert.equal("cart_items" in clean, false);
  assert.equal("order_bump" in clean, false);
  assert.equal("gateway_fee_cents" in clean, false);
  assert.equal("github_username" in clean, false);
  assert.equal("github_repo" in clean, false);
  assert.equal("abandoned_reminder_sent_at" in clean, false);
  assert.equal("renew_license_id" in clean, false);
  assert.equal("proof_uploads_count" in clean, false);
  assert.equal(clean.marketing_opt_in, "true");
  assert.equal(clean.note.length, 200);
  assert.ok(Object.keys(clean).length <= 10);
});

test("server-side OTP attempt guard blocks cookie replay after 5 failures or successful burn", () => {
  resetOtpAttemptBuckets();
  const hash1 = "otp-hash-bruteforce-test";
  assert.equal(checkOtpHashAllowed(hash1, 5).allowed, true);

  for (let i = 1; i <= 4; i++) {
    const res = recordOtpHashFailure(hash1, 5);
    assert.equal(res.attempts, i);
    assert.equal(res.burned, false);
    assert.equal(checkOtpHashAllowed(hash1, 5).allowed, true);
  }

  const fifth = recordOtpHashFailure(hash1, 5);
  assert.equal(fifth.burned, true);
  assert.equal(checkOtpHashAllowed(hash1, 5).allowed, false);

  // Single-use burn blocks immediate replay even with 0 prior failures
  const hash2 = "otp-hash-single-use-test";
  assert.equal(checkOtpHashAllowed(hash2, 5).allowed, true);
  burnOtpHash(hash2);
  assert.equal(checkOtpHashAllowed(hash2, 5).allowed, false);
});

test("generateSecureOrderNumber produces cryptographically random 8-hex-char suffix", () => {
  const a = generateSecureOrderNumber();
  const b = generateSecureOrderNumber();
  assert.match(a, /^ORD-[A-Z0-9]+-[0-9A-F]{8}$/);
  assert.match(b, /^ORD-[A-Z0-9]+-[0-9A-F]{8}$/);
  assert.notEqual(a, b);
});

test("computeOrderBumpPrices calculates discounts, multi-currency conversion, and snapshot parsing", () => {
  const discounted = computeOrderBumpPrices({
    bumpBasePriceCents: 2000,
    bumpCurrency: "USD",
    overridePriceCents: 1200,
    mainProductCurrency: "USD",
    checkoutCurrency: "USD",
    storeBaseCurrency: "USD",
    currencyRates: {},
  });
  assert.equal(discounted.originalPriceCents, 2000);
  assert.equal(discounted.priceCents, 1200);
  assert.equal(discounted.savingsPercent, 40);

  const fallback = computeOrderBumpPrices({
    bumpBasePriceCents: 1000,
    bumpCurrency: "USD",
    overridePriceCents: null,
    mainProductCurrency: "USD",
    checkoutCurrency: "GTQ",
    storeBaseCurrency: "USD",
    currencyRates: { GTQ: 7.75 },
  });
  assert.equal(fallback.priceCents, 7750);
  assert.equal(fallback.savingsPercent, 0);

  const parsed = parseOrderBumpSnapshot(
    JSON.stringify({
      order_bump: JSON.stringify({
        productId: "prod-bump-1",
        name: "Bonus Pack",
        priceCents: 1200,
        originalPriceCents: 2000,
        deliveryType: "mixed",
      }),
    }),
  );
  assert.deepEqual(parsed, {
    productId: "prod-bump-1",
    name: "Bonus Pack",
    priceCents: 1200,
    originalPriceCents: 2000,
    deliveryType: "mixed",
  });
  assert.equal(parseOrderBumpSnapshot("{not-json"), null);
  assert.equal(
    parseOrderBumpSnapshot(
      JSON.stringify({ order_bump: JSON.stringify({ productId: "", priceCents: -5 }) }),
    ),
    null,
  );
});
