# Guía de Inicio Rápido — PayFlan

Bienvenido a **PayFlan**, tu plataforma *self-hosted* de pasarelas de pago y comercio **digital y físico** (0 % de comisión por venta, 100 % PCI-free).  
En esta guía aprenderás desde cero a instalar tu instancia en minutos, conectar tus pasarelas, vender productos digitales o físicos, gestionar envíos o licencias y activar **PayFlan Pro**.

---

## 1. Requisitos mínimos

- Un servidor VPS con Linux (1 GB de RAM es suficiente) y **Docker + Docker Compose** instalados.
- Un dominio o subdominio apuntando a la IP de tu servidor (ej. `pagos.tudominio.com`).
- **Opcionales recomendados:**
  - **Resend** (plan gratuito) para recibos, códigos OTP del Portal de Clientes y correos de envío/renovación.
  - **Telegram** para alertas de ventas en tiempo real y respaldos automáticos de tu base de datos.
  - **Cloudflare R2** para almacenar archivos digitales grandes en la nube.
  - **GitHub Token** *(solo si usas PayFlan Pro para entregar repositorios privados)*.

---

## 2. Instalación limpia con Docker (5 minutos)

### Paso 1: Descargar el repositorio
```bash
git clone https://github.com/Juvini1S/payflan.git
cd payflan
```

### Paso 2: Configurar tus variables de entorno
```bash
cp .env.docker.example .env.docker
nano .env.docker
```

Variables esenciales para comenzar:
```env
APP_NAME=PayFlan
APP_URL=https://pagos.tudominio.com
HOST_PORT=3001
PORT=3000

# Déjalos vacíos en tu primera instalación: Docker los genera y guarda automáticamente en /data/.secrets.env
AUTH_SECRET=
ENCRYPTION_KEY=

# Base de datos SQLite local y almacenamiento persistente
DATABASE_URL=file:/data/payments.db
STORAGE_DIR=/data/storage

# Recomendado en producción: bloquea registros públicos después de crear tu cuenta dueña
ALLOW_PUBLIC_SIGNUP=false
```

> [!TIP]
> **Variables opcionales recomendadas:**
> - **Correos (Resend):** `EMAIL_PROVIDER=resend`, `EMAIL_FROM=Tu Tienda <noreply@tudominio.com>`, `RESEND_API_KEY=re_...`
> - **Alertas y Backups en Telegram:** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `BACKUP_AUTO_ENABLED=true`
> - **Base de datos en la nube (Turso):** `DATABASE_URL=libsql://...` y `DATABASE_AUTH_TOKEN=...`
> - **Archivos en Cloudflare R2:** `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
> - **API externa de licencias (opcional):** `EXTERNAL_LICENSE_API_URL=https://licenses.tudominio.com`
> - **Entrega de repos privados GitHub (Pro):** `GITHUB_ACCESS_TOKEN=github_pat_...`

### Paso 3: Verificar que el puerto esté libre (si ya tienes otros contenedores Docker)
Antes de levantar PayFlan, comprueba qué puertos están ocupados en tu VPS para evitar choques con otras apps:
```bash
# Ver todos los contenedores Docker activos y sus puertos
docker ps --format "table {{.Names}}\t{{.Ports}}"

# Comprobar si el puerto elegido (ej. 3001) está libre en el servidor
ss -tulnp | grep :3001
```
- Si `ss -tulnp | grep :3001` **no devuelve nada**, el puerto `3001` está libre.
- Si aparece ocupado, cambia `HOST_PORT=3005` (o cualquier otro puerto libre) en `.env.docker` y apunta tu Reverse Proxy a ese mismo puerto (`http://127.0.0.1:3005`).

### Paso 4: Iniciar el contenedor
```bash
docker compose --env-file .env.docker -f docker-compose.image.yml up -d
```

Verifica que el servidor responda (cambia `3001` por tu `HOST_PORT` si usaste otro):
```bash
curl http://127.0.0.1:3001/api/health
```
Si responde `{"ok":true,...}`, tu instancia de PayFlan está lista (las migraciones de SQLite se ejecutan solas al arrancar).

---

## 3. Conectar tu dominio con HTTPS (Reverse Proxy y Cloudflare)

Apunta tu dominio (`pagos.tudominio.com`) a `http://127.0.0.1:3001` usando **Nginx**, **aaPanel**, **Caddy**, **Coolify** o **Cloudflare Tunnel** con SSL activo.

> [!IMPORTANT]
> Si utilizas **aaPanel** o **Nginx**, deja **DESACTIVADO el Reverse Proxy Cache** para el sitio de PayFlan, para que las sesiones, el carrito y los estados de pago siempre respondan en tiempo real.

