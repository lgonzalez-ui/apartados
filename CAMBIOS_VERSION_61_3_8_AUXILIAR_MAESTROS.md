# Apartados Global 61.3.8 – Recuperar cuentas y centros desde el auxiliar generado

## Incidencia reproducida
El reporte AUXILIAR_AMORTIZACION_202612 (4).xlsx es un auxiliar generado por Apartados Global, BEVAL, diciembre 2026, corte 21/12/2026. No contiene la pestaña AMORTIZACION BS que exigía el importador anterior. Tiene la pestaña Auxiliar con 91 claves únicas; 67 con cuenta asignada, 47 con cuenta y centro/perfil; 24 sin clasificación y sin saldo. Las 25 partidas en REVISAR tenían la observación Cuenta no registrada en el plan.

## Corrección
En Catálogo maestro > Importar / Asistente > Validar archivo, el servidor reconoce dos formatos:
- AMORTIZACION BS: mantiene la importación anterior de clasificaciones revisadas.
- Resumen y Auxiliar: usa las claves y referencias del reporte para buscar las reglas y documentos del catálogo vigente de la misma casa. La vista previa identifica códigos faltantes, diferencias respecto al catálogo y perfiles sin configurar. No toma del reporte valores de cuenta/centro no respaldados por el catálogo. No incorpora saldos, cuotas, clasificaciones individuales, nuevos plazos, reglas ni asientos.

La confirmación incorpora únicamente cuentas que faltan en el plan. Los centros directos faltantes requieren confirmación explícita de que corresponden al plan oficial de la casa. Se dan de alta con 0 colaboradores y sin participación en distribuciones por número de personas; se mantienen íntegros los centros y cuentas existentes, sus descripciones y personal. Los códigos nuevos quedan con descripción pendiente de validar. Los perfiles especiales no se crean automáticamente, no se deducen porcentajes ni se elige un centro para partidas sin asignación. La operación es idempotente, registra bitácora, verifica la casa, bloquea si existe un cargador abierto y valida nuevamente la vista previa en la transacción. No requiere migración de base de datos ni cambio de variables de entorno.

## Uso
1. Seleccionar BEVAL (o la empresa que corresponda al reporte).
2. Amortización de cargos diferidos > Catálogo maestro > Importar / Asistente.
3. Seleccionar el mismo auxiliar Excel generado y pulsar Validar archivo.
4. Verificar la lista de cuentas y centros faltantes. Revisar códigos de centros contra el plan oficial; marcar la casilla sólo si se confirma que existen en esa casa. Pulsar Incorporar códigos confirmados.
5. Configurar centros pendientes en las reglas y perfiles especiales en Distribuciones.
6. Volver a Amortización semanal y pulsar Recalcular para refrescar el período guardado, conservando los movimientos y los asientos confirmados. No confirmar el asiento si quedan incidencias.
Para el auxiliar de BEVAL se identifican 17 códigos contables distintos incluyendo las contrapartidas y 3 centros directos (01.01.080.01, 01.01.082.01, 01.01.089.01); el centro neutro no requiere alta. DISTRIBUCION_INTELIX requiere configuración real.

## Pruebas locales
- Excel real de BEVAL: 91 claves leídas, 67 vinculadas al catálogo vigente, 24 sin clasificación, 0 diferencias de códigos respecto al reporte. En base con una cuenta y un centro preexistentes, incorporó 16 cuentas y 2 centros nuevos. Confirmar sin marcar centros sólo agrega cuentas. Reimportar después de nueva vista previa no duplica códigos. Prueba de casa incorrecta, permiso, vista previa obsoleta y alteración artificial de código en reporte: correctas.
- Recalcular sobre proceso previo de diciembre con el mayor BEVAL compartido: saldo contable Bs. 62.926.727,73 y USD 66.285,75, cuadre 0 en ambas monedas, 15 partidas aún pendientes de otras validaciones. Ninguna partida con motivo Cuenta no registrada en el plan después de incorporar los códigos. No significa que el cierre de diciembre real esté completo: el mayor disponible termina en noviembre.
- Conservación del plan y centros existentes, historial, registros individuales, reglas, perfiles y aislamiento entre casas: correcta.
- Regresión de importaciones anteriores: BEVAL 5, SILLACA 9, PRISMA 8, FEBECA 105; persistencia después de reinicio local; pruebas de cálculo y reglas de las cuatro casas: correctas.
- Pruebas de interfaz con acciones/DOM simulados sobre el bundle servido, TypeScript y build Next.js de producción: correctas.
No se accedió a Vercel ni a Neon de producción. Las cuentas y centros a incorporar en el entorno real dependen de los maestros que ya tenga la casa; no se certifican cuentas/perfiles ni se modifica un asiento.
