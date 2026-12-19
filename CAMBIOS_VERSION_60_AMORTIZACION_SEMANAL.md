# V60 — Amortización semanal con historial interno (19/12/2026)

## Flujo de Contabilidad
1. Abra Amortización de cargos diferidos › Amortización semanal. Seleccione el mes y el lunes de registro (o el último día del mes para el cierre al 100%).
2. Cargue el mayor **acumulado del mes** de 1.2.1.01.1.006 (incluya cuenta, asiento, fecha, fuente, NIT, referencia y débitos/créditos en ambas monedas). Si no hubo movimientos, puede usar un Excel vacío con esos encabezados. No se exige 1.2.1.01.2.006.
3. Para iniciar sin historial, cargue el auxiliar verificado del cierre anterior, con las pestañas _META, _PARTIDAS y _HISTORIAL. Si hay proceso anterior ya guardado se reutiliza. Las filas PROPUESTO no se importan como registradas a menos que el usuario confirme expresamente que TODAS se contabilizaron. Verifique la integridad del cierre anterior. No utilizar un auxiliar preliminar como cierre definitivo.
4. El gasto ordinario se calcula al 25%, 50%, 75% o 100% acumulado. La quinta semana solo completa diferencias. Nómina, BEE y beneficio de alimentación (principal) al 100% desde la primera ejecución que corresponda; comisiones son gastos y siguen 25% semanal. Tránsito, activo fijo y espera Mercadeo no se amortizan.
5. Revise excepciones, distribuciones y número de asiento CG. Genere un único cargador por la diferencia acumulada. El archivo y sus líneas quedan guardados; no se puede generar otro hasta confirmar SFL o anular el pendiente. Descargar nuevamente no crea otro asiento.
6. Después de registrar en Softland, pulse Confirmar SFL. Solo entonces los importes del cargador pasan a amortizaciones confirmadas. Si no se registró o se reversó íntegramente, anule el pendiente. Un cargador confirmado no se puede anular desde esta versión; los casos de reversión posterior requieren revisión contable.
7. El historial se reutiliza para el resto de las semanas y el mes siguiente. Cuando la cuenta de anticipos incluye un asiento confirmado, la clave y el asiento se verifican para no descontarlo dos veces. Si no aparece, se utiliza el importe del historial. El mayor actualizado debe conservar todas las líneas anteriores del mes. Si falta una línea, se bloquea para revisar.
8. El robot existente encola en la fecha programada (o siguiente ejecución si se perdió el día) el Excel guardado para CORREOS_CONTABILIDAD de la casa. Si hay un proceso semanal sin cargador listo, encola un recordatorio el lunes. El correo no registra nada en Softland. Se conserva el estado de envío; requiere que el robot y los destinatarios de la casa estén configurados. Confirmar antes del envío cancela la necesidad de notificación.
9. Cierre mensual: seleccione último día del mes o cuarto lunes, confirme todas las diferencias propuestas antes de pasar al siguiente mes. No se reversan asientos semanales automáticamente.

## Instalación
ZIP completo basado en V59.17; no sustituir tablas ni borrar datos. Nueva tabla aditiva amortizaciones_envios; schema.sql y lib/esquema.ts incluidos, arranque de la app aplica el esquema. Conserva catálogo, distribuciones y procesos anteriores. El frontend usa portal-v6000.js.

## Pruebas
- Compilación Next.js y TypeScript; prueba de interfaz semanal (simulada, no navegador productivo).
- Regresión V59.17 con archivo FEBECA real: catálogo, cruces, referencias del mes, reglas de nómina, combustible y perfiles mixtos.
- Semana 3 diciembre sobre el mayor real que termina el 30/11/2026: 165 partidas, 9 pendientes, 1 espera Mercadeo, propuesta Bs. 110.879.473,35 y USD 104.696,28 (no es un cierre de diciembre; sin movimientos de diciembre ni configuración completa de producción).
- Apertura desde auxiliar histórico real: 105 partidas, 50 líneas PROPUESTO excluidas salvo confirmación; no sustituye el mayor completo de noviembre si el cierre está incompleto.
- Caso controlado: S1 y S3 acumuladas, cierre S4, paso a enero, nómina al 100%, deduplicación con créditos en PREP, bloqueo de cargador pendiente, persistencia, adjunto idéntico en cola y envío único.
- No se envió correo real ni se registró en Softland; se probó la cola de base local.
- Pruebas ajenas al módulo: permisos/unidades, UI roles y distribución mixta pasan. Suite motor depende de v3/mock.js (ausente en ZIP anterior); suite provisión semanal presenta una falla de vista histórica de tasas en el código preexistente, que no se modificó.
