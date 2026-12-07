/**
 * QuetzalMail Headless License Worker (Connected to Payments + Cloudflare D1)
 * Domain: https://licenses.dennis.gt
 *
 * Headless API-only Worker (no public web pages):
 * - POST /api/webhooks/payments                 -> Receives signed HMAC-SHA256 webhooks from pagos.dennis.gt
 * - POST /api/v1/licenses/{activate|validate|deactivate} -> Serves QuetzalMail license activations & 24h hash revalidation
 * - GET  /health                                -> Healthcheck
 * - Cron (0 0 * * *)                            -> Revokes expired licenses & sends daily D1 SQL backup to Telegram
 * - Optional API-only admin endpoints (/api/admin/*) protected by Bearer ADMIN_TOKEN
 *
 * Required Bindings:
 * - DB (Cloudflare D1: mailflare-licenses)
 *
 * Required Secrets / Env Vars:
 * - PAYMENTS_WEBHOOK_SECRET   (whsec_... generated in pagos.dennis.gt -> Dashboard -> API & Webhooks)
 * - ADMIN_TOKEN               (for /api/admin/* API calls)
 * - TELEGRAM_BOT_TOKEN        (optional: sale/refund alerts + daily D1 backup)
 * - TELEGRAM_CHAT_ID          (optional: Telegram chat/channel ID)
 * - RESEND_API_KEY            (optional: admin/customer emails if SEND_CUSTOMER_EMAIL=true)
 * - LICENSE_FROM_EMAIL        (optional: e.g. QuetzalMail <noreply@dennis.gt>)
 * - ADMIN_ALERT_EMAIL         (optional: admin alert recipient)
 * - SEND_CUSTOMER_EMAIL       (optional: "true" to send license email from Worker; default "false" because Payments already emails the buyer)
 */

const BRAND = {
  name: "QuetzalMail",
  serviceName: "quetzalmail-licenses",
  supportEmail: "support@dennis.gt",
  defaultFromEmail: "QuetzalMail <noreply@dennis.gt>",
};

const PRODUCT_IDS = {
  pro: "quetzalmail-pro",
  team: "quetzalmail-team",
};

const COMPAT_PRODUCT_IDS = {
  pro: [
    "quetzalmail-pro",
    "mailflare-pro",
    "ebafa58f-af9f-4b8a-a48d-6cfd44dd2053",
    "pro",
  ],
  team: [
    "quetzalmail-team",
    "mailflare-team",
    "6e42b54c-3221-4f8f-93a7-bab494f9e224",
    "team",
  ],
};

const PLAN_FEATURES = {
  pro: ["custom_branding", "multi_account", "email_forwarding"],
  team: ["custom_branding", "multi_account", "email_forwarding", "shared_mailboxes"],
};

const PRO_MIN_SEATS = 2;

