# PayFlan — Quickstart Guide

Welcome to **PayFlan**, your self-hosted payment gateway orchestrator and **digital + physical** commerce platform (0% platform fees, 100% PCI-free).  
In this guide you will deploy your instance in minutes, connect your gateways, sell digital or physical products, and activate **PayFlan Pro**.

> 🇪🇸 ¿Prefieres español? Lee la [Guía de Inicio Rápido en Español](./GUIA-INICIO.md).

---

## 1. Minimum Requirements

- A Linux VPS (1 GB RAM is plenty) with **Docker + Docker Compose** installed.
- A domain or subdomain pointing to your server IP (e.g., `app.yourdomain.com`).
- **Recommended optionals:**
  - **Resend** (free tier) for receipts, Customer Portal OTP codes, shipping updates, and renewal/abandoned-checkout emails.
  - **Telegram** for real-time sale alerts and automated SQLite backups.
  - **Cloudflare R2** for large digital file storage.
  - **GitHub Token** *(only if using PayFlan Pro to invite buyers to private GitHub repositories)*.

---

## 2. Clean Docker Setup (5 Minutes)

### Step 1: Clone the repository
```bash
git clone https://github.com/Juvini1S/payflan.git
cd payflan
```

### Step 2: Configure your environment
```bash
cp .env.docker.example .env.docker
nano .env.docker
```

Essential variables:
```env
APP_NAME=PayFlan
APP_URL=https://app.yourdomain.com
HOST_PORT=3001
PORT=3000

# Leave empty on first install: Docker auto-generates and persists them in /data/.secrets.env
AUTH_SECRET=
ENCRYPTION_KEY=

DATABASE_URL=file:/data/payments.db
STORAGE_DIR=/data/storage

# Recommended in production: blocks public signups after creating your owner account
ALLOW_PUBLIC_SIGNUP=false
```

### Step 3: Check for free ports (if running other Docker containers)
```bash
docker ps --format "table {{.Names}}\t{{.Ports}}"
ss -tulnp | grep :3001
```
If `:3001` is already in use, set `HOST_PORT=3005` (or any free port) in `.env.docker`.

### Step 4: Start the container
```bash
docker compose --env-file .env.docker -f docker-compose.image.yml up -d
curl http://127.0.0.1:3001/api/health
```
Once it returns `{"ok":true,...}`, your PayFlan instance is live (all SQLite migrations run automatically on startup).

---

## 3. Domain, HTTPS & Cloudflare Webhooks

Point your domain (`app.yourdomain.com`) to `http://127.0.0.1:3001` via **Nginx**, **aaPanel**, **Caddy**, **Coolify**, or **Cloudflare Tunnel** with SSL enabled.

- **Nginx / aaPanel:** keep **Reverse Proxy Cache OFF** and set `client_max_body_size 50M;` so digital uploads up to 50 MB succeed.
- **Cloudflare Free Plan (avoid `403` on webhooks):**
  - Go to **Security → Bots** and turn **Bot Fight Mode OFF**.
  - Go to **Security → WAF → Custom rules** and add a **Skip** rule for:
    `(http.host eq "app.yourdomain.com" and starts_with(http.request.uri.path, "/api/webhooks/gateway/"))`

---

## 4. First Steps in Your Dashboard

1. **Create owner account & pick Store Type:** choose **Digital / Software**, **Physical Store** (enables stock, multi-product cart, shipping address + WhatsApp, and carrier tracking while hiding license fields), or **Hybrid**.
2. **Connect Payment Gateways (`Dashboard → Gateways`):** choose from 15 PCI-free connectors (**Whop Embedded**, **PayPal Smart Buttons**, **Recurrente**, **Stripe**, **Bank Transfer**, **Mercado Pago**, **NOWPayments Crypto**, and more). Use **Auto-fill suggested fee** by country/region if you want to pass gateway fees to the buyer, or leave at `0` to absorb them.
3. **Customize Branding (`Dashboard → Store & Brand`):**
   - Set `EMAIL_FROM` in `.env.docker` (e.g. `no-reply@yourdomain.com`) as the sender, and set **Support Email (`Reply-To`)** in Store & Brand (e.g. `support@yourdomain.com`) where buyer replies go.
   - Upload your **Apple Pay domain association** file (Whop/Stripe) to automatically publish `/.well-known/apple-developer-merchantid-domain-association`.
   - Optionally add **Meta Pixel, GA4, or TikTok Pixel** IDs, configure **WhatsApp Commerce** (pre-filled WhatsApp support & bank-receipt button), set a **Free-Shipping threshold**, and enable **Abandoned Checkout Recovery**.
4. **Boost Conversion (`Dashboard → Products`):**
   - Attach **1-Click Order Bumps** to any product, configure **compare-at strikethrough prices**, and moderate **Verified Buyer Reviews** from **Dashboard → Customers**.
   - Embed a Zero-PCI checkout modal on any external website:
     ```html
     <script src="https://app.yourdomain.com/embed.js" defer></script>
     <button data-payflan-checkout="https://app.yourdomain.com/buy/your-product">Buy Now</button>
     ```

---

## 5. Software License API (`/api/v1/licenses/*`)

Any desktop app, SaaS, CLI, or plugin can activate, validate, and deactivate licenses issued by PayFlan:

```bash
# 1. Activate a license on a device/server
curl -X POST https://app.yourdomain.com/api/v1/licenses/activate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"APP-PRO-...","instanceId":"device-01","instanceName":"Production"}'

# 2. Validate an active license
curl -X POST https://app.yourdomain.com/api/v1/licenses/validate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"APP-PRO-...","instanceId":"device-01"}'

# 3. Deactivate to move to another device/server
curl -X POST https://app.yourdomain.com/api/v1/licenses/deactivate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"APP-PRO-...","instanceId":"device-01"}'
```

---

## 6. Activating PayFlan Pro (`PAYLIC1...`)

Go to **Dashboard → Multi-store & Pro**, paste your `PAYLIC1...` token, and click **Activate Pro License**.  
Unlocks all **7 Pro features**: Unlimited Stores (with Consolidated Overview), Custom Domains, **White-label Storefront, Receipts, Emails & per-store Dynamic Favicon**, Security & Audit Viewer, Discord & Slack Alerts, Per-store Email Editor (with Live Pro vs Core Preview), and Automatic Private GitHub Repo Delivery.

---

## 7. Updating & Backups

```bash
cd payflan
git pull
docker compose --env-file .env.docker -f docker-compose.image.yml pull && docker compose --env-file .env.docker -f docker-compose.image.yml up -d
```

Manual SQLite backup:
```bash
docker cp payments:/data/payments.db ./backup-payflan-$(date +%F).db
```
