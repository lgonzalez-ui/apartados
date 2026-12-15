# V58.36 - Auxiliar Utilidades: carga parcial, completar centros y eliminar sin saldo

## Cambios
- La distribución mensual del auxiliar acepta importes en solo algunos centros; las celdas en blanco se ignoran.
- El backend valida por separado código, período, centro de costo e importe, y resuelve UTILIDADES CONVENCIONALES desde el catálogo de Personal.
- Corrige el patrón de período `YYYY-MM` que tenía barras invertidas duplicadas y rechazaba meses válidos.
- El botón "Completar centros de costo" se muestra siempre en PERSONAL, sin depender de que ya existan filas cargadas.
- Las filas por centro de costo pueden eliminarse si el importe de la fila es cero y no existe saldo vigente en apartados/lineas para ese centro. Si hay saldo, el servidor rechaza la eliminación y explica el motivo.
- Se conserva la distribución por centros de costo y el auxiliar de Seguros Caracas.

## Validación
- Generador de esquema.
- Sintaxis JavaScript del bundle nuevo.
- Integridad del ZIP.
- La compilación completa de Next.js debe confirmarse en Vercel.
