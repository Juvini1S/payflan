# Desplegar Payments en Cloudflare Workers (D1 + R2)

Además de Docker, Payments está preparado para correr 100% serverless en **Cloudflare Workers** usando:
* **Cloudflare D1** como base de datos SQLite en el Edge (binding `DB`).
* **Cloudflare R2** como almacenamiento de logos, boletas y archivos digitales (binding `STORAGE`).

> **Nota sobre Docker vs Workers:** Cloudflare D1 solo ofrece binding nativo de baja latencia dentro de Cloudflare Workers. Si corres Payments en **Docker (VPS)**, usa SQLite local (`/data/payments.db`) o Turso (`libsql://...`) para la base de datos, y opcionalmente **Cloudflare R2** para archivos (ver [deploy-docker.md](deploy-docker.md)).

---

## 1. Requisitos previos

```bash
git clone https://github.com/Juvini1S/payments && cd payments
npm install
npx wrangler login
```

---

## 2. Crear la base de datos D1 y el bucket R2

```bash
# 1. Crear base de datos D1
npx wrangler d1 create payments-db

# 2. Crear bucket R2 para logos, boletas y archivos digitales
npx wrangler r2 bucket create payments-storage
```

Copia el `database_id` que te devolvió `wrangler d1 create payments-db` y pégalo en `wrangler.jsonc`:

```jsonc
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "payments-db",
      "database_id": "TU-DATABASE-ID-AQUI",
      "migrations_dir": "drizzle"
    }
  ],
```

---

## 3. Configurar secretos obligatorios y opcionales

```bash
# Obligatorios (genera valores largos aleatorios de 64 caracteres hex)
npx wrangler secret put AUTH_SECRET
npx wrangler secret put ENCRYPTION_KEY

# URL pública de tu Worker / dominio personalizado (ej. https://pagos.ejemplo.com)
npx wrangler secret put APP_URL

# Opcionales: correos con Resend
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM

# Opcionales: alertas globales a Telegram
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

---

## 4. Aplicar migraciones en D1 y desplegar

```bash
# Aplicar todas las tablas en D1 remoto (drizzle/0001..0005.sql)
npm run db:migrate:remote

# Compilar y desplegar en Cloudflare Workers
npm run build:cf
npm run deploy
```

---

## 5. Verificar que D1 y R2 quedaron activos

```bash
curl https://pagos.ejemplo.com/api/health
```

Debes ver:

```json
{
  "ok": true,
  "database": "cloudflare-d1",
  "storage": "cloudflare-r2"
}
```

## 6. Dominios personalizados y Multi-tienda (Pro)

En **Cloudflare Dashboard → Workers & Pages → payments → Settings → Domains & Routes**, agrega tu dominio principal (ej. `pagos.ejemplo.com`) y cualquier dominio adicional que vayas a conectar en **Multi-tienda & Pro**.