> [!TIP]
> **¿Usas Cloudflare delante de tu dominio? (Evita errores `403` en webhooks)**  
> Las pasarelas (Whop, Stripe, PayPal, Recurrente) envían webhooks de servidor a servidor sin navegador:
> - Si estás en el **plan Free de Cloudflare**, ve a **Security → Bots** y deja **`Bot Fight Mode` apagado (OFF)** (en el plan Free ese botón bloquea webhooks incluso con reglas WAF).
> - Además, en **Security → WAF → Custom rules**, crea una regla **Skip** (marcando *Super Bot Fight Mode* y *Managed rules*) para:
>   ```text
>   (http.host eq "pagos.tudominio.com" and starts_with(http.request.uri.path, "/api/webhooks/gateway/"))
>   ```
> - **¿Es seguro?** Sí, 100 %. Cada webhook entrante exige firma criptográfica válida (HMAC / Standard Webhooks) verificada con el secreto privado de tu pasarela.

---

## 4. Primeros pasos en tu panel

### 1) Registro inicial y Tipo de Tienda
Abre `https://pagos.tudominio.com`, haz clic en **Registrarse** y elige qué vas a vender (puedes cambiarlo luego en **Tienda & Marca**):
- **Digital / Software:** enfocado en descargas, suscripciones, licencias y repositorios GitHub.
- **Tienda Física:** oculta todo lo relacionado a licencias/software; activa **inventario (stock), carrito multi-producto, dirección + WhatsApp en checkout, costo de envío y seguimiento de guías**.
- **Híbrida:** habilita productos digitales y físicos en la misma tienda.

