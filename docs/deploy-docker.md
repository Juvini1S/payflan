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

## 4. Persistencia y Backups

Todo lo importante vive dentro del volumen `payments-data` montado en `/data`:
- `/data/payments.db` — Base de datos SQLite (tiendas, productos, órdenes, licencias, pasarelas cifradas).
- `/data/storage/` — Comprobantes de transferencias y archivos digitales.
- `/data/.secrets.env` — Secretos auto-generados si dejaste `AUTH_SECRET` o `ENCRYPTION_KEY` vacíos.

## 5. Reverse Proxy y Dominios Personalizados (Pro)

Coloca Caddy, Nginx o Traefik frente al puerto `3000` pasando el encabezado `Host` original (`X-Forwarded-Host` / `Host`) para que el enrutador de dominios personalizados de Multi-tienda resuelva cada tienda automáticamente.
