# Versión 51 · Registro independiente en Bs y USD

## Regla implementada

Se incorpora en el catálogo la opción **Registro en doble moneda**. Al activarla, el concepto deja de convertir importes: el área captura por separado los importes recibidos en bolívares y dólares. La herramienta conserva esos importes y genera el gasto y la contrapartida por los mismos totales en ambas monedas. No calcula ni contabiliza diferencias en cambio; la revalorización corresponde a SFL.

## Distribución

- Reglas 1, 2 y 3: los importes en Bs y USD se distribuyen independientemente usando los mismos porcentajes/centros de costo.
- Regla 4: se capturan Bs y USD por cada centro de costo.
- El redondeo residual se asigna a la línea de mayor ponderación, para que la suma distribuida coincida con el importe total recibido.
- La liberación invierte las líneas originales y conserva exactamente ambos importes.
- Se agregan columnas `monto_ves` y `monto_usd` en las tablas `cargas` e `historial_cargas`; la migración es idempotente.

## Controles y límites de esta versión

- El modo doble moneda no se combina con tasa de conversión, monto fijo, acumulación automática ni líneas adicionales.
- El módulo de reexpresión a tasa de cierre excluye los conceptos marcados en doble moneda para evitar que cambie los importes recibidos.
- El modificador de monto vigente bloquea estos conceptos para evitar alterar una sola moneda y dejar la otra desbalanceada. El ajuste conjunto de ambas monedas queda pendiente de un flujo específico.
- El comportamiento anterior de los conceptos no marcados en doble moneda se conserva.

## Archivos principales

- `lib/motor.ts`: distribución y generación de líneas en ambas monedas.
- `lib/catalogo.ts` y `public/portal.js`: configuración de catálogo.
- `lib/servicio.ts`: carga, persistencia, validación y procesamiento.
- `lib/esquema.ts` y `db/schema.sql`: migraciones de base de datos.
- `lib/reexpresar.ts`: exclusión de doble moneda de la reexpresión.
- `lib/modificar.ts`: bloqueo preventivo del modificador de una sola moneda.

## Verificación realizada

- Sintaxis JavaScript de `public/portal.js`: correcta (`node --check`).
- Transpilación sintáctica de los archivos TypeScript: sin diagnósticos.
- Prueba aislada del motor: distribución porcentual, captura por centro de costo y reversión mantienen ambos importes exactos.
- No se pudo ejecutar `npm ci` ni completar `npm run build` en este entorno; por tanto, esta versión no se declara compilada integralmente ni validada contra Neon/SFL real.


### Corrección 51.1 — recurrencia mensual en doble moneda

- Se permite mantener activada la opción «Se repite cada mes» en conceptos de doble moneda.
- Esa opción controla que el concepto aparezca al preparar cada mes; no significa que tenga un monto fijo.
- Se mantiene la restricción para «Monto fijo» cuando contiene un importe y para «Acumula en el ejercicio».
- No se modifican los importes duales, la distribución ni la generación del asiento.
