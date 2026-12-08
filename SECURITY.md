# Política de Seguridad

La seguridad de **Payments** y de las tiendas self-hosted que operan sobre él es nuestra máxima prioridad.

## Alcance de seguridad

- **PCI-free por diseño:** Payments nunca recibe, procesa ni almacena números de tarjeta de crédito o débito en el servidor.
- **Cifrado en reposo:** Credenciales de pasarelas, tokens de Telegram y secretos de webhooks se cifran con **AES-256-GCM** usando `ENCRYPTION_KEY`.
- **Webhooks salientes firmados:** Todas las entregas se firman con `HMAC-SHA256` (`X-Payments-Signature`) y bloquean destinos locales/privados (protección anti-SSRF).
- **Verificación Pro offline:** Las licencias `PAYLIC1...` se validan criptográficamente con **Ed25519** contra la clave pública oficial embebida.

## Cómo reportar una vulnerabilidad

Si descubres una vulnerabilidad de seguridad, **por favor no abras un Issue público**.

Repórtala de forma privada mediante **GitHub Security Advisories** (pestaña *Security → Advisories → Report a vulnerability*) en este repositorio, incluyendo:

1. Descripción clara del problema y su impacto potencial.
2. Pasos reproducibles o prueba de concepto (PoC).
3. Versión o commit afectado.

Nos comprometemos a acusar recibo en un plazo de **48 horas** y coordinar la corrección antes de cualquier divulgación pública.
