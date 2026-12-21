# Versión 52.3 — Reporte de reservas y diseño visual

## Objetivo
Alinear la presentación del módulo Reservas y contingencias con el reporte de la herramienta Streamlit funcional, utilizando una paleta corporativa suavizada.

## Cambios
- Reporte en dos pestañas: **Reporte de reservas** y **Base prudencial**.
- Encabezado de reporte con filial, ejercicio, fecha del asiento, número de asiento y moneda seleccionada.
- Reservas fijas con provisión, contabilizado, acumulado anterior, variación/apartado-liberación y acumulado actual.
- Base prudencial con ventas netas, gastos por prestaciones, liquidación fija, bonificación por egreso, cálculo del 0,8 % y reserva prudencial a contabilizar.
- Distribución por departamento con colaboradores, porcentaje, provisión, acumulado, variación y acumulado actual en las monedas seleccionadas.
- Reporte Excel con títulos, encabezados, bandas y totales en azul grisáceo y fondos pastel discretos.
- Se conservan los cálculos y el cargador SFL; los datos adicionales son desglose de resultados ya calculados.
- Se aclara en la carga que el Mayor 7.1.4 no requiere columna Cuenta.

## Paleta visual
- Azul pizarra: `#344B63`
- Azul grisáceo suave: `#DCE7F0`
- Fondo pastel: `#F3F7FA`
- Total: `#E8EEF4`

## Validaciones
- Sintaxis de `public/portal.js`.
- Transpilación sintáctica TypeScript de `lib/reservas.ts` y `app/api/reservas/route.ts`.
- La compilación completa no se ejecutó porque el entorno de trabajo no contiene `node_modules`.
