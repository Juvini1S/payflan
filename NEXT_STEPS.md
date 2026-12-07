# Payments — Estado del Proyecto y Handoff

## Resumen de Decisiones
- **Nombre clave:** `Payments` (`D:\Gemini\Payments`)
- **Origen:** 100% código propio desde cero (*clean-room*, sin código de terceros con licencias restrictivas).
- **Stack:** Next.js 16 (`output: "standalone"`) + Docker (SQLite `@libsql/client` + volumen `/data`) y dual-mode compatible con Cloudflare Workers + D1 + R2.
- **Modelo de negocio:** Self-hosted con licenciamiento propio **Ed25519** (estilo QuetzalMail).
- **Funciones Pro propias:** Multi-tienda + Dominios personalizados (con resolución por `Host` y verificación DNS TXT).

## Lo que ya está listo y verificado
- [x] Proyecto base y configuración Cloudflare (`wrangler.jsonc`, `open-next.config.ts`, `drizzle.config.ts`).
- [x] Esquema D1 multi-tienda (`src/db/schema.ts`) y migración inicial (`drizzle/0001_initial.sql`).
- [x] Auth JWT, cifrado AES-256-GCM para credenciales de pasarelas, HMAC-SHA256 para webhooks.
- [x] Licenciamiento Pro propio Ed25519 (`src/lib/platform-license.ts`, `scripts/issue-pro-license.ts`).
- [x] Motor universal de pasarelas (`src/gateways/types.ts`, `src/gateways/catalog.ts`).
- [x] **Oleada 1 de pasarelas implementada:**
  - `stripe` (`src/gateways/stripe.ts`)
  - `paypal` (`src/gateways/paypal.ts`)
  - `recurrente` — Guatemala GTQ/USD (`src/gateways/recurrente.ts`)
  - `manual_bank_gt` — Transferencia bancaria / depósito / QR Guatemala (`src/gateways/manual-bank-gt.ts`)
- [x] Checkout universal (`/buy/[slug]`, `/api/checkout`), subida de comprobante (`/api/checkout/[orderId]/proof`), aprobación en 1 clic (`/api/orders/[orderId]/approve`), reembolsos (`/api/orders/[orderId]/refund`).
- [x] Fulfillment idempotente, emisión y API de activación de licencias (`/api/v1/licenses/[action]`), API pública v1 con scopes, webhooks salientes firmados HMAC-SHA256.
- [x] Multi-tienda + Dominios personalizados (`/api/stores`, `/api/stores/[storeId]/domains`, `/verify`, `src/lib/store-resolver.ts`).
- [x] UI funcional: Landing, Login/Registro, Dashboard, Checkout, Recibo de orden y Portal de Clientes.
- [x] Empaquetado Docker listo para producción (`Dockerfile` multi-stage, `docker-compose.yml`, `docker-entrypoint.sh` con auto-generación de secretos en `/data/.secrets.env`, auto-migración SQLite al arranque y `GET /api/health`).
- [x] Verificado: `npm test` (7/7), `npm run typecheck` (0 errores), `npm run build:docker` (standalone) y smoke test de `/api/health`.

## Siguientes pasos para continuar
1. **Oleada 2 de pasarelas (Guatemala + LatAm):**
   - Implementar adaptadores reales en `src/gateways/` para **Mercado Pago**, **Pagalo (GT)**, **Tilopay (GT/CA)**, **QPayPro (GT)** y **CyberSource / VisaNet-NeoNet (GT)**.
2. **Oleada 3 de pasarelas:**
   - **Conekta**, **Openpay**, **PayU**, **dLocal** y **Cripto** (NOWPayments / BTCPay / USDT).
3. **Dashboard completo (UI):**
   - Subida y descarga segura de archivos digitales en Cloudflare R2 desde el editor de productos.
   - UI para gestionar Variantes, Cupones, API Keys con scopes, Webhooks salientes (con historial y reintento) y Analíticas de ventas por pasarela/moneda.
   - Botón en UI para verificar DNS de dominios personalizados y ver comprobantes de transferencia GT.
4. **Prueba end-to-end local en Cloudflare Miniflare (`db:migrate:local` + `npm run dev` / `preview`).**
5. **Inicializar repo Git propio (`git init`) en `D:\Gemini\Payments`.**
