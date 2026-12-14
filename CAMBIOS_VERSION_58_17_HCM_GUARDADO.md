# V58.17 – Guardado explícito de estimación HCM

- Se agrega botón Guardar estimación en SEG CCS MENSUAL.
- La estimación se persiste inmediatamente en la bitácora por empresa, período y rubro; no requiere generar el cargador para conservarla.
- Al volver a abrir Provisión semanal, se recupera la última estimación guardada del período.
- La generación del cargador lee el valor visible en el campo en ese momento.
- El campo acepta entrada decimal como texto con teclado numérico para evitar restricciones del input number del navegador.
- No se altera la lógica de distribución ni los asientos ya generados.
