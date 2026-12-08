# Contribuir a Payments

¡Gracias por tu interés en mejorar **Payments**!

## Desarrollo local

```bash
git clone https://github.com/Juvini1S/payments && cd payments
cp .env.example .env.local
npm install
npm run dev
```

## Reglas antes de abrir un Pull Request

1. **Verificación de tipos y pruebas:** Asegúrate de que pasen sin errores:
   ```bash
   npm run typecheck
   npm test
   ```
2. **Cero secretos en el código:** Nunca incluyas claves reales, `.env`, `.env.docker`, ni bases SQLite (`*.db`).
3. **Mantener el enfoque PCI-free:** Cualquier nueva pasarela de pago debe utilizar flujos alojados, redirect o iframes oficiales del proveedor (nunca capturar números de tarjeta en el backend de Payments).
4. **Migraciones de base de datos:** Si agregas tablas o columnas, incluye una migración SQL incremental en `drizzle/` compatible con SQLite y Cloudflare D1.
5. **Licenciamiento:** El núcleo de Payments es Apache-2.0; por favor no modifiques ni desactives la verificación criptográfica de licencias Pro.

## Ideas bienvenidas

- Nuevos adaptadores de pasarelas regionales (LatAm, Europa, África, Asia).
- Traducciones e internacionalización (i18n).
- Mejoras de accesibilidad, pruebas automatizadas y documentación de despliegue.
