# V60.3 — Inicio posterior al cargo de origen

## Regla
- Los gastos diferidos con contrapartida 1.2.1.01.2.006 no generan cuotas durante el mes de su primer cargo real en 1.2.1.01.1.006.
- Si el inicio del catálogo o el inferido del período de la referencia coincide con o precede al mes de origen, se solicita revisión del plazo. Se muestra el mes posterior como sugerencia; el usuario debe confirmar el inicio y el número de meses, sin extender ni reducir el período automáticamente.
- Se respeta una amortización real previamente contabilizada al inicio histórico, incluso si corresponde al mes del cargo; no se generan cuotas adicionales en ese mismo mes. En períodos posteriores se mantiene el cálculo histórico sin alterar el asiento contabilizado.
- Para evitar cargadores de un solo céntimo, si la cuota ya está registrada y la diferencia por moneda es de hasta 0,01 antes del último mes, no se genera otra cuota en ese mes; el saldo permanece para los períodos siguientes.
- Nómina, BEE, alimentación, comisiones y otros pagos directos contra 1.2.1.01.1.006 conservan las reglas vigentes.
- Los procesos anteriores deben recalcularse antes de editar, exportar o generar un cargador. Sin migración de base de datos; conserva el historial.
- Auxiliar muestra el mes de origen y, cuando corresponde, el inicio sugerido.

## Validación FEBECA (30/11/2026)
- 457 movimientos, 165 partidas.
- F/424: gasoil, cargo 27/11/2026; referencia NOV.26; sugerencia diciembre, 1 mes, a confirmar.
- F/5098: TOYO, cargo 28/11/2026; referencia NOV/MAR.27; sugerencia diciembre. Confirmar si terminación marzo (4 meses) o si se conservan los 5 meses (abril).
- F/152: REFRIELCTRIC, cargo 27/10/2026, amortización ya registrada 27/11/2026. Se elimina la cuota de un céntimo propuesta de noviembre, no el saldo.
- Cuotas propuestas noviembre: Bs 0,00 / USD 0,00.
- Saldo contable y proyectado: Bs 227.953.927,80 / USD 240.628,82. Diferencia de cuadre 0,00 en ambas monedas.
- En una base aislada se confirma gasoil con inicio diciembre y plazo de un mes, según el centro de costo del auxiliar aportado; S1 de diciembre propone Bs 800.773,75 y USD 864,44 (25%). TOYO continúa bloqueado hasta resolver su plazo. No se guardaron estas decisiones en producción.
- Se verifican el cierre fiscal, historial sin duplicaciones, la interfaz, nómina/comisiones, INTELIX, y el cálculo de diciembre de documentos originados en noviembre.

## Despliegue
ZIP completo sobre V60.2. Frontend portal-v6003.js con cache busting. Verificar en rama de pruebas y respaldar producción. Si ya se generó un cargador anterior, verificar si se registró en SFL: anularlo en la aplicación únicamente si no se registró o fue reversado completamente. Confirmar solo asientos efectivamente contabilizados. Después, recalcular el período con esta versión.
