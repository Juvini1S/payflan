# Payments

Plataforma self-hosted de pasarelas de pago y comercio digital para **Guatemala, Latinoamérica y el mundo**: conecta **Stripe, PayPal, Recurrente, Transferencias Bancarias locales (GT)** y más, vende productos digitales, suscripciones y licencias de software desde un solo contenedor Docker o Cloudflare Workers.

## Funcionalidades

| Módulo | Qué incluye |
| --- | --- |
| **Pasarelas (14 activas, PCI-free)** | **Globales:** Stripe, PayPal Smart Buttons, Cripto (NOWPayments USDT/USDC/BTC). **Guatemala:** Recurrente (embebido sin salir de tu dominio), Transferencia Bancaria / Depósito / QR (BI, Banrural, BAC, G&T), Tilopay, Pagalo, QPayPro, CyberSource / VisaNet-NeoNet. **LatAm:** Mercado Pago, Conekta, Openpay (BBVA), PayU LatAm y dLocal Go. |
| **Catálogo y Checkout** | Productos digitales, variantes (mensual/anual/vitalicia), suscripciones con renovaciones y 3 días de gracia, *pay-what-you-want*, selector `− / +` de cuentas extra con tope, **multi-moneda en Checkout (USD / GTQ / etc.)**, cupones y links `/buy/<slug>`. |
| **Entregas y Licencias** | Pestaña dedicada de **Licencias** (emitir manuales, editar asientos/vigencia, liberar instancia, revocar/reactivar), prefijos personalizables (`QM-PRO-...`) y API pública `/api/v1/licenses/{activate,validate,deactivate}`. |
| **Alertas y Backups** | **Alertas nativas a Telegram** (por tienda o global) para ventas, renovaciones, transferencias y reembolsos + **Backup atómico automático de `payments.db` a Telegram** (`BACKUP_AUTO_ENABLED=true` o 1 clic en Dashboard). |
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

Guías completas:
* [Self-hosting con Docker (SQLite / Turso + R2 opcional)](docs/deploy-docker.md)
* [Despliegue serverless en Cloudflare Workers (D1 + R2)](docs/deploy-cloudflare.md)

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

## Payments Pro (Multi-tienda y Dominios personalizados)

Payments Core incluye todas las 14 pasarelas, productos digitales, suscripciones, licencias, multi-moneda, alertas a Telegram y backups SQLite gratis para 1 tienda.

Para habilitar **Multi-tienda** y **Dominios personalizados**, activa tu token oficial **`PAYLIC1...`** (firmado criptográficamente con Ed25519) desde **Dashboard → Multi-tienda & Pro**.

### Modos de base de datos y archivos soportados
* **Docker / VPS:** SQLite en `/data/payments.db` (o Turso/LibSQL) + disco local `/data/storage` o **Cloudflare R2** (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`).
* **Cloudflare Workers (`wrangler.jsonc`):** **Cloudflare D1** (base de datos) + **Cloudflare R2** (binding nativo `STORAGE`).
