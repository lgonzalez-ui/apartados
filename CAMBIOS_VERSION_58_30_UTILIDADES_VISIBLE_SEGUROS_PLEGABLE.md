# V58.30 - Auxiliar de Utilidades visible y Seguros Caracas plegable

- Corrige el punto de entrada del bundle: `app/page.tsx` ahora referencia `portal-v5830.js`; V58.29 no se cargaba porque la página seguía apuntando al bundle V58.28.
- Detecta UTILIDADES CONVENCIONALES desde las opciones activas o desde las filas ya cargadas en PERSONAL.
- El auxiliar de Utilidades aparece en Cargar apartados > Personal, con registro mensual por centro de costo.
- Convierte el auxiliar de Seguros Caracas en una sección plegable cerrada inicialmente para reducir el espacio visual.
- Mantiene los controles e historiales de Seguros Caracas.
