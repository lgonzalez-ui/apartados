# V58.33 - Restauración de distribución por centros de costos

- Corrige `lib/servicio.ts`: `carga()` devuelve `porCC: tab.porCC` en lugar de forzar `porCC: false`.
- El área PERSONAL vuelve a respetar su configuración original `porCC: true`.
- Se recupera la construcción de la sección "Por centro de costo" y sus controles asociados, incluido "Completar centros de costo".
- Conserva el auxiliar de Utilidades de V58.32 en PERSONAL.
- Conserva el auxiliar plegable de Seguros Caracas en FIJOS.
- Actualiza la referencia del JavaScript a `portal-v5833.js?v=5833`.

No se cambia el catálogo ni las reglas de distribución; se restaura el comportamiento definido por la configuración de cada área.
