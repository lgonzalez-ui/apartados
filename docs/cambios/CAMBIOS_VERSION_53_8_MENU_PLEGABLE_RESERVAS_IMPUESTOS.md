# Versión 53.8 · Menú plegable y nuevo nombre del módulo de reservas

- El módulo «Reservas y contingencias» se llama ahora **«Reservas e impuestos semanales»**: opción del menú, título de la pantalla, encabezado interno y asunto del correo con el reporte. Su código interno (`reservas`) y sus cálculos no cambian.
- **Menú plegable:** el botón ‹ de la esquina superior del menú lo oculta y deja una franja angosta con el botón › para volver a mostrarlo; la pantalla usa todo el ancho. En celular el menú plegado deja solo el nombre de la app y el botón.
- La elección se recuerda en el navegador de cada usuario (`localStorage`, clave `menuPlegado`); si el navegador no permite guardarla, el menú simplemente arranca desplegado.
- Incluye todo lo de la versión 53.7 (provisión semanal en bolívares y dólares). No hay cambios en la base de datos.
- Las notas anteriores (README y CAMBIOS_VERSION_52…) conservan el nombre viejo del módulo porque describen versiones pasadas.
