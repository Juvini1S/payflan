# Self-hosting Payments with Docker

Payments corre en un solo contenedor Docker con SQLite (modo WAL + auto-migración) y almacenamiento local en `/data`.

## 1. Despliegue usando la imagen de GHCR (recomendado)

Si el repositorio/paquete en GHCR es privado, inicia sesión primero en tu servidor con un GitHub Personal Access Token (`read:packages`):

```bash
echo <TU_GITHUB_PAT> | docker login ghcr.io -u Juvini1S --password-stdin
```

Clona el repo, configura tus variables y levanta el contenedor:

```bash
git clone https://github.com/Juvini1S/payments && cd payments
cp .env.docker.example .env.docker
nano .env.docker   # Cambia APP_URL por tu dominio (ej. https://pagos.tudominio.com)
docker compose -f docker-compose.image.yml up -d
```

Verifica que levantó bien:

```bash
curl http://localhost:3000/api/health
```

## 2. Actualizar a una nueva versión

```bash
docker compose -f docker-compose.image.yml pull && docker compose -f docker-compose.image.yml up -d
```

## 3. Compilar localmente desde el código fuente

```bash
docker compose up -d --build
```

## 4. Persistencia y Backups automáticos a Telegram

Todo lo importante vive dentro del volumen `payments-data` montado en `/data`:
- `/data/payments.db` — Base de datos SQLite (tiendas, productos, órdenes, licencias, pasarelas cifradas).
- `/data/storage/` — Comprobantes de transferencias, logos y archivos digitales (o **Cloudflare R2** si configuras `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` en `.env.docker`).
- `/data/.secrets.env` — Secretos auto-generados si dejaste `AUTH_SECRET` o `ENCRYPTION_KEY` vacíos.

### Usar Cloudflare R2 desde Docker (opcional)
Si prefieres guardar logos, boletas y archivos digitales (hasta 50 MB) en **Cloudflare R2** en lugar del disco del VPS:
1. Crea un bucket en **Cloudflare → R2** (ej. `payments-storage`).
2. Ve a **R2 → Manage R2 API Tokens → Create API token** (permiso *Object Read & Write* sobre ese bucket).
3. Agrega en tu `.env.docker`:
   ```env
   R2_ACCOUNT_ID=tu_account_id_de_cloudflare
   R2_BUCKET=payments-storage
   R2_ACCESS_KEY_ID=tu_access_key
   R2_SECRET_ACCESS_KEY=tu_secret_key
   ```
4. Reinicia el contenedor y verifica en `GET /api/health` que responda `"storage": "cloudflare-r2-s3"`.

### Alertas nativas a Telegram
Tienes dos formas de activar las alertas (ventas confirmadas, renovaciones, comprobantes bancarios pendientes y reembolsos):
1. **Por tienda (recomendado para Multi-tienda):** entra a **Dashboard → Tienda & Marca**, pega tu `Telegram Bot Token` (de `@BotFather`) y tu `Telegram Chat ID`, marca **Activar alertas**, guarda y prueba con **🔔 Probar alerta Telegram**. El token se cifra con AES-256-GCM en tu base de datos.
2. **Global vía `.env.docker`:** agrega `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` en tu `.env.docker` y reinicia el contenedor.

### Backup automático de `payments.db` a Telegram
Payments usa `SQLite VACUUM INTO` para generar una copia atómica consistente sin detener el servicio (compatible con modo WAL) y la sube directo a tu chat/canal de Telegram:
- **Backup manual en 1 clic:** desde **Dashboard → Tienda & Marca → 🗄️ Enviar backup SQLite a Telegram**.
- **Backup automático integrado (sin cron externo):** agrega en `.env.docker`:
  ```env
  TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
  TELEGRAM_CHAT_ID=-1001234567890
  BACKUP_AUTO_ENABLED=true
  BACKUP_INTERVAL_HOURS=24
  ```
- **Cron externo (opcional):** define `CRON_SECRET` en `.env.docker` y llama cuando quieras a:
  ```bash
  curl -X POST https://pagos.tudominio.com/api/admin/backup-db \
    -H "Authorization: Bearer $CRON_SECRET"
  ```

## 5. Multi-moneda en Checkout (USD / GTQ / otras)

En **Dashboard → Tienda & Marca → Multi-moneda en Checkout**, configura las tasas desde tu moneda base (o usa el botón **`⚡ Preset USD ↔ GTQ (7.80)`**). Al guardar, tus páginas `/buy/<slug>` mostrarán un selector de moneda en vivo que convierte el producto, variantes, cuentas extra y cupones al instante.

## 6. Reverse Proxy y Dominios Personalizados (Pro)

Coloca Caddy, Nginx o Traefik frente al puerto `3001` (o tu `HOST_PORT`) pasando el encabezado `Host` original (`X-Forwarded-Host` / `Host`) para que el enrutador de dominios personalizados de Multi-tienda resuelva cada tienda automáticamente.
