import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull().default("owner"), // owner | admin | member
  timezone: text("timezone").notNull().default("America/Guatemala"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const stores = sqliteTable(
  "stores",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    storeType: text("store_type").notNull().default("digital"), // digital | physical | hybrid
    description: text("description").notNull().default(""),
    logoUrl: text("logo_url"),
    primaryColor: text("primary_color").notNull().default("#0f766e"),
    defaultCurrency: text("default_currency").notNull().default("GTQ"),
    supportEmail: text("support_email"),
    whatsappNumber: text("whatsapp_number"),
    whatsappGreeting: text("whatsapp_greeting"),
    licenseApiUrl: text("license_api_url"),
    allowedRedirectDomainsJson: text("allowed_redirect_domains_json")
      .notNull()
      .default("[]"),
    currencyRatesJson: text("currency_rates_json").notNull().default("{}"),
    telegramBotTokenEncrypted: text("telegram_bot_token_encrypted"),
    telegramChatId: text("telegram_chat_id"),
    telegramAlertsEnabled: integer("telegram_alerts_enabled", { mode: "boolean" })
      .notNull()
      .default(false),
    whiteLabelEnabled: integer("white_label_enabled", { mode: "boolean" })
      .notNull()
      .default(false),
    discordWebhookEncrypted: text("discord_webhook_encrypted"),
    slackWebhookEncrypted: text("slack_webhook_encrypted"),
    emailCustomizationJson: text("email_customization_json")
      .notNull()
      .default("{}"),
    applePayDomainAssociation: text("apple_pay_domain_association"),
    metaPixelId: text("meta_pixel_id"),
    ga4MeasurementId: text("ga4_measurement_id"),
    tiktokPixelId: text("tiktok_pixel_id"),
    abandonedRecoveryEnabled: integer("abandoned_recovery_enabled", {
      mode: "boolean",
    })
      .notNull()
      .default(false),
    collectTaxId: integer("collect_tax_id", { mode: "boolean" })
      .notNull()
      .default(false),
    freeShippingThresholdCents: integer("free_shipping_threshold_cents"),
    isDefault: integer("is_default", { mode: "boolean" })
      .notNull()
      .default(false),
    status: text("status").notNull().default("active"), // active | suspended
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_stores_owner").on(t.ownerId)],
);

export const storeDomains = sqliteTable(
  "store_domains",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    hostname: text("hostname").notNull().unique(),
    verificationToken: text("verification_token").notNull(),
    verifiedAt: text("verified_at"),
    isPrimary: integer("is_primary", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_store_domains_store").on(t.storeId)],
);

export const gatewayConfigs = sqliteTable(
  "gateway_configs",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    mode: text("mode").notNull().default("sandbox"), // sandbox | live
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
    displayName: text("display_name").notNull(),
    supportedCurrenciesJson: text("supported_currencies_json")
      .notNull()
      .default('["USD"]'),
    encryptedCredentials: text("encrypted_credentials").notNull(),
    publicConfigJson: text("public_config_json").notNull().default("{}"),
    webhookSecretEncrypted: text("webhook_secret_encrypted"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uniq_gateway_store_provider_mode").on(
      t.storeId,
      t.provider,
      t.mode,
    ),
    index("idx_gateway_store").on(t.storeId),
  ],
);

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("general"),
    coverUrl: text("cover_url"),
    status: text("status").notNull().default("draft"), // draft | published | archived
    pricingModel: text("pricing_model").notNull().default("one_time"), // one_time | subscription | pwyw
    basePriceCents: integer("base_price_cents").notNull().default(0),
    compareAtPriceCents: integer("compare_at_price_cents"),
    minPriceCents: integer("min_price_cents").notNull().default(0),
    currency: text("currency").notNull().default("GTQ"),
    billingInterval: text("billing_interval"), // month | year | null
    trialDays: integer("trial_days").notNull().default(0),
    deliveryType: text("delivery_type").notNull().default("mixed"), // file | license | text | mixed | physical
    deliveryContent: text("delivery_content").notNull().default(""),
    stockQuantity: integer("stock_quantity"),
    shippingCents: integer("shipping_cents").notNull().default(0),
    licenseEnabled: integer("license_enabled", { mode: "boolean" })
      .notNull()
      .default(false),
    licensePrefix: text("license_prefix").notNull().default("PAY"),
    licenseFormat: text("license_format").notNull().default("key"), // key | ed25519_pro
    externalProductId: text("external_product_id"),
    licensePlan: text("license_plan"),
    licenseFeaturesJson: text("license_features_json").notNull().default("[]"),
    baseSeatLimit: integer("base_seat_limit"),
    allowExtraSeats: integer("allow_extra_seats", { mode: "boolean" })
      .notNull()
      .default(false),
    maxExtraSeats: integer("max_extra_seats"),
    extraSeatPriceCents: integer("extra_seat_price_cents").notNull().default(0),
    extraSeatLabel: text("extra_seat_label").notNull().default("Extra seat"),
    redirectUrl: text("redirect_url"),
    githubRepo: text("github_repo"),
    autoRedirect: integer("auto_redirect", { mode: "boolean" })
      .notNull()
      .default(true),
    orderBumpProductId: text("order_bump_product_id"),
    orderBumpPriceCents: integer("order_bump_price_cents"),
    orderBumpHeadline: text("order_bump_headline"),
    orderBumpDescription: text("order_bump_description"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uniq_product_store_slug").on(t.storeId, t.slug),
    index("idx_products_store").on(t.storeId),
  ],
);

