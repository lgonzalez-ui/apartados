# Apartados Global v61.3.18 — Conciliación de cierre con mayor definitivo

Base: v61.3.17. Sin cambios SQL ni migración de Neon.

## Operación
1. En Amortización semanal, seleccione el mes y la fecha de último día del mes.
2. En Alcance del mayor, seleccione **Mayor definitivo del mes**.
3. Adjunte el mayor acumulado mensual de anticipos (1.2.1.01.1.006) y el de amortizaciones (1.2.1.01.2.006). Si un único reporte contiene ambas cuentas, basta ese archivo.
4. Pulse **Calcular diferencia**. Revise el resumen de recarga, el saldo contable y las partidas que requieran clasificación. Genere un asiento nuevo únicamente por las cuotas que deban quedar pendientes.
5. Descargue el auxiliar. Una hoja «Mayor definitivo» presenta débitos y créditos de ambas cuentas, número de líneas y trazabilidad. Tras registrar un nuevo cargador en SFL, confírmelo como siempre; si se requiere un cuadre posterior, importe nuevamente el mayor definitivo actualizado.

## Cambios
- Se reemplaza únicamente la instantánea de movimientos del mes indicado a partir del mayor definitivo, conservando catálogo, ajustes de clasificación y base de meses anteriores. Los cargos nuevos y movimientos rectificados se incorporan sin editar cada línea manualmente.
- Unión de los dos reportes por identidad y multiplicidad: se elimina el solapamiento común, sin eliminar repeticiones legítimas dentro del mismo reporte.
- Las confirmaciones internas que existían al corte de importación no se suman nuevamente para ese mes: prevalece el mayor real completo. Se conservan los cargadores y estados históricos para auditoría; las nuevas confirmaciones posteriores a esta importación sí cuentan hasta la próxima recarga definitiva. Los metadatos de conciliación se guardan en el mismo JSON del período, sin almacenar otra copia de los archivos.
- Se mantiene el flujo semanal ordinario, que requiere el acumulado del mes, así como la emisión directa desde la base guardada sin volver a cargar archivos. El modo definitivo requiere ambos movimientos de cuenta, último día del mes y cierre más reciente. Si alguna cuenta no tuvo movimientos, utilice el modo semanal normal.
- No hay conexión automática con Softland; el reporte debe ser completo y corresponder a la empresa y corte seleccionados. El saldo de apertura debe ser correcto. Los cambios del mayor definitivo se realizan mediante nueva carga, no mediante edición manual de las líneas conciliadas. Los meses anteriores no se reescriben. No se generan asientos automáticamente por importar.

## Validación
- Pruebas de servidor PGlite: recarga mensual, cargos nuevos, importes cambiados, confirmación con importes distintos del mayor, unión de archivos, persistencia, nueva confirmación y siguiente recarga sin duplicados, auxiliar y apertura del mes siguiente. Se verificó que el contenido de noviembre y su historial de envíos no cambien.
- Prueba de interfaz con el bundle activo: selección de cierre, dos archivos, llamada al servidor y resumen.
- Prueba de lector con los archivos de cierre suministrados: 56 + 56 filas, 28 solapadas, 84 consolidadas. Con los saldos iniciales del balance de comprobación, saldo neto final Bs. 191.224.378,21 y USD 211.631,01. No se accedió a Neon de producción ni se modificaron sus datos.
