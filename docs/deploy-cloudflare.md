# Deploying PayFlan on Cloudflare Workers (D1 + R2)

In addition to Docker, PayFlan can run 100% serverless on **Cloudflare Workers** using:
* **Cloudflare D1** as your Edge SQLite database (binding `DB`).
* **Cloudflare R2** for logos, bank receipts, and digital downloads (binding `STORAGE`).

> **Docker vs Workers:** Cloudflare D1 native bindings are available inside Cloudflare Workers. If you run PayFlan in **Docker (VPS)**, use local SQLite (`/data/payments.db`) or Turso (`libsql://...`), plus optional **Cloudflare R2** (see [deploy-docker.md](deploy-docker.md)).

---

## 1. Prerequisites

```bash
git clone https://github.com/Juvini1S/payflan && cd payflan
npm install
npx wrangler login
```

---

## 2. Create the D1 Database and R2 Bucket

```bash
# 1. Create D1 database
npx wrangler d1 create payflan-db

# 2. Create R2 bucket for logos, receipts, and digital downloads
npx wrangler r2 bucket create payflan-storage
```

Copy the `database_id` returned by `wrangler d1 create payflan-db` into `wrangler.jsonc`:

```jsonc
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "payflan-db",
      "database_id": "YOUR-DATABASE-ID-HERE",
      "migrations_dir": "drizzle"
    }
  ],
```

---

## 3. Configure Required & Optional Secrets

```bash
# Required (generate 64-char random hex strings via `openssl rand -hex 32`)
npx wrangler secret put AUTH_SECRET
npx wrangler secret put ENCRYPTION_KEY

# Public URL of your Worker / custom domain (e.g. https://pay.yourdomain.com)
npx wrangler secret put APP_URL

# Optional: transactional emails via Resend
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM

# Optional: global Telegram alerts
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

---

## 4. Apply D1 Migrations & Deploy (and Update)

```bash
# Apply all Drizzle SQL migrations to remote D1 and deploy
npm run deploy
```

To update in the future:

```bash
git pull origin main
npm install
npm run deploy
```

---

## 5. Verify D1 & R2 Health

```bash
curl https://pay.yourdomain.com/api/health
```

Expected response:

```json
{
  "ok": true,
  "database": "cloudflare-d1",
  "storage": "cloudflare-r2"
}
```

## 6. Custom Domains & Multi-Store (Pro)

In **Cloudflare Dashboard → Workers & Pages → payflan → Settings → Domains & Routes**, add your main domain (e.g. `pay.yourdomain.com`) and any additional custom store domains verified in **Dashboard → Multi-Store & Pro**.
