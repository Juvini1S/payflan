<p align="center">
  <img src="public/brand/github-banner.webp" alt="PayFlan — Self-hosted online store platform" width="100%" />
</p>

# PayFlan

**Motor self-hosted de pasarelas de pago y comercio digital para Guatemala, Latinoamérica y el mundo.**  
Cobra directo en tu propia cuenta — **sin comisiones por transacción ni intermediarios** — desde un solo contenedor Docker o en Cloudflare Workers.

[![Licencia](https://img.shields.io/badge/licencia-Apache%202.0%20%2B%20Pro-0d9488.svg)](LICENSE)
[![Pasarelas](https://img.shields.io/badge/pasarelas-15%20PCI--free-0284c7.svg)](#pasarelas-soportadas)
[![Guía rápida](https://img.shields.io/badge/docs-Gu%C3%ADa%20de%20Inicio-0f766e.svg)](docs/GUIA-INICIO.md)
[![Deploy](https://img.shields.io/badge/deploy-Docker%20%7C%20Cloudflare%20Workers-10b981.svg)](#self-host-con-docker)

> 📖 **¿Primera vez instalando PayFlan?** Sigue la [**Guía de Inicio Rápido paso a paso**](docs/GUIA-INICIO.md).

---

## ¿Por qué PayFlan?

- **100% tuyo, 0% comisión extra:** Tus compradores pagan directamente a tu cuenta de Whop, PayPal, Recurrente, Stripe, Mercado Pago o banco local.
- **PCI-free por diseño:** Nunca toca ni almacena tarjetas en tu servidor (checkouts embebidos, Smart Buttons y flujos alojados oficiales).
- **Todo en un solo binario / contenedor:** Storefront público, Checkout multi-moneda, Portal de Clientes, Emisor de Licencias de Software, Suscripciones, Cupones, Webhooks firmados, Alertas + Backups a Telegram y Modo Día / Modo Noche.

---

## Core (Gratis / Open-Source) vs PayFlan Pro

| Funcionalidad | PayFlan Core (Apache-2.0) | PayFlan Pro |
| --- | :---: | :---: |
| **15 pasarelas activas** (Globales, Guatemala y LatAm) | ✅ | ✅ |
| Tiendas **Digitales, Físicas o Híbridas** (stock, carrito multi-producto y envíos) | ✅ | ✅ |
| Productos digitales, archivos descargables y variantes (mensual/anual/vitalicia) | ✅ | ✅ |
| Suscripciones con renovaciones automáticas y cancelación desde Portal | ✅ | ✅ |
| Checkout multi-moneda (ej. USD ↔ GTQ), cupones y *pay-what-you-want* | ✅ | ✅ |
| **Autoridad de licencias** (1 instancia activa, seats extra, `/api/v1/licenses/*`) | ✅ | ✅ |
| Gráfica de ventas con comparativa de periodo + exportación a **CSV** | ✅ | ✅ |
| API Keys con scopes + Webhooks `HMAC-SHA256` con botón **Reenviar** | ✅ | ✅ |
| **Alertas nativas a Telegram** + **Backup automático SQLite → Telegram** | ✅ | ✅ |
| Almacenamiento local o **Cloudflare R2** · Base SQLite, Turso o **Cloudflare D1** | ✅ | ✅ |
| Interfaz moderna con **Modo Día / Modo Noche** | ✅ | ✅ |
| **Multi-tienda ilimitada** (catálogo, marca, pasarelas y webhooks aislados) | 1 tienda | ✅ Ilimitadas |
| **Dominios personalizados por tienda** (verificación DNS TXT + routing `Host`) | ❌ | ✅ Ilimitados |
| **White-label en recibos y correos** (oculta el sello en comprobantes y emails) | ❌ | ✅ |
| **Visor de Seguridad y Auditoría** (logins fallidos, CSRF, rate limits, webhooks) | ❌ | ✅ |
| **Alertas multicanal en Discord y Slack** (webhooks cifrados por tienda) | ❌ | ✅ |
| **Editor de Correos por tienda** (asunto, bienvenida, firma y color) | ❌ | ✅ |
| **Entrega automática de Repos Privados de GitHub** (invitación de lectura post-pago) | ❌ | ✅ |
| Firma criptográfica **Ed25519** (1 instancia activa transferible) | — | ✅ |

> **¿Necesitas PayFlan Pro?**  
> 👉 [**Obtener licencia PayFlan Pro ($25 USD · pago único)**](https://app.payflan.com/buy/payments-pro?store=payflan) — entrega instantánea de tu token oficial `PAYLIC1...` firmado con Ed25519. Actívalo en segundos desde **Dashboard → Multi-tienda & Pro**.

---

## Pasarelas soportadas

| Región | Pasarelas incluidas (PCI-free) |
| --- | --- |
| **Globales** | **Whop** (checkout embebido + Apple Pay / Google Pay / ACH / Cripto), **PayPal** (Smart Buttons embebidos), **Stripe** (Checkout + suscripciones), **Cripto** (NOWPayments: USDT, USDC, BTC y +150 monedas) |
| **Guatemala** | **Recurrente** (checkout embebido en tu dominio), **Transferencia Bancaria / Depósito / QR** (BI, Banrural, BAC, G&T con aprobación en 1 clic), **Tilopay**, **Pagalo**, **QPayPro**, **CyberSource / VisaNet-NeoNet** |
| **Latinoamérica** | **Mercado Pago**, **Conekta**, **Openpay (BBVA)**, **PayU LatAm**, **dLocal Go** |

---

## Self-host con Docker (recomendado en VPS)

Corre como un solo contenedor en cualquier VPS, Coolify, Dokploy o Portainer, con SQLite auto-migrado y archivos persistidos en `/data`.

```bash
git clone https://github.com/Juvini1S/payflan && cd payflan
cp .env.docker.example .env.docker
# Edita APP_URL en .env.docker (AUTH_SECRET y ENCRYPTION_KEY se generan solos en /data/.secrets.env)
docker compose -f docker-compose.image.yml up -d
```

Para actualizar a la última versión:

```bash
docker compose -f docker-compose.image.yml pull && docker compose -f docker-compose.image.yml up -d
```

¿Prefieres compilar localmente desde el código fuente? Usa `docker compose up -d --build`.

### Guías de despliegue completas
- [Self-hosting con Docker (SQLite / Turso + Cloudflare R2 opcional)](docs/deploy-docker.md)
- [Despliegue serverless en Cloudflare Workers (D1 + R2)](docs/deploy-cloudflare.md)

---

## API de Licencias de Software

Cualquier app (desktop, SaaS self-hosted, plugins, CLI) puede validar licencias emitidas por PayFlan con 3 endpoints públicos (regla estricta de **1 instancia activa a la vez**, con soporte para desactivar y mover de servidor):

```bash
# 1. Activar licencia en una instancia
curl -X POST https://tu-dominio.com/api/v1/licenses/activate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"PAY-PRO-...","instanceId":"srv-01","instanceName":"Producción"}'

# 2. Validar licencia activa
curl -X POST https://tu-dominio.com/api/v1/licenses/validate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"PAY-PRO-...","instanceId":"srv-01"}'

# 3. Desactivar para moverla a otra instalación
curl -X POST https://tu-dominio.com/api/v1/licenses/deactivate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"PAY-PRO-...","instanceId":"srv-01"}'
```

### Webhooks salientes (`HMAC-SHA256`)

Cada evento (`order.paid`, `order.refunded`, `subscription.renewed`, `subscription.cancelled`, `license.created`, `license.updated`, `license.revoked`, `license.reactivated`, etc.) se envía firmado en el header `X-Payments-Signature: t=<unix_ts>,v1=<hmac_sha256_hex>` calculado sobre `${timestamp}.${rawBody}`. Además puedes reenviar cualquier entrega fallida en 1 clic desde **Dashboard → API & Webhooks**.

---

## Desarrollo local

```bash
git clone https://github.com/Juvini1S/payflan && cd payflan
cp .env.example .env.local
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000) — la base SQLite se crea y migra automáticamente en `./data/payments.db`.

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo (Next.js + SQLite local) |
| `npm test` | Suite de pruebas unitarias (criptografía, pasarelas, licencias, R2, CSV) |
| `npm run typecheck` | Verificación estricta de TypeScript (`tsc --noEmit`) |
| `npm run build:docker` | Compila el bundle `standalone` para Docker |
| `npm run build:cf` | Compila para Cloudflare Workers (`opennextjs-cloudflare`) |

---

## Seguridad y Licencia

- **Cifrado en reposo:** Credenciales de pasarelas, tokens de Telegram y secretos de webhook cifrados con **AES-256-GCM**.
- **Verificación Pro sin internet:** Tokens `PAYLIC1...` firmados con **Ed25519** verificados contra la clave pública embebida en el binario.
- **Licencia:** El núcleo open-source de Payments se distribuye bajo **Apache License 2.0**; las funcionalidades **Pro** (Multi-tienda y Dominios personalizados) requieren una licencia comercial oficial. Consulta [LICENSE](LICENSE) para más detalles.
