# V59.9 - Incorporación de cuentas de gasto al catálogo contable

Causa:
- La V59.8 guardaba las cuentas en `amortizaciones_catalogo`, pero solo consultaba `plan_cuentas` y marcaba como no encontradas las cuentas que no existían. No las incorporaba al catálogo general. Por eso el usuario veía los NIT, pero no las cuentas.

Corrección:
- Al importar AMORTIZACION BS, cada cuenta de gasto se inserta en `plan_cuentas` si no existe.
- Si ya existe, se conserva su descripción vigente; no se sobrescribe.
- Si no existe descripción fuente, se utiliza una etiqueta explícita `descripción pendiente de validar`, sin inventar el nombre contable.
- La regla completa NIT/proveedor/tipo/cuenta/centro/contrapartida sigue guardada en `amortizaciones_catalogo`.
- La interfaz confirma cuántas cuentas fueron incorporadas/verificadas.
- No se ejecutan cruces ni cálculos de amortización.
