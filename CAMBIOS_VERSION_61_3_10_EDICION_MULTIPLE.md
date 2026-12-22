# Versión 61.3.10 — Edición múltiple de amortizaciones

Base: versión 61.3.9, ajustes residuales en Bs. No modifica porcentajes, reglas contables, fórmulas, históricos, cuentas, ni estructura de la base de datos.

## Uso
- Amortización mensual/semanal → Revisión → Pendientes.
- Marque las casillas de varios documentos o la casilla del encabezado para seleccionar los documentos editables del filtro actual.
- Pulse **Editar seleccionadas (N)**. Cada documento muestra su referencia, saldo en ambas monedas, cuenta, centro/perfil, contrapartida, inicio, meses y las confirmaciones que correspondan.
- Para asignar un mismo centro/perfil a todo el grupo, seleccione el valor común y pulse Aplicar. Puede modificar después cualquier documento de manera individual.
- Pulse **Guardar N y recalcular**. Si una validación falla, la aplicación identifica el documento, conserva los datos del formulario y no aplica cambios parciales.
- Al guardar o cancelar, se conserva el filtro, la búsqueda y la posición aproximada del documento visible; si se resolvió una partida pendiente, la vista continúa desde una partida cercana que siga en el filtro.
- Las acciones son la primera columna y se mantienen fijas horizontalmente cuando sea necesario desplazar la tabla. Bs. y USD se muestran juntos en cada grupo de importes. En pantallas estrechas puede seguir existiendo desplazamiento horizontal.
- Mercadeo, ajustes residuales Bs. y traspasos mantienen su revisión individual; no se permite sustituir su control específico por clasificación masiva.
- Con un cargador generado pendiente de confirmación/anulación no se permite editar clasificaciones ordinarias.
- No hay cambios de esquema ni necesidad de ejecutar migraciones SQL.

## Validaciones
- Compilación de producción Next.js: correcta.
- Prueba de edición múltiple con PostgreSQL local (PGlite): FEBECA, BEVAL, SILLACA y PRISMA; tres documentos nuevos por casa con cuentas, centros y plazos distintos; rechazo del lote con centro inválido o documento duplicado antes de escribir, una escritura agrupada y un guardado de proceso para el lote válido, persistencia, recálculo y cuadre en ambas monedas.
- Prueba de interfaz con el bundle activo y DOM/RPC simulados: casillas, exclusión de casos especiales, asignación de centro común, confirmación de plazo, conservación de ediciones si se rechaza, envío del arreglo de documentos en una llamada, filtro/búsqueda y restauración de offsets.
- Pruebas de reglas y mayor histórico de las cuatro casas: correctas (cuadre contable Bs./USD, traspasos, reglas y controles existentes).
- Pruebas de ajuste residual Bs. en cuatro casas, incluyendo el mayor real BEVAL: correctas. Pruebas semanales sintéticas: correctas.
- Pruebas UI de regresión, incluyendo Mercadeo y ajustes residuales: correctas. Algunas pruebas históricas verifican sus bundles originales.
- Se incluye prueba de navegador Chromium para repetir en un entorno que disponga de navegador y Playwright. No pudo ejecutarse aquí: falta el binario real de Chromium. La geometría visual y el comportamiento de scroll en un navegador real deben confirmarse en la rama de pruebas.
- No se conectó a producción ni a Neon; no se alteraron datos efectivos. Se conservaron todos los controles de contabilización.

## Repetir nuevas pruebas
`node --import tsx tests/amortizaciones-edicion-multiple.test.ts`
`node tests/amortizaciones-edicion-multiple-ui.test.cjs`
`PLAYWRIGHT_MODULE=playwright CHROMIUM_PATH=/ruta/al/chromium node tests/amortizaciones-edicion-multiple-browser.cjs` (requiere Playwright y Chromium)
