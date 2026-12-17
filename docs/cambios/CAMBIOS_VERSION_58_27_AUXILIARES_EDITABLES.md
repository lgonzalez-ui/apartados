# V58.27 - Edición de auxiliares y carga correcta del JavaScript

- Corrige el punto de entrada de `app/page.tsx`: ahora carga `portal-v5827.js` (la versión anterior seguía cargando `portal-v5824.js`, por eso no aparecía el formulario genérico).
- Agrega botón Editar por fila al auxiliar mensual de Seguros Caracas; carga los datos existentes al formulario para actualizar ese mismo mes.
- Agrega botón Editar por fila a los auxiliares genéricos de compromisos; permite actualizar el concepto/mes existente.
- Mantiene la opción de agregar nuevos meses y nuevos conceptos.
- No altera la lógica de provisión semanal ni crea asientos automáticamente.
