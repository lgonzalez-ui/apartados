# V60.2 — Cuadre del auxiliar de amortización

## Causa y corrección
La versión anterior mostraba como saldo el resultado posterior a las cuotas propuestas. El saldo de contabilidad debe corresponder al neto de los movimientos efectivamente registrados (más los asientos confirmados en la aplicación que aún no figuran en la base importada). No se modifica el cálculo ni la clasificación de las cuotas, las distribuciones, los cargadores ni los registros históricos.

- Auxiliar Excel: columnas separadas de saldo contable, propuesta y saldo proyectado. Los saldos por partida conservan la precisión del mayor; los totales se redondean una única vez.
- Hoja y sección de pantalla «Cuadre contable»: base, confirmaciones no duplicadas, saldo contable, propuesta y proyección por las dos cuentas, total y diferencia. Se advierte cuando la base es preliminar.
- Si el proceso ya fue guardado en una versión anterior, abrir el período y pulsar Recalcular; no se requiere volver a importar el mayor si la base almacenada es correcta. Un proceso antiguo no se exporta como auxiliar nuevo hasta recalcularlo.
- Un descuadre entre los documentos y los movimientos de la base bloquea el cargador; la aplicación no contabiliza automáticamente por descargar un auxiliar.
- El cálculo mensual/semanal, 25% fijo, nómina al 100%, historial confirmado y reconstrucción desde julio sin auxiliar siguen vigentes. No se requiere una nueva migración de base de datos.

## Pruebas ejecutadas con FEBECA
Mayor del ejercicio al 30/11/2026: 457 movimientos, 165 partidas, 11 cruces. Base de pruebas aislada con el catálogo revisado y, para reproducir el auxiliar aportado, clasificación del gasoil con CC 01.01.080.01 según la fila de dicho auxiliar. No se modifica ni se presume una distribución en producción.

| Concepto | Bs | USD |
|---|---:|---:|
| Saldo cuenta 1.2.1.01.1.006 | 306840732.3872 | 332883.3761 |
| Saldo cuenta 1.2.1.01.2.006 | -78886804.5900 | -92254.5550 |
| Saldo contable total | 227953927.80 | 240628.82 |
| Propuesta (tres partidas) | 4129692.43 | 4378.83 |
| Saldo proyectado | 223824235.37 | 236249.99 |
| Diferencia de cuadre | 0.00 | 0.00 |

Se verificó también el total de las columnas de saldo contable del Excel, los asientos confirmados no duplicados, apertura cero en julio, semanas acumuladas, cierre, nómina y distribución, referencias y generación de cargadores de prueba. No se enviaron correos ni se registraron asientos reales. El cuadre mide la consistencia contra la base disponible, no certifica una carga con movimientos omitidos. No se alteró el criterio contable de la cuota de un céntimo de REFRIELCTRIC; permanece visible como propuesta.

## Despliegue
ZIP completo sobre V60.1. Frontend portal-v6002.js con cache busting. Recomendación: desplegar primero en una rama de pruebas, abrir noviembre de 2026, recalcular y comparar la hoja Cuadre contable con el mayor. Conservar el historial existente.
