# Versión 52.1 · Corrección de lectura del Mayor Analítico

- Se amplió la detección de encabezados del Mayor para reconocer variantes de SFL: `Cuenta`, `Cuenta Contable`, `Código de Cuenta`, `Centro de Costo`, `Centro de Costos`, `C.C.`, `CC`, `CCosto`, `Código de Centro de Costo` y `Departamento`.
- La búsqueda de encabezados ahora revisa hasta 60 filas iniciales, para tolerar títulos y datos informativos antes de la tabla.
- Se amplió el reconocimiento de encabezados de débito/crédito local y moneda extranjera.
- Se mejoraron los mensajes de validación para distinguir el Mayor 7.1.4 del Mayor opcional 7.1.3.19.
- No se modificaron las fórmulas de reservas, la distribución `HC_TOTAL`, la estructura del cargador SFL ni las demás secciones del sistema.

## Validación
- Se validaron sintácticamente los archivos TypeScript y JavaScript modificados.
- La compilación integral no se pudo completar en este entorno porque no están instaladas las dependencias del proyecto (`react`, `next`, `exceljs`, tipos de Node, entre otras).
- La confirmación final requiere probar el archivo real de Mayor exportado por SFL.
