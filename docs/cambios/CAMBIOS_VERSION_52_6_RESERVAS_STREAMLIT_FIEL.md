# Versión 52.6 – Réplica de reservas según Streamlit

Cambios limitados al módulo **Reservas y contingencias**:

- Se replica exactamente la función `calcular_reserva_714_01` del código Streamlit original, sin truncar el acumulado anterior a cero.
- La reserva prudencial distribuida por departamento se compara contra contabilizado cero; el acumulado del Mayor 7.1.4 se utiliza únicamente como límite de liberación.
- La bonificación por egreso busca `EGRESO` en Referencia cuando esa columna existe; en su defecto utiliza Descripción, igual que Streamlit.
- El reporte de reservas incorpora las cinco reservas fijas y el detalle prudencial por departamento, con alícuota, provisión, contabilizado, acumulado anterior, reserva y acumulado actual.
- El Excel presenta los bloques de Bolívares y Dólares apilados verticalmente, en lugar de columnas paralelas.
- Se conserva la hoja Base Prudencial y la consolidación del asiento prudencial en una línea de gasto contra una de pasivo en centro general.

No se modificó el formato ni la lógica del cargador SFL, ni otros módulos del sistema.

**Validación:** `node --check public/portal.js` completado sin errores. La compilación TypeScript no pudo completarse en este entorno porque las dependencias del proyecto no estaban instaladas; `npm ci` agotó el tiempo disponible. Se recomienda ejecutar `npm ci` y `npm run build` en el entorno de despliegue antes de publicar.
