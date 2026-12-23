# Self-Hosting PayFlan with Docker

PayFlan runs as a single lightweight Docker container with auto-migrated SQLite (WAL mode) and persistent storage in `/data` (or optional **Cloudflare R2**).

---

## 1. Fresh Installation (GHCR Pre-built Image — Recommended)

Clone the repository, configure `.env.docker`, and start the container:

```bash
git clone https://github.com/Juvini1S/payflan && cd payflan
cp .env.docker.example .env.docker
nano .env.docker   # Set APP_URL to your public domain (e.g. https://pay.yourdomain.com)
docker compose -f docker-compose.image.yml up -d
```

Verify that PayFlan is healthy (replace `3001` if you changed `HOST_PORT`):

```bash
curl http://127.0.0.1:3001/api/health
```

Then open your browser at `https://pay.yourdomain.com/login` to create the owner admin account.

---

## 2. Updating PayFlan to the Latest Release

Updating takes **one command** and automatically runs any new SQLite migrations on startup without touching your data in `/data`:

```bash
cd payflan
docker compose -f docker-compose.image.yml pull && docker compose -f docker-compose.image.yml up -d
```

Check logs after updating:

```bash
docker compose -f docker-compose.image.yml logs -n 40
```

> **Tip:** Before major updates, you can trigger a 1-click SQLite backup from **Dashboard → Store & Brand → Send SQLite backup to Telegram**, or copy the database directly:
> ```bash
> docker cp payments:/data/payments.db ./backup-payflan-$(date +%F).db
> ```

---

## 3. Building Locally from Source (Optional)

If you prefer building the Docker image on your own server instead of pulling from GHCR:

```bash
docker compose up -d --build
```

---

## 4. Persistence, Cloudflare R2 & Telegram Backups

All persistent state lives in the Docker volume mounted at `/data`:
- `/data/payments.db` — SQLite database (stores, products, orders, licenses, encrypted gateway credentials).
- `/data/storage/` — Uploaded logos, product covers, bank transfer receipts, and digital files (unless Cloudflare R2 is configured).
- `/data/.secrets.env` — Auto-generated `AUTH_SECRET` and `ENCRYPTION_KEY` (mode `600`) when left blank in `.env.docker`.

### Optional: Cloudflare R2 Storage from Docker
To store logos, bank receipts, and digital downloads (up to 50 MB) in **Cloudflare R2**:
1. Create a bucket in **Cloudflare → R2** (e.g. `payflan-storage`).
2. Go to **R2 → Manage R2 API Tokens → Create API token** (*Object Read & Write* on that bucket).
3. Add these 4 variables to `.env.docker`:
   ```env
   R2_ACCOUNT_ID=your_cloudflare_account_id
   R2_BUCKET=payflan-storage
   R2_ACCESS_KEY_ID=your_r2_access_key
   R2_SECRET_ACCESS_KEY=your_r2_secret_key
   ```
4. Restart the container and confirm `GET /api/health` returns `"storage": "cloudflare-r2-s3"`.

### Native Telegram Alerts & Automatic SQLite Backups
- **Per-store alerts (recommended):** configure `Telegram Bot Token` and `Telegram Chat ID` in **Dashboard → Store & Brand** (encrypted with AES-256-GCM).
- **Automatic scheduled SQLite backup to Telegram (`VACUUM INTO`, zero-downtime):** add to `.env.docker`:
  ```env
  TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
  TELEGRAM_CHAT_ID=-1001234567890
  BACKUP_AUTO_ENABLED=true
  BACKUP_INTERVAL_HOURS=24
  ```
- **External cron (optional):** set `CRON_SECRET` in `.env.docker` and call:
  ```bash
  curl -X POST https://pay.yourdomain.com/api/admin/backup-db \
    -H "Authorization: Bearer $CRON_SECRET"
  ```

---

## 5. Reverse Proxy, HTTPS & Custom Domains (Pro)

Place **Nginx, Caddy, Traefik, or aaPanel** in front of `http://127.0.0.1:3001` (or your `HOST_PORT`) forwarding the original `Host` header (`$host` / `X-Forwarded-Host`) and `X-Forwarded-Proto`.

- If using **Cloudflare Proxy (orange cloud)**, set Cloudflare **SSL/TLS mode to Full (Strict)** with a valid Let's Encrypt or Cloudflare Origin certificate on your reverse proxy.
- For **PayFlan Pro Custom Domains**, point each custom domain's DNS to your VPS reverse proxy forwarding the original `Host` header so PayFlan routes each store automatically.
