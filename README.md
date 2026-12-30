<p align="center">
  <img src="public/brand/github-banner.webp" alt="PayFlan — Self-hosted digital & physical commerce platform" width="100%" />
</p>

# PayFlan

**Self-hosted payment gateway orchestrator & digital/physical commerce platform for Global, LatAm, and Guatemala merchants.**  
Accept payments directly into your own gateway account — **0% platform fees, 100% PCI-free** — from a single Docker container or Cloudflare Workers.

[![Website](https://img.shields.io/badge/website-payflan.com-059669.svg)](https://payflan.com)
[![Live Demo](https://img.shields.io/badge/demo-Live%20Interactive%20Demo-e11d48.svg)](https://demo.payflan.com/login)
[![License](https://img.shields.io/badge/license-Apache%202.0%20%2B%20Pro-0d9488.svg)](LICENSE)
[![Gateways](https://img.shields.io/badge/gateways-15%20PCI--free-0284c7.svg)](#supported-gateways)
[![Quickstart EN](https://img.shields.io/badge/docs-Quickstart%20(EN)-0f766e.svg)](docs/QUICKSTART.md)
[![Guía ES](https://img.shields.io/badge/docs-Gu%C3%ADa%20(ES)-0f766e.svg)](docs/GUIA-INICIO.md)

> 🚀 **Try it right now:** Explore the [**Live Interactive Demo**](https://demo.payflan.com/login) (1-click Admin + Digital & Physical stores + [**Customer Portal Demo**](https://demo.payflan.com/portal)) or see PayFlan selling itself in production at [**app.payflan.com/store/payflan**](https://app.payflan.com/store/payflan).  
> 📖 **Deploying for the first time?** Follow the step-by-step [**Quickstart Guide (English)**](docs/QUICKSTART.md) or [**Guía de Inicio Rápido (Español)**](docs/GUIA-INICIO.md).

---

## Why PayFlan?

- **100% yours, 0% platform fee:** Buyers pay straight into your Whop, PayPal, Recurrente, Stripe, Mercado Pago, or local bank account. No 5%–10% middleman tax, no payout holds.
- **PCI-free by design:** Card data never touches your server (certified embedded iframes, Smart Buttons, and hosted checkout redirects).
- **Digital, Physical & Hybrid commerce in one container:** Storefront, multi-currency checkout, shopping cart & shipping, 24/7 Customer Portal, Software License Authority, subscriptions, coupons, clickable external delivery links (MEGA, Dropbox, Drive, Notion), conversion pixels, abandoned cart recovery, HMAC webhooks, Telegram alerts + SQLite backups, bilingual **EN / ES** UI, and Light / Dark mode.

---

## PayFlan Core (Free / Open-Source) vs PayFlan Pro

| Capability | PayFlan Core (Apache-2.0) | PayFlan Pro |
| --- | :---: | :---: |
| **15 active gateways** (Global, LatAm & Guatemala) + country-aware fee presets | ✅ | ✅ |
| **Digital, Physical, or Hybrid stores** (stock tracking, persistent cart with coupons & free-shipping bar, compare-at pricing & sorting) | ✅ | ✅ |
| **1-Click Order Bumps**, **WhatsApp Commerce**, **Verified Buyer Reviews**, **PDF Receipts** & **Zero-PCI Embed Modal (`embed.js`)** | ✅ | ✅ |
| Protected digital downloads (Local / R2) + clickable external links (MEGA, Drive, Dropbox, Notion) | ✅ | ✅ |
| One-time, monthly, annual & lifetime variants, subscriptions & **Pay-What-You-Want (PWYW)** | ✅ | ✅ |
| Multi-currency checkout (USD, GTQ, EUR, MXN, etc.), coupons & optional fee pass-through | ✅ | ✅ |
| Native per-store **Apple Pay domain association** (`.well-known/apple-developer-merchantid-domain-association`) | ✅ | ✅ |
| **Software License Authority** (1 active instance, extra seats, 3D QR Pass, `/api/v1/licenses/*`) | ✅ | ✅ |
| **Net earnings vs Gross/Fees** analytics chart, period comparison & **CSV** export | ✅ | ✅ |
| **Conversion Pixels** (Meta Pixel, GA4, TikTok Pixel) & **Abandoned Checkout Recovery** emails | ✅ | ✅ |
| API Keys with scopes + `HMAC-SHA256` webhooks with 1-click **Retry** | ✅ | ✅ |
| **Telegram real-time alerts** + **automatic SQLite → Telegram backups** | ✅ | ✅ |
| Full bilingual **English / Spanish (`EN \| ES`)** Dashboard, Storefront & auto-translated merchant copy + Light / Dark mode | ✅ | ✅ |
| **Unlimited Multi-Store** (isolated catalogs, branding, gateways & webhooks + consolidated overview) | 1 store | ✅ Unlimited |
| **Custom Domains per store** (DNS TXT verification + `Host` routing) | ❌ | ✅ Unlimited |
| **White-label storefront, receipts, emails & per-store favicon** (removes Powered by PayFlan + custom tab icon) | ❌ | ✅ |
| **Security & Audit Viewer** (failed logins, CSRF/rate-limit blocks, rejected webhooks) | ❌ | ✅ |
| **Discord & Slack alerts** (encrypted per-store webhooks) | ❌ | ✅ |
| **Per-store Email Editor + Live Preview** (custom subject, welcome copy, footer signature & accent color) | ❌ | ✅ |
| **Automatic Private GitHub Repo Delivery** (read-only collaborator invite after payment) | ❌ | ✅ |
| Offline-verifiable **Ed25519** license token (1 active instance, transferable anytime) | — | ✅ |

> **Need PayFlan Pro?**  
> 👉 [**Get PayFlan Pro ($25 USD · one-time payment)**](https://app.payflan.com/buy/payments-pro?store=payflan) — instant delivery of your signed `PAYLIC1...` Ed25519 token. Activate in seconds from **Dashboard → Multi-Store & Pro**.

---

## Supported Gateways

| Region | Included Connectors (100% PCI-free) |
| --- | --- |
| **Global** | **Whop** (embedded checkout + Apple Pay / Google Pay / ACH / Wire / Crypto), **PayPal** (embedded Smart Buttons), **Stripe** (Checkout + subscriptions), **Crypto** (NOWPayments: USDT, USDC, BTC & 200+ coins) |
| **Guatemala** | **Recurrente** (embedded checkout on your domain), **Bank Transfer / Deposit / QR** (BI, Banrural, BAC, G&T with receipt upload & 1-click approval), **Tilopay**, **Pagalo**, **QPayPro**, **CyberSource / VisaNet-NeoNet** |
| **Latin America** | **Mercado Pago**, **Conekta**, **Openpay (BBVA)**, **PayU LatAm**, **dLocal Go** |

---

## Self-Host with Docker (Recommended on VPS)

Runs as a single container on any VPS, Coolify, Dokploy, or Portainer, with auto-migrated SQLite and persistent uploads in `/app/data`.

```bash
git clone https://github.com/Juvini1S/payflan && cd payflan
cp .env.docker.example .env.docker
# Edit APP_URL in .env.docker (AUTH_SECRET and ENCRYPTION_KEY auto-generate on first boot)
docker compose -f docker-compose.image.yml up -d
```

Update to the latest release anytime:

```bash
docker compose -f docker-compose.image.yml pull && docker compose -f docker-compose.image.yml up -d
```

Want to build from source instead? Run `docker compose up -d --build`.

### Full Deployment Guides
- [Quickstart Guide (English)](docs/QUICKSTART.md)
- [Guía de Inicio Rápido (Español)](docs/GUIA-INICIO.md)
- [Docker Self-Hosting (SQLite / Turso + optional Cloudflare R2)](docs/deploy-docker.md)
- [Serverless Deployment on Cloudflare Workers (D1 + R2)](docs/deploy-cloudflare.md)

---

## Software License API

Any desktop app, self-hosted SaaS, plugin, or CLI can validate licenses issued by PayFlan using 3 public endpoints (enforces **1 active instance at a time**, transferable on deactivation):

```bash
# 1. Activate a license on an instance
curl -X POST https://your-domain.com/api/v1/licenses/activate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"PAY-PRO-...","instanceId":"srv-01","instanceName":"Production"}'

# 2. Validate an active license
curl -X POST https://your-domain.com/api/v1/licenses/validate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"PAY-PRO-...","instanceId":"srv-01"}'

# 3. Deactivate to transfer to another server
curl -X POST https://your-domain.com/api/v1/licenses/deactivate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"PAY-PRO-...","instanceId":"srv-01"}'
```

### Zero-PCI Embeddable Checkout Modal (`embed.js`)

Drop a native PayFlan checkout modal onto any external website (HTML, WordPress, Astro, Next.js) in two lines:

```html
<script src="https://your-domain.com/embed.js" defer></script>
<button data-payflan-checkout="https://your-domain.com/buy/your-product">Buy Now</button>
```

### Outbound Webhooks (`HMAC-SHA256`)

Every event (`order.paid`, `order.refunded`, `subscription.renewed`, `subscription.cancelled`, `license.created`, `license.updated`, `license.revoked`, `license.reactivated`, etc.) is signed via the `X-Payments-Signature: t=<unix_ts>,v1=<hmac_sha256_hex>` header computed over `${timestamp}.${rawBody}`. Failed deliveries can be retried in 1 click from **Dashboard → API & Webhooks**.

---

## Local Development

```bash
git clone https://github.com/Juvini1S/payflan && cd payflan
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — SQLite initializes and migrates automatically in `./data/payments.db`.

| Command | Description |
| --- | --- |
| `npm run dev` | Local development server (Next.js + SQLite) |
| `npm test` | Unit test suite (crypto, gateways, licenses, R2, CSV, security) |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) |
| `npm run build:docker` | Builds the standalone Docker bundle |
| `npm run build:cf` | Builds for Cloudflare Workers (`opennextjs-cloudflare`) |

---

## Security & License

- **Encryption at rest:** Gateway credentials, Telegram tokens, and webhook secrets are encrypted with **AES-256-GCM**.
- **Offline Pro verification:** `PAYLIC1...` tokens are signed with **Ed25519** and verified locally against the embedded public key.
- **License:** PayFlan Core is open-source under the **Apache License 2.0**; **PayFlan Pro** commercial modules (Multi-Store, Custom Domains, White-label, Security Viewer, Discord/Slack, Email Editor, Private GitHub Repo Delivery) require an official Pro license. See [LICENSE](LICENSE) for details.
