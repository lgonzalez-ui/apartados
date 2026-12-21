# V61.3.2 — Corrección de confirmación del catálogo de amortizaciones

## Problema
Al pulsar «Confirmar y guardar catálogo», la interfaz podía mostrar un error genérico después de ejecutar la importación. La operación y la actualización posterior de la pantalla estaban dentro del mismo bloque de error, por lo que no distinguía un fallo de escritura de un fallo de refresco.

## Corrección
- Separar y verificar el resultado del guardado.
- Consultar nuevamente el catálogo por las claves esperadas antes de sugerir repetir la importación.
- Si el catálogo ya quedó guardado, mostrar confirmación y no solicitar una segunda importación.
- El backend identifica la etapa exacta si falla: lectura/validación, cuentas, proveedores, documentos o verificación.
- Mantener importación idempotente por clave documental.

## Alcance
No modifica las reglas de amortización, las cuentas aprobadas, los centros, los asientos ni los datos históricos.
