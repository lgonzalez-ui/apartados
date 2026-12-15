# V58.22 - Corrección robusta de período del auxiliar

- El backend normaliza YYYY-MM, YYYY-MM-DD y YYYY/MM a YYYY-MM.
- El frontend normaliza el valor del control de mes antes de enviarlo.
- El mensaje de validación identifica el formato esperado.
- No se limita el registro al período activo; permite capturar meses históricos sucesivos.
- No cambia la lógica de provisión semanal.

Validación: sintaxis JavaScript e integridad ZIP. Pendiente build Next.js y prueba de guardado en Neon.
