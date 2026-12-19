# V59.10 - Catálogo de amortizaciones: proveedores y cuentas sin duplicados

- La V59.9 incorporaba cuentas nuevas en `plan_cuentas`, pero la vista seguía mostrando una fila por documento/regla de referencia. Eso repetía proveedores y no mostraba el catálogo general de cuentas de forma separada.
- `leerCatalogoAmortizacion` ahora devuelve tres conjuntos:
  1. Proveedores únicos agrupados por NIT.
  2. Cuentas de gasto relacionadas, consultadas desde `plan_cuentas`.
  3. Reglas contables únicas agrupadas por NIT, tipo, cuenta, centro/perfil y contrapartida, con contador de documentos.
- La pantalla separa visualmente proveedores, cuentas del plan y reglas.
- Se conserva la importación desde AMORTIZACION BS y la inserción de cuentas faltantes en plan_cuentas.
- No se ejecutan cruces ni cálculos de amortización.
