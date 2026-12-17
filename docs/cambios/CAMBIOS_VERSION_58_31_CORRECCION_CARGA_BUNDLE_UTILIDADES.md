# V58.31 - Corrección real de visualización de Utilidades

## Causa raíz
Las versiones V58.29 y V58.30 incluían cambios en archivos JavaScript nuevos, pero `app/page.tsx` continuaba cargando `/portal-v5828.js?v=5828`. Por eso el navegador nunca ejecutaba el código actualizado y el auxiliar no aparecía.

## Correcciones
- `app/page.tsx` ahora carga explícitamente `/portal-v5831.js?v=5831`.
- Se conserva el auxiliar de Utilidades en PERSONAL y su formulario por centro de costo.
- La detección de UTILIDADES CONVENCIONALES busca tanto en opciones activas como en filas ya cargadas, y considera código/nombre/descripción.
- El auxiliar de Seguros Caracas permanece plegable en FIJOS.
- Se conserva el auxiliar mensual de Seguros Caracas y el resto de su lógica.

Esta versión corrige el punto de entrada que impedía visualizar los cambios anteriores.
