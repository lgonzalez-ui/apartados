# V59.16 – FEBECA: nómina y comisiones por línea del mayor

La referencia de la última línea de una factura ya no determina la clasificación de todo el documento. En CESTATICKET, se lee la referencia original de cada cargo y se separa por cuenta destino, conservando documento/NIT/fuente. La clasificación histórica no puede sobrescribir las reglas expresas sobre el cargo original.

| Concepto | Sin COMISION | Con COMISION |
|---|---|---|
| Ticket/beneficio de alimentación | 2.1.2.09.1.014 | 7.1.3.22.1.002 |
| BEE/Bono de emergencia económica | 2.1.2.09.1.020 | 7.1.3.22.1.003 |
| Utilidades, bonos, movilidad y demás nómina | 2.1.2.09.1.006 | 7.1.3.22.1.003 |

Nómina al centro neutro según histórico, comisiones como gasto con su centro/perfil válido según histórico o revisión. Combustible y gasoil mantienen las reglas propias. Los abonos se asignan según referencia o importe exacto en las dos monedas cuando existe un único componente candidato; si no se identifica, la factura queda bloqueada para revisión. No se presume una comisión por importe, porcentaje o clasificación antigua.

Pruebas con el mayor real y auxiliar de FEBECA: noviembre conserva totales generales, 11 cruces y las mismas 8 incidencias. Se separan 18 facturas mixtas del ejercicio; 165 partidas frente a las 147 agrupadas anteriormente. En diciembre se validaron 13 facturas con 26 componentes, cuenta, referencia, Bs/USD y líneas SFL independientes, reconciliando saldos con el mayor. Totales de esas 13 facturas exclusivamente:

| Cuenta | Bs | USD |
|---|---:|---:|
| 2.1.2.09.1.014 | 17.272.660,00 | 15.993,12 |
| 7.1.3.22.1.002 | 167.373,59 | 155,06 |
| 2.1.2.09.1.020 | 41.200.000,80 | 38.148,14 |
| 2.1.2.09.1.006 | 35.953.820,72 | 32.804,16 |
| 7.1.3.22.1.003 | 726.943,34 | 668,30 |

Los importes se redondean por componente a dos decimales. Pruebas sintéticas: catálogo previo con cuenta incorrecta, abonos parciales y ambiguos, aislamiento por empresa. Se conserva INTELIX y el resto de reglas confirmadas. No se requiere migración de Neon. Tras publicar, seleccionar diciembre, actualizar proceso guardado/recalcular (o volver a cargar el mayor completo) y generar un nuevo cargador. No importar el cargador anterior de V59.15; si ya se contabilizó, revisar el asiento en SFL antes de registrar otro. No se tocaron datos productivos. La exportación completa del mayor real depende de resolver otras incidencias de configuración; no se simula su aprobación.
