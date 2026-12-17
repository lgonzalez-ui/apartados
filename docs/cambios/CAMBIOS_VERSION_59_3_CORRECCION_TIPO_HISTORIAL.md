# V59.3 - Corrección del tipo de historial del auxiliar

- Corrige la declaración de `auxHistory` en `lib/amortizaciones.ts`.
- El tipo ahora coincide con el resultado real de `parseAuxiliarWorkbook`: por documento contiene AMORT y ABONO, cada uno con saldos BS y USD.
- Evita asignar un historial anidado a un tipo plano `{ BS, USD }`.
- No modifica el cálculo, la clasificación ni la lectura de los datos; corrige únicamente el contrato de tipos.
- Conserva V59.1 (Row.values) y V59.2 (Buffer ExcelJS).

Validación: comprobación de consistencia de los tipos declarados y de la estructura devuelta por el parser; integridad del ZIP. Build completo pendiente de confirmación en Vercel.