export default {
  async fetch(request, env) {
    try {
      return await routeRequest(request, env);
    } catch (err) {
      console.error("Unhandled worker error:", err);
      const isAdminRoute = new URL(request.url).pathname.startsWith("/api/admin/");
      return json(
        {
          error: isAdminRoute
            ? `Internal error: ${err.message}`
            : "Internal server error",
        },
        500,
        { publicCors: false },
      );
    }
  },

  // Cron Trigger (0 0 * * *): revokes expired licenses and backs up D1 to Telegram
  async scheduled(event, env, ctx) {
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE licenses
       SET status = 'revoked'
       WHERE status = 'active'
         AND expires_at IS NOT NULL
         AND expires_at < ?`,
    )
      .bind(nowIso)
      .run();

    ctx.waitUntil(
      backupD1ToTelegram(env).catch((err) =>
        console.error("D1_BACKUP_CRON_ERROR", err.message),
      ),
    );
  },
};

function isLicenseApiPath(path) {
  return (
    path === "/health" ||
    /^\/(?:api\/)?(?:v1\/)?licenses?(?:\/|$)/i.test(path) ||
    /^\/(activate|validate|deactivate|revoke)$/i.test(path)
  );
}

async function routeRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  const publicCors = isLicenseApiPath(path);

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(publicCors) });
  }

  // Headless root & healthcheck (no public HTML page)
  if (method === "GET" && (path === "/" || path === "/health")) {
    return json(
      { ok: true, service: BRAND.serviceName, mode: "headless-api" },
      200,
      { publicCors: true },
    );
  }

  // Inbound webhook from Payments (pagos.dennis.gt)
  if (
    method === "POST" &&
    (path === "/api/webhooks/payments" || path === "/webhooks/payments")
  ) {
    return handlePaymentsWebhook(request, env);
  }

  // QuetzalMail License API (activate, validate, deactivate)
  const activationIdMatch = path.match(
    /^(?:\/api\/v1\/licenses?|\/v1\/licenses?|\/api\/licenses?|\/licenses?)\/(?:activations?|instances?)\/([^/]+)(?:\/deactivate)?$/i,
  );
  if (activationIdMatch && (method === "DELETE" || method === "POST")) {
    return handleLicenseApi(
      "deactivate",
      request,
      env,
      decodeURIComponent(activationIdMatch[1]),
    );
  }

  const licenseMatch = path.match(
    /^(?:\/api\/v1\/licenses?|\/v1\/licenses?|\/api\/licenses?|\/licenses?)?\/(activate|validate|deactivate|revoke)$/i,
  );
  if (
    licenseMatch &&
    (method === "POST" ||
      (method === "DELETE" &&
        ["deactivate", "revoke"].includes(licenseMatch[1].toLowerCase())))
  ) {
    const action =
      licenseMatch[1].toLowerCase() === "revoke"
        ? "deactivate"
        : licenseMatch[1].toLowerCase();
    return handleLicenseApi(action, request, env);
  }

  // Headless Admin API (Bearer ADMIN_TOKEN — no HTML panel)
  if (path.startsWith("/api/admin/")) {
    if (!isAdminAuthorized(request, env)) {
      return json({ error: "Unauthorized" }, 401, { publicCors: false });
    }
    if (method === "GET" && path === "/api/admin/overview") {
      return handleAdminOverview(env);
    }
    if (method === "POST" && path === "/api/admin/licenses") {
      return handleAdminCreateLicense(request, env);
    }
    if (method === "POST" && path === "/api/admin/licenses/revoke") {
      return handleAdminToggleLicenseStatus(request, env);
    }
    if (method === "POST" && path === "/api/admin/backup-d1") {
      const result = await backupD1ToTelegram(env);
      return json(result, result.ok ? 200 : 500, { publicCors: false });
    }
  }

  return json({ error: "Not found" }, 404, { publicCors: false });
}

// ============================================================================
// 1. PAYMENTS WEBHOOK RECEIVER (HMAC-SHA256 from pagos.dennis.gt)
// ============================================================================

async function verifyPaymentsSignature(headers, rawBody, secret) {
  const sigHeader = headers.get("x-payments-signature") || "";
  if (!sigHeader || !secret) return false;

  let timestamp = "";
  let providedSig = "";
  for (const part of sigHeader.split(",")) {
    const [k, v] = part.split("=").map((s) => s.trim());
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) providedSig = v;
  }
  if (!timestamp || !providedSig) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const expected = await hmacSha256Hex(`${timestamp}.${rawBody}`, secret);
  return timingSafeEqual(providedSig.toLowerCase(), expected.toLowerCase());
}

function resolvePlanFromPaymentsData(data) {
  const extId = String(data.externalProductId || "").trim().toLowerCase();
  const planRaw = String(data.licensePlan || "").trim().toLowerCase();

  if (COMPAT_PRODUCT_IDS.team.includes(extId) || planRaw === "team") {
    return "team";
  }
  if (COMPAT_PRODUCT_IDS.pro.includes(extId) || planRaw === "pro") {
    return "pro";
  }
  return null;
}

async function handlePaymentsWebhook(request, env) {
  const rawBody = await request.text();

  if (!env.PAYMENTS_WEBHOOK_SECRET) {
    return json(
      { error: "PAYMENTS_WEBHOOK_SECRET not configured in Worker." },
      500,
      { publicCors: false },
    );
  }

  const validSig = await verifyPaymentsSignature(
    request.headers,
    rawBody,
    env.PAYMENTS_WEBHOOK_SECRET,
  );
  if (!validSig) {
    return json({ error: "Invalid X-Payments-Signature." }, 401, {
      publicCors: false,
    });
  }

  let envelope;
  try {
    envelope = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid JSON payload." }, 400, { publicCors: false });
  }

  const eventType = String(
    envelope.event || request.headers.get("x-payments-event") || "",
  ).trim();
  const eventId = String(
    envelope.id ||
      request.headers.get("x-payments-delivery") ||
      (await sha256Hex(rawBody)),
  );
  const data = envelope.data && typeof envelope.data === "object" ? envelope.data : {};
  const nowIso = new Date().toISOString();

  // Idempotency guard
  const inserted = await env.DB.prepare(
    `INSERT OR IGNORE INTO webhook_events (event_id, provider, event_type, processed_at)
     VALUES (?, 'payments', ?, ?)`,
  )
    .bind(eventId, eventType || "unknown", nowIso)
    .run();

  if (inserted.meta && inserted.meta.changes === 0) {
    return json({ received: true, duplicate: true }, 200, { publicCors: false });
  }

  try {
    if (eventType === "order.paid") {
      const plan = resolvePlanFromPaymentsData(data);
      if (!plan) {
        // Ignore non-QuetzalMail products (e.g., Payments Pro or other store products)
        return json(
          { received: true, ignored: "not_a_quetzalmail_product" },
          200,
          { publicCors: false },
        );
      }

      const orderId = String(data.orderId || crypto.randomUUID());
      const customerEmail = String(data.customerEmail || "")
        .trim()
        .toLowerCase();
      const seatLimit =
        plan === "team"
          ? null
          : Number.isInteger(Number(data.seatLimit)) && Number(data.seatLimit) > 0
            ? Number(data.seatLimit)
            : PRO_MIN_SEATS;
      const currency = String(data.currency || "GTQ").toUpperCase();
      const amountCents = Number(data.totalCents || 0);
      const isSubscription =
        data.pricingModel === "subscription" || Boolean(data.subscriptionId);
      const billingMode = !isSubscription
        ? "lifetime"
        : String(data.billingInterval || "").toLowerCase() === "year"
          ? "yearly"
          : "monthly";
      const expiresAt = computeExpirationIso(
        billingMode,
        data.currentPeriodEnd || null,
      );
      const productId = PRODUCT_IDS[plan];

      // Preserve the exact QM-... key issued by Payments so buyer & Worker match 1:1
      const licenseKey =
        typeof data.licenseKey === "string" && data.licenseKey.trim().length > 0
          ? data.licenseKey.trim()
          : generateLicenseKey(plan);

      const existingLicense = await env.DB.prepare(
        `SELECT id FROM licenses WHERE UPPER(TRIM(license_key)) = UPPER(?) OR order_id = ?`,
      )
        .bind(licenseKey, orderId)
        .first();

      let licenseId = existingLicense ? existingLicense.id : null;

      if (!existingLicense) {
        const note = `Emitida vía Payments (${data.gatewayProvider || "payments"}, ${billingMode}, ${currency} ${(amountCents / 100).toFixed(2)}, orden ${data.orderNumber || orderId})`;
        const insLic = await env.DB.prepare(
          `INSERT INTO licenses (
            license_key, plan, product_id, seat_limit, status, customer_email,
            notes, expires_at, billing_mode, subscription_id, order_id, created_at
          ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            licenseKey,
            plan,
            productId,
            seatLimit,
            customerEmail || null,
            note,
            expiresAt,
            billingMode,
            data.subscriptionId || null,
            orderId,
            nowIso,
          )
          .run();
        licenseId = insLic.meta ? insLic.meta.last_row_id : null;
      }

      // Mirror order in D1 (best-effort if orders table exists)
      try {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO orders (
            id, provider, payment_id, subscription_id, plan, billing_mode,
            seat_limit, currency, amount_cents, customer_email, status,
            license_id, created_at, updated_at
          ) VALUES (?, 'payments', ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)`,
        )
          .bind(
            orderId,
            data.orderNumber || orderId,
            data.subscriptionId || null,
            plan,
            billingMode,
            seatLimit,
            currency,
            amountCents,
            customerEmail,
            licenseId,
            nowIso,
            nowIso,
          )
          .run();
      } catch (err) {
        console.log("ORDERS_MIRROR_SKIP", err.message);
      }

      if (String(env.SEND_CUSTOMER_EMAIL || "").toLowerCase() === "true" && customerEmail) {
        await sendLicenseEmail(env, {
          to: customerEmail,
          licenseKey,
          plan,
          seatLimit,
        });
      }

      await notifyAdmin(env, {
        emoji: "💰",
        title: "Licencia QuetzalMail registrada desde Payments",
        lines: [
          { label: "Plan", value: `${BRAND.name} ${plan.toUpperCase()}` },
          { label: "Cuentas", value: seatLimit === null ? "Ilimitadas" : String(seatLimit) },
          { label: "Pasarela", value: data.gatewayProvider || "payments" },
          { label: "Monto", value: `${currency} ${(amountCents / 100).toFixed(2)}` },
          { label: "Cliente", value: customerEmail || "Sin correo" },
          { label: "Licencia", value: licenseKey },
          { label: "Orden", value: data.orderNumber || orderId },
        ],
      });
    } else if (eventType === "order.refunded") {
      if (data.licenseKey) {
        await env.DB.prepare(
          `UPDATE licenses SET status = 'revoked' WHERE UPPER(TRIM(license_key)) = UPPER(?)`,
        )
          .bind(String(data.licenseKey).trim())
          .run();
      } else if (data.orderId) {
        await env.DB.prepare(`UPDATE licenses SET status = 'revoked' WHERE order_id = ?`)
          .bind(String(data.orderId))
          .run();
      }

      await notifyAdmin(env, {
        emoji: "🔴",
        title: "Licencia revocada por reembolso (Payments)",
        lines: [
          { label: "Orden", value: data.orderNumber || data.orderId || "N/A" },
          { label: "Licencia", value: data.licenseKey || "N/A" },
          { label: "Estado", value: data.status || "refunded" },
        ],
      });
    } else if (eventType === "subscription.cancelled") {
      const subId = data.subscriptionId || data.gatewaySubscriptionId;
      let revokedImmediately = false;
      if (subId) {
        const lic = await env.DB.prepare(
          `SELECT id, expires_at FROM licenses WHERE subscription_id = ? ORDER BY created_at DESC LIMIT 1`,
        )
          .bind(String(subId))
          .first();

        // Respect remaining paid period: if expires_at is in the future, let the daily Cron revoke it at expiry
        const effectiveExpiresAt =
          (lic && lic.expires_at) || data.currentPeriodEnd || null;
        const hasRemainingPaidPeriod = Boolean(
          effectiveExpiresAt && effectiveExpiresAt > nowIso,
        );

        if (lic && hasRemainingPaidPeriod) {
          if (!lic.expires_at && data.currentPeriodEnd) {
            await env.DB.prepare(
              `UPDATE licenses SET expires_at = ? WHERE id = ?`,
            )
              .bind(String(data.currentPeriodEnd), lic.id)
              .run();
          }
        } else {
          await env.DB.prepare(
            `UPDATE licenses SET status = 'revoked' WHERE subscription_id = ?`,
          )
            .bind(String(subId))
            .run();
          revokedImmediately = true;
        }
      }

      await notifyAdmin(env, {
        emoji: "🟠",
        title: "Suscripción cancelada (Payments)",
        lines: [
          { label: "Suscripción", value: subId || "N/A" },
          { label: "Cliente", value: data.customerEmail || "N/A" },
          {
            label: "Acción",
            value: revokedImmediately
              ? "Revocada de inmediato"
              : "Activa hasta fin del periodo pagado (Cron la revocará)",
          },
        ],
      });
    }
  } catch (err) {
    await env.DB.prepare(`DELETE FROM webhook_events WHERE event_id = ?`)
      .bind(eventId)
      .run();
    throw err;
  }

  return json({ received: true, eventType, eventId }, 200, { publicCors: false });
}

// ============================================================================
// 2. QUETZALMAIL LICENSE API (/api/v1/licenses/activate|validate|deactivate)
//    Supports BOTH licenseKey AND licenseKeyHash (SHA-256 24h revalidation)
// ============================================================================

async function findLicenseByKeyOrHash(env, licenseKey, licenseKeyHash, instanceId) {
  if (licenseKey) {
    return env.DB.prepare(
      `SELECT * FROM licenses WHERE UPPER(TRIM(license_key)) = UPPER(?)`,
    )
      .bind(licenseKey)
      .first();
  }

  if (licenseKeyHash) {
    const targetHash = licenseKeyHash.toLowerCase();
    // Fast path: check license bound to instanceId first
    if (instanceId) {
      const byInst = await env.DB.prepare(
        `SELECT * FROM licenses WHERE instance_id = ?`,
      )
        .bind(instanceId)
        .first();
      if (byInst) {
        const h1 = await sha256Hex(String(byInst.license_key).trim());
        const h2 = await sha256Hex(String(byInst.license_key).trim().toUpperCase());
        if (h1 === targetHash || h2 === targetHash) return byInst;
      }
    }
    // Fallback scan across active licenses
    const all = await env.DB.prepare(`SELECT * FROM licenses`).all();
    for (const row of all.results || []) {
      const h1 = await sha256Hex(String(row.license_key).trim());
      const h2 = await sha256Hex(String(row.license_key).trim().toUpperCase());
      if (h1 === targetHash || h2 === targetHash) return row;
    }
    return null;
  }

  if (instanceId) {
    return env.DB.prepare(`SELECT * FROM licenses WHERE instance_id = ?`)
      .bind(instanceId)
      .first();
  }

  return null;
}

async function handleLicenseApi(action, request, env, pathInstanceId = "") {
  let body = {};
  const rawText = await request.text();
  if (rawText.trim()) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return json({ valid: false, state: "invalid", error: "Invalid JSON body" }, 400, {
        publicCors: true,
      });
    }
  } else if (action !== "deactivate") {
    return json({ valid: false, state: "invalid", error: "Empty JSON body" }, 400, {
      publicCors: true,
    });
  }

  const url = new URL(request.url);
  const licenseKey = String(
    body.licenseKey ||
      body.license_key ||
      body.key ||
      url.searchParams.get("licenseKey") ||
      "",
  ).trim();
  const licenseKeyHash = String(
    body.licenseKeyHash || body.license_key_hash || "",
  ).trim();
  const rawInstanceId = String(
    body.instanceId ||
      body.instance_id ||
      body.activationId ||
      body.activation_id ||
      pathInstanceId ||
      url.searchParams.get("instanceId") ||
      "",
  ).trim();
  const instanceUrl =
    String(body.instanceUrl || body.instance_url || "").trim() || null;
  const appVersion =
    String(body.appVersion || body.app_version || "").trim() || null;
  const rawRequestedProductId = String(
    body.productId || body.product_id || "",
  ).trim();
  const requestedProductId = rawRequestedProductId.toLowerCase();

  if (
    !licenseKey &&
    !licenseKeyHash &&
    !(action === "deactivate" && rawInstanceId)
  ) {
    return json(
      { valid: false, state: "invalid", error: "Missing licenseKey" },
      400,
      { publicCors: true },
    );
  }

  const license = await findLicenseByKeyOrHash(
    env,
    licenseKey,
    licenseKeyHash,
    rawInstanceId,
  );

  const isTeamRequest = COMPAT_PRODUCT_IDS.team.includes(requestedProductId);
  const fallbackPlan = isTeamRequest ? "team" : "pro";
  const fallbackProductId = rawRequestedProductId || PRODUCT_IDS[fallbackPlan];

  if (!license) {
    if (action === "deactivate") {
      return json(
        {
          ok: true,
          deactivated: true,
          valid: false,
          state: "deactivated",
          instanceId: rawInstanceId || "",
          productId: fallbackProductId,
          plan: fallbackPlan,
          features: [],
          seatLimit: null,
        },
        200,
        { publicCors: true },
      );
    }
    return json(
      {
        valid: false,
        state: "invalid",
        instanceId: rawInstanceId || "",
        productId: fallbackProductId,
        plan: fallbackPlan,
        features: [],
        seatLimit: null,
      },
      200,
      { publicCors: true },
    );
  }

  const plan = license.plan === "team" ? "team" : "pro";
  const productId = PRODUCT_IDS[plan];
  const allowedProductIds = [
    ...COMPAT_PRODUCT_IDS[plan],
    String(license.product_id || "").trim().toLowerCase(),
  ].filter(Boolean);

  const responseProductId =
    rawRequestedProductId && allowedProductIds.includes(requestedProductId)
      ? rawRequestedProductId
      : productId;

  const features = PLAN_FEATURES[plan];
  const parsedSeats = Number(license.seat_limit);
  const seatLimit =
    plan === "team"
      ? null
      : Number.isInteger(parsedSeats) && parsedSeats >= 0
        ? parsedSeats
        : PRO_MIN_SEATS;
  const instanceId =
    rawInstanceId ||
    license.instance_id ||
    (action === "activate" ? crypto.randomUUID() : "");
  const nowIso = new Date().toISOString();

  if (action === "deactivate") {
    await env.DB.prepare(
      `UPDATE licenses SET instance_id = NULL, instance_url = NULL WHERE id = ?`,
    )
      .bind(license.id)
      .run();

    return json(
      {
        ok: true,
        deactivated: true,
        valid: false,
        state: "deactivated",
        instanceId,
        productId: rawRequestedProductId || responseProductId,
        plan,
        features,
        seatLimit,
      },
      200,
      { publicCors: true },
    );
  }

  if (requestedProductId && !allowedProductIds.includes(requestedProductId)) {
    return json(
      {
        valid: false,
        state: "invalid",
        instanceId,
        productId: responseProductId,
        plan,
        features: [],
        seatLimit,
      },
      200,
      { publicCors: true },
    );
  }

  const isExpired = Boolean(license.expires_at && license.expires_at < nowIso);
  if (isExpired) {
    if (license.status === "active") {
      await env.DB.prepare(`UPDATE licenses SET status = 'revoked' WHERE id = ?`)
        .bind(license.id)
        .run();
    }
    return json(
      {
        valid: false,
        state: "expired",
        instanceId,
        productId: responseProductId,
        plan,
        features: [],
        seatLimit,
      },
      200,
      { publicCors: true },
    );
  }

  if (license.status !== "active") {
    return json(
      {
        valid: false,
        state: "deactivated",
        instanceId,
        productId: responseProductId,
        plan,
        features: [],
        seatLimit,
      },
      200,
      { publicCors: true },
    );
  }

  if (action === "activate") {
    const sameServerUrl = Boolean(
      license.instance_url &&
        instanceUrl &&
        normalizeOrigin(license.instance_url) === normalizeOrigin(instanceUrl),
    );

    if (
      license.instance_id &&
      license.instance_id !== instanceId &&
      !sameServerUrl
    ) {
      return json(
        {
          valid: false,
          state: "invalid",
          error: "License key is already active on another instance",
          instanceId,
          productId: responseProductId,
          plan,
          features: [],
          seatLimit,
        },
        409,
        { publicCors: true },
      );
    }

    await env.DB.prepare(
      `UPDATE licenses
       SET instance_id = ?,
           instance_url = COALESCE(?, instance_url),
           app_version = COALESCE(?, app_version),
           activated_at = COALESCE(activated_at, ?),
           last_validated_at = ?
       WHERE id = ?`,
    )
      .bind(instanceId, instanceUrl, appVersion, nowIso, nowIso, license.id)
      .run();

    return json(
      {
        valid: true,
        state: "active",
        instanceId,
        productId: responseProductId,
        plan,
        features,
        seatLimit,
      },
      200,
      { publicCors: true },
    );
  }

  // action === "validate"
  if (
    license.instance_id &&
    rawInstanceId &&
    license.instance_id !== rawInstanceId
  ) {
    return json(
      {
        valid: false,
        state: "invalid",
        instanceId: rawInstanceId,
        productId: responseProductId,
        plan,
        features: [],
        seatLimit,
      },
      200,
      { publicCors: true },
    );
  }

  await env.DB.prepare(
    `UPDATE licenses
     SET instance_url = COALESCE(?, instance_url),
         app_version = COALESCE(?, app_version),
         last_validated_at = ?
     WHERE id = ?`,
  )
    .bind(instanceUrl, appVersion, nowIso, license.id)
    .run();

  return json(
    {
      valid: true,
      state: "active",
      instanceId,
      productId: responseProductId,
      plan,
      features,
      seatLimit,
    },
    200,
    { publicCors: true },
  );
}

// ============================================================================
// 3. HEADLESS ADMIN API (Bearer ADMIN_TOKEN)
// ============================================================================

function isAdminAuthorized(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  return Boolean(
    env.ADMIN_TOKEN && token && timingSafeEqual(token, env.ADMIN_TOKEN),
  );
}

async function handleAdminOverview(env) {
  const licenses = await env.DB.prepare(
    `SELECT id, license_key, plan, product_id, seat_limit, status, billing_mode,
            customer_email, notes, instance_id, instance_url, app_version,
            subscription_id, expires_at, activated_at, last_validated_at, created_at
     FROM licenses ORDER BY id DESC LIMIT 200`,
  ).all();
  return json({ licenses: licenses.results || [] }, 200, { publicCors: false });
}

async function handleAdminCreateLicense(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400, { publicCors: false });
  }
  const plan = body.plan === "team" ? "team" : "pro";
  const productId = String(body.productId || "").trim() || PRODUCT_IDS[plan];
  const rawSeats = Number(body.seatLimit);
  const seatLimit =
    plan === "team"
      ? null
      : Number.isInteger(rawSeats) && rawSeats >= 1
        ? rawSeats
        : PRO_MIN_SEATS;
  const email = String(body.customerEmail || "").trim().toLowerCase() || null;
  const notes = String(body.notes || "").trim() || null;
  const licenseKey = generateLicenseKey(plan);
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO licenses (
      license_key, plan, product_id, seat_limit, status, customer_email,
      notes, expires_at, billing_mode, created_at
    ) VALUES (?, ?, ?, ?, 'active', ?, ?, NULL, 'manual', ?)`,
  )
    .bind(licenseKey, plan, productId, seatLimit, email, notes, nowIso)
    .run();

  return json({ ok: true, licenseKey, plan, productId, seatLimit }, 200, {
    publicCors: false,
  });
}

