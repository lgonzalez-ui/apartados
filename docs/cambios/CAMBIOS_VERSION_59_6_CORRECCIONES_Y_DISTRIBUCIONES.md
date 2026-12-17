# V59.6 - Correcciones de revisión y amortización con distribuciones del catálogo

## Provisión semanal
- Agrega la columna `hcm_mensual` a `provisiones_semanales` (el código la usaba al registrar la semana, pero el esquema no la creaba). Migración automática e idempotente al arrancar.
- `tests/provision.test.ts` actualizado a las firmas actuales (confirmar/anular piden el registro); pasa completo.

## Amortización de cargos diferidos
- **Reparto con los maestros del catálogo.** «Centro de costos» acepta un centro, un código de Distribuciones (PARSALUD…), HC_TOTAL / HC_SIN_LOG, o `CATALOGO: <código>` (usa solo el reparto de la regla 1/2/3 de ese apartado). El cargador abre una línea por centro con los porcentajes.
- **Sugerencia por NIT (solo reparto).** Si el NIT del documento coincide con un apartado activo del catálogo (regla 1–3), se propone su reparto por centros. **La cuenta del catálogo no se usa**: es la de estimaciones y la amortización va a la cuenta real. Si no hay apartado con ese NIT, se usa la distribución por defecto: parámetro nuevo `AMORT_DISTRIBUCION` (Configuración → Cálculo), vacío = HC_TOTAL. `DISTRIBUCION_GENERAL` del auxiliar V2 se interpreta como esa distribución.
- **Cuenta real recordada por NIT.** La cuenta guardada para un NIT en meses anteriores se propone para sus documentos nuevos; si no hay, queda por definir (7.1.3.XX) y no deja descargar.
- **Guardar clasificación recalcula las cuotas** con el mayor ya procesado (se guardan los movimientos agrupados en Neon). Períodos procesados con V59.5 deben procesarse una vez más.
- **Validación antes de descargar** (pantalla y servidor): cuenta existente en el plan de cuentas y centro/distribución válido para toda partida con cuota.
- Fechas en texto se leen como día/mes/año (o año-mes-día); las que no se pueden leer se informan en un aviso.
- Se reconoce «US$» en los encabezados.
- Se quita el selector «Inicio del ejercicio», que no tenía efecto.
- Límite de 3 MB entre mayor y auxiliar (el servidor no acepta envíos mayores).

## Orden del proyecto
- Pantallas en `public/portal-v5960.js`; se eliminan las 30 copias anteriores y `public/portal.js` (desactualizado).
- Notas de versiones movidas a `docs/cambios/`.

Validado: `npm run build`, `tsc`, pruebas de unidades y de provisión, y prueba de amortización con mayor de ejemplo (fechas en texto, US$, distribución 25/75 y sugerencia por NIT).
