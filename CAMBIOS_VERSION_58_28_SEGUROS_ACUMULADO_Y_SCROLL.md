# V58.28 - Seguros Caracas: acumulados y permanencia de pantalla

- Al entrar en Cargar apartados, suma los meses pendientes del auxiliar aunque la fila SEG CCS MENSUAL no exista todavía.
- Si existe la fila, precarga monto bruto acumulado en USD y retención HCM en la línea adicional 1.1.4.01.1.015; si no existe, la agrega como fila nueva al lote de guardado.
- Muestra totales de anticipos, retenciones y gasto neto pendientes en el auxiliar.
- Elimina el formulario genérico de compromisos de Cargar apartados, respetando el alcance definido: solo auxiliar Seguros Caracas y futuro auxiliar de Utilidades en Personal.
- Elimina el desplazamiento automático al inicio al mostrar mensajes.
- Al guardar Cargar apartados, conserva la posición vertical de la pantalla después de refrescar la tabla.
- No modifica la provisión semanal.
