# Payments

Plataforma self-hosted de pasarelas de pago y comercio digital para **Guatemala, Latinoamérica y el mundo**: conecta **Stripe, PayPal, Recurrente, Transferencias Bancarias locales (GT)** y más, vende productos digitales, suscripciones y licencias de software desde un solo contenedor Docker o Cloudflare Workers.

## Funcionalidades

| Módulo | Qué incluye |
| --- | --- |
| **Pasarelas (Oleada 1)** | Stripe, PayPal, **Recurrente (Guatemala GTQ/USD)** y **Transferencia Bancaria / Depósito / QR (BI, Banrural, BAC, G&T)** con subida de boleta y aprobación en 1 clic. |
| **Pasarelas (Oleadas 2 y 3)** | Arquitectura modular lista para Mercado Pago, Pagalo (GT), Tilopay (GT/CA), QPayPro (GT), CyberSource/VisaNet-NeoNet (GT), Conekta, Openpay, PayU, dLocal y Cripto. |
| **Catálogo y Checkout** | Productos digitales, variantes, suscripciones, *pay-what-you-want*, asientos extra, cupones (% o monto fijo) y links `/buy/<slug>`. |
| **Entregas y Licencias** | Emisión automática de llaves de licencia con límite de dispositivos y API pública (`/api/v1/licenses/{activate,validate,deactivate}`). |
| **Desarrolladores** | API pública `/api/v1/*` con API Keys con scopes y Webhooks salientes firmados con `HMAC-SHA256`. |
| **Base de datos y archivos** | SQLite en `/data/payments.db` (auto-migrado), Turso/LibSQL remoto o Cloudflare D1 + almacenamiento en disco `/data/storage` o Cloudflare R2. |
| **Pro (Licenciamiento Ed25519)** | **Multi-tienda** aislada y **dominios personalizados** con verificación DNS TXT y resolución por `Host`. |

---

## Self-host con Docker

Corre como un solo contenedor en cualquier VPS, Coolify, Dokploy o Portainer, con SQLite y archivos locales persistidos en `/data`.

```bash
git clone https://github.com/Juvini1S/payments && cd payments
cp .env.docker.example .env.docker
docker compose -f docker-compose.image.yml up -d
```

Edita `.env.docker` primero para definir tu `APP_URL` (si dejas `AUTH_SECRET` y `ENCRYPTION_KEY` vacíos, se generan y guardan solos en `/data/.secrets.env`). Si el paquete en GHCR sigue privado, haz `docker login ghcr.io -u Juvini1S` antes del `up -d`.

Para actualizar más adelante:

```bash
docker compose -f docker-compose.image.yml pull && docker compose -f docker-compose.image.yml up -d
```

¿Prefieres compilar localmente desde el código fuente? Usa `docker compose up -d --build`.

Guía completa: [Self-hosting con Docker](docs/deploy-docker.md).

---

## Desarrollo local

```bash
git clone https://github.com/Juvini1S/payments && cd payments
cp .env.example .env.local
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000) (la base SQLite se crea y migra sola en `./data/payments.db`).

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Levanta en modo desarrollo (Node + SQLite) |
| `npm test` | Corre pruebas unitarias |
| `npm run typecheck` | Verificación estricta de TypeScript |
| `npm run build:docker` | Compila el bundle `standalone` para Docker |
| `npm run build:cf` | Compila para Cloudflare Workers |

---

## Emitir licencias Pro (Ed25519)

```bash
# 1. Generar par de llaves Ed25519 (pon la pública en LICENSE_PUBLIC_KEY)
npx tsx scripts/issue-pro-license.ts keygen

# 2. Emitir un token Pro firmado para un cliente
npx tsx scripts/issue-pro-license.ts issue <PRIVATE_KEY> cliente@empresa.gt unlimited
```
