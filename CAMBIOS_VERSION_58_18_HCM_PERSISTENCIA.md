# V58.18 - Corrección definitiva de edición y guardado HCM

- La estimación HCM se guarda en `config` con clave por empresa, período y rubro (`HCM_ESTIMACION:<periodo>:<codigo>`).
- La pantalla recupera primero ese valor persistente; el Mayor/mes anterior queda como referencia inicial si aún no existe estimación guardada.
- Se conserva la bitácora de cada cambio.
- El botón visible se etiqueta `Guardar retenciones HCM`.
- Se publica un archivo JavaScript nuevo (`portal-v5818.js`) para evitar que el navegador cargue una copia antigua en caché.
- No se modifica la lógica de cálculo semanal ni los asientos ya generados.
