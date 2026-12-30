# Apartados Global v61.3.17 — Amortización: cargador directo

Base: v61.3.16. No requiere cambios SQL ni reconstrucción de Neon.

- El mayor ya procesado permanece guardado junto con las correcciones, clasificaciones y autorizaciones. No se solicita volver a cargar el Excel cuando se ajusta la fecha o el número de asiento.
- Calcular diferencia reutiliza la base almacenada cuando no se selecciona un archivo nuevo.
- Generar cargador SFL, disponible también en Preparar período, toma fecha y correlativo de la pantalla. Recalcula en servidor dentro de la transacción. Si las líneas son idénticas a las revisadas, emite y descarga en la misma acción; si las cuotas cambian, muestra la nueva previa sin emitir el asiento. Si se seleccionó un archivo nuevo, primero debe procesarse para no ignorarlo.
- Se mantienen las validaciones de fecha, correlativo duplicado, pendientes, conciliación, cuadre Bs./USD, historial verificado y cargador pendiente. No altera los asientos confirmados, la base importada ni períodos anteriores. La amortización semanal y el reparto fiscal mantienen sus reglas.
- El historial confirmado se refleja en la casilla correspondiente. No es obligatorio cargar nuevamente el mayor para verificarlo.
- Pruebas locales sintéticas con PostgreSQL embebido: S3 confirmada, edición del mayor conservada, S4 recalculada, fecha 28→31/12, CG00004095, Excel generado, detección de duplicados, anterior a confirmaciones, bloqueo de doble generación y vista previa si cambian importes. Prueba de interfaz con bundle activo.
- Si hubo movimientos nuevos en Softland, sí debe cargarse el mayor acumulado actualizado. La aplicación no tiene conexión automática con Softland.
