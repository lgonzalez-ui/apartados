# V59.1 - Corrección de tipado ExcelJS

- Corrige el acceso a `Row.values` en `lib/amortizaciones.ts`.
- ExcelJS tipa `row.values` como un valor que puede ser `undefined`; ahora se comprueba con `Array.isArray` antes de usar `slice`.
- Aplicado a lectura de metadatos, historial y hojas de movimientos.
- No cambia reglas contables ni cálculos de amortización.
- No modifica los módulos existentes.

Validación: revisión de las tres llamadas `eachRow` y comprobación de integridad del ZIP. El build completo debe confirmarse en Vercel.
