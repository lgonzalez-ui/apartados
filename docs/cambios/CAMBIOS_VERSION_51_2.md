# Versión 51.2 — Referencia actualizada al corregir montos

## Corrección
Al generar un ajuste de un apartado en modo MAYOR, el cargador mantiene el importe USD original en la referencia de las líneas de reverso (comportamiento correcto), pero ahora genera la referencia de las líneas del nuevo apartado usando los totales corregidos en USD y Bs.

## Comportamiento
- Reverso: conserva importes y referencia del asiento original.
- Nuevo apartado: conserva los importes recalculados y genera la referencia desde `Plantilla referencia` del catálogo, sustituyendo `{USD}` y `{VES}` con los nuevos totales.
- Referencia manual sin plantilla: intenta actualizar el importe USD anterior si está presente literalmente.
- Persistencia: actualiza la referencia de las líneas vigentes, del apartado y de las líneas del asiento en modo DIARIO para que futuras liberaciones utilicen la referencia corregida.
- El resto de la lógica de distribución, importes, cuentas y reversión no cambia.

## Verificación realizada
- Se revisó el flujo `lib/modificar.ts` y el generador de referencias `sustituciones()` de `lib/motor.ts`.
- Se verificó que las líneas de reverso siguen utilizando `l.referencia` original y que solo las nuevas líneas reciben `refNueva`.
- Se verificó integridad del ZIP.
- No se pudo ejecutar compilación completa porque el entorno no tiene instaladas las dependencias del proyecto (`react`, `next`, `@types/node`, etc.). Ejecutar `npm ci`, `npm run build` y `npm test` en el entorno de laboratorio.
