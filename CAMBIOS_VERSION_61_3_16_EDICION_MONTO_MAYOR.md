# Apartados Global · V61.3.16
## Edición de importes del mayor de amortizaciones

Base V61.3.15: conserva el reparto fiscal de pasajes, las conciliaciones Softland y las demás reglas.

### Uso
1. En el período más reciente, Amortización semanal → Corregir líneas importadas.
2. Buscar el asiento, fuente (factura), NIT o referencia.
3. En la línea corregida en el diario de Softland, pulsar «Editar monto».
4. Escribir el importe correcto en Bs. y USD (valores originales precargados). Se indica si la línea es dédito o crédito. Guardar monto y recalcular.
5. Revisar el nuevo saldo y la cuota. Las próximas cargas mensuales deben usar el mayor corregido.

### Alcance y protección
- No se pide crear un reverso, subir nuevamente el ejercicio ni borrar la línea. Se modifica únicamente la base guardada del período en revisión, conservando fecha/asiento/cuenta/fuente/NIT/referencia y el lado del movimiento.
- Se mantiene la exclusión de líneas importadas por error, sin alterar su protocolo.
- Solo movimientos del mes abierto con un único lado y montos positivos o cero. Hasta cuatro decimales nuevos; los importes originales que no cambian mantienen su precisión. No se admite convertir un débito en crédito ni dejar ambos importes en cero.
- Continúan los bloqueos de cargadores pendientes y documentos vinculados a asientos confirmados. No se modifican períodos históricos.
- La bitácora existente registra el importe anterior, nuevo, identificación de la línea, fecha de operación y usuario. No se crean tablas, se conserva Neon y no se modifica Softland.
- Se valida el cuadre independiente en ambas monedas y el efecto exacto en cada cuenta antes de guardar. Se conserva el control de concurrencia de la versión anterior.
- Para ahorrar tiempo se hace una sola confirmación mediante el botón Guardar monto y recalcular; la edición es una actualización del auxiliar, no una operación en Softland. Usar solamente datos efectivamente corregidos en SFL.

### Pruebas
- PGlite: edición débito/crédito de diciembre, importes con cuatro decimales, conservación de otras líneas y de noviembre, persistencia, mayor mensual posterior, control de permisos, protección de confirmados, bitácora.
- UI: botón por línea elegible, nuevo importe y variación visibles, cancelar, manejo de error y refresco.
- Regresión: exclusión de líneas, reparto fiscal, conciliación SFL V61.3.14.
