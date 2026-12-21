# Versión 55 – Ingresos de servicios, Patente y LOCTI PRISMA

## Cambios
- PRISMA calcula Patente al 3% sobre la misma base legal mensual de las demás filiales: movimiento neto de 4.0.0.00.0.000 + 6.0.0.00.0.000 − 6.1.1.12.1.001.
- Para PRISMA, LOCTI se mantiene al 0,5%.
- Se conservan las cuentas contables ya utilizadas por el proceso de Patente y LOCTI de las demás filiales:
  - Patente: gasto 7.1.3.04.1.003 contra pasivo 2.1.2.09.2.001.
  - LOCTI: gasto 7.1.3.57.1.001 contra pasivo 2.1.3.02.5.001.
- Los ingresos por servicios prestados de PRISMA se contabilizan con débito a 1.1.3.01.6.901 y crédito a 6.1.1.20.1.900, por el importe del cálculo de servicios que ya utiliza el módulo.
- La cuenta 4.0.0.00.0.000 deja de ser obligatoria para la base: si no aparece en el Balance de PRISMA, su movimiento se toma como cero y el proceso continúa con las demás cuentas disponibles. También se admite la variante 4.0.0.00.0.00.
- El tratamiento anterior de las demás filiales se conserva.

## Alcance de la fórmula de servicios PRISMA
- Se reutiliza el cálculo ya existente en el módulo: movimiento acreedor neto USD de la cuenta 4.0.0.00.0.000 × 1,10% (en caso de que la cuenta no exista, el importe resultante es cero).
- No se cambia la alícuota de servicios existente porque la solicitud no indicó una nueva tasa.

## Validación
- Pendiente de validación contable con Balance y Mayores reales de PRISMA y comparación del cargador SFL antes de publicar en producción.
