# Payments

Plataforma **100% propia (clean-room)**, **self-hosted en Docker** (y compatible también con Cloudflare Workers + D1 + R2) con licenciamiento propio **Ed25519** para conectar pasarelas globales, de Guatemala y de LatAm, vender productos digitales, suscripciones y licencias de software.

## Despliegue rápido en Docker (1 comando)

```bash
cp .env.example .env
docker compose up -d --build
```

Qué pasa automáticamente al levantar el contenedor:
- Crea y migra la base de datos SQLite en `/data/payments.db` (con modo WAL y claves foráneas activas).
- Crea el directorio de archivos en `/data/storage` (persistido en el volumen Docker `payments_data`).
- Si no definiste `AUTH_SECRET` ni `ENCRYPTION_KEY`, los genera de forma segura y los persiste en `/data/.secrets.env`.
- Expone `GET /api/health` para healthchecks de Docker, Coolify, Dokploy, Portainer o Traefik.

> También soporta **Turso / LibSQL remoto** cambiando `DATABASE_URL=libsql://...` y `DATABASE_AUTH_TOKEN=...`, o despliegue serverless en **Cloudflare Workers** (`CLOUDFLARE_BUILD=1 npm run build:cf`).

## Desarrollo local (Node + SQLite sin Docker ni Wrangler)

```bash
npm install
cp .env.example .env.local
npm run dev
```

Abre `http://localhost:3000` (la DB SQLite se crea y migra sola en `./data/payments.db`).

## Pasarelas de Pago
- **Oleada 1 (implementadas):**
  - **Stripe** (Checkout, Suscripciones, Reembolsos, Webhooks HMAC)
  - **PayPal** (Orders v2, Capture, Reembolsos, Cancelación de suscripciones, Webhooks)
  - **Recurrente (Guatemala)** (GTQ y USD nativos, cobros únicos/recurrentes, Webhooks)
  - **Transferencia Bancaria / Depósito / QR (Guatemala)** (BI, Banrural, BAC, G&T, etc. con carga de boleta y aprobación en 1 clic)
- **Oleada 2 y 3 (catálogo listo para enchufar vía `PaymentGatewayAdapter`):**
  - Mercado Pago, Pagalo (GT), Tilopay (GT/CA), QPayPro (GT), CyberSource/VisaNet-NeoNet (GT), Conekta, Openpay, PayU, dLocal y Cripto.

## Emitir tus propias licencias Pro (Multi-tienda + Dominios Personalizados)

```bash
# 1. Generar par de llaves Ed25519 (guarda la privada en secreto y pon la pública en LICENSE_PUBLIC_KEY)
npx tsx scripts/issue-pro-license.ts keygen

# 2. Emitir un token Pro firmado para un cliente
npx tsx scripts/issue-pro-license.ts issue <PRIVATE_KEY> cliente@empresa.gt unlimited
```

## Pruebas y Build

```bash
npm test
npm run typecheck
npm run build:docker
```
