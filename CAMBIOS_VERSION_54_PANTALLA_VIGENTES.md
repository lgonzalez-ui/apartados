# Versión 54 – Pantalla completa y mejoras en Vigentes

## Toda la herramienta

* `main` ya no tiene tope de 1360 px: el contenido ocupa todo el ancho disponible (con el menú plegado o sin plegar).
* Las tablas crecen con la altura de la ventana (`max-height` según la pantalla) y el encabezado queda fijo mientras se hace scroll dentro de la tabla.

## Vigentes y liberación

* Filtros dentro de un panel con borde; cada filtro con título y borde más marcado.
* Las 4 cajas de Gastos/Ingresos y las 3 de Antigüedad ahora van lado a lado y más compactas (ocupan una sola franja).
* Nuevo selector «Ordenar por» (Cuenta, Referencia, ID, Mes, Antigüedad, Apartado, Monto $, Monto Bs) con botón ▲/▼ para invertir.
* Encabezados de la tabla clicables para ordenar (clic repite = invertir).
* La referencia pasa a su propia columna «Referencia».
* La búsqueda también encuentra por referencia (ya lo hacía) y el texto del campo lo indica.

## Archivos modificados

* `public/portal.js`, `app/globals.css`, `app/page.tsx` (portal.js?v=54 para forzar recarga de caché).

## Notas

* Los anchos de columna guardados de la tabla de Vigentes se reinician (cambió el número de columnas).
* Validado: `node --check public/portal.js` y prueba de la función de orden. No se ejecutó `next build`: probar en Vercel Preview antes de producción. correccion

