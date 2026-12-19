# V59.17 – Referencia mensual del asiento de amortización

Se cambia exclusivamente la referencia de las líneas propuestas para Softland. Se toma la referencia del cargo original en el mayor, se eliminan los períodos identificables por mes/año, rangos de meses o rangos explícitos de fechas, y se añade el mes/año del período que está procesando el usuario (ej. DIC.26). Se aplica a débitos, créditos y repartos por centro de costo de todas las casas.

Ejemplo FEBECA:
- Original: INV.AC2020 LLC F/07085576 COMISION P/ COBRANZA S/F 1000-0027 OCT/MAY.26
- Asiento diciembre: INV.AC2020 LLC F/07085576 COMISION P/ COBRANZA S/F 1000-0027 DIC.26

El número de factura, código de referencia, concepto, OLO, COMISION y demás etiquetas se mantienen. Cuando el texto no tiene un período reconocible, se agrega el mes sin inventar fechas. Se preservan fechas individuales que forman parte del concepto (por ejemplo, EEFF AL 30.JUN.26) y números sin un patrón claro de período.

La referencia original permanece en el mayor, el catálogo y el auxiliar de revisión. No se cambia el inicio, plazo, cálculo, cuenta, centro, fecha del asiento ni reglas de nómina e INTELIX.

Pruebas:
- Mayor real y catálogo de FEBECA, noviembre/diciembre 2026; comprobación de sufijo en todas las líneas y del ejemplo F/07085576 (626.023,75 Bs de débito y crédito).
- 13 facturas mixtas de diciembre siguen separadas en 26 partidas con sus importes exactos por componente.
- Rangos OCT/MAY.26, DIC.26-FEB27, fechas explícitas, cambios de año, preservación de números de documentos, etiquetas y ejecución repetida.
- Exportación SFL de prueba: columna G de la hoja CARGADO, referencias en todas las líneas y cuadre.
- Se conserva la posibilidad de actualizar los procesos guardados de V59.12–V59.16. No requiere migración SQL. No se modificó la base de datos productiva ni se contabilizó un asiento.
