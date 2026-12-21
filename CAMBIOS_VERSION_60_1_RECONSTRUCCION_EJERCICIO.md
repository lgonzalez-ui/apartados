# V60.1 — Reconstrucción del ejercicio fiscal desde julio (19/12/2026)

## Uso
- Amortización de cargos diferidos > Amortización semanal: seleccione el período y **Ejercicio completo desde julio** (opción inicial).
- Cargue el mayor de 1.2.1.01.1.006 desde el 1 de julio hasta el corte seleccionado. Apertura fiscal cero: no se necesita el auxiliar anterior ni importar propuestas antiguas. Se descartan movimientos previos a julio y posteriores al mes elegido. El mayor no debe contener movimientos posteriores a la fecha de asiento dentro del mes seleccionado.
- El catálogo existente se conserva y se utiliza como clasificación, no como saldo de apertura. Si aún no hay catálogo, se puede calcular y revisar; las excepciones deben clasificarse antes de emitir asientos.
- Se mantienen las reglas de inicio/plazo aprobadas, distribución por centros/perfiles, 25% fijo semanal, nómina/BEE/alimentación al 100%, HERRAGRO en espera de Mercadeo y referencia del mes de registro.
- El auxiliar Excel incorpora una hoja Plan del ejercicio (cuota mensual teórica revisable de julio al corte con cargos/ajustes conocidos; no son asientos registrados), y Control con origen y estado del cálculo.
- Si se carga únicamente 1.2.1.01.1.006, se puede calcular y exportar sin otra carga. Para emitir un cargador, confirme que todos los asientos históricos de amortización estén incluidos en el mayor o historial interno o que no existan otros registros. Si faltan registros contabilizados antes de implementar el módulo, incorpore una vez el mayor de 1.2.1.01.2.006 junto con el de anticipos. El cálculo preliminar podría incluir cuotas ya contabilizadas; no debe registrarse como asiento.
- Si se vuelve a cargar el mayor completo, no se utiliza el auxiliar de apertura anterior; se reutilizan movimientos de amortización reales ya importados de una reconstrucción y asientos confirmados, evitando su doble deducción. Si necesita corregir movimientos de la cuenta 1.2.1.01.2.006 previamente importados, cargue el mayor completo actualizado de ambas cuentas.
- En semanas siguientes puede usar Solo mes en curso cuando exista una base anterior. Se mantiene la opción de auxiliar verificado para migraciones antiguas, nunca obligatoria en la reconstrucción del ejercicio.
- No se eliminan datos ni asientos confirmados. Al cambiar a julio de un nuevo ejercicio, las confirmaciones del ejercicio anterior se conservan en BD pero no se arrastran en el cálculo.

## Pruebas
- FEBECA: 457 movimientos del mayor real, julio a noviembre 2026; 165 partidas reconstruidas sin usar saldos del auxiliar anterior; 8 partidas pendientes de revisión y 1 espera Mercadeo en la configuración local de prueba. Con ambas cuentas, amortizado Bs. 304.170.830,55 / USD 333.365,33; diferencia propuesta al cierre noviembre Bs. 926.597,43 / USD 921,07 (no emitir sin resolver incidencias). El catálogo del archivo histórico se usó solo para clasificación.
- Cálculo sin segundo mayor ni auxiliar; bloqueo de asiento si faltan amortizaciones verificadas; reporte teórico y condición preliminar visibles.
- Pruebas controladas: apertura julio cero y gasto iniciado agosto; cálculo sin catálogo; acumulación S1/S3/S4; aplicación de confirmaciones registradas y deduplicación con mayor; reutilización de base en septiembre; cambio de ejercicio julio 2027 sin arrastrar confirmaciones anteriores. Regresión semanal y UI.
- Las pruebas son locales; no alteran la BD ni el Softland de producción.

## Instalación
ZIP completo sobre V60. No requiere nueva migración específica; conserva el esquema V60 y los datos existentes. Frontend portal-v6001.js con cache busting. Respaldar el despliegue y verificar en vista previa antes del pase a producción.