async function handleAdminToggleLicenseStatus(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400, { publicCors: false });
  }
  const licenseKey = String(body.licenseKey || "").trim();
  const nextStatus = body.status === "active" ? "active" : "revoked";
  if (!licenseKey) {
    return json({ error: "Missing licenseKey" }, 400, { publicCors: false });
  }
  await env.DB.prepare(`UPDATE licenses SET status = ? WHERE license_key = ?`)
    .bind(nextStatus, licenseKey)
    .run();
  return json({ ok: true, licenseKey, status: nextStatus }, 200, {
    publicCors: false,
  });
}

// ============================================================================
// 4. UTILITIES, TELEGRAM ALERTS, D1 BACKUP & OPTIONAL EMAIL
// ============================================================================

function computeExpirationIso(billingMode, periodEndIso = null) {
  if (billingMode === "lifetime") return null;
  if (periodEndIso && Number.isFinite(Date.parse(periodEndIso))) {
    // Add 3 days grace period after billing cycle end
    const d = new Date(Date.parse(periodEndIso));
    d.setUTCDate(d.getUTCDate() + 3);
    return d.toISOString();
  }
  const d = new Date();
  if (billingMode === "yearly") {
    d.setUTCDate(d.getUTCDate() + 370);
  } else {
    d.setUTCDate(d.getUTCDate() + 33);
  }
  return d.toISOString();
}

