# Versión 52 · Generador de reservas y contingencias

## Nueva sección
- Se incorpora **Reservas y contingencias**, disponible para Contabilidad y administradores.
- Permite cargar Balance de comprobación, Mayor analítico 7.1.4 y, opcionalmente, Mayor 7.1.3.19.
- El Mayor 7.1.3.19 es opcional. Si no se carga, la bonificación por egreso se considera cero.
- La distribución de la reserva prudencial reutiliza el motor existente `HC_TOTAL`, que se alimenta de **Distribuciones → Colaboradores por centro de costo**. Respeta centros participantes, cantidades de colaboradores y la configuración existente de decimales de porcentaje.
- No se crea una tabla adicional ni se persisten archivos, cálculos o cargadores.
- El proceso genera un reporte Excel (`RESERVAS FIJAS`, `BASE PRUDENCIAL`) y un cargador SFL con hojas `Asiento` y `ND`.
- La cabecera del cargador es siempre `CG / CG / A`, incluso para BEVAL en USD.

## Archivos y cambios
- `lib/reservas.ts`: lectura del contexto existente y cálculo temporal.
- `app/api/reservas/route.ts`: consulta de distribución y ejecución temporal, con permiso exclusivo de Contabilidad.
- `app/page.tsx`: entrada de navegación y sección nueva.
- `public/portal.js`: carga de archivos Excel, presentación de distribución/resultados y descarga de archivos generados.

## Validación
- Se comprobó sintaxis JavaScript de `public/portal.js` y transpilación sintáctica de los nuevos archivos TypeScript/TSX.
- No se pudo ejecutar `npm test` ni `npm run build` en este entorno porque la instalación de dependencias (`npm ci`) no terminó y faltan los paquetes locales. Debe ejecutarse el build en Vercel o en un entorno con dependencias instaladas antes de publicar en producción.
- La validación contable final requiere comparar los resultados con los archivos reales de Balance y Mayores de un período cerrado.
