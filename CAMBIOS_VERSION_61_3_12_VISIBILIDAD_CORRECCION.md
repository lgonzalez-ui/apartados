# 61.3.12 — Visibilidad de la corrección del mayor

Se conserva íntegramente el motor de corrección 61.3.11 y la edición múltiple 61.3.10. No hay cambios en reglas, fórmulas, SQL ni datos guardados.

- Acceso destacado **Corregir líneas importadas** al lado de **Preparar período** (Amortización semanal). Visible incluso si no hay proceso guardado o este es antiguo.
- La barra de Revisión conserva la misma opción, sin condición de ocultamiento por modalidad semanal. Durante la edición múltiple ambos accesos se deshabilitan para proteger los cambios en curso.
- Si no existe proceso elegible o hay un cargador pendiente, el diálogo explica la razón devuelta por el servidor. Se mantienen todos los bloqueos contables y de seguridad existentes.
- El encabezado de Amortización muestra **v61.3.12**, desde el propio bundle activo. La página referencia el nuevo archivo `public/portal-v61312.js` con su versión en la URL. El código de servidor también lleva un atributo de versión.
- Verifique el despliegue en la rama correcta y abra el enlace del despliegue nuevo. Si no sale v61.3.12, valide que el commit incluya `app/page.tsx` y `public/portal-v61312.js` (entre otros archivos de esta actualización).

## Pruebas
- Build Next.js completo y validación TypeScript: correctos (aviso CSS previo de autoprefixer).
- Pruebas UI del bundle activo mediante DOM y RPC simulados: acceso superior, acceso en revisión, proceso semanal, antiguo y ausente, mensaje de bloqueo con cargador pendiente, selección y confirmación; edición múltiple e importación: correctas.
- Prueba de corrección con mayor histórico real de SILLACA, dos movimientos erróneos simulados: cuadre exacto Bs. y USD, conservación del historial confirmado, auditoría, aislamiento por casa: correcta.
- Se incluye prueba de navegador Chromium para futuras ejecuciones. No fue posible ejecutarla localmente porque el binario Chromium no está instalado. No se inspeccionó ni modificó el despliegue Vercel ni la base de producción.

## Actualización
El ZIP completo se puede desplegar sobre la versión anterior conocida. Alternativamente, el ZIP de actualización puntual contiene cinco archivos que se deben copiar en sus carpetas respectivas sobre 61.3.10 o 61.3.11:
- app/page.tsx
- app/globals.css
- app/acciones.ts
- lib/amortizaciones.ts
- public/portal-v61312.js

No ejecutar SQL. Comprobar que el nuevo commit de GitHub contiene estos archivos y que Vercel desplegó ese commit. La indicación de versión en el encabezado confirma que se ejecuta el nuevo bundle en el navegador. Si el período no permite corregir, consultar el mensaje del diálogo; no se recomienda reconstruir ni alterar la base a ciegas.