function generateLicenseKey(plan) {
  const prefix = plan === "team" ? "QM-TEAM" : "QM-PRO";
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let raw = "";
  for (let i = 0; i < bytes.length; i++) {
    raw += chars[bytes[i] % chars.length];
  }
  return `${prefix}-${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 24)}`;
}

function normalizeOrigin(u) {
  try {
    return new URL(u).origin.toLowerCase();
  } catch {
    return String(u || "").trim().replace(/\/+$/, "").toLowerCase();
  }
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmacSha256Hex(payload, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function corsHeaders(publicCors = false) {
  return {
    "Access-Control-Allow-Origin": publicCors ? "*" : "https://licenses.dennis.gt",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Payments-Signature, X-Payments-Event, X-Payments-Delivery",
    ...(publicCors ? {} : { Vary: "Origin" }),
  };
}

function json(data, status = 200, { publicCors = false } = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...corsHeaders(publicCors),
    },
  });
}

async function sendTelegramAlert(env, htmlMessage) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return { ok: false, skipped: true };
  }
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text: htmlMessage,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      },
    );
    return { ok: res.ok, status: res.status };
  } catch (err) {
    console.error("TELEGRAM_ALERT_EXCEPTION", err.message);
    return { ok: false, error: err.message };
  }
}

async function notifyAdmin(env, { emoji, title, lines }) {
  const safeLines = (lines || []).filter(Boolean);
  const tgText = [
    `${emoji || "🔔"} <b>[${escapeHtml(BRAND.name)}] ${escapeHtml(title)}</b>`,
    "",
    ...safeLines.map(
      (l) => `<b>${escapeHtml(l.label)}:</b> ${escapeHtml(String(l.value ?? "—"))}`,
    ),
  ].join("\n");
  return sendTelegramAlert(env, tgText);
}

