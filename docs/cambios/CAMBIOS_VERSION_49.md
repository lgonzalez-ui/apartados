# Versión 49 – Preparar el período seleccionado

## Corrección
La preparación mensual, la identificación de obligatorios y las validaciones de carga ahora usan el período configurado en **Datos del mes → Mes del asiento** (`PERIODO`). Ya no toman el mes calendario del servidor para decidir qué período preparar.

## Comportamiento esperado
- Si Datos del mes indica noviembre de 2026, **Preparar el mes** prepara NOV.26 aunque la fecha actual sea diciembre.
- El mes anterior para sugerencias y recurrencias será OCT.26.
- Los códigos ya generados o registrados en el historial de NOV.26 siguen protegidos contra duplicación.
- Los apartados de noviembre no se vuelven a traer como si fueran nuevos de diciembre.
- Las líneas pendientes que fueron retiradas antes de generar el apartado pueden volver a aparecer en la preparación de noviembre, siempre que no estén registradas como generadas/anuladas en el historial.
- La pantalla de carga y la validación de apartados obligatorios también usan el período seleccionado, para que no haya diferencias entre lo que se muestra y lo que se prepara.

No se modifica el estado histórico de los apartados ni se ejecutan asientos automáticamente.