export const productVariants = sqliteTable(
  "product_variants",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull(),
    billingInterval: text("billing_interval"),
    trialDays: integer("trial_days").notNull().default(0),
    seatLimit: integer("seat_limit"),
    deliveryContent: text("delivery_content"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_variants_product").on(t.productId)],
);

export const productFiles = sqliteTable(
  "product_files",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    variantId: text("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    r2Key: text("r2_key").notNull(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_product_files_product").on(t.productId)],
);

export const coupons = sqliteTable(
  "coupons",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    type: text("type").notNull(), // percent | fixed
    value: integer("value").notNull(), // percent (1-100) or cents
    currency: text("currency"),
    productId: text("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").notNull().default(0),
    startsAt: text("starts_at"),
    expiresAt: text("expires_at"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uniq_coupon_store_code").on(t.storeId, t.code),
    index("idx_coupons_store").on(t.storeId),
  ],
);

export const customers = sqliteTable(
  "customers",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    phone: text("phone"),
    country: text("country"),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uniq_customer_store_email").on(t.storeId, t.email),
    index("idx_customers_store").on(t.storeId),
  ],
);

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull().unique(),
    customerId: text("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    customerEmail: text("customer_email").notNull(),
    customerName: text("customer_name").notNull().default(""),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    variantId: text("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    couponId: text("coupon_id").references(() => coupons.id, {
      onDelete: "set null",
    }),
    gatewayProvider: text("gateway_provider").notNull(),
    gatewayMode: text("gateway_mode").notNull().default("sandbox"),
    gatewaySessionId: text("gateway_session_id"),
    gatewayPaymentId: text("gateway_payment_id"),
    status: text("status").notNull().default("pending"), // pending | awaiting_verification | paid | failed | refunded | partially_refunded | cancelled
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    refundedCents: integer("refunded_cents").notNull().default(0),
    currency: text("currency").notNull(),
    extraSeats: integer("extra_seats").notNull().default(0),
    quantity: integer("quantity").notNull().default(1),
    shippingCents: integer("shipping_cents").notNull().default(0),
    shippingAddressJson: text("shipping_address_json"),
    shippingStatus: text("shipping_status"), // pending | shipped | delivered
    trackingCarrier: text("tracking_carrier"),
    trackingNumber: text("tracking_number"),
    customDataJson: text("custom_data_json").notNull().default("{}"),
    returnUrl: text("return_url"),
    proofFileKey: text("proof_file_key"),
    proofReference: text("proof_reference"),
    paidAt: text("paid_at"),
    abandonedReminderSentAt: text("abandoned_reminder_sent_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("idx_orders_store").on(t.storeId),
    index("idx_orders_customer_email").on(t.customerEmail),
    index("idx_orders_gateway_session").on(t.gatewaySessionId),
  ],
);

export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    variantId: text("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    orderId: text("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    gatewayProvider: text("gateway_provider").notNull(),
    gatewayMode: text("gateway_mode").notNull().default("sandbox"),
    gatewaySubscriptionId: text("gateway_subscription_id").notNull(),
    status: text("status").notNull().default("active"), // active | trialing | past_due | paused | cancelled | expired
    currentPeriodStart: text("current_period_start"),
    currentPeriodEnd: text("current_period_end"),
    cancelAtPeriodEnd: integer("cancel_at_period_end", { mode: "boolean" })
      .notNull()
      .default(false),
    cancelledAt: text("cancelled_at"),
    cancelledBy: text("cancelled_by"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("idx_subscriptions_store").on(t.storeId),
    index("idx_subscriptions_gateway").on(t.gatewaySubscriptionId),
  ],
);

