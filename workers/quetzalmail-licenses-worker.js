/**
 * QuetzalMail License Worker (Connected to Payments + Cloudflare D1)
 * Domain: https://licenses.dennis.gt
 *
 * No public storefront/checkout/legal pages (/buy, /success, /recover, /terms, etc. removed).
 * Includes:
 * - POST /api/webhooks/payments                 -> Receives signed HMAC-SHA256 sync webhooks from pagos.dennis.gt
 * - POST /api/v1/licenses/{activate|validate|deactivate} -> Serves QuetzalMail activations & 24h hash revalidation
 * - GET  /admin                                 -> Emergency Admin Panel (protected by ADMIN_TOKEN)
 * - GET  /buy|/recover|/terms|/refunds|/privacy -> Clean 302 redirect to pagos.dennis.gt
 * - GET  /health                                -> Healthcheck
 * - Cron (0 0 * * *)                            -> Revokes expired licenses & sends daily D1 SQL backup to Telegram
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
 * - SEND_CUSTOMER_EMAIL       (optional: defaults to "true" when RESEND_API_KEY is set; set "false" to disable)
 */

const BRAND = {
  name: "QuetzalMail",
  serviceName: "quetzalmail-licenses",
  licensesHost: "licenses.dennis.gt",
  logoPngUrl: "https://quetzalmail.dennis.gt/assets/quetzalmail-isotipo.png?v=2",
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

  // Headless root & healthcheck
  if (method === "GET" && (path === "/" || path === "/health")) {
    return json(
      { ok: true, service: BRAND.serviceName, mode: "headless-api" },
      200,
      { publicCors: true },
    );
  }

  // Clean redirects for legacy public links -> pagos.dennis.gt
  if (method === "GET") {
    const paymentsBase = String(
      env.PAYMENTS_APP_URL || "https://pagos.dennis.gt",
    ).replace(/\/+$/, "");

    if (path === "/buy") {
      const planParam = String(url.searchParams.get("plan") || "")
        .trim()
        .toLowerCase();
      const storeQuery = env.PAYMENTS_STORE_SLUG
        ? `?store=${encodeURIComponent(String(env.PAYMENTS_STORE_SLUG).trim())}`
        : "";
      if (planParam === "team") {
        const target =
          String(env.PAYMENTS_TEAM_URL || "").trim() ||
          `${paymentsBase}/buy/quetzalmail-team${storeQuery}`;
        return Response.redirect(target, 302);
      }
      if (planParam === "pro") {
        const target =
          String(env.PAYMENTS_PRO_URL || "").trim() ||
          `${paymentsBase}/buy/quetzalmail-pro${storeQuery}`;
        return Response.redirect(target, 302);
      }
      const fallbackStore = env.PAYMENTS_STORE_SLUG
        ? `${paymentsBase}/store/${encodeURIComponent(String(env.PAYMENTS_STORE_SLUG).trim())}`
        : `${paymentsBase}/`;
      return Response.redirect(fallbackStore, 302);
    }

    const redirectMap = {
      "/recover": `${paymentsBase}/portal#recover`,
      "/success": `${paymentsBase}/portal`,
      "/terms": `${paymentsBase}/terms`,
      "/refunds": `${paymentsBase}/refunds`,
      "/privacy": `${paymentsBase}/privacy`,
    };
    if (redirectMap[path]) {
      return Response.redirect(redirectMap[path], 302);
    }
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

  // Emergency Admin Panel ONLY (all public storefront/checkout/legal pages removed)
  if (method === "GET" && path === "/admin") {
    return html(renderAdminPage());
  }

  // Headless Admin API (Bearer ADMIN_TOKEN)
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
    if (method === "POST" && path === "/api/admin/licenses/update") {
      return handleAdminUpdateLicense(request, env);
    }
    if (method === "POST" && path === "/api/admin/licenses/reset") {
      return handleAdminResetInstance(request, env);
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
      const expiresAt =
        data.expiresAt && Number.isFinite(Date.parse(data.expiresAt))
          ? new Date(Date.parse(data.expiresAt)).toISOString()
          : computeExpirationIso(billingMode, data.currentPeriodEnd || null);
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

      if (String(env.SEND_CUSTOMER_EMAIL || "true").toLowerCase() !== "false" && customerEmail) {
        await sendLicenseEmail(env, {
          to: customerEmail,
          customerName: String(data.customerName || "").trim(),
          orderNumber: String(data.orderNumber || "").trim(),
          licenseKey,
          plan,
          seatLimit,
          billingMode,
          expiresAt,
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
    } else if (eventType === "subscription.renewed") {
      const subId = data.subscriptionId || data.gatewaySubscriptionId;
      let lic = null;
      if (data.licenseKey) {
        lic = await env.DB.prepare(
          `SELECT * FROM licenses WHERE UPPER(TRIM(license_key)) = UPPER(?)`,
        )
          .bind(String(data.licenseKey).trim())
          .first();
      }
      if (!lic && subId) {
        lic = await env.DB.prepare(
          `SELECT * FROM licenses WHERE subscription_id = ? ORDER BY created_at DESC LIMIT 1`,
        )
          .bind(String(subId))
          .first();
      }

      if (lic && lic.billing_mode !== "lifetime") {
        const mode =
          String(data.billingInterval || "").toLowerCase() === "year" ||
          lic.billing_mode === "yearly"
            ? "yearly"
            : "monthly";
        const nextExp =
          data.expiresAt && Number.isFinite(Date.parse(data.expiresAt))
            ? new Date(Date.parse(data.expiresAt)).toISOString()
            : computeExpirationIso(mode, lic.expires_at);

        await env.DB.prepare(
          `UPDATE licenses SET status = 'active', expires_at = ? WHERE id = ?`,
        )
          .bind(nextExp, lic.id)
          .run();

        await notifyAdmin(env, {
          emoji: "🔄",
          title: "Renovación confirmada (Payments)",
          lines: [
            { label: "Plan", value: `${BRAND.name} ${String(lic.plan || "pro").toUpperCase()}` },
            { label: "Cliente", value: lic.customer_email || data.customerEmail || "Sin correo" },
            { label: "Licencia", value: lic.license_key },
            { label: "Nueva vigencia", value: nextExp.slice(0, 10) },
          ],
        });
      }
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
    } else if (eventType === "license.created") {
      const plan = resolvePlanFromPaymentsData(data);
      if (!plan) {
        return json(
          { received: true, ignored: "not_a_quetzalmail_product" },
          200,
          { publicCors: false },
        );
      }

      const licenseKey =
        typeof data.licenseKey === "string" && data.licenseKey.trim().length > 0
          ? data.licenseKey.trim()
          : generateLicenseKey(plan);

      const existing = await env.DB.prepare(
        `SELECT id FROM licenses WHERE UPPER(TRIM(license_key)) = UPPER(?)`,
      )
        .bind(licenseKey)
        .first();

      if (!existing) {
        const customerEmail = String(data.customerEmail || "")
          .trim()
          .toLowerCase();
        const seatLimit =
          plan === "team"
            ? null
            : Number.isInteger(Number(data.seatLimit)) && Number(data.seatLimit) > 0
              ? Number(data.seatLimit)
              : PRO_MIN_SEATS;
        const expiresAt =
          data.expiresAt && Number.isFinite(Date.parse(data.expiresAt))
            ? new Date(Date.parse(data.expiresAt)).toISOString()
            : null;
        const billingMode = data.manual ? "manual" : "lifetime";
        const note = data.notes
          ? `Payments (${billingMode}): ${data.notes}`
          : `Emitida desde Payments (${data.orderNumber || data.orderId || "manual"})`;

        await env.DB.prepare(
          `INSERT INTO licenses (
            license_key, plan, product_id, seat_limit, status, customer_email,
            notes, expires_at, billing_mode, order_id, created_at
          ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            licenseKey,
            plan,
            PRODUCT_IDS[plan],
            seatLimit,
            customerEmail || null,
            note,
            expiresAt,
            billingMode,
            data.orderId || null,
            nowIso,
          )
          .run();

        if (data.manual) {
          if (
            String(env.SEND_CUSTOMER_EMAIL || "true").toLowerCase() !== "false" &&
            customerEmail
          ) {
            await sendLicenseEmail(env, {
              to: customerEmail,
              customerName: String(data.customerName || "").trim(),
              orderNumber: String(data.orderNumber || "").trim(),
              licenseKey,
              plan,
              seatLimit,
              billingMode,
              expiresAt,
            });
          }
          await notifyAdmin(env, {
            emoji: "🔑",
            title: "Licencia manual sincronizada desde Payments",
            lines: [
              { label: "Plan", value: `${BRAND.name} ${plan.toUpperCase()}` },
              {
                label: "Cuentas",
                value: seatLimit === null ? "Ilimitadas" : String(seatLimit),
              },
              { label: "Cliente", value: customerEmail || "Sin correo" },
              { label: "Licencia", value: licenseKey },
            ],
          });
        }
      }
    } else if (
      eventType === "license.revoked" ||
      eventType === "license.reactivated"
    ) {
      const nextStatus = eventType === "license.revoked" ? "revoked" : "active";
      if (data.licenseKey) {
        await env.DB.prepare(
          `UPDATE licenses SET status = ? WHERE UPPER(TRIM(license_key)) = UPPER(?)`,
        )
          .bind(nextStatus, String(data.licenseKey).trim())
          .run();
      }
      await notifyAdmin(env, {
        emoji: nextStatus === "revoked" ? "⛔" : "✅",
        title:
          nextStatus === "revoked"
            ? "Licencia revocada desde Payments"
            : "Licencia reactivada desde Payments",
        lines: [
          { label: "Licencia", value: data.licenseKey || "N/A" },
          { label: "Cliente", value: data.customerEmail || "N/A" },
        ],
      });
    } else if (eventType === "license.updated") {
      if (data.licenseKey) {
        const keyClean = String(data.licenseKey).trim();
        const existing = await env.DB.prepare(
          `SELECT id, plan, seat_limit, expires_at FROM licenses WHERE UPPER(TRIM(license_key)) = UPPER(?)`,
        )
          .bind(keyClean)
          .first();

        if (existing) {
          const nextSeats =
            data.seatLimit === null
              ? null
              : Number.isInteger(Number(data.seatLimit)) && Number(data.seatLimit) > 0
                ? Number(data.seatLimit)
                : existing.seat_limit;
          const nextExpires =
            data.expiresAt === undefined
              ? existing.expires_at
              : data.expiresAt === null
                ? null
                : new Date(Date.parse(data.expiresAt)).toISOString();

          if (data.resetInstances) {
            await env.DB.prepare(
              `UPDATE licenses
               SET seat_limit = ?, expires_at = ?, instance_id = NULL, instance_url = NULL
               WHERE id = ?`,
            )
              .bind(nextSeats, nextExpires, existing.id)
              .run();
          } else {
            await env.DB.prepare(
              `UPDATE licenses SET seat_limit = ?, expires_at = ? WHERE id = ?`,
            )
              .bind(nextSeats, nextExpires, existing.id)
              .run();
          }
        }
      }
    } else if (eventType === "license.recovery_requested") {
      const targetEmail = String(data.customerEmail || "")
        .trim()
        .toLowerCase();
      const customerName = String(data.customerName || "").trim();
      if (targetEmail) {
        const d1Rows = await env.DB.prepare(
          `SELECT license_key, plan, seat_limit, billing_mode, expires_at, order_id
           FROM licenses
           WHERE LOWER(TRIM(customer_email)) = ?
             AND status = 'active'
           ORDER BY id DESC
           LIMIT 50`,
        )
          .bind(targetEmail)
          .all();

        const byKey = new Map();
        for (const item of Array.isArray(data.licenses) ? data.licenses : []) {
          if (item && item.licenseKey) {
            byKey.set(String(item.licenseKey).trim().toUpperCase(), {
              plan: String(item.licensePlan || "").toLowerCase() === "team" ? "team" : "pro",
              productName: item.productName || BRAND.name,
              licenseKey: String(item.licenseKey).trim(),
              orderNumber: item.orderNumber || "",
              billingMode: item.billingMode || (item.expiresAt ? "monthly" : "lifetime"),
              seatLimit: item.seatLimit ?? null,
              expiresAt: item.expiresAt ?? null,
            });
          }
        }
        for (const row of d1Rows.results || []) {
          const k = String(row.license_key || "").trim().toUpperCase();
          if (k && !byKey.has(k)) {
            byKey.set(k, {
              plan: row.plan === "team" ? "team" : "pro",
              productName: `${BRAND.name} ${row.plan === "team" ? "Team" : "Pro"}`,
              licenseKey: String(row.license_key).trim(),
              orderNumber: row.order_id || "",
              billingMode: row.billing_mode || (row.expires_at ? "monthly" : "lifetime"),
              seatLimit: row.seat_limit ?? null,
              expiresAt: row.expires_at ?? null,
            });
          }
        }

        const merged = Array.from(byKey.values());
        if (merged.length > 0) {
          await sendRecoveryEmail(env, {
            to: targetEmail,
            customerName,
            licenses: merged,
          });
        }
      }
    } else if (eventType === "auth.password_reset_requested") {
      const targetEmail = String(data.email || "").trim().toLowerCase();
      const resetUrl = String(data.resetUrl || "").trim();
      const userName = String(data.name || "").trim();
      const appName = String(data.appName || BRAND.name).trim();
      if (targetEmail && resetUrl) {
        await sendPasswordResetEmail(env, {
          to: targetEmail,
          name: userName,
          resetUrl,
          appName,
        });
      }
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
  const expected = String(env.ADMIN_TOKEN || "").trim();
  return Boolean(expected && token && timingSafeEqual(token, expected));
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

async function handleAdminUpdateLicense(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400, { publicCors: false });
  }
  const licenseKey = String(body.licenseKey || "").trim();
  if (!licenseKey) {
    return json({ error: "Missing licenseKey" }, 400, { publicCors: false });
  }
  const seatLimit =
    body.seatLimit === null || body.seatLimit === ""
      ? null
      : Number.isInteger(Number(body.seatLimit)) && Number(body.seatLimit) >= 1
        ? Number(body.seatLimit)
        : null;
  const expiresAt =
    body.expiresAt && Number.isFinite(Date.parse(body.expiresAt))
      ? new Date(Date.parse(body.expiresAt)).toISOString()
      : null;

  await env.DB.prepare(
    `UPDATE licenses SET seat_limit = ?, expires_at = ? WHERE license_key = ?`,
  )
    .bind(seatLimit, expiresAt, licenseKey)
    .run();
  return json({ ok: true, licenseKey, seatLimit, expiresAt }, 200, {
    publicCors: false,
  });
}

async function handleAdminResetInstance(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400, { publicCors: false });
  }
  const licenseKey = String(body.licenseKey || "").trim();
  if (!licenseKey) {
    return json({ error: "Missing licenseKey" }, 400, { publicCors: false });
  }
  await env.DB.prepare(
    `UPDATE licenses SET instance_id = NULL, instance_url = NULL WHERE license_key = ?`,
  )
    .bind(licenseKey)
    .run();
  return json({ ok: true, licenseKey, reset: true }, 200, {
    publicCors: false,
  });
}

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    },
  });
}

function renderAdminPage() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>QuetzalMail Licenses — Admin de Emergencia</title>
<style>
  :root{--bg:#0b1220;--card:#111a2e;--border:#23314d;--text:#e6edf7;--muted:#8fa3bf;--accent:#14b8a6;--danger:#ef4444;--ok:#22c55e;--warn:#f59e0b}
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);padding:24px}
  .wrap{max-width:1100px;margin:0 auto}
  .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:18px;margin-bottom:18px}
  h1{margin:0 0 4px;font-size:20px} .muted{color:var(--muted);font-size:13px}
  input,select,button{font:inherit;border-radius:10px;border:1px solid var(--border);padding:8px 11px;background:#0b1324;color:var(--text)}
  button{cursor:pointer;font-weight:600;background:#1c2944} button:hover{filter:brightness(1.12)}
  .btn-primary{background:var(--accent);color:#042f2e;border:none}
  .btn-danger{background:var(--danger);color:#fff;border:none}
  .btn-ok{background:var(--ok);color:#052e16;border:none}
  .btn-warn{background:var(--warn);color:#271500;border:none}
  .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--border);vertical-align:top}
  th{color:var(--muted);font-size:11px;text-transform:uppercase}
  .badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700}
  .b-active{background:#052e16;color:#4ade80} .b-revoked{background:#450a0a;color:#f87171}
  code{font-family:ui-monospace,monospace;font-size:12px;background:#080e1c;padding:2px 6px;border-radius:6px}
  #msg{margin:10px 0;font-size:13px;color:#5eead4}
  .hidden{display:none}
</style>
</head>
<body>
<div class="wrap">
  <div class="card row" style="justify-content:space-between">
    <div>
      <h1>🔑 QuetzalMail Licenses — Panel Admin (D1 Edge)</h1>
      <div class="muted">Sincronizado con pagos.dennis.gt · Disponible incluso si el VPS está fuera de línea</div>
    </div>
    <div id="topActions" class="row hidden">
      <button onclick="runBackup()">🗄️ Backup D1 a Telegram</button>
      <button onclick="loadAll()">↻ Recargar</button>
      <button onclick="logout()">Salir</button>
    </div>
  </div>

  <div id="loginBox" class="card">
    <form onsubmit="login(event)" class="row">
      <input id="tok" type="password" placeholder="ADMIN_TOKEN" required style="min-width:280px" />
      <button type="submit" class="btn-primary">Entrar</button>
    </form>
    <div id="loginErr" style="margin-top:10px;font-size:13px;color:#f87171"></div>
  </div>

  <div id="app" class="hidden">
    <div id="msg"></div>

    <div class="card">
      <h3 style="margin:0 0 12px;font-size:15px">Emitir licencia manual en D1</h3>
      <form onsubmit="createLic(event)" class="grid">
        <select id="cPlan"><option value="pro">QuetzalMail Pro</option><option value="team">QuetzalMail Team</option></select>
        <input id="cEmail" type="email" placeholder="cliente@dominio.gt" />
        <input id="cSeats" type="number" min="1" placeholder="Cuentas (ej. 8, vacío=∞)" />
        <input id="cNotes" placeholder="Nota (cortesía, emergencia...)" />
        <button type="submit" class="btn-primary">+ Generar QM-...</button>
      </form>
    </div>

    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:12px">
        <strong id="countLabel">Licencias</strong>
        <input id="q" oninput="renderRows()" placeholder="Buscar clave, correo, instancia..." style="min-width:260px" />
      </div>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Estado / Plan</th>
              <th>Clave &amp; Cliente</th>
              <th>Instancia activa</th>
              <th>Asientos / Vence</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody id="tbody"></tbody>
        </table>
      </div>
    </div>
  </div>
</div>

<script>
let LICENSES = [];
const getTok = () => sessionStorage.getItem("qm_admin_tok") || "";

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + getTok(), ...(opts.headers || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}

function setMsg(t) { document.getElementById("msg").textContent = t; }

async function login(e) {
  e.preventDefault();
  document.getElementById("loginErr").textContent = "";
  sessionStorage.setItem("qm_admin_tok", document.getElementById("tok").value.trim());
  try {
    await loadAll();
    document.getElementById("loginBox").classList.add("hidden");
    document.getElementById("app").classList.remove("hidden");
    document.getElementById("topActions").classList.remove("hidden");
  } catch (err) {
    sessionStorage.removeItem("qm_admin_tok");
    document.getElementById("loginErr").textContent = "Error al iniciar sesión: " + err.message;
  }
}

function logout() {
  sessionStorage.removeItem("qm_admin_tok");
  location.reload();
}

async function loadAll() {
  const data = await api("/api/admin/overview");
  LICENSES = data.licenses || [];
  renderRows();
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

function renderRows() {
  const q = (document.getElementById("q").value || "").toLowerCase().trim();
  const rows = LICENSES.filter(l => !q ||
    (l.license_key || "").toLowerCase().includes(q) ||
    (l.customer_email || "").toLowerCase().includes(q) ||
    (l.instance_url || "").toLowerCase().includes(q) ||
    (l.notes || "").toLowerCase().includes(q)
  );
  document.getElementById("countLabel").textContent = "Licencias (" + rows.length + ")";
  document.getElementById("tbody").innerHTML = rows.map((l, idx) => {
    const active = l.status === "active";
    const keySafe = esc(l.license_key);
    return "<tr>" +
      "<td><span class='badge " + (active ? "b-active" : "b-revoked") + "'>" + esc(l.status) + "</span><br><small class='muted'>" + esc((l.plan || "").toUpperCase()) + " · " + esc(l.billing_mode || "-") + "</small></td>" +
      "<td><code>" + keySafe + "</code><br><small class='muted'>" + esc(l.customer_email || "Sin correo") + (l.notes ? " · " + esc(l.notes) : "") + "</small></td>" +
      "<td>" + (l.instance_url ? esc(l.instance_url) : "<span class='muted'>Sin activar</span>") + (l.app_version ? "<br><small class='muted'>v" + esc(l.app_version) + "</small>" : "") + "</td>" +
      "<td>" + (l.seat_limit == null ? "∞" : esc(l.seat_limit)) + "<br><small class='muted'>" + (l.expires_at ? esc(l.expires_at.slice(0,10)) : "Vitalicia") + "</small></td>" +
      "<td class='row'>" +
        "<button data-act='edit' data-key='" + keySafe + "'>Editar</button>" +
        "<button class='btn-warn' data-act='reset' data-key='" + keySafe + "'>Liberar</button>" +
        (active
          ? "<button class='btn-danger' data-act='revoke' data-key='" + keySafe + "'>Revocar</button>"
          : "<button class='btn-ok' data-act='activate' data-key='" + keySafe + "'>Reactivar</button>") +
      "</td></tr>";
  }).join("");
}

document.getElementById("tbody").addEventListener("click", (ev) => {
  const btn = ev.target.closest("button[data-act]");
  if (!btn) return;
  const act = btn.getAttribute("data-act");
  const key = btn.getAttribute("data-key");
  const row = LICENSES.find(x => x.license_key === key);
  if (!key) return;
  if (act === "edit") editLic(key, row ? row.seat_limit : null, row ? (row.expires_at || "") : "");
  else if (act === "reset") resetInst(key);
  else if (act === "revoke") toggleStatus(key, "revoked");
  else if (act === "activate") toggleStatus(key, "active");
});

async function createLic(e) {
  e.preventDefault();
  const plan = document.getElementById("cPlan").value;
  const customerEmail = document.getElementById("cEmail").value.trim();
  const rawSeats = document.getElementById("cSeats").value.trim();
  const notes = document.getElementById("cNotes").value.trim();
  const res = await api("/api/admin/licenses", {
    method: "POST",
    body: JSON.stringify({ plan, customerEmail, seatLimit: rawSeats ? Number(rawSeats) : null, notes })
  });
  setMsg("Licencia creada: " + res.licenseKey);
  document.getElementById("cEmail").value = "";
  document.getElementById("cSeats").value = "";
  document.getElementById("cNotes").value = "";
  await loadAll();
}

async function toggleStatus(licenseKey, status) {
  await api("/api/admin/licenses/revoke", { method: "POST", body: JSON.stringify({ licenseKey, status }) });
  setMsg("Estado actualizado (" + status + "): " + licenseKey);
  await loadAll();
}

async function resetInst(licenseKey) {
  await api("/api/admin/licenses/reset", { method: "POST", body: JSON.stringify({ licenseKey }) });
  setMsg("Instancia liberada: " + licenseKey);
  await loadAll();
}

async function editLic(licenseKey, curSeats, curExp) {
  const s = prompt("Nuevo límite de cuentas (vacío = ilimitado):", curSeats == null ? "" : String(curSeats));
  if (s === null) return;
  const exp = prompt("Nueva fecha de vencimiento YYYY-MM-DD (vacío = vitalicia):", curExp ? curExp.slice(0, 10) : "");
  if (exp === null) return;
  await api("/api/admin/licenses/update", {
    method: "POST",
    body: JSON.stringify({
      licenseKey,
      seatLimit: s.trim() ? Number(s.trim()) : null,
      expiresAt: exp.trim() ? exp.trim() + "T23:59:59.000Z" : null
    })
  });
  setMsg("Licencia actualizada: " + licenseKey);
  await loadAll();
}

async function runBackup() {
  setMsg("Generando backup D1...");
  const res = await api("/api/admin/backup-d1", { method: "POST" });
  setMsg("Backup enviado a Telegram: " + (res.filename || "OK") + " (" + res.rows + " registros)");
}

if (getTok()) {
  loadAll().then(() => {
    document.getElementById("loginBox").classList.add("hidden");
    document.getElementById("app").classList.remove("hidden");
    document.getElementById("topActions").classList.remove("hidden");
  }).catch(() => sessionStorage.removeItem("qm_admin_tok"));
}
</script>
</body>
</html>`;
}

// ============================================================================
// 4. UTILITIES, TELEGRAM ALERTS, D1 BACKUP & OPTIONAL EMAIL
// ============================================================================

function computeExpirationIso(billingMode, baseOrPeriodEndIso = null) {
  if (billingMode === "lifetime") return null;
  const nowMs = Date.now();
  const days = billingMode === "yearly" ? 368 : 33;
  if (baseOrPeriodEndIso && Number.isFinite(Date.parse(baseOrPeriodEndIso))) {
    const parsedMs = Date.parse(baseOrPeriodEndIso);
    const startMs = parsedMs > nowMs ? parsedMs : nowMs;
    return new Date(startMs + days * 24 * 60 * 60 * 1000).toISOString();
  }
  return new Date(nowMs + days * 24 * 60 * 60 * 1000).toISOString();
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

  const tasks = [sendTelegramAlert(env, tgText)];

  if (env.RESEND_API_KEY && env.ADMIN_ALERT_EMAIL) {
    const fromAddress = env.LICENSE_FROM_EMAIL || BRAND.defaultFromEmail;
    const textBody = [
      `[${BRAND.name}] ${title}`,
      "",
      ...safeLines.map((l) => `${l.label}: ${String(l.value ?? "—")}`),
    ].join("\n");

    tasks.push(
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [env.ADMIN_ALERT_EMAIL],
          subject: `${emoji || "🔔"} [${BRAND.name}] ${title}`,
          text: textBody,
        }),
      })
        .then((res) => ({ ok: res.ok, status: res.status }))
        .catch((err) => ({ ok: false, error: err.message })),
    );
  }

  return Promise.allSettled(tasks);
}

function formatEmailDate(isoStr) {
  if (!isoStr) return "Vitalicia (sin vencimiento)";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 10);
  const monthsEs = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d.getUTCDate()} ${monthsEs[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function buildEmailHeaderBrandHtml(brandName = BRAND.name) {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td valign="middle" style="padding-right:10px;">
          <img src="${escapeHtml(BRAND.logoPngUrl)}" alt="" width="26" height="26" style="display:block;border:0;border-radius:6px;" />
        </td>
        <td valign="middle" style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#09090b;">
          ${brandName === "QuetzalMail" ? `Quetzal<span style="font-weight:400;color:#52525b;">Mail</span>` : escapeHtml(brandName)}
        </td>
      </tr>
    </table>`;
}

async function sendLicenseEmail(
  env,
  {
    to,
    customerName = "",
    orderNumber = "",
    licenseKey,
    plan,
    seatLimit,
    billingMode = "lifetime",
    expiresAt = null,
  },
) {
  if (!env.RESEND_API_KEY || !to) return { ok: false, skipped: true };
  const fromAddress = env.LICENSE_FROM_EMAIL || BRAND.defaultFromEmail;
  const planName = plan === "team" ? "Team" : "Pro";
  const seatsText = plan === "team" ? "Ilimitadas" : `${seatLimit} cuentas`;
  const modeMap = {
    monthly: "Mensual",
    yearly: "Anual",
    lifetime: "Vitalicia",
    manual: "Manual",
  };
  const modeText = modeMap[billingMode] || billingMode || "Estándar";
  const expiresText = formatEmailDate(expiresAt);
  const support = escapeHtml(BRAND.supportEmail);
  const greeting = customerName ? `Hola ${escapeHtml(customerName)}, gracias por tu compra.` : "Gracias por tu compra.";

  const htmlBody = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tu licencia de ${escapeHtml(BRAND.name)} ${escapeHtml(planName)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:26px 32px 20px;border-bottom:1px solid #f4f4f5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>${buildEmailHeaderBrandHtml()}</td>
                  <td align="right">
                    <span style="display:inline-block;background-color:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700;">
                      &#10003; Pago confirmado
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 32px;">
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:800;letter-spacing:-0.02em;color:#09090b;">
                Tu licencia está lista
              </h1>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#52525b;">
                ${greeting} Usa la siguiente clave para desbloquear todas las funciones de <strong>${escapeHtml(BRAND.name)} ${escapeHtml(planName)}</strong> en tu servidor.
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #10b981;border-radius:12px;margin-bottom:24px;">
                <tr>
                  <td align="center" style="padding:18px 16px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#047857;margin-bottom:8px;">
                      Clave de licencia
                    </div>
                    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:16px;font-weight:700;letter-spacing:0.06em;color:#0f172a;word-break:break-all;">
                      ${escapeHtml(licenseKey)}
                    </div>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;font-size:14px;">
                <tr>
                  <td style="padding:10px 0;color:#52525b;border-bottom:1px solid #f4f4f5;">Plan</td>
                  <td align="right" style="padding:10px 0;font-weight:700;color:#09090b;border-bottom:1px solid #f4f4f5;">${escapeHtml(BRAND.name)} ${escapeHtml(planName)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;color:#52525b;border-bottom:1px solid #f4f4f5;">Cuentas incluidas</td>
                  <td align="right" style="padding:10px 0;font-weight:600;color:#09090b;border-bottom:1px solid #f4f4f5;">${escapeHtml(seatsText)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;color:#52525b;border-bottom:1px solid #f4f4f5;">Modalidad</td>
                  <td align="right" style="padding:10px 0;font-weight:600;color:#09090b;border-bottom:1px solid #f4f4f5;">${escapeHtml(modeText)}</td>
                </tr>
                ${orderNumber ? `<tr>
                  <td style="padding:10px 0;color:#52525b;border-bottom:1px solid #f4f4f5;">Orden</td>
                  <td align="right" style="padding:10px 0;font-weight:600;font-family:monospace;color:#09090b;border-bottom:1px solid #f4f4f5;">${escapeHtml(orderNumber)}</td>
                </tr>` : ""}
                <tr>
                  <td style="padding:10px 0;color:#52525b;">Vigencia</td>
                  <td align="right" style="padding:10px 0;font-weight:600;color:#09090b;">${escapeHtml(expiresText)}</td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#fafafa;border:1px solid #e4e4e7;border-radius:12px;">
                <tr>
                  <td style="padding:18px 20px;">
                    <div style="font-size:13px;font-weight:700;color:#09090b;margin-bottom:12px;">
                      Cómo activar tu licencia
                    </div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;line-height:1.6;color:#52525b;">
                      <tr>
                        <td width="22" valign="top" style="font-weight:700;color:#047857;padding-bottom:6px;">1.</td>
                        <td style="padding-bottom:6px;">Abre tu instancia de ${escapeHtml(BRAND.name)} y entra a <strong style="color:#18181b;">Settings &rarr; Licenses</strong>.</td>
                      </tr>
                      <tr>
                        <td width="22" valign="top" style="font-weight:700;color:#047857;padding-bottom:6px;">2.</td>
                        <td style="padding-bottom:6px;">Selecciona el plan <strong style="color:#18181b;">${escapeHtml(planName)}</strong>.</td>
                      </tr>
                      <tr>
                        <td width="22" valign="top" style="font-weight:700;color:#047857;">3.</td>
                        <td>Pega tu clave y haz clic en <strong style="color:#18181b;">Activate</strong>.</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
          <tr>
            <td align="center" style="padding:18px 16px 0;font-size:12px;line-height:1.5;color:#52525b;">
              Guarda este correo como respaldo de tu licencia. ¿Necesitas ayuda? Escribe a <a href="mailto:${support}" style="color:#047857;">${support}</a>.<br />
              ${escapeHtml(BRAND.name)} &middot; ${escapeHtml(BRAND.licensesHost)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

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
      html: htmlBody,
      text: `Tu licencia de ${BRAND.name} ${planName} está lista\n\nClave: ${licenseKey}\nPlan: ${BRAND.name} ${planName}\nCuentas incluidas: ${seatsText}\nModalidad: ${modeText}\n${orderNumber ? `Orden: ${orderNumber}\n` : ""}Vigencia: ${expiresText}\n\nCómo activar tu licencia:\n1. Abre tu instancia de ${BRAND.name} y entra a Settings -> Licenses.\n2. Selecciona el plan ${planName}.\n3. Pega tu clave y haz clic en Activate.\n\nSoporte: ${BRAND.supportEmail}`,
    }),
  });
  return { ok: res.ok, status: res.status };
}

async function sendRecoveryEmail(env, { to, customerName = "", licenses }) {
  if (!env.RESEND_API_KEY || !to || !licenses || licenses.length === 0) {
    return { ok: false, skipped: true };
  }
  const fromAddress = env.LICENSE_FROM_EMAIL || BRAND.defaultFromEmail;
  const modeMap = {
    monthly: "Mensual",
    yearly: "Anual",
    lifetime: "Vitalicia",
    manual: "Manual",
  };
  const support = escapeHtml(BRAND.supportEmail);
  const greeting = customerName ? `Hola ${escapeHtml(customerName)}, recibimos` : "Recibimos";

  const cardsHtml = licenses
    .map((lic) => {
      const planName = lic.plan === "team" ? "Team" : "Pro";
      const seatsText =
        lic.seatLimit === null || lic.plan === "team"
          ? "Ilimitadas"
          : `${lic.seatLimit} cuentas`;
      const modeText = modeMap[lic.billingMode] || (lic.expiresAt ? "Mensual" : "Vitalicia");
      const expiresText = formatEmailDate(lic.expiresAt);
      const titleText = lic.productName || `${BRAND.name} ${planName}`;

      return `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
        <tr>
          <td style="padding:16px 18px;">
            <div style="font-size:12px;font-weight:700;color:#09090b;margin-bottom:6px;">
              ${escapeHtml(titleText)} &middot; ${escapeHtml(seatsText)} &middot; ${escapeHtml(modeText)}
            </div>
            <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:15px;font-weight:700;letter-spacing:0.05em;color:#0f172a;word-break:break-all;margin-bottom:6px;">
              ${escapeHtml(lic.licenseKey)}
            </div>
            <div style="font-size:12px;color:#475569;">
              Vigencia: ${escapeHtml(expiresText)}${lic.orderNumber ? ` &middot; Orden: <strong style="font-family:monospace;">${escapeHtml(lic.orderNumber)}</strong>` : ""}
            </div>
          </td>
        </tr>
      </table>`;
    })
    .join("");

  const htmlBody = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:26px 32px 20px;border-bottom:1px solid #f4f4f5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>${buildEmailHeaderBrandHtml()}</td>
                  <td align="right">
                    <span style="display:inline-block;background-color:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700;">
                      Recuperación de licencia
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 24px;">
              <h1 style="margin:0 0 8px;font-size:21px;font-weight:800;color:#09090b;">
                Tus licencias activas
              </h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#52525b;">
                ${greeting} una solicitud para reenviar las licencias activas asociadas a este correo. Pega tu clave en <strong>Settings &rarr; Licenses</strong> dentro de tu instancia de ${escapeHtml(BRAND.name)}.
              </p>
              ${cardsHtml}
              <p style="margin:6px 0 0;font-size:12px;color:#52525b;">
                Si no solicitaste este correo, puedes ignorarlo sin problema.
              </p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
          <tr>
            <td align="center" style="padding:18px 16px 0;font-size:12px;line-height:1.5;color:#52525b;">
              ¿Necesitas ayuda? Escribe a <a href="mailto:${support}" style="color:#047857;">${support}</a>.<br />
              ${escapeHtml(BRAND.name)} &middot; ${escapeHtml(BRAND.licensesHost)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = licenses.map(
    (lic) =>
      `- ${lic.productName || BRAND.name}: ${lic.licenseKey}${lic.orderNumber ? ` | Orden: ${lic.orderNumber}` : ""} | Vigencia: ${formatEmailDate(lic.expiresAt)}`,
  );

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [to],
      subject: `Tus licencias activas de ${BRAND.name}`,
      html: htmlBody,
      text: `Tus licencias activas de ${BRAND.name}:\n\n${textLines.join("\n")}\n\nActívala en Settings -> Licenses.\nSoporte: ${BRAND.supportEmail}`,
    }),
  });
  return { ok: res.ok, status: res.status };
}

async function sendPasswordResetEmail(
  env,
  { to, name = "", resetUrl, appName = BRAND.name },
) {
  if (!env.RESEND_API_KEY || !to || !resetUrl) {
    return { ok: false, skipped: true };
  }
  const fromAddress = env.LICENSE_FROM_EMAIL || BRAND.defaultFromEmail;
  const support = escapeHtml(BRAND.supportEmail);
  const safeName = name ? escapeHtml(name) : "";
  const greetingLine = safeName
    ? `Hola <strong>${safeName}</strong>, alguien ha solicitado restablecer la contraseña de <strong>${escapeHtml(to)}</strong> en ${escapeHtml(appName)}.`
    : `Hola, alguien ha solicitado restablecer la contraseña de <strong>${escapeHtml(to)}</strong> en ${escapeHtml(appName)}.`;

  const htmlBody = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:30px 32px;">
              <div style="margin-bottom:22px;">
                ${buildEmailHeaderBrandHtml(appName)}
              </div>
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#18181b;">
                ${greetingLine}
              </p>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#52525b;">
                Abre este enlace en los próximos 30 minutos para elegir una contraseña nueva:
              </p>
              <div style="margin-bottom:22px;">
                <a href="${escapeHtml(resetUrl)}" style="display:inline-block;background-color:#047857;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:13px 26px;border-radius:999px;">
                  Restablece tu contraseña de ${escapeHtml(appName)}
                </a>
              </div>
              <p style="margin:0 0 22px;font-size:13px;line-height:1.5;word-break:break-all;">
                <a href="${escapeHtml(resetUrl)}" style="color:#059669;text-decoration:underline;">${escapeHtml(resetUrl)}</a>
              </p>
              <hr style="border:none;border-top:1px solid #e4e4e7;margin:20px 0 16px;" />
              <p style="margin:0;font-size:13px;line-height:1.5;color:#71717a;">
                Si no fuiste tú, puedes ignorar este mensaje; la contraseña seguirá igual.
              </p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
          <tr>
            <td align="center" style="padding:18px 16px 0;font-size:12px;line-height:1.5;color:#52525b;">
              ¿Necesitas ayuda? Escribe a <a href="mailto:${support}" style="color:#047857;">${support}</a>.<br />
              ${escapeHtml(appName)} &middot; ${escapeHtml(BRAND.licensesHost)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [to],
      subject: `Restablece tu contraseña de ${appName}`,
      html: htmlBody,
      text: `${name ? `Hola ${name}, ` : "Hola, "}alguien ha solicitado restablecer la contraseña de ${to} en ${appName}.\n\nAbre este enlace en los próximos 30 minutos para elegir una contraseña nueva:\n${resetUrl}\n\nSi no fuiste tú, puedes ignorar este mensaje; la contraseña seguirá igual.\nSoporte: ${BRAND.supportEmail}`,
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
