# Versión 53.3 – Formato de reportes

- Se unificó la presentación de los tres reportes Excel con encabezados principales en azul oscuro, subtítulos en azul claro y encabezados de tabla con contraste y bordes.
- Se reforzó el estilo de las filas de totales: negrita explícita en todas las columnas, fondo diferenciado, borde superior más marcado y alineación consistente.
- Se corrigió la ubicación del encabezado de APARTADOS LEGALES y se conservó un espacio entre encabezado y detalle.
- Las alícuotas de Patente, LOCTI y Servicios Prestados se escriben como porcentajes numéricos reales, evitando que Excel las interprete como texto y muestre indicadores verdes.
- Se mantuvieron sin cambios los cálculos, porcentajes, cuentas contables, centros de costo y líneas del cargador ND.

## Validaciones
- `node --check public/portal.js`: OK.
- Transpilación sintáctica de `app/api/reservas/route.ts` con TypeScript: OK.
- No se ejecutó la compilación completa ni la generación real de libros Excel, porque las dependencias de la aplicación no están instaladas en este entorno.
