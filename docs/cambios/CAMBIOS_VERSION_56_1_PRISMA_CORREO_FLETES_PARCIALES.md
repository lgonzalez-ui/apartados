# Actualización 5.6 · Servicios PRISMA y liberación parcial de Fletes

## Servicios prestados PRISMA
- Al calcular Reservas e Impuestos para FEBECA, BEVAL o SILLACA se genera un cargador espejo PRISMA con débito a 1.1.3.01.6.901 y crédito a 6.1.1.20.1.900.
- El cargador se adjunta a un correo en la bandeja de salida de PRISMA, dirigido a `CORREOS_CONTABILIDAD` configurado en la empresa PRISMA.
- La referencia identifica la casa y el mes (`SERVICIOS PRESTADOS CASA MES AÑO`).
- No se crea ningún asiento ni movimiento contable en la base operativa de PRISMA. Solo se guarda el control de idempotencia y el correo pendiente.
- El correo se genera una sola vez por casa, asiento de origen y fecha. El robot existente adjunta el Excel y lo envía desde Gmail.

## Liberaciones parciales de Fletes
- En Apartados vigentes, Contabilidad verá la acción **Liberación parcial** en los apartados FLETES en USD.
- Se indica el monto en USD; el sistema aplica la misma proporción a cada línea original, tanto débito como crédito.
- El importe en Bs se calcula por línea con la tasa guardada en esa línea del apartado original.
- Cada operación genera su propio asiento/cargador y se registra en el historial `liberaciones_fletes_parciales`.
- El apartado original permanece vigente y el saldo se reduce por el monto USD liberado. Se permiten varias liberaciones sin exceder el saldo.
- La provisión semanal del mes actual no se modifica.

## Despliegue
1. Sustituya el proyecto por el contenido de este ZIP y despliegue en Vercel.
2. La migración de tablas y columnas se ejecuta mediante el esquema existente durante el `prebuild`; también puede ejecutarse el SQL de `db/schema.sql` en Neon, que es idempotente.
3. En la empresa PRISMA, verifique que `CORREOS_CONTABILIDAD` contenga los destinatarios correctos.
4. Actualice el proyecto de Apps Script con el `robot/Robot.gs` incluido en este ZIP y vuelva a desplegar/autorizar si Google lo solicita. El cambio permite enviar adjuntos Excel almacenados directamente en la cola.
5. Active el activador existente `enviarCorreos` (cada 10 minutos). El correo quedará inicialmente en cola hasta que el robot lo procese.

## Notas
- La generación del cargador de PRISMA se dispara al calcular el proceso de la casa. Si `CORREOS_CONTABILIDAD` no está configurado en PRISMA, el resultado lo advertirá y no se enviará correo.
- El cargador espejo usa el mismo importe USD calculado para la casa; el asiento PRISMA se genera como archivo adjunto, no como movimiento de la base de datos.
