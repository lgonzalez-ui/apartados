# V61.3.6 — Corrección reproducida del importador Excel

Fecha: 21/12/2026. Base: V61.3.5.

## Causa raíz comprobada

Los tres archivos IMPORTABLE originales usan una tabla estructurada de Excel cuya relación en el XML tiene destino absoluto `/xl/tables/table1.xml`. ExcelJS 4.4.0 no resolvía la tabla y asignaba un elemento undefined al modelo de la hoja. En `exceljs/lib/doc/worksheet.js:920` accedía a `table.name` y lanzaba exactamente `Cannot read properties of undefined (reading 'name')`. El problema se reprodujo al abrir los tres libros, antes de cualquier escritura SQL, así como en la vista previa real del módulo V61.3.5.

## Corrección

- El lector de catálogos usa la opción de ExcelJS `ignoreNodes: ['tableParts']` en la vista previa y la confirmación. Se leen las celdas originales, no se modifica el archivo y quedan intactas las validaciones de claves, tipos, cuentas, contrapartida, plazos y centros.
- Se reconoce el encabezado de empresa de la hoja LEEME de los tres archivos importables. Si identifica otra casa, se rechaza el archivo.
- Se conserva la transacción y la verificación de persistencia de V61.3.5, sin reintroducir lecturas extensas dentro de la transacción.
- La interfaz usa un archivo JS nuevo `portal-v6136.js?v=6136`, muestra v61.3.6 en Importación de auxiliar revisado, confirma el guardado y luego muestra documentos y proveedores. Si el guardado fue confirmado y falla únicamente la recarga, advierte que no debe repetir la importación.
- Se corrigen dos pruebas desactualizadas que asumían el retorno completo del catálogo dentro de la transacción y que provocaban errores de TypeScript en V61.3.5: ahora consultan el catálogo después del commit.
- No hay migración SQL, ni cambios en reglas contables, cálculos, saldos anteriores ni asientos. No se modifica la configuración de Vercel ni Neon.

## Pruebas efectivamente ejecutadas

| Casa | Documentos archivo | Vista previa | Guardado | Lectura después de reiniciar la BD |
| --- | ---: | --- | --- | --- |
| BEVAL | 5 | OK | OK | OK |
| SILLACA | 9 | OK | OK | OK |
| PRISMA | 8 | OK | OK | OK |
| FEBECA | 105 | OK | OK | OK |

Las pruebas con archivos reales se ejecutaron sobre una base PostgreSQL local PGlite 0.3.7 con el esquema SQL de la aplicación y las dependencias del package.json (ExcelJS 4.4.0, Next.js 15.5.28).
- Los diez campos de cada documento de los tres archivos se compararon contra la vista previa.
- Reimportación: sin duplicados y con conservación de una edición manual simulada.
- Importación a una empresa equivocada y sin permiso de Contabilidad: rechazadas.
- Ningún proceso de amortización creado por la importación.
- Regresión reproducible con una tabla sintética y relación absoluta: OK.
- Prueba del manejador de confirmación del JS activo con DOM y RPC simulados: OK.
- Pruebas sintéticas de amortizaciones existentes: OK.
- TypeScript: OK.
- `npm run build`: OK, compilación completa y generación de páginas.
- No se conectó a Neon ni a la instancia de producción del usuario. Se recomienda un despliegue de pruebas antes de producción.

## Despliegue
1. Subir el contenido del ZIP a la rama de pruebas de GitHub (mantener la configuración actual de Vercel y conexión de la rama de pruebas).
2. Verificar que el nuevo Deployment esté Ready.
3. Actualizar la página (Ctrl+F5). Verificar que en Catálogo maestro > Importar / Asistente > Importación de auxiliar revisado figure v61.3.6.
4. Elegir la casa y cargar el mismo archivo IMPORTABLE.xlsx. Validar y confirmar. El resultado abrirá Documentos y proveedores.
5. Verificar el total de documentos; si previamente había otros documentos, el total puede ser superior. Volver a abrir el módulo y confirmar que siguen visibles.
6. Una vez comprobado, pasar la misma versión a producción. No ejecutar scripts SQL adicionales.

## Repetir pruebas
`npm run test:catalogo-importacion` (caso sintético, sin datos privados).
`npm run test:catalogo-importacion -- /ruta/catalogos "/ruta/Copia de Auxiliar_Amortizacion_FEBECA_202611.xlsx"` (archivos reales externos al ZIP).
`node tests/amortizaciones-importacion-ui.test.cjs`
`npm run test:amortizaciones`
`npm run build`
