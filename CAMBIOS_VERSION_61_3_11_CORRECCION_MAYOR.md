# 61.3.11 — Corrección de líneas importadas del mayor de amortizaciones

Base: 61.3.10 (edición múltiple). No modifica reglas contables, fórmulas, catálogos ni otras casas. No requiere migración SQL nueva.

## Uso
1. Seleccione la casa correcta y el período de amortización más reciente procesado.
2. En Revisión, pulse **Corregir líneas importadas**.
3. Busque por asiento, fuente, NIT o referencia. Filtre por cuenta o mes. Seleccione exclusivamente las líneas que no pertenecen al mayor real de la casa. Si una reversa artificial también quedó guardada, selecciónela únicamente cuando tampoco exista en el mayor real.
4. Compare saldo antes, efecto de exclusión y saldo después, por cuenta y moneda, con el mayor real de SFL. Escriba el motivo y confirme la corrección.
5. Pulse **Excluir y recalcular**. Descargue el auxiliar Excel y verifique los saldos antes de generar el cargador.

La corrección afecta solo el mayor acumulado guardado del período más reciente; no crea ni altera asientos en SFL. Cada línea excluida se registra en Bitácora con su identidad, importes y motivo. La operación es transaccional, verifica el cuadre por cuenta y moneda y protege los documentos asociados a asientos de amortización confirmados. Si hay un cargador generado y aún no confirmado, primero debe resolverlo. No corrige líneas sintéticas provenientes de un auxiliar de apertura; corrija ese archivo. Los períodos históricos guardados no se reescriben. En nuevas cargas use el mayor correcto: no se mantiene una lista negra permanente. El modo «Solo mes en curso» exige el mayor acumulado de ese mes, no meramente las líneas nuevas o reversas aisladas.

## Pruebas ejecutadas
- Compilación Next.js (build) y TypeScript: OK.
- Corrección sobre mayor histórico real SILLACA (julio–noviembre, 117 movimientos), ampliado con dos movimientos válidos sintéticos y dos líneas corporativas erróneas sintéticas de ambas cuentas. Antes Bs. 32.156.114,03 / USD 32.350,43; después Bs. 32.035.867,45 / USD 32.230,19, exactamente iguales a la misma base sin errores. Diferencia de cuadre Bs. 0,00 / USD 0,00. Persistencia al recalcular y recargar el mes, conservación de clasificación, dos registros de auditoría y aislamiento de BEVAL.
- Protección de cargador pendiente y de documentos asociados a asientos confirmados; conservación de asiento, cuotas y saldos; rechazo de confirmación ausente, identidad obsoleta, índices duplicados, usuario sin permiso y período anterior: OK.
- UI de corrección sobre el bundle activo mediante DOM/RPC simulados: filtros, selección, vista previa por cuenta/moneda, confirmación, error sin cierre, bloqueo de fila protegida, guardado y repintado: OK.
- Regresión de reglas sobre los mayores disponibles de FEBECA, BEVAL, SILLACA y PRISMA; edición múltiple en cuatro casas; cálculo semanal y control de duplicados; ajuste residual Bs.; 13 pruebas históricas de UI: OK.

Estas pruebas usan una base PostgreSQL local de prueba (PGlite) y archivos históricos disponibles; las dos líneas erróneas reales del usuario no fueron proporcionadas ni se accedió a Neon o producción. No se afirma que se haya corregido el saldo real de producción. Verifique en la rama de pruebas antes del despliegue.
