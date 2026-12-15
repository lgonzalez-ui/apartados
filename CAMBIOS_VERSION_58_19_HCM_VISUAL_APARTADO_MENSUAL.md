# V58.19 - Control HCM visible en apartado mensual y provisión semanal

- El control HCM se muestra también en Cargar apartados cuando el catálogo contiene la línea adicional 1.1.4.01.1.015.
- Permite guardar la estimación mensual informada por Nómina desde la pantalla del apartado mensual, sin generar asiento.
- La misma estimación se comparte con Provisión semanal mediante la operación persistente guardarEstimacionHcm por empresa y período.
- Se mejora la presentación del control semanal y se hace explícito el botón Guardar retenciones HCM.
- Se publica como portal-v5819.js y se actualiza app/page.tsx para evitar caché de versiones anteriores.

Validación: sintaxis JavaScript y referencias del recurso. Compilación Next.js y prueba de persistencia en Neon pendientes de Vercel.
