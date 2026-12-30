import "server-only";

import { getDb } from "@/db";
import {
  coupons,
  customers,
  gatewayConfigs,
  orders,
  productLicenses,
  products,
  productVariants,
  stores,
  subscriptions,
  users,
} from "@/db/schema";
import { hashPassword } from "./auth";
import { encryptWithSecret, sha256Hex } from "./crypto";
import { DEMO_EMAIL, DEMO_PASSWORD, isDemoMode } from "./demo-mode";
import { requireEnv } from "./env";

let seedPromise: Promise<void> | null = null;

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

/**
 * Idempotently seeds realistic multi-store demo data when `DEMO_MODE=true`
 * and the database has no users yet.
 */
export async function ensureDemoSeeded(): Promise<void> {
  if (!isDemoMode()) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const db = await getDb();
    const existingUser = await db.query.users.findFirst({
      columns: { id: true },
    });
    if (existingUser) return;

    const now = new Date().toISOString();
    const encKey = await requireEnv("ENCRYPTION_KEY");
    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(DEMO_PASSWORD);

    await db.insert(users).values({
      id: userId,
      email: DEMO_EMAIL,
      passwordHash,
      name: "Demo Owner",
      role: "owner",
      timezone: "America/New_York",
      createdAt: now,
      updatedAt: now,
    });

    // Store 1: Digital / SaaS Store ("Acme Dev Tools")
    const digitalStoreId = crypto.randomUUID();
    await db.insert(stores).values({
      id: digitalStoreId,
      ownerId: userId,
      slug: "acme-dev",
      name: "Acme Dev Tools",
      storeType: "digital",
      description:
        "Self-hosted developer tools, SaaS boilerplates, and Pro licenses with instant delivery.",
      primaryColor: "#0f766e",
      defaultCurrency: "USD",
      supportEmail: "support@acmedev.example",
      currencyRatesJson: JSON.stringify({ GTQ: 7.8, EUR: 0.92, MXN: 17.5 }),
      whiteLabelEnabled: true,
      isDefault: true,
      status: "active",
      createdAt: daysAgoIso(25),
      updatedAt: now,
    });

    // Store 2: Physical Store ("Urban Roasters")
    const physicalStoreId = crypto.randomUUID();
    await db.insert(stores).values({
      id: physicalStoreId,
      ownerId: userId,
      slug: "urban-roasters",
      name: "Urban Roasters",
      storeType: "physical",
      description:
        "Single-origin specialty coffee beans and brewing gear shipped straight to your door.",
      primaryColor: "#b45309",
      defaultCurrency: "USD",
      supportEmail: "orders@urbanroasters.example",
      currencyRatesJson: JSON.stringify({ GTQ: 7.8 }),
      isDefault: false,
      status: "active",
      createdAt: daysAgoIso(20),
      updatedAt: now,
    });

    // Demo sandbox gateways (non-functional demo credentials)
    const demoEncCreds = await encryptWithSecret(
      JSON.stringify({ apiKey: "demo_sandbox_key", companyId: "biz_demo123" }),
      encKey,
    );
    await db.insert(gatewayConfigs).values([
      {
        id: crypto.randomUUID(),
        storeId: digitalStoreId,
        provider: "whop",
        mode: "sandbox",
        enabled: true,
        displayName: "Whop (Demo)",
        supportedCurrenciesJson: JSON.stringify(["USD", "EUR"]),
        encryptedCredentials: demoEncCreds,
        publicConfigJson: JSON.stringify({ feePercent: 5.5, feeFixedCents: 39 }),
        createdAt: daysAgoIso(24),
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        storeId: digitalStoreId,
        provider: "paypal",
        mode: "sandbox",
        enabled: true,
        displayName: "PayPal (Demo)",
        supportedCurrenciesJson: JSON.stringify(["USD", "EUR", "MXN"]),
        encryptedCredentials: demoEncCreds,
        publicConfigJson: JSON.stringify({ feePercent: 5.7, feeFixedCents: 32 }),
        createdAt: daysAgoIso(24),
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        storeId: physicalStoreId,
        provider: "whop",
        mode: "sandbox",
        enabled: true,
        displayName: "Whop (Demo)",
        supportedCurrenciesJson: JSON.stringify(["USD"]),
        encryptedCredentials: demoEncCreds,
        publicConfigJson: JSON.stringify({ feePercent: 3.9, feeFixedCents: 39 }),
        createdAt: daysAgoIso(19),
        updatedAt: now,
      },
    ]);

    // Digital Products
    const prodKitId = crypto.randomUUID();
    const prodCliId = crypto.randomUUID();
    await db.insert(products).values([
      {
        id: prodKitId,
        storeId: digitalStoreId,
        slug: "saas-starter-pro",
        name: "SaaS Starter Kit Pro",
        category: "Software",
        description:
          "Production-ready Next.js + Drizzle + Auth boilerplate with lifetime updates and private GitHub repo access.",
        deliveryType: "license",
        pricingModel: "one_time",
        basePriceCents: 4900,
        currency: "USD",
        status: "published",
        licenseEnabled: true,
        licensePrefix: "ACME",
        licenseFormat: "key",
        licensePlan: "pro",
        baseSeatLimit: 3,
        allowExtraSeats: true,
        maxExtraSeats: 10,
        extraSeatPriceCents: 1200,
        extraSeatLabel: "Extra seats",
        githubRepo: "acme-dev/saas-starter-pro",
        createdAt: daysAgoIso(22),
        updatedAt: now,
      },
      {
        id: prodCliId,
        storeId: digitalStoreId,
        slug: "cloud-cli-suite",
        name: "Cloud CLI Pro Suite",
        category: "Developer Tools",
        description:
          "Automated deployment & monitoring CLI for Docker and Kubernetes teams.",
        deliveryType: "license",
        pricingModel: "subscription",
        billingInterval: "month",
        basePriceCents: 1900,
        currency: "USD",
        status: "published",
        licenseEnabled: true,
        licensePrefix: "CLI",
        licenseFormat: "key",
        licensePlan: "team",
        baseSeatLimit: 5,
        allowExtraSeats: false,
        createdAt: daysAgoIso(18),
        updatedAt: now,
      },
    ]);

    const varMonthlyId = crypto.randomUUID();
    const varYearlyId = crypto.randomUUID();
    await db.insert(productVariants).values([
      {
        id: varMonthlyId,
        storeId: digitalStoreId,
        productId: prodCliId,
        name: "Monthly",
        description: "Billed monthly · 5 team seats",
        priceCents: 1900,
        currency: "USD",
        billingInterval: "month",
        active: true,
        createdAt: daysAgoIso(18),
        updatedAt: now,
      },
      {
        id: varYearlyId,
        storeId: digitalStoreId,
        productId: prodCliId,
        name: "Annual (2 months free)",
        description: "Save 17% · 5 team seats",
        priceCents: 19000,
        currency: "USD",
        billingInterval: "year",
        active: true,
        createdAt: daysAgoIso(18),
        updatedAt: now,
      },
    ]);

    // Physical Products
    const prodCoffeeId = crypto.randomUUID();
    const prodGrinderId = crypto.randomUUID();
    await db.insert(products).values([
      {
        id: prodCoffeeId,
        storeId: physicalStoreId,
        slug: "antigua-single-origin",
        name: "Antigua Single-Origin Beans (1 lb)",
        category: "Coffee",
        description:
          "Freshly roasted volcanic-soil Arabica beans with notes of dark chocolate and citrus.",
        deliveryType: "physical",
        stockQuantity: 34,
        shippingCents: 500,
        pricingModel: "one_time",
        basePriceCents: 2200,
        currency: "USD",
        status: "published",
        licenseEnabled: false,
        createdAt: daysAgoIso(17),
        updatedAt: now,
      },
      {
        id: prodGrinderId,
        storeId: physicalStoreId,
        slug: "precision-burr-grinder",
        name: "Precision Hand Burr Grinder",
        category: "Gear",
        description:
          "CNC stainless steel conical burrs with 36 micro-click grind settings for espresso and pour-over.",
        deliveryType: "physical",
        stockQuantity: 12,
        shippingCents: 800,
        pricingModel: "one_time",
        basePriceCents: 6800,
        currency: "USD",
        status: "published",
        licenseEnabled: false,
        createdAt: daysAgoIso(16),
        updatedAt: now,
      },
    ]);

    // Demo Coupon
    await db.insert(coupons).values({
      id: crypto.randomUUID(),
      storeId: digitalStoreId,
      code: "WELCOME20",
      type: "percent",
      value: 20,
      maxUses: 100,
      usedCount: 7,
      active: true,
      createdAt: daysAgoIso(15),
      updatedAt: now,
    });

    // Demo Customers
    const cust1Id = crypto.randomUUID();
    const cust2Id = crypto.randomUUID();
    const cust3Id = crypto.randomUUID();
    const physCust1Id = crypto.randomUUID();
    await db.insert(customers).values([
      {
        id: cust1Id,
        storeId: digitalStoreId,
        email: "alex.rivera@example.com",
        name: "Alex Rivera",
        createdAt: daysAgoIso(6),
        updatedAt: now,
      },
      {
        id: cust2Id,
        storeId: digitalStoreId,
        email: "sarah.chen@example.com",
        name: "Sarah Chen",
        createdAt: daysAgoIso(3),
        updatedAt: now,
      },
      {
        id: cust3Id,
        storeId: digitalStoreId,
        email: "marcus.klein@example.com",
        name: "Marcus Klein",
        createdAt: daysAgoIso(1),
        updatedAt: now,
      },
      {
        id: physCust1Id,
        storeId: physicalStoreId,
        email: "elena.gomez@example.com",
        name: "Elena Gomez",
        createdAt: daysAgoIso(2),
        updatedAt: now,
      },
    ]);

    // Demo Paid Orders (Digital + Physical)
    const ord1Id = crypto.randomUUID();
    const ord2Id = crypto.randomUUID();
    const ord3Id = crypto.randomUUID();
    const physOrd1Id = crypto.randomUUID();

    await db.insert(orders).values([
      {
        id: ord1Id,
        storeId: digitalStoreId,
        orderNumber: "ORD-DEMO-1001",
        customerId: cust1Id,
        customerEmail: "alex.rivera@example.com",
        customerName: "Alex Rivera",
        productId: prodKitId,
        gatewayProvider: "whop",
        gatewayMode: "live",
        status: "paid",
        subtotalCents: 4900,
        discountCents: 0,
        taxCents: 0,
        totalCents: 5209,
        refundedCents: 0,
        currency: "USD",
        customDataJson: JSON.stringify({
          gateway_fee_cents: "309",
          marketing_opt_in: "true",
        }),
        paidAt: daysAgoIso(6),
        createdAt: daysAgoIso(6),
        updatedAt: daysAgoIso(6),
      },
      {
        id: ord2Id,
        storeId: digitalStoreId,
        orderNumber: "ORD-DEMO-1002",
        customerId: cust2Id,
        customerEmail: "sarah.chen@example.com",
        customerName: "Sarah Chen",
        productId: prodCliId,
        variantId: varYearlyId,
        gatewayProvider: "paypal",
        gatewayMode: "live",
        status: "paid",
        subtotalCents: 19000,
        discountCents: 0,
        taxCents: 0,
        totalCents: 20115,
        refundedCents: 0,
        currency: "USD",
        customDataJson: JSON.stringify({
          gateway_fee_cents: "1115",
          marketing_opt_in: "true",
        }),
        paidAt: daysAgoIso(3),
        createdAt: daysAgoIso(3),
        updatedAt: daysAgoIso(3),
      },
      {
        id: ord3Id,
        storeId: digitalStoreId,
        orderNumber: "ORD-DEMO-1003",
        customerId: cust3Id,
        customerEmail: "marcus.klein@example.com",
        customerName: "Marcus Klein",
        productId: prodKitId,
        gatewayProvider: "whop",
        gatewayMode: "live",
        status: "paid",
        subtotalCents: 4900,
        discountCents: 980,
        taxCents: 0,
        totalCents: 4175,
        refundedCents: 0,
        currency: "USD",
        customDataJson: JSON.stringify({
          gateway_fee_cents: "255",
          marketing_opt_in: "false",
        }),
        paidAt: daysAgoIso(1),
        createdAt: daysAgoIso(1),
        updatedAt: daysAgoIso(1),
      },
      {
        id: physOrd1Id,
        storeId: physicalStoreId,
        orderNumber: "ORD-ROAST-2001",
        customerId: physCust1Id,
        customerEmail: "elena.gomez@example.com",
        customerName: "Elena Gomez",
        productId: prodGrinderId,
        gatewayProvider: "whop",
        gatewayMode: "live",
        status: "paid",
        subtotalCents: 6800,
        discountCents: 0,
        taxCents: 0,
        totalCents: 7904,
        refundedCents: 0,
        currency: "USD",
        quantity: 1,
        shippingCents: 800,
        shippingStatus: "shipped",
        trackingCarrier: "DHL Express",
        trackingNumber: "DHL-9482019482",
        shippingAddressJson: JSON.stringify({
          fullName: "Elena Gomez",
          phone: "+1 555-0194",
          addressLine1: "742 Evergreen Terrace",
          city: "Austin, TX",
          notes: "Leave at front desk",
        }),
        customDataJson: JSON.stringify({ gateway_fee_cents: "304" }),
        paidAt: daysAgoIso(2),
        createdAt: daysAgoIso(2),
        updatedAt: daysAgoIso(1),
      },
    ]);

    // Demo Licenses & Active Subscription
    const lic1Key = "ACME-PRO-8F4A2C9D-4E1B-7A3F-9C2E8D1A";
    const lic2Key = "CLI-TEAM-3B9E7F1C-6D2A-8B4E-1F5C9A3D";
    await db.insert(productLicenses).values([
      {
        id: crypto.randomUUID(),
        storeId: digitalStoreId,
        productId: prodKitId,
        orderId: ord1Id,
        customerId: cust1Id,
        licenseKey: lic1Key,
        licenseKeyHash: await sha256Hex(lic1Key),
        status: "active",
        seatLimit: 3,
        expiresAt: null,
        createdAt: daysAgoIso(6),
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        storeId: digitalStoreId,
        productId: prodCliId,
        orderId: ord2Id,
        customerId: cust2Id,
        licenseKey: lic2Key,
        licenseKeyHash: await sha256Hex(lic2Key),
        status: "active",
        seatLimit: 5,
        expiresAt: daysFromNowIso(362),
        createdAt: daysAgoIso(3),
        updatedAt: now,
      },
    ]);

    await db.insert(subscriptions).values({
      id: crypto.randomUUID(),
      storeId: digitalStoreId,
      customerId: cust2Id,
      productId: prodCliId,
      variantId: varYearlyId,
      gatewayProvider: "paypal",
      gatewaySubscriptionId: "I-DEMO-SUB-001",
      status: "active",
      currentPeriodEnd: daysFromNowIso(362),
      createdAt: daysAgoIso(3),
      updatedAt: now,
    });

    console.log("[PayFlan Demo] Seeded 2 demo stores, products, orders & licenses.");
  })();

  try {
    await seedPromise;
  } catch (err) {
    seedPromise = null;
    throw err;
  }
}
