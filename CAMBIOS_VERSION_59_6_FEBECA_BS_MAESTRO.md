# V59.6 - AMORTIZACION BS como fuente maestra de clasificación

## Cambio funcional
- El lector del auxiliar ahora toma primero la hoja `AMORTIZACION BS` para clasificar cada documento.
- Importa desde esa hoja: clave, tipo, cuenta destino, centro de costos, inicio, meses, NIT y nombre del proveedor.
- La hoja `_PARTIDAS` queda como respaldo únicamente para documentos que no estén presentes en `AMORTIZACION BS`.
- La clasificación de la hoja BS prevalece sobre las reglas guardadas anteriormente en Neon al procesar el archivo revisado que suba Contabilidad.
- La hoja USD continúa siendo fuente de importes en dólares; no reemplaza las cuentas ni los centros de costos definidos en BS.
- La etiqueta `distribucion de intelix` se normaliza al perfil `DISTRIBUCION_INTELIX`.
- Si se detecta Intelix, el sistema advierte que debe configurarse el porcentaje por centro de costo antes de generar el cargador. No inventa porcentajes.
- El historial de amortizaciones y abonos se conserva desde `_HISTORIAL`.

## Validación del archivo FEBECA recibido
- Se identificó la hoja `AMORTIZACION BS` con los encabezados requeridos.
- La factura 34282 / NIT J000033870 / BECONSULT C.A. aparece con tipo GASTO, cuenta 7.1.3.18.1.006 y centro `distribucion de intelix`.
- En `_PARTIDAS`, esa misma clave tenía cuenta genérica 7.1.3.XX.X.XXX y centro DISTRIBUCION_GENERAL; ahora esos datos quedan subordinados a la hoja BS revisada.

## Pendiente explícito
Los porcentajes concretos de `DISTRIBUCION_INTELIX` no aparecen en `_CONFIG_DISTRIBUCIONES` del archivo recibido. Deben definirse en el catálogo antes de emitir el cargador para esa partida.