export const productLicenses = sqliteTable(
  "product_licenses",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    variantId: text("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    subscriptionId: text("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null",
    }),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    licenseKey: text("license_key").notNull().unique(),
    licenseKeyHash: text("license_key_hash"),
    status: text("status").notNull().default("active"), // active | revoked | expired
    seatLimit: integer("seat_limit"),
    expiresAt: text("expires_at"),
    expiryReminderSentFor: text("expiry_reminder_sent_for"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("idx_product_licenses_store").on(t.storeId),
    index("idx_product_licenses_customer").on(t.customerId),
  ],
);

export const licenseActivations = sqliteTable(
  "license_activations",
  {
    id: text("id").primaryKey(),
    licenseId: text("license_id")
      .notNull()
      .references(() => productLicenses.id, { onDelete: "cascade" }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    instanceId: text("instance_id").notNull(),
    instanceName: text("instance_name").notNull().default("Device"),
    deviceMetaJson: text("device_meta_json").notNull().default("{}"),
    activatedAt: text("activated_at").notNull(),
    lastValidatedAt: text("last_validated_at").notNull(),
    deactivatedAt: text("deactivated_at"),
  },
  (t) => [
    uniqueIndex("uniq_license_instance").on(t.licenseId, t.instanceId),
    index("idx_activations_license").on(t.licenseId),
  ],
);

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    scopesJson: text("scopes_json").notNull().default("[]"),
    lastUsedAt: text("last_used_at"),
    expiresAt: text("expires_at"),
    revokedAt: text("revoked_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_api_keys_store").on(t.storeId)],
);

export const webhookEndpoints = sqliteTable(
  "webhook_endpoints",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    name: text("name").notNull().default(""),
    url: text("url").notNull(),
    secretEncrypted: text("secret_encrypted").notNull(),
    eventsJson: text("events_json").notNull().default('["*"]'),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_webhooks_store").on(t.storeId)],
);

export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: "cascade" }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    payloadJson: text("payload_json").notNull(),
    statusCode: integer("status_code"),
    responseBody: text("response_body"),
    attemptCount: integer("attempt_count").notNull().default(1),
    deliveredAt: text("delivered_at"),
    nextRetryAt: text("next_retry_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_webhook_deliveries_endpoint").on(t.endpointId)],
);

export const platformLicenses = sqliteTable("platform_licenses", {
  id: text("id").primaryKey(), // singleton: "default"
  licenseTokenEncrypted: text("license_token_encrypted").notNull(),
  licenseKeyPrefix: text("license_key_prefix").notNull(),
  plan: text("plan").notNull().default("free"), // free | pro
  status: text("status").notNull().default("invalid"), // active | expired | invalid
  featuresJson: text("features_json").notNull().default("[]"),
  holderEmail: text("holder_email"),
  maxStores: integer("max_stores").notNull().default(1),
  expiresAt: text("expires_at"),
  lastVerifiedAt: text("last_verified_at").notNull(),
  lastError: text("last_error"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const securityEvents = sqliteTable(
  "security_events",
  {
    id: text("id").primaryKey(),
    event: text("event").notNull(),
    severity: text("severity").notNull().default("info"), // info | warning | critical
    ip: text("ip").notNull().default("unknown"),
    path: text("path"),
    detail: text("detail"),
    metaJson: text("meta_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_security_events_created").on(t.createdAt),
    index("idx_security_events_event").on(t.event),
  ],
);

export const issuedProLicenses = sqliteTable(
  "issued_pro_licenses",
  {
    id: text("id").primaryKey(),
    licenseKey: text("license_key").notNull().unique(),
    holderEmail: text("holder_email").notNull(),
    holderName: text("holder_name").notNull().default(""),
    note: text("note").notNull().default(""),
    source: text("source").notNull().default("manual"), // manual | checkout
    orderId: text("order_id"),
    tokenPreview: text("token_preview").notNull(),
    tokenEncrypted: text("token_encrypted").notNull(),
    maxStores: integer("max_stores"),
    featuresJson: text("features_json").notNull().default("[]"),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_issued_pro_email").on(t.holderEmail),
    index("idx_issued_pro_created").on(t.createdAt),
  ],
);

export const productReviews = sqliteTable(
  "product_reviews",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    customerEmail: text("customer_email").notNull(),
    authorName: text("author_name").notNull(),
    rating: integer("rating").notNull(), // 1..5
    comment: text("comment").notNull().default(""),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uniq_product_reviews_order").on(t.orderId),
    index("idx_product_reviews_product").on(t.productId),
    index("idx_product_reviews_store").on(t.storeId),
  ],
);

export const translationCache = sqliteTable("translation_cache", {
  cacheKey: text("cache_key").primaryKey(),
  targetLocale: text("target_locale").notNull(),
  sourceLocale: text("source_locale"),
  translatedText: text("translated_text").notNull(),
  createdAt: text("created_at").notNull(),
});
