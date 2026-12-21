# V61.3 — Validaciones de Contabilidad y control de traspasos (4 casas)

Base: V61.2; mantiene el control semanal, catálogo y reglas de FEBECA editables y autorización manual de Mercadeo. No elimina ni cambia datos históricos de la base.

## Reglas incorporadas
A partir del Excel revisado de validaciones, se incorporan las cuentas y centros informados de las 16 partidas de BEVAL (4), SILLACA (1) y PRISMA (11), sin extender automáticamente una decisión de factura a todas las futuras facturas del proveedor.
- BEVAL: PRODUSOFT F/3394109, EPRAC F/3403708, DIESELELECTRIC F/573 y póliza HCM/préstamo. EPRAC: 8 meses noviembre-junio, consistente con cuota histórica. Las otras tres requieren validar fecha/apertura, saldo negativo o separación de conceptos antes de generar.
- SILLACA: EPRAC F/99230, cuenta 7.1.3.41.1.005, CC 01.01.089.01, ocho meses noviembre-junio según cargo y cuota registrada.
- PRISMA: Multiservicios F/418 (HC_TOTAL, distribución dinámica del personal), SEANTEL F/476, ASSISTAI F/5 y F/6, ANTHROPIC F/849 y F/897, MONDAY F/855, José Montiel F/860, NORD SECURITY F/887, CLOVER F/900318224, ROAM F/951. Se conserva revisión de plazos/fechas, saldos negativos y distribución cuando no hay evidencia suficiente.
- PRISMA KUENTRO ORG C.A. F/662 (J505859617) sin cuenta confirmada y NORD SECURITY F/868 (E851599364) sin amortización propuesta. F/887 de NORD tiene cuenta y centro confirmados pero mantiene revisión de plazo histórico. No se altera el maestro de terceros existente; el nombre de KUENTRO funciona como referencia secundaria si falta el NIT en el maestro.
- Las reglas se visualizan en Catálogo maestro > Reglas de amortización y se pueden modificar por casa. Los datos confirmados no sustituyen las demás comprobaciones de plazos, centros, historial y movimientos.

## Control de traspasos
- Busca términos contables completos como TRASPASO, TRASP. o RECLASIFICACIÓN en la referencia original. No confunde TRASPALETAS.
- Saldo neto cero en Bs. y USD con débitos y créditos dentro del documento: **TRASPASO CONCILIADO** (no genera cuota). Verifica el saldo en las cuentas 121, no certifica el asiento en una cuenta externa que no fue suministrada.
- Si el cruce se encuentra en una fuente diferente: exige NIT válido idéntico, asiento de origen explícitamente citado, cuenta idéntica, neto opuesto en ambas monedas y candidato único. No elimina claves catalogadas, confirmadas o pendientes de decisión; no presume coincidencias por solo texto o importe. Conserva los movimientos originales.
- Traspaso interno 121.01.1006 / 121.01.2006: exige número de asiento, fecha, documento, NIT, cuenta citada y contrapartida opuesta que cuadra en ambas monedas. Conserva saldo y excluye las dos caras del traspaso de la base de amortización teórica.
- Si hay saldo abierto o evidencia insuficiente: **REVISAR TRASPASO**, sin cuota. No se permite resolverlo mediante una cuenta de gasto; revisar y cargar el mayor correcto. El cargador general sigue bloqueado mientras existan pendientes. En particular, un traspaso parcial con saldo real requiere revisión, no se cierra automáticamente.
- Nuevo filtro Traspasos en Amortización semanal, indicador de pendientes y hoja Traspasos del auxiliar con saldo, asientos y explicación.
- NORD F/868: asiento CP00014334 con cargo, CP00014370 con crédito y CG00003492 con nuevo débito. Saldo Bs. 475.114,62 / USD 615; la mención de 212.05.7001 no prueba que el saldo haya salido efectivamente de las cuentas 121. No se crea asiento correctivo de forma automática.

## Actualización
No requiere nueva migración de base de datos sobre V61.2. Requiere la configuración ya existente de V61.2. Abrir cada período y pulsar Recalcular para utilizar este control. Si ya existe un cargador generado, confirmar solo si efectivamente se registró o anular si no se registró; no se crean asientos duplicados. La URL del bundle cambia a portal-v6103.js.

## Validación
Se ejecutaron pruebas aisladas con PGlite y DOM simulado, usando los mayores reales al cierre de noviembre (julio–noviembre 2026). Diciembre es una simulación desde esa base, no movimientos nuevos de diciembre. Se utilizaron cuentas/centros de prueba; la configuración final de las distribuciones depende de cada casa. No se conectó ni alteró producción.

| Casa | Movimientos | Documentos | Saldo Bs. | Saldo USD | Traspasos conciliados | Internos | Por revisar |
|---|---:|---:|---:|---:|---:|---:|---:|
| FEBECA | 457 | 165 | 227.953.927,80 | 240.628,82 | 7 | 0 | 0 |
| BEVAL | 199 | 91 | 62.926.727,73 | 66.285,75 | 24 | 1 | 0 |
| SILLACA | 117 | 56 | 32.034.977,45 | 32.141,19 | 9 | 0 | 0 |
| PRISMA | 270 | 118 | 122.588.215,25 | 117.354,41 | 2 | 0 | 1 |

Cuadre independiente de mayor en ambas monedas: diferencia cero en las cuatro casas. Pruebas sintéticas por casa verifican cruce exacto, cargo/crédito/reverso, traslado interno, saldo en una sola moneda, candidatos múltiples, NIT distinto, clave catalogada y texto similar. Regresiones de nómina, distribución Intelix, apertura fiscal, deduplicación semanal, asistente NIT y catálogo, monto manual y exportación. Los mayores y los archivos de revisión del usuario no se incluyen en este ZIP.
