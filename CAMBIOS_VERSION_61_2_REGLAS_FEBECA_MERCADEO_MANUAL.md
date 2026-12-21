# V61.2 — Reglas editables de FEBECA y amortización manual de Mercadeo

## Reglas de FEBECA
- Base V61.1: se mantienen las reglas confirmadas de BEVAL, SILLACA y PRISMA y sus partidas pendientes.
- En Catálogo maestro > Reglas de amortización, FEBECA muestra las reglas del motor (nómina/comisiones, membresías, embarques, alquiler, gasoil, combustible y Mercadeo) y los grupos derivados del catálogo guardado por NIT, tipo, cuenta, centro/perfil y contrapartida. No requiere volver a cargar el catálogo existente. Las partidas sin NIT se agrupan individualmente por seguridad.
- Editar la cuenta, el centro/perfil, la contrapartida o el plazo aplicará el cambio al grupo histórico y a nueva coincidencia histórica inequívoca del mismo proveedor y clasificación. Las reglas propias del motor aplican a nuevas coincidencias de ese motor. No se modifica el documento fuente. Las clasificaciones del catálogo conservan la información original. El valor 0 mantiene el plazo individual de origen; un valor positivo lo sustituye en todo el grupo. Las fechas de inicio continúan sujetas a las comprobaciones contables vigentes. Las cuentas y plazos de CESTATICKET aprobados por referencia se protegen; tránsito y activo fijo no generan amortización.
- No altera asientos confirmados. Si la contrapartida histórica registra créditos, se exige revisar antes de reclasificarla. No se permite editar reglas con un cargador sin confirmar/anular. Cambios guardados por empresa, con bitácora y aplicación al recalcular.

## Mercadeo
- Aplica a la partida HERRAGRO CICOMP001414|J000033927 (obsequio); no extiende la clasificación a documentos de otros proveedores.
- Amortización semanal > filtro Mercadeo (manual) > Monto manual. Registrar el **total acumulado autorizado del mes**, en Bs. y USD, el centro/perfil válido y la observación del soporte de Mercadeo o unidades vendidas. No existe cuota lineal ni 25% semanal. No se presupone costo unitario ni tasa de cambio.
- Se propone únicamente lo autorizado menos lo ya contabilizado en ese mes, limitado al saldo. Un nuevo mes inicia sin un monto autorizado y conserva el saldo contable pendiente. El gasto debita 7.1.3.19.1.012 y acredita 1.2.1.01.2.006.
- Para emitir: cargador general o **Cargador solo Mercadeo**, este último permite registrar el movimiento sin aprobar otras excepciones. Ambos usan el mismo control de historial, cuadre en ambas monedas, bloqueo de cargador abierto, número de asiento único, confirmación SFL y validación de datos al corte. El apoyo de Mercadeo se conserva en el historial del asiento y bitácora.
- Para actualizar una autorización tras generar: confirmar el asiento si realmente está registrado o anular si no lo está; recalcular con el número de asiento siguiente. Si el total autorizado es igual a lo registrado, no genera una nueva línea. Para retirar un monto aún no generado, guardar el total igual al registrado.

## Actualización
Schema aditivo `amortizaciones_mercadeo` y reglas ya existentes; sin eliminación/modificación de documentos o cargadores de producción. Al actualizar, abrir el período y pulsar Recalcular antes de descargar o generar. La aplicación crea las tablas con su migración habitual; verificar permisos de la conexión en rama de pruebas. El bundle tiene nueva URL para evitar caché anterior.

## Pruebas
- Mayores reales a 30/11/2026: FEBECA (457 movimientos / 165 documentos), BEVAL (199 / 91), SILLACA (117 / 56), PRISMA (270 / 118); cuadre de saldos y debe/haber en Bs. y USD, preservación de pendientes y reglas 61.1. Diciembre simulado con esos saldos, no movimientos reales de diciembre.
- En catálogo de FEBECA se derivaron 58 reglas; se modificó un grupo con 4 documentos, se verificó conservación de datos fuente y fechas/plazos originales, validación de centros, edición de cuenta/plazo, inactivación y reactivación.
- HERRAGRO: ensayo autorizado Bs. 1.000 / USD 1, cargador independiente y confirmación simulada; repetir el objetivo produce 0; aumentar a Bs. 2.000 / USD 2 produce solo Bs. 1.000 / USD 1. Al incorporar el crédito al mayor no se duplica. En enero no se arrastra una autorización de diciembre. Se rechazaron montos negativos, exceso de saldo, centro neutro, falta de soporte, más de dos decimales y modificación con cargador abierto.
- Regresiones: cálculo de diciembre y cierre semanal FEBECA, nómina, perfiles mixtos, apertura fiscal, deduplicación, exportación de auxiliar, UI simulada (edición por grupo y monto manual), TypeScript y compilación Next.js.
- Pruebas aisladas PGlite y DOM simulado sin conexión a Neon/SFL/Vercel de producción. No se generaron asientos reales.
