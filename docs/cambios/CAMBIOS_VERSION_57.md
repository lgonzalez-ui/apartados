# V57 - Provisión semanal acumulativa
- Sugerencia 25/50/75/100% de la base mensual; editable.
- Tasas corporativa y BCV precargadas, editables para el cargador sin alterar las tasas mensuales. Número SFL editable; avanza el consecutivo general.
- Ambas monedas por rubro, según tasa del catálogo; redondeo y distribución por separado.
- Confirmación manual de contabilización y anulación con referencia. Aviso no bloqueante de semanas anteriores pendientes.
- Vista histórica usa líneas guardadas; reverso de cierre excluye asientos anulados.
- Migración aditiva en db/schema.sql; ejecutar mediante el mecanismo habitual de actualización de esquema antes de usar V57.
- Los registros anteriores no se convierten retroactivamente. Para evitar duplicidad, revisar y anular las provisiones previas en SFL antes de generar la siguiente acumulada.
- Validación local: sintaxis JS. No se pudo instalar dependencias npm en este entorno; compilación y pruebas de integración pendientes. Ejecutar npm ci, npm test, npm run test:provision y npm run build antes de producción.
