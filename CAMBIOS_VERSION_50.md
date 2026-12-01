# Versión 50 – Modificación de apartados con línea adicional (Seguros Caracas HCM)

## Objetivo
Permitir modificar por separado el gasto distribuido por centros de costo y la línea única de retenciones configurada en el catálogo, sin confundir la cuenta de retenciones con la cuenta de contrapartida.

## Cambios
- `lib/modificar.ts`: identifica la cuenta adicional configurada en `Cuenta línea adicional`; permite apartados con esa línea adicional más una única cuenta de contrapartida; recalcula el gasto distribuido conservando la proporción original por centro de costo y la tasa de cada línea; actualiza independientemente el monto de la línea adicional; recalcula la contrapartida por el total combinado.
- `lib/servicio.ts`: expone en la consulta de vigentes la cuenta, etiqueta e importe de la línea adicional para presentar los valores actuales en el formulario de modificación.
- `app/acciones.ts`: amplía las operaciones de vista previa y aplicación para recibir gasto y retenciones por separado.
- `public/portal.js`: muestra dos campos editables para apartados configurados con línea adicional y presenta el total combinado y la vista previa de todas las líneas.
- La modificación DIARIO actualiza todas las líneas del asiento original; la modalidad MAYOR genera el reverso completo y el nuevo asiento con todas las líneas.
- La bitácora y el historial de ajustes siguen guardando las líneas anteriores y el total nuevo.

## Pruebas realizadas
- `node --check public/portal.js`: correcto.
- Transpilación sintáctica TypeScript de `lib/modificar.ts`, `lib/servicio.ts` y `app/acciones.ts`: correcta.
- No se completó `npm ci` (agotó el tiempo disponible); por ello no se pudo ejecutar el build integral de Next.js ni las pruebas automatizadas.

## Prueba funcional recomendada
En la rama de pruebas, seleccionar un apartado vigente de Seguros Caracas que tenga una línea de gasto distribuida, una línea de retenciones en `1.1.4.01.1.015` y una contrapartida. Validar vista previa y ambos modos de modificación. Confirmar que la suma de gasto + retenciones coincide con la contrapartida y que la liberación posterior invierte todas las líneas.
