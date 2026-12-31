# Apartados Global V61.3.24 — recuperación de base amortizable y pendientes

Base: V61.3.23. Cambios limitados a amortización de cargos diferidos. No requiere SQL, otra base de datos ni borrar el catálogo o el historial.

## Incidencia PRODUSOFT / BEVAL, factura 3394109
La clasificación aprobada es gasto 7.1.3.41.1.005, centro 01.01.082.01, contrapartida 1.2.1.01.2.006, inicio 2026-09, 10 meses. Se conserva intacta.
El auxiliar exhibía saldo en USD 1.120, base de cargos cero y amortizado negativo. El motor anterior excluía las dos caras del traspaso interno y trataba el débito original de .2.006 como reversión de una cuota.
Ahora, si la cadena de reclasificación es íntegra, unívoca, en el mismo documento y NIT y con los importes coincidentes en ambas monedas, se recupera el débito en .1.006 como base amortizable y se deja fuera de las cuotas el débito original compensado. No se alteran los movimientos, saldos ni asientos históricos.
Si no puede determinarse esa cadena sin ambigüedad, no se inventa una cuota; se mantiene la advertencia crítica.

## Resultado esperado
Según la captura, cargo de USD 1.600, cuotas de septiembre, octubre y noviembre de USD 160 cada una. Al cierre de diciembre sin registro de esa cuota: USD 160 por registrar y saldo proyectado de USD 960. En Bs., cuota aproximada de 125.611,09, ajustada según la precisión del mayor y el redondeo acumulado. Una prueba sintética con las cifras visibles a dos decimales da Bs. 125.611,08. La prueba reconstruye el débito original y el crédito de reclasificación a partir del auxiliar y las capturas; no sustituye una verificación en el mayor completo.

## Interfaz
- Pendientes (revisión y registro) incluye incidencias, gastos con saldo sin cuota y cuotas/ajustes por registrar.
- Indicadores separados: pendientes de acción e incidencias por resolver. Una cuota pendiente no es una incidencia que bloquee su propio cargador.
- Los confirmados sin reflejo en el mayor siguen separados. El nuevo cálculo registra el motivo de la recuperación y muestra las fechas disponibles.
- Tras desplegar, abrir BEVAL / diciembre y pulsar Recalcular sin cargar otro mayor. Verificar PRODUSOFT, cuota, saldo y generar solo la diferencia si procede.

## Pruebas
Prueba específica `node --import tsx tests/amortizaciones-reclasificacion-cargo.test.ts` para las cuatro casas: base recuperada, cierre S4, S1, cuota parcial, doble moneda, cuentas y CC, confirmación y reimportación sin duplicar, caso ambiguo sin cuota ficticia.
Regression UI: la partida aparece en Pendientes tanto con alerta crítica como con propuesta válida.
