# V61.3.5 — Corrección de persistencia de catálogo de amortizaciones

## Hallazgo
La importación ejecutaba la verificación llamando a `leerCatalogoAmortizacion()` dentro de la misma transacción de escritura. Esa lectura reconstruye además maestros, centros, distribuciones y reglas. Una excepción en cualquiera de esas lecturas podía hacer rollback de cuentas, terceros y documentos ya insertados. El error no estaba necesariamente en el formato Excel.

## Cambios
- La transacción de importación ya no llama al lector completo del catálogo.
- Se verifica directamente la existencia de cada clave documental y cada cuenta insertada, dentro de la transacción.
- Se verifica la existencia de proveedores incorporados.
- Se usa alias explícito de columna en `jsonb_array_elements_text` para la inserción de cuentas.
- La lectura visual completa del catálogo queda para la consulta posterior, después del commit.
- Se mantiene `ON CONFLICT` por clave documental y las protecciones de clasificaciones revisadas.

## Seguridad de datos
- No se borran documentos previos.
- No se reemplazan cuentas que ya existan en el plan.
- No se sobrescriben nombres de terceros no vacíos.
- Los documentos de origen `REVISION CONTABILIDAD...` conservan prioridad.
- Si la verificación directa detecta claves faltantes, la transacción se revierte completa.

## Pruebas ejecutadas
- Inspección de los tres libros BEVAL, SILLACA y PRISMA: hoja `AMORTIZACION BS`, diez encabezados exactos y filas con clave/NIT/tipo/cuenta/CC/contrapartida/inicio/plazo.
- Revisión del flujo real en `lib/amortizaciones.ts`, `app/acciones.ts` y `public/portal-v6104.js`.
- La compilación Next.js y la prueba conectada a Neon no se ejecutaron en este entorno porque `npm ci` agotó el tiempo disponible. No se declara compilación certificada ni prueba de producción.
