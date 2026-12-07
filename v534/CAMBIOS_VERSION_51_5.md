# Versión 51.5 – control de liberaciones automáticas y cargadores ERP

- Se identifican exclusivamente los correos de cargadores de liberación generados por el robot; no se incluyen cargadores manuales ni apartados.
- La sección Correos enviados incorpora un control separado de liberaciones automáticas.
- Se conserva el resultado de envío de Gmail y, cuando se recupera, el ID del mensaje en Enviados.
- Contabilidad puede confirmar la incorporación del cargador al ERP. Se registra usuario y fecha en la base de datos y en Bitácora.
- Se migran automáticamente las columnas nuevas y se reconocen registros históricos cuyo asunto y cuerpo identifican una liberación generada por robot.
- No se envían copias adicionales ni se modifican destinatarios.
