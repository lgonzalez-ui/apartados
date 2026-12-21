# Pruebas V61.3.2 — Confirmación de catálogo

## Ejecutadas
- `node --check public/portal-v6104.js`: aprobado.
- Validación estructural de los tres Excel generados: aprobado.
- Encabezados AMORTIZACION BS (10 columnas exigidas): aprobado.
- Claves documentales y NIT: aprobado.
- Tipos, cuentas, contrapartidas, períodos y plazos: aprobado.
- Claves duplicadas dentro de cada archivo: ninguna.

## Cambio funcional
- El botón de confirmación ya no trata el refresco visual como si fuera parte de la transacción de guardado.
- Si la respuesta o el refresco falla después de escribir, consulta el catálogo y verifica las claves esperadas antes de permitir otro intento.
- El backend informa la etapa exacta de fallo.
- El guardado utiliza UPSERT por clave documental, por lo que la repetición de una importación válida no crea filas duplicadas.

## Alcance no ejecutado
No fue posible completar `npm ci` ni una compilación Next.js local en este entorno por tiempo de instalación de dependencias. Por tanto, no se declara aprobada una compilación de producción ni una escritura contra Neon. La validación de archivos y sintaxis JavaScript sí fue ejecutada.
