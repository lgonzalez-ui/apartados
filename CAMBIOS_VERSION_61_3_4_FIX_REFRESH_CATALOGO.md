# V61.3.4 - Aislamiento del guardado del catálogo

## Diagnóstico
La confirmación importaba el archivo y, tras recibir respuesta del servidor, llamaba a `verAmort()`. Esa función reconstruye todo el módulo y vuelve a consultar catálogo, historial y proceso mensual antes de volver a dibujar el catálogo. El error reportado aparecía en esta secuencia posterior a la confirmación, sin distinguir el resultado del guardado.

## Cambio
- Se mantiene la llamada transaccional `amortizarCatalogoImportar`.
- Tras guardar, se consulta únicamente `amortizarCatalogoLeer`.
- Se actualiza la vista del catálogo sin ejecutar la recarga completa de historial y proceso mensual.
- El mensaje usa valores protegidos (`?.` y `??`) para evitar fallos si la respuesta no incluye un campo opcional.
- Si falla la lectura de verificación, el mensaje conserva el error y el botón queda habilitado; antes de repetir, se debe revisar si las claves ya existen.

## Alcance y pruebas
- `node --check public/portal-v6100.js`: aprobado.
- No se pudo completar `npm ci` en el entorno de trabajo por timeout; por ello no se certifica compilación Next.js ni prueba real contra Neon.
- No se accedió ni modificó la base de datos productiva.
- Probar primero en la rama `pruebas` y verificar las claves existentes antes de repetir una importación.
