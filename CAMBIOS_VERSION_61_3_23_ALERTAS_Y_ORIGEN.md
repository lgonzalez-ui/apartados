# Apartados Global V61.3.23 — alertas de cierre y fecha de origen
Base: V61.3.22. No requiere migrar Neon ni cambiar otros módulos.

## Avisos separados
- **Rojo: amortización pendiente del corte.** Únicamente cuotas calculadas todavía no reconocidas, en ambas monedas. Mantiene el detalle de S4 y la evidencia de una cuota contabilizada por importe menor; también se muestra el pendiente de las semanas anteriores. No incluye confirmaciones internas ni ajustes residuales.
- **Ámbar: confirmado en la aplicación, aún no visible en el mayor.** Explica que el importe ya está en el saldo contable. Desglosa fecha, correlativo, cuenta y número de componentes (sobre el histórico disponible). No emitir otro cargador por este monto. Al incorporar el movimiento real, la alerta se retira sin duplicarlo.
- **Verde: conciliado con el mayor importado.** Se refiere al cuadre con la base disponible, no constituye certificación de un mayor posterior ni de que todas las cuotas del mes hayan sido registradas.
- **Rojo, revisión crítica: gastos clasificados con inicio alcanzado, saldo positivo y sin cuota calculada.** No se confunde con el monto de una cuota propuesta: muestra el saldo expuesto y un filtro directo. Se excluyen partidas no amortizables según su estado, traspasos cerrados, ajustes residuales y Mercadeo manual. También se señala cuando una partida clasificada sigue en revisión y no presenta amortización reconocida en la moneda con saldo. No inventa una cuota, no cambia el histórico y no agrega un bloqueo de generación distinto a los ya existentes. La revisión debe resolverse antes de dar el cierre por terminado.

## Excel
- Resumen con estado de amortización y conciliación independientes. Variante ámbar para los asientos confirmados aún no visibles; importes rojos para cuotas nuevas y saldos expuestos críticos (identificados como saldos, no como importes para el asiento).
- Auxiliar Bs y Auxiliar USD: columnas visibles con fecha del primer movimiento, fecha del primer débito de la cuenta de gastos pagados por distribuir (1.2.1.01.1.006, sin residuales), inicio de amortización y meses.
- Si la fecha procede de apertura mensual y solo se conoce el mes, se muestra el mes explícitamente; no se inventa el día.
- Por revisar: incluye gastos con saldo cuya amortización no se calcula, más fechas e inicio, sin mezclarlos con las líneas de Por registrar.
- El esquema importable y las columnas de respaldo anteriores se conservan; el detalle de fechas se añade al final de la hoja técnica. Los totales, el motor de cuotas, asientos SFL y permisos no cambian.

## Hallazgo de BEVAL / diciembre 2026
El auxiliar aportado contiene una partida de PRODUSOFT, factura 3394109, con primer movimiento el 27/08/2026, mes de origen del primer débito en la cuenta .1.006 2026-09, inicio de catálogo 2026-09 y 10 meses. Saldo contable Bs. 879.277,62 / USD 1.120,00. Estado anterior SIN CUOTA; se informa un traspaso interno verificado y cargos de base en cero. Los datos disponibles no permiten establecer qué día exacto se efectuó el débito en septiembre ni calcular una cuota correcta sin revisar los movimientos originales. La V61.3.23 identifica la incidencia; no altera automáticamente su clasificación, su saldo o sus amortizaciones. Al recalcular desde el mayor guardado se mostrará la fecha exacta si existe.

## Uso
Desplegar el ZIP. Entrar a la casa y al período ya procesado, pulsar Recalcular sin volver a seleccionar el mayor, y descargar el Auxiliar Excel actualizado. Los resultados anteriores también muestran los avisos con los datos que ya tienen; hasta recalcular solo se conocerá el mes de origen si la fecha exacta del débito no estaba guardada en el resultado.

## Validación
- Caso de confirmaciones por Bs. 2.145.800,90 / USD 2.405,05, UI con importes de BEVAL y estado del mayor anterior.
- Pruebas de base local PGlite / Excel: cuotas reales propuestas, confirmación sin doble descuento, reimportación conciliada, alerta crítica, origen de cargo, fecha mensual sin día y compatibilidad con resultados anteriores. Caso de traspaso interno con saldo y sin cuota (simulado).
- Regresión de los 24 movimientos reales de BEVAL del 21/12 (apertura reconstruida desde el auxiliar anterior): descontados una sola vez. No se incluyeron los Excel privados en el ZIP.
- Pruebas de conciliación SFL, residuales Bs/USD, traspasos, cierre definitivo, control semanal, generación de cargador y acceso a corrección: ejecutadas correctamente.
- No se accedió a Neon productivo ni se registraron asientos en Softland.