### 2) Revisa `Dashboard → Puesta en marcha`
En el menú lateral verás el progreso (`XX%`) y un **Diagnóstico del servidor** en vivo que confirma si tus variables (`APP_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `RESEND_API_KEY`, `TELEGRAM_*`, `R2_BUCKET`, `GITHUB_ACCESS_TOKEN`) están activas.

### 3) Conecta tus pasarelas (`Dashboard → Pasarelas`)
- Elige entre las **15 pasarelas PCI-free**: **Whop (checkout embebido)**, **Stripe**, **PayPal (Smart Buttons)**, **Recurrente GT (embebido)**, **Transferencia Bancaria / Depósito / QR**, **Mercado Pago**, **Cripto (NOWPayments)**, **Tilopay**, **Pagalo**, **QPayPro**, **CyberSource**, **Conekta**, **Openpay**, **PayU** y **dLocal Go**.
- Todas las credenciales se cifran con **AES-256-GCM**.
- **Comisión opcional al comprador:** en cada pasarela activa puedes hacer clic en **`Comisión`** para configurar un `%` y/o monto fijo opcional si deseas trasladar el fee al cliente (aparece desglosado en el Resumen de orden; déjalo en `0` si tu tienda absorbe el fee).

### 4) Personaliza tu tienda (`Dashboard → Tienda & Marca`)
- Sube tu logo, define tu color de acento, moneda base (`GTQ`, `USD`, `MXN`, `EUR`, etc.) y tasas de cambio multimoneda.
- **Correo de soporte (`Reply-To`) vs `EMAIL_FROM`:**
  - `EMAIL_FROM` (en `.env.docker`, ej. `no-reply@tudominio.com`) es el **remitente** desde donde salen los recibos y licencias.
  - **Correo de soporte (`Reply-To`)** (en **Tienda & Marca**, ej. `soporte@tudominio.com`) es el buzón real donde **recibes las respuestas** si un comprador le da *"Responder"* a su recibo (en Multi-tienda cada tienda puede tener el suyo).
- **Apple Pay en tu dominio (Whop / Stripe):** si deseas habilitar Apple Pay, sube tu archivo `apple-developer-merchantid-domain-association` desde **Tienda & Marca** y PayFlan lo publicará automáticamente en `/.well-known/apple-developer-merchantid-domain-association`.
- Configura **Telegram** para recibir alertas de cada venta y respaldos periódicos de tu base de datos.

### 5) Crea tus productos (`Dashboard → Productos`)
- **Productos digitales:** archivos descargables (hasta 50 MB c/u), enlaces externos (MEGA, Drive, Dropbox, Notion), **Order Bumps en 1 clic**, variantes (mensual, anual, vitalicia), suscripciones, cupones, precios *pay-what-you-want*, asientos extra y llaves de licencia automáticas con **Pase 3D y QR**.
- **Productos físicos:** marca **Producto físico**, define **Stock** (se descuenta solo al pagarse y bloquea con *Agotado* al llegar a 0), **Precio tachado de oferta**, **Costo de envío** (`0` = gratis) y variantes de tallas/colores. En tu storefront (`/store/tu-tienda`) los clientes tienen **Carrito persistente multi-producto**, cupones en carrito, **barra de progreso de envío gratis** y **WhatsApp Commerce**.
- **Checkout embebible Zero-PCI (`embed.js`):** incrusta tu checkout modal en cualquier landing o sitio externo en 2 líneas:
  ```html
  <script src="https://pagos.tudominio.com/embed.js" defer></script>
  <button data-payflan-checkout="https://pagos.tudominio.com/buy/tu-producto">Comprar ahora</button>
  ```
- Comparte tu catálogo completo (`/store/tu-tienda`) o un enlace directo de pago (`/buy/tu-producto`).

---

## 5. Gestión de Órdenes, Envíos y Clientes

- **Drawer de Órdenes (`Dashboard → Inicio`):** haz clic en cualquier orden para abrir su panel lateral con el detalle completo, licencia vinculada (con botón copiar), comprobante bancario, aprobar/reembolsar y, en órdenes físicas, **Seguimiento de envío**:
  - Cambia el estado entre **Por empacar → Enviado → Entregado**, ingresa la **Paquetería** y el **Número de guía**. Al marcar **Enviado**, PayFlan envía automáticamente un correo al comprador con su guía.
- **CRM de Clientes (`Dashboard → Clientes`):** consulta órdenes, licencias, suscripciones activas, **total gastado (LTV)**, filtro de `Opt-in` y exportación a CSV.

---

## 6. Cómo activar tu licencia PayFlan Pro

Si adquiriste una licencia **PayFlan Pro** (token `PAYLIC1...`), actívala en segundos:

1. Entra a **Dashboard → Multi-tienda & Pro**.
2. Pega tu token completo `PAYLIC1...` y haz clic en **Activar Licencia Pro**.
   *(La firma Ed25519 se valida localmente y registra 1 instancia activa a la vez; si migras de servidor, haz clic en **Desactivar licencia** antes de moverla).*

Al instante se desbloquean las **7 funciones Pro**:
1. **Multi-tienda ilimitada:** crea múltiples marcas, monedas y tipos de tienda (digital y física) en la misma instalación.
2. **Dominios personalizados:** conecta un dominio propio a cada tienda con verificación DNS TXT.
3. **White-label en tienda, recibos, correos y favicon por tienda:** oculta el sello `Powered by PayFlan` en tu tienda pública, recibos y correos (queda solo sutil en el checkout) y usa automáticamente el logo de cada tienda como favicon de la pestaña.
4. **Visor de Seguridad y Auditoría:** monitorea logins fallidos, bloqueos CSRF/rate limit, webhooks rechazados e IPs.
5. **Alertas en Discord y Slack:** notificaciones en tiempo real hacia los canales de tu equipo.
6. **Editor de Correos por tienda + Vista previa en vivo:** personaliza asunto, bienvenida, firma y color de acento comparando en tiempo real cómo se ve el correo en Pro vs Core.
7. **Entrega automática de Repos Privados (GitHub):** asigna un repositorio (`dueño/repo`) a cualquier producto para invitar automáticamente a cada comprador como colaborador de lectura tras el pago.

---

## 7. Portal de Clientes, Renovaciones y API de Licencias

### Portal de Clientes (`/portal`)
Tus compradores acceden con un **código OTP de 6 dígitos** enviado a su correo (o correo + número de orden `ORD-...`) para:
- Descargar archivos, ver recibos y consultar el seguimiento de envíos físicos.
- Copiar sus llaves de licencia y **liberar su dispositivo/servidor activo** si cambian de equipo.
- Consultar y cancelar suscripciones activas.

### Recordatorios y Renovaciones sobre la misma llave
- PayFlan envía automáticamente un correo de recordatorio 7 días antes del vencimiento (también puedes probarlo desde **Dashboard → Licencias → `⏳ Recordatorios (7d)`**).
- El botón **Renovar licencia** lleva a `/buy/[producto]?renew=TU-LLAVE`, extendiendo la **misma clave existente** sin que el cliente tenga que reactivar su software.

### API de Licencias de Software (`/api/v1/licenses/*`)
```bash
# Activar en una instancia
curl -X POST https://pagos.tudominio.com/api/v1/licenses/activate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"TU-LLAVE","instanceId":"equipo-01","instanceName":"Producción"}'

# Validar licencia activa
curl -X POST https://pagos.tudominio.com/api/v1/licenses/validate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"TU-LLAVE","instanceId":"equipo-01"}'

# Desactivar para mover a otro equipo
curl -X POST https://pagos.tudominio.com/api/v1/licenses/deactivate \
  -H "Content-Type: application/json" \
  -d '{"licenseKey":"TU-LLAVE","instanceId":"equipo-01"}'
```

### Webhooks salientes (`HMAC-SHA256`)
En **Dashboard → API & Webhooks** registra endpoints con nombre personalizado para recibir eventos firmados en `X-Payments-Signature` (`order.paid`, `order.refunded`, `license.created`, `license.updated`, `subscription.cancelled`, etc.).

---

## 8. Actualizar PayFlan y respaldar tus datos

### Actualizar a la última versión (sin perder datos)
Todos tus datos viven en el volumen Docker `/data`:

```bash
cd payflan
git pull
docker compose --env-file .env.docker -f docker-compose.image.yml pull && docker compose --env-file .env.docker -f docker-compose.image.yml up -d
```

### Respaldo manual de tu base de datos
```bash
docker cp payments:/data/payments.db ./backup-payflan-$(date +%F).db
```
*(También puedes activar respaldos diarios automáticos hacia tu chat privado de Telegram desde `.env.docker` o **Dashboard → Tienda & Marca**).*
