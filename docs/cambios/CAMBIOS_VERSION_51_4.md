# Versión 51.4 – acceso directo al historial de correos

## Cambio de interfaz
- Se agrega una opción independiente **Correos enviados** en el menú lateral para usuarios con permisos de Contabilidad o administradores.
- La pantalla muestra el historial de correos registrados por la aplicación, incluyendo destinatario, asunto, fecha de creación, estado, fecha de envío y detalle de error.
- Se conserva la consulta de bandeja de salida dentro de Contabilidad para no alterar el flujo existente.
- Se mantiene la opción de actualizar el historial y reintentar correos con error.

## Alcance técnico
- No requiere migraciones ni cambios en la base de datos.
- Reutiliza la operación existente `bandeja` y la lógica actual del robot.
- No modifica generación de apartados, liberaciones, distribuciones, multimoneda ni cargadores SFL.

## Nota
La sección muestra los registros que el sistema tiene en `correos_salida`. Un correo aparece como **Enviado** cuando el robot confirma el envío mediante la API; los registros pendientes y fallidos también se muestran para facilitar el seguimiento.
