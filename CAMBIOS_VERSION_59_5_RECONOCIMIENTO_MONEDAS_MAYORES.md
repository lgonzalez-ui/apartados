# V59.5 - Reconocimiento de encabezados de moneda por casa

- Sustituye la detección ambigua de columnas de importes por una identificación explícita de moneda.
- Moneda local/Bs reconoce: BS, VES, BOLIVAR, BOLIVARES, BOLIVARIANO y LOCAL.
- USD reconoce: USD, DOLAR, DOLARES, DOL, US$ y DIVISA.
- Débito admite encabezados DEBITO, DEBE y CARGO.
- Crédito admite CREDIT, HABER y ABONO.
- Verifica que se identifiquen las cuatro columnas y que ninguna se reutilice para dos monedas.
- Si los encabezados no son claros, detiene el proceso e informa los encabezados encontrados; no genera cifras duplicadas.
- No cambia las fórmulas ni reglas de amortización.
