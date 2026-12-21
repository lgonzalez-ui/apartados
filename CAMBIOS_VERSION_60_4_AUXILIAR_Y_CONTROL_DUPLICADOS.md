# V60.4 — Diciembre desde noviembre conciliado y auxiliar simplificado

## Cambios
- Se conserva la regla V60.3: los gastos diferidos contra 1.2.1.01.2.006 no se amortizan automáticamente en el mes del primer cargo. No se alteran plazos ni clasificaciones pendientes de autorización.
- El historial confirmado se limita a la fecha exacta del corte (además del ejercicio y período).
- Antes de sumar confirmaciones aún no visibles en el mayor, se valida el total por asiento y cuenta en ambas monedas y cada partida. Si el asiento existe, pero el monto no cuadra o falta identificar la partida, se bloquea el cálculo y se solicita revisar la fuente, NIT y referencia. Ya no se incorpora ese crédito otra vez por error. Si una cuenta del asiento no fue incluida en el mayor, se mantiene su histórico confirmado.
- El nuevo Excel abre en **Resumen**: saldo anterior, débitos, créditos, saldo contable, aplicación ya reconocida, diferencia por registrar y saldo proyectado. Las aplicaciones reconocidas están incluidas en los créditos, no se restan dos veces.
- **Auxiliar Bs**, **Auxiliar USD**: importes de una sola moneda, totales arriba, filtros, encabezados y datos de documento congelados, color corporativo, estado y motivo.
- **Por revisar**: solo incidencias y partidas en espera de Mercadeo. Se mantiene el detalle técnico anterior (Auxiliar), cuadre por cuenta, cruces, plan teórico y control de origen de los datos. Aclaración de diferencias por precisión de presentación, sin generar asiento.
- Los procesos previos a V60.4 necesitan Recalcular antes de exportar el nuevo informe. No hay migración de esquema.

## Validación FEBECA
Mayor real del ejercicio hasta 30/11/2026: 457 movimientos, 165 partidas.
- Bs 227.953.927,80 / USD 240.628,82 de saldo contable a noviembre; diferencia cero en ambas monedas; ninguna nueva cuota en noviembre.
- El escenario de diciembre usa esta apertura real. No se recibieron movimientos efectivamente contabilizados de diciembre. Se simulan exclusivamente créditos de asientos de los documentos elegibles, sin registrar en producción ni aprobar excepciones. El catálogo y centros de costo disponibles en prueba no incluyen todas las configuraciones de producción; 10 incidencias y 1 espera Mercadeo.
- S1: Bs 99.447.513,45 / USD 92.401,86. La nómina, BEE y alimentación elegibles se reconocen íntegramente en S1; gasto al 25%.
- S3 (tras confirmar S1): diferencia Bs 10.042.063,77 / USD 10.912,81. Reimportar los créditos S1 desde un mayor simulado deja el cálculo y saldo idénticos. Duplicar una línea, alterar su importe o cambiar su identificación bloquea el cálculo. Confirmar y recalcular S3 deja cuota cero.
- S4: Bs 5.021.031,91 / USD 5.456,39. Cierre simulado: total registrado elegible Bs 114.510.609,13 / USD 108.771,06; cuota adicional cero. Saldo restante Bs 113.443.318,67 / USD 131.857,76, incluye partidas que corresponden a meses siguientes, tránsito y excepciones; no se asume que todo se amortice en diciembre.
- Verificado Excel exportado: resumen y sumatoria de detalle coinciden con motor, ambas monedas, hojas y filtros correctos. Muestra marcada PRUEBA – NO CONTABILIZAR.
- Continúa bloqueada la emisión de cargadores mientras existan incidencias; el caso con generación real de cargadores, confirmación, envío único, nómina íntegra e historial se verifica con datos sintéticos adicionales.

## Despliegue
Proyecto completo basado en V60.3. Frontend activo portal-v6004.js. Respaldar base y probar antes de pasar a producción. Recalcular noviembre con su mayor real; diciembre modo mensual desde el historial interno si noviembre está cerrado, o ejercicio completo con todos los movimientos disponibles. Si ya hubo asientos de diciembre por fuera de la aplicación, cargar también sus movimientos reales de la segunda cuenta o verificarlos y reconciliarlos antes de emitir (la segunda cuenta sigue siendo opcional cuando el historial interno está completo). No confirmar asientos no registrados en SFL.