async function sendLicenseEmail(env, { to, licenseKey, plan, seatLimit }) {
  if (!env.RESEND_API_KEY || !to) return { ok: false, skipped: true };
  const fromAddress = env.LICENSE_FROM_EMAIL || BRAND.defaultFromEmail;
  const planName = plan === "team" ? "Team" : "Pro";
  const seatsText = plan === "team" ? "Ilimitadas" : `${seatLimit} cuentas`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [to],
      subject: `Tu licencia de ${BRAND.name} ${planName}`,
      text: `Tu licencia de ${BRAND.name} ${planName} (${seatsText}) está activa:\n\n${licenseKey}\n\nActívala en Settings -> Licenses.\nSoporte: ${BRAND.supportEmail}`,
    }),
  });
  return { ok: res.ok, status: res.status };
}

function sqlValue(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (Array.isArray(value) || value instanceof Uint8Array) {
    const hex = Array.from(value, (b) => b.toString(16).padStart(2, "0")).join("");
    return `X'${hex}'`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function backupD1ToTelegram(env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return { ok: false, skipped: true };
  }

  const { results: tables } = await env.DB.prepare(
    `SELECT name, sql FROM sqlite_master
     WHERE type = 'table'
       AND name NOT LIKE 'sqlite_%'
       AND name NOT LIKE '_cf_%'
       AND name != 'recovery_requests'
     ORDER BY name`,
  ).all();

  const lines = [`-- ${BRAND.name} D1 Backup (${new Date().toISOString()})`, ""];
  let totalRows = 0;

  for (const table of tables || []) {
    if (!table.sql) continue;
    const safeDdl = table.sql.replace(
      /^CREATE TABLE\s+(?!IF NOT EXISTS)/i,
      "CREATE TABLE IF NOT EXISTS ",
    );
    lines.push(`${safeDdl};`);

    const safeName = `"${table.name.replace(/"/g, '""')}"`;
    const { results: rows } = await env.DB.prepare(
      `SELECT * FROM ${safeName}`,
    ).all();
    totalRows += (rows || []).length;

    for (const row of rows || []) {
      const cols = Object.keys(row)
        .map((c) => `"${c.replace(/"/g, '""')}"`)
        .join(", ");
      const vals = Object.values(row).map(sqlValue).join(", ");
      lines.push(`INSERT OR REPLACE INTO ${safeName} (${cols}) VALUES (${vals});`);
    }
    lines.push("");
  }

  const stamp = new Date()
    .toISOString()
    .slice(0, 16)
    .replace("T", "_")
    .replace(":", "-");
  const filename = `${BRAND.serviceName}_${stamp}.sql`;

  const form = new FormData();
  form.append("chat_id", env.TELEGRAM_CHAT_ID);
  form.append(
    "caption",
    `🗄️ Backup D1 ${BRAND.name}\nTablas: ${(tables || []).length} | Registros: ${totalRows}`,
  );
  form.append(
    "document",
    new Blob([lines.join("\n")], { type: "application/sql" }),
    filename,
  );

  const res = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`,
    { method: "POST", body: form },
  );

  return { ok: res.ok, status: res.status, filename, tables: (tables || []).length, rows: totalRows };
}
