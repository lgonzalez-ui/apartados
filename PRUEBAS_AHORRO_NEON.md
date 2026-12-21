# Resultados · V61.3.1 Ahorro Neon

## Aprobadas
- npm run test:neon: inicialización nueva y de base V61.3 existente (datos de prueba), marca solo tras éxito, reversión de instalación inválida, saltar reinicializaciones, no degradar el marcador V62, remitentes equivalentes en dos consultas, notificación de pago válida, persistencia de saldos, ausencia de repetición de aviso en la prueba.
- Robot (simulación de Apps Script): horario Caracas con límites de horas, fines de semana, días de pausa y excepciones configurables, modo normal, horario inválido conservador, activadores sin duplicar los propios, ejecución diaria y manual aún fuera de horario.
- Compilación Next.js/TypeScript para producción.
- Regresión con los mayores y catálogo FEBECA disponibles: FEBECA, BEVAL, SILLACA, PRISMA; reglas y cruces, cuadre sin cambios respecto de V61.3/V62, KUENTRO/NORD siguen pendientes. Se utilizaron los mayores históricos, no datos de producción actual.
- Simulación de diciembre FEBECA, acumulación, control de duplicados, cuantía manual de Mercadeo.
- Asistente y carga NIT de BEVAL, SILLACA, PRISMA.
- Amortización semanal, traspasos de cuatro casas, amortización general, distribución mixta, permisos y ocho pruebas de interfaz.

## Límites
- Prueba de provisión semanal: "Vista histórica conserva tasas originales" continúa fallando de la misma forma que en V61.3 original. Los demás casos de ese conjunto, incluido correo de los lunes, pasaron. No se cambió la lógica de cálculo ni la vista histórica; solo se adelantó la condición del lunes en el envío.
- El conjunto general motor.test.ts necesita un fixture externo v3/mock.js no disponible; no se repitió.
- El ensayo PostgreSQL usa PGlite local; Apps Script se simuló. No se accedió ni modificó Neon, Gmail, Google Apps Script ni Vercel productivos. La verificación en producción queda a cargo del responsable.
- El ahorro de 84,7% se refiere solo a sondeos programados teóricos bajo el horario sugerido, no a mediciones de consumo de CU-h. El total real depende de otros procesos, escalado y actividad de los usuarios.
- Los correos automáticos pueden esperar hasta 30 minutos en horario y hasta el siguiente horario autorizado fuera de él; la tarea diaria está exenta y se permite ejecución manual. No se ha supuesto el calendario laboral corporativo.
