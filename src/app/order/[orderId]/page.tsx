import { notFound } from "next/navigation";
import Link from "next/link";
import { inArray, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  orders,
  productFiles,
  productLicenses,
  productReviews,
  products,
  stores,
} from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { fulfillPaidOrder } from "@/lib/fulfillment.service";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";
import { hasPlatformProFeature } from "@/lib/platform-license.service";
import { formatMoney } from "@/lib/pricing";
import type { GatewayMode } from "@/gateways/types";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle } from "@/components/LanguageToggle";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { CopyLicenseButton } from "@/components/CopyLicenseButton";
import { ConversionPixels } from "@/components/ConversionPixels";
import { GitHubAccessClaimCard } from "@/components/GitHubAccessClaimCard";
import { LicensePassCard3D } from "@/components/LicensePassCard3D";
import { PendingOrderPoller } from "@/components/PendingOrderPoller";
import { PoweredByBadge } from "@/components/PoweredByBadge";
import { ReviewSubmitCard } from "@/components/ReviewSubmitCard";
import { getAppUrl } from "@/lib/env";
import { getServerLocale } from "@/lib/i18n.server";
import { splitTextWithUrls } from "@/lib/linkify";
import {
  parseCartItemsSnapshot,
  parseOrderBumpSnapshot,
} from "@/lib/order-bump";
import {
  buildBankProofWhatsAppMessage,
  buildOrderSupportWhatsAppMessage,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export default async function OrderStatusPage(props: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{
    status?: string;
    token?: string;
    PayerID?: string;
    payment?: string;
    payment_id?: string;
    receipt_id?: string;
  }>;
}) {
  const { orderId } = await props.params;
  const search = await props.searchParams;
  const db = await getDb();
  let order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
  });
  if (!order) notFound();

  // If the customer returned from a PayPal redirect checkout, capture & fulfill automatically
  if (
    order.status === "pending" &&
    order.gatewayProvider === "paypal" &&
    order.gatewaySessionId &&
    search.token &&
    search.token === order.gatewaySessionId
  ) {
    try {
      const { adapter, context } = await loadStoreGatewayRuntime(
        order.storeId,
        "paypal",
        order.gatewayMode as GatewayMode,
      );
      if (adapter.capturePayment) {
        const captured = await adapter.capturePayment(
          { gatewaySessionId: search.token, orderId: order.id },
          context,
        );
        if (captured.paid) {
          await fulfillPaidOrder({
            orderId: order.id,
            gatewayPaymentId: captured.gatewayPaymentId,
          });
          const refreshed = await db.query.orders.findFirst({
            where: eq(orders.id, order.id),
          });
          if (refreshed) order = refreshed;
        }
      }
    } catch {
      // Leave order in current state if PayPal has not yet approved capture
    }
  }

  // If the customer returned from Whop checkout with a payment ID (`pay_...`), verify server-to-server.
  // Whop may pass it as `payment`, `payment_id`, or `receipt_id`.
  const whopPaymentId =
    search.payment || search.payment_id || search.receipt_id;
  if (
    order.status === "pending" &&
    order.gatewayProvider === "whop" &&
    whopPaymentId &&
    whopPaymentId.startsWith("pay_")
  ) {
    try {
      const { adapter, context } = await loadStoreGatewayRuntime(
        order.storeId,
        "whop",
        order.gatewayMode as GatewayMode,
      );
      if (adapter.capturePayment) {
        const verified = await adapter.capturePayment(
          { gatewaySessionId: whopPaymentId, orderId: order.id },
          context,
        );
        if (verified.paid) {
          await fulfillPaidOrder({
            orderId: order.id,
            gatewayPaymentId: verified.gatewayPaymentId,
            gatewaySubscriptionId: verified.gatewaySubscriptionId,
          });
          const refreshed = await db.query.orders.findFirst({
            where: eq(orders.id, order.id),
          });
          if (refreshed) order = refreshed;
        }
      }
    } catch {
      // Leave order in pending state if Whop payment is not yet settled
    }
  }

  const orderBump = parseOrderBumpSnapshot(order.customDataJson);
  const cartItemsSnap = parseCartItemsSnapshot(order.customDataJson);
  const extraCartProductIds = Array.from(
    new Set(
      cartItemsSnap
        .map((c) => c.productId)
        .filter((pid) => pid !== order.productId && pid !== orderBump?.productId),
    ),
  );

  const [
    auth,
    store,
    product,
    bumpProduct,
    extraCartProducts,
    orderLicenses,
    mainFiles,
    bumpFiles,
    extraCartFiles,
    existingReview,
    canWhiteLabel,
    locale,
  ] = await Promise.all([
    requireSession(),
    db.query.stores.findFirst({ where: eq(stores.id, order.storeId) }),
    db.query.products.findFirst({ where: eq(products.id, order.productId) }),
    orderBump
      ? db.query.products.findFirst({ where: eq(products.id, orderBump.productId) })
      : Promise.resolve(undefined),
    extraCartProductIds.length > 0
      ? db.query.products.findMany({
          where: inArray(products.id, extraCartProductIds),
        })
      : Promise.resolve([]),
    db.query.productLicenses.findMany({
      where: eq(productLicenses.orderId, order.id),
    }),
    db.query.productFiles.findMany({
      where: eq(productFiles.productId, order.productId),
    }),
    orderBump
      ? db.query.productFiles.findMany({
          where: eq(productFiles.productId, orderBump.productId),
        })
      : Promise.resolve([]),
    extraCartProductIds.length > 0
      ? db.query.productFiles.findMany({
          where: inArray(productFiles.productId, extraCartProductIds),
        })
      : Promise.resolve([]),
    db.query.productReviews.findFirst({
      where: eq(productReviews.orderId, order.id),
    }),
    hasPlatformProFeature("white_label").catch(() => false),
    getServerLocale(),
  ]);
  const isEs = locale === "es";

  const files = [
    ...mainFiles.filter((f) => !f.variantId || f.variantId === order.variantId),
    ...bumpFiles.filter((f) => !f.variantId),
    ...extraCartFiles.filter((f) => !f.variantId),
  ];

  const licensesToShow = [...orderLicenses];
  let isRenewalOrder = false;
  let grantedGithubUsername: string | null = null;
  if (order.customDataJson) {
    try {
      const meta = JSON.parse(order.customDataJson) as {
        renew_license_id?: string;
        github_username?: string;
      };
      if (meta.github_username) {
        grantedGithubUsername = meta.github_username;
      }
      if (meta.renew_license_id) {
        isRenewalOrder = true;
        if (licensesToShow.length === 0) {
          const renewedLic = await db.query.productLicenses.findFirst({
            where: eq(productLicenses.id, meta.renew_license_id),
          });
          if (renewedLic) licensesToShow.push(renewedLic);
        }
      }
    } catch {
      // Ignore invalid JSON
    }
  }
  const license = licensesToShow[0] ?? null;

  const isStoreOwner = Boolean(auth && store && store.ownerId === auth.user.id);
  const hidePoweredBy = Boolean(canWhiteLabel && store?.whiteLabelEnabled);
  const storeHref = store ? `/store/${store.slug}` : "/";
  const portalHref = `/portal?email=${encodeURIComponent(order.customerEmail)}&order=${encodeURIComponent(order.orderNumber)}`;
  const appUrl = await getAppUrl();
  const isManualPending =
    order.gatewayProvider === "manual_bank_gt" &&
    (order.status === "pending" || order.status === "awaiting_verification");
  const orderWhatsAppUrl = store?.whatsappNumber
    ? buildWhatsAppUrl(
        store.whatsappNumber,
        isManualPending
          ? buildBankProofWhatsAppMessage({
              storeName: store.name,
              orderNumber: order.orderNumber,
              productName: product?.name,
              formattedTotal: formatMoney(order.totalCents, order.currency),
              referenceCode: order.proofReference || order.orderNumber,
              locale,
            })
          : buildOrderSupportWhatsAppMessage({
              storeName: store.name,
              orderNumber: order.orderNumber,
              locale,
            }),
      )
    : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#fafafa] p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <p className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">
              {order.orderNumber}
            </p>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                order.status === "paid"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                  : order.status === "awaiting_verification"
                    ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200/80"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  order.status === "paid"
                    ? "bg-emerald-500"
                    : order.status === "awaiting_verification"
                      ? "bg-sky-500"
                      : "bg-slate-400"
                }`}
              />
              {order.status}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle initialLocale={locale} />
            <ThemeToggle variant="icon" />
          </div>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          {order.status === "paid"
            ? isRenewalOrder
              ? isEs ? "¡Licencia renovada!" : "License renewed!"
              : isEs ? "¡Pago confirmado!" : "Payment confirmed!"
            : order.status === "awaiting_verification"
              ? isEs ? "Comprobante en revisión" : "Receipt under review"
              : isEs ? `Estado de orden: ${order.status}` : `Order status: ${order.status}`}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {product?.name}
          {orderBump ? ` + ${orderBump.name}` : ""} —{" "}
          <strong className="text-slate-900">
            {formatMoney(order.totalCents, order.currency)}
          </strong>
        </p>
        {orderBump && (
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
            ⚡ {isEs ? "Incluye oferta adicional:" : "Includes add-on:"} {orderBump.name} (+{formatMoney(orderBump.priceCents, order.currency)})
          </p>
        )}
        {isStoreOwner && (
          <p className="mt-1 text-xs text-slate-500">
            {isEs ? "Cliente:" : "Customer:"}{" "}
            <span className="font-medium text-slate-700">{order.customerEmail}</span> ·{" "}
            {isEs ? "Pasarela:" : "Gateway:"}{" "}
            <span className="capitalize">{order.gatewayProvider.replace(/_/g, " ")}</span>
          </p>
        )}

        {order.status === "paid" && licensesToShow.length > 0 && (
          <div className="mt-6 space-y-5">
            {licensesToShow.map((lic) => {
              const isProToken = lic.licenseKey.startsWith("PAYLIC1.");
              const holderDisplay =
                order.customerName?.trim() || order.customerEmail;
              const licProductName =
                lic.productId === bumpProduct?.id
                  ? bumpProduct.name
                  : extraCartProducts.find((ep) => ep.id === lic.productId)
                      ?.name ||
                    product?.name ||
                    "License";
              return (
                <div key={lic.id} className="space-y-4">
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5">
                    <LicensePassCard3D
                      storeName={store?.name || "PayFlan"}
                      storeSlug={store?.slug}
                      storeLogoUrl={store?.logoUrl}
                      storePrimaryColor={store?.primaryColor}
                      productName={licProductName}
                      holderName={holderDisplay}
                      orderNumber={order.orderNumber}
                      licenseKey={lic.licenseKey}
                      issuedAt={order.paidAt ?? order.createdAt}
                      verifyUrl={`${appUrl}/order/${order.id}`}
                      locale={locale}
                    />
                  </div>

                  <div className="rounded-2xl border border-teal-200/80 bg-gradient-to-br from-emerald-50/80 to-sky-50/70 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-teal-800">
                        {isProToken
                          ? isEs ? "Token PayFlan Pro (Ed25519)" : "PayFlan Pro Token (Ed25519)"
                          : `${isEs ? "Tu llave de licencia" : "Your license key"} · ${licProductName}`}
                      </p>
                      <CopyLicenseButton
                        value={lic.licenseKey}
                        label={
                          isProToken
                            ? isEs ? "Copiar token" : "Copy token"
                            : isEs ? "Copiar clave" : "Copy key"
                        }
                      />
                    </div>
                    <p
                      className={`mt-2 select-all break-all font-mono font-bold text-slate-900 ${
                        isProToken ? "text-xs leading-relaxed" : "text-base"
                      }`}
                    >
                      {lic.licenseKey}
                    </p>
                    {isProToken ? (
                      <div className="mt-2.5 space-y-1 text-xs text-teal-800">
                        <p>
                          <strong>{isEs ? "Tiendas permitidas:" : "Allowed stores:"}</strong>{" "}
                          {lic.seatLimit === null
                            ? isEs ? "Ilimitadas" : "Unlimited"
                            : lic.seatLimit}
                          {lic.expiresAt
                            ? ` · ${isEs ? "Vigencia hasta" : "Valid until"} ${new Date(lic.expiresAt).toLocaleDateString(isEs ? "es-GT" : "en-US")}`
                            : isEs ? " · Licencia vitalicia" : " · Lifetime license"}
                        </p>
                        <p>
                          <strong>{isEs ? "Cómo activar:" : "How to activate:"}</strong>{" "}
                          {isEs ? (
                            <>En tu instancia self-hosted de PayFlan ve a <strong>Dashboard → Multi-tienda &amp; Pro</strong>, pega este token y haz clic en <strong>Activar Licencia Pro</strong>.</>
                          ) : (
                            <>In your self-hosted PayFlan instance go to <strong>Dashboard → Multi-store &amp; Pro</strong>, paste this token, and click <strong>Activate Pro License</strong>.</>
                          )}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-2 space-y-0.5 text-xs text-teal-800">
                        <p>
                          <strong>{isEs ? "Activación:" : "Activation:"}</strong>{" "}
                          {isEs
                            ? "1 instancia activa a la vez (puedes desactivarla para moverla a otra instalación)."
                            : "1 active instance at a time (you can deactivate it anytime to move to another server)."}
                        </p>
                        <p>
                          <strong>{isEs ? "Asientos / cuentas incluidos:" : "Seats / accounts included:"}</strong>{" "}
                          {lic.seatLimit === null
                            ? isEs
                              ? "Ilimitados"
                              : "Unlimited"
                            : lic.seatLimit}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {order.status === "paid" && files.length > 0 && (
          <div className="mt-5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {isEs ? "Descargas disponibles" : "Available downloads"}
            </p>
            {files.map((file) => (
              <a
                key={file.id}
                href={`/api/downloads/${file.id}?orderId=${encodeURIComponent(order.id)}`}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 px-4 py-3 text-sm font-medium text-slate-800 transition hover:border-teal-300 hover:bg-teal-50/40"
              >
                <span className="truncate pr-3">{file.filename}</span>
                <span className="shrink-0 text-xs font-semibold text-teal-700">
                  {isEs ? "Descargar ↓" : "Download ↓"}
                </span>
              </a>
            ))}
          </div>
        )}

        {(() => {
          if (!order.customDataJson) return null;
          try {
            const meta = JSON.parse(order.customDataJson) as { cart_items?: string };
            if (!meta.cart_items) return null;
            const items = JSON.parse(meta.cart_items) as Array<{
              productId: string;
              name: string;
              quantity: number;
              unitPriceCents: number;
            }>;
            if (!Array.isArray(items) || items.length === 0) return null;
            return (
              <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs">
                <p className="font-bold uppercase tracking-wider text-slate-500">
                  {isEs ? "Artículos del pedido" : "Order items"}
                </p>
                <ul className="mt-2 space-y-1 text-slate-700">
                  {items.map((it) => (
                    <li key={it.productId} className="flex justify-between gap-2">
                      <span>
                        {it.name} <strong>×{it.quantity}</strong>
                      </span>
                      <span className="tabular-nums font-medium">
                        {formatMoney(it.unitPriceCents * it.quantity, order.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          } catch {
            return null;
          }
        })()}

        {order.status === "paid" && (order.shippingStatus || order.shippingAddressJson) && (() => {
          let addr: {
            fullName?: string;
            phone?: string;
            addressLine1?: string;
            city?: string;
          } | null = null;
          if (order.shippingAddressJson) {
            try {
              addr = JSON.parse(order.shippingAddressJson);
            } catch {
              addr = null;
            }
          }
          const statusLabel =
            order.shippingStatus === "delivered"
              ? "Entregado"
              : order.shippingStatus === "shipped"
                ? "Enviado · En camino"
                : "Por empacar";
          return (
            <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold uppercase tracking-wider text-slate-600">
                  Seguimiento de envío {(order.quantity ?? 1) > 1 ? `(×${order.quantity})` : ""}
                </p>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                  {statusLabel}
                </span>
              </div>
              {(order.trackingCarrier || order.trackingNumber) && (
                <p className="mt-2 text-slate-700">
                  {order.trackingCarrier ? <strong>{order.trackingCarrier}</strong> : "Guía"}
                  {order.trackingNumber ? (
                    <>
                      {" · "}
                      <span className="font-mono font-bold text-slate-900">
                        {order.trackingNumber}
                      </span>
                    </>
                  ) : null}
                </p>
              )}
              {addr && (
                <p className="mt-1.5 text-slate-500">
                  {[addr.fullName, addr.addressLine1, addr.city].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          );
        })()}

        {order.status === "paid" && product?.githubRepo && (
          <GitHubAccessClaimCard
            orderId={order.id}
            repo={product.githubRepo}
            initialUsername={grantedGithubUsername}
          />
        )}

        {order.status === "paid" && product?.deliveryContent && (
          <div className="mt-4 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-sm text-slate-700">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-800">
              {isEs ? "Entrega y enlaces de acceso" : "Delivery & access links"}
            </p>
            <div className="whitespace-pre-wrap break-words leading-6">
              {splitTextWithUrls(product.deliveryContent).map((seg, idx) =>
                seg.type === "url" ? (
                  <a
                    key={idx}
                    href={seg.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-teal-700 underline decoration-teal-500/60 underline-offset-2 hover:text-teal-900"
                  >
                    {seg.value}
                  </a>
                ) : (
                  <span key={idx}>{seg.value}</span>
                ),
              )}
            </div>
          </div>
        )}

        {order.status === "paid" && bumpProduct?.deliveryContent && (
          <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 text-sm text-slate-700">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
              ⚡ {isEs ? "Entrega adicional" : "Add-on delivery"} · {bumpProduct.name}
            </p>
            <div className="whitespace-pre-wrap break-words leading-6">
              {splitTextWithUrls(bumpProduct.deliveryContent).map((seg, idx) =>
                seg.type === "url" ? (
                  <a
                    key={idx}
                    href={seg.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-teal-700 underline decoration-teal-500/60 underline-offset-2 hover:text-teal-900"
                  >
                    {seg.value}
                  </a>
                ) : (
                  <span key={idx}>{seg.value}</span>
                ),
              )}
            </div>
          </div>
        )}

        {order.status === "paid" &&
          extraCartProducts
            .filter((ep) => ep.deliveryContent?.trim())
            .map((ep) => (
              <div
                key={ep.id}
                className="mt-4 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-sm text-slate-700"
              >
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-800">
                  {isEs ? "Entrega" : "Delivery"} · {ep.name}
                </p>
                <div className="whitespace-pre-wrap break-words leading-6">
                  {splitTextWithUrls(ep.deliveryContent).map((seg, idx) =>
                    seg.type === "url" ? (
                      <a
                        key={idx}
                        href={seg.value}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-teal-700 underline decoration-teal-500/60 underline-offset-2 hover:text-teal-900"
                      >
                        {seg.value}
                      </a>
                    ) : (
                      <span key={idx}>{seg.value}</span>
                    ),
                  )}
                </div>
              </div>
            ))}

        {(order.status === "pending" ||
          (order.status === "paid" && product?.licenseEnabled && !license)) &&
          product && (
            <PendingOrderPoller
              orderId={order.id}
              hasLicense={product.licenseEnabled}
              refreshHref={`/order/${order.id}${whopPaymentId ? `?payment=${encodeURIComponent(whopPaymentId)}` : ""}`}
              retryHref={`/buy/${product.slug}${store ? `?store=${encodeURIComponent(store.slug)}` : ""}`}
            />
          )}

        {order.status === "paid" && product && (
          <ReviewSubmitCard
            orderId={order.id}
            orderNumber={order.orderNumber}
            productName={product.name}
            defaultAuthorName={
              order.customerName?.trim() ||
              order.customerEmail.split("@")[0] ||
              "Cliente"
            }
            locale={locale}
            initialReview={
              existingReview
                ? {
                    authorName: existingReview.authorName,
                    rating: existingReview.rating,
                    comment: existingReview.comment,
                  }
                : null
            }
          />
        )}

        {orderWhatsAppUrl && isManualPending && (
          <a
            href={orderWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#1fb858]"
          >
            <WhatsAppIcon className="h-4 w-4" />
            {isEs
              ? "Enviar / confirmar comprobante por WhatsApp"
              : "Send / confirm receipt on WhatsApp"}
          </a>
        )}

        <div className="mt-6 flex flex-wrap gap-2.5 text-sm">
          {isStoreOwner ? (
            <>
              <Link
                href={`/dashboard?store=${encodeURIComponent(order.storeId)}`}
                className="btn-primary rounded-lg px-4 py-2 font-medium transition"
              >
                {isEs ? "← Volver al Dashboard" : "← Back to Dashboard"}
              </Link>
              <Link
                href={portalHref}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {isEs ? "Ver en Portal" : "View in Portal"}
              </Link>
              {order.status === "paid" && (
                <Link
                  href={`/order/${order.id}/receipt`}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {isEs ? "Recibo PDF" : "PDF Receipt"}
                </Link>
              )}
              <Link
                href={storeHref}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-600 transition hover:bg-slate-50"
              >
                {isEs ? "Tienda" : "Store"}
              </Link>
            </>
          ) : (
            <>
              <Link
                href={portalHref}
                className="btn-primary rounded-lg px-4 py-2 font-medium transition"
              >
                {isEs ? "Ir al Portal de Clientes" : "Open Customer Portal"}
              </Link>
              {order.status === "paid" && (
                <Link
                  href={`/order/${order.id}/receipt`}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {isEs ? "Recibo PDF" : "PDF Receipt"}
                </Link>
              )}
              <Link
                href={storeHref}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {isEs ? "Volver a la tienda" : "Back to store"}
              </Link>
              {orderWhatsAppUrl && !isManualPending && (
                <a
                  href={orderWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 font-semibold text-emerald-800 transition hover:bg-emerald-100/80"
                >
                  <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
                  {isEs ? "Ayuda por WhatsApp" : "WhatsApp support"}
                </a>
              )}
            </>
          )}
        </div>
        {order.status === "paid" && store && (
          <ConversionPixels
            metaPixelId={store.metaPixelId}
            ga4MeasurementId={store.ga4MeasurementId}
            tiktokPixelId={store.tiktokPixelId}
            event="Purchase"
            valueCents={order.totalCents}
            currency={order.currency}
            orderId={order.id}
            contentName={product?.name}
          />
        )}
        {!hidePoweredBy && (
          <div className="mt-6 flex justify-center border-t border-slate-100 pt-4">
            <PoweredByBadge />
          </div>
        )}
      </div>
    </div>
  );
}
