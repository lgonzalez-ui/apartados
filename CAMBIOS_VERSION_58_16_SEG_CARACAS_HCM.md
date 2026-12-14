# V58.16 – Control de retenciones HCM en provisión semanal

- La estimación mensual de retenciones HCM se muestra en la provisión semanal aunque la semana ya esté registrada, para que el analista pueda preparar el nuevo importe.
- La última estimación utilizada se conserva en `provisiones_semanales.hcm_mensual` y se recupera al volver a consultar el período.
- Para aplicar un cambio a una semana ya registrada, se mantiene el flujo seguro: anular primero el cargador en SFL, marcarlo como anulado, deshacer el registro y generar nuevamente la semana. No se sobrescriben líneas históricas.
- Cada nueva provisión guarda la estimación HCM utilizada junto con sus importes, tasas y líneas contables.
- La migración es aditiva: `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`; se ejecuta mediante el prebuild existente.

## Alcance de esta entrega

Esta versión corrige la edición y persistencia de la estimación HCM dentro de la provisión semanal. No incorpora todavía el registro histórico mensual de anticipos pendientes de factura, la reexpresión por tasa de cierre con reversión/reemplazo integral, ni el cierre global de períodos. Esos procesos requieren su propia pantalla y operaciones transaccionales y no se deben simular con el campo semanal.
