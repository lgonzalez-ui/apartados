# Apartados Global 61.3.9 — ajuste residual en bolívares
Base: versión 61.3.8. No requiere migración de base de datos, ni cambia los catálogos de documentos, reglas o plazos.
## Uso
1. Abrir Amortización de cargos diferidos > Amortización mensual > período.
2. Pulsar Recalcular. En Pendientes, seleccionar Ajustar saldo Bs.
3. Verificar la propuesta, su centro/perfil y el soporte. Si la cuenta 7.1.3.55.1.001 no está en el plan local, confirmar que existe en SFL para incorporarla únicamente al plan local.
4. Autorizar y recalcular. El ajuste se agrega por el monto completo (no por el 25% semanal) al cargador general. Continúa el bloqueo por otras incidencias.
5. Generar, cargar en Softland y confirmar SFL. No confirmar antes de que el asiento esté registrado. Es posible retirar la autorización antes de generar o anular un cargador no registrado.
## Alcance y controles
- FEBECA, BEVAL, SILLACA y PRISMA; solo exceso de amortización en Bs. con USD conciliado al centavo, saldo negativo en Bs., cargo original verificable en 1.2.1.01.1.006 y aplicaciones en 1.2.1.01.2.006. Debe existir una clasificación de gasto aprobada y un centro/perfil válido. Se excluyen nómina, tránsito, activo fijo, Mercadeo, traspasos y cruces; no se ignoran otras incidencias. Se exige historial verificado basado en mayor, no solo un auxiliar de apertura. No ajusta automáticamente los saldos positivos ni las diferencias en las dos monedas.
- Débito 1.2.1.01.2.006, CC neutro; crédito 7.1.3.55.1.001, CC/reparto de la clasificación original, sujeto a confirmación. USD cero; importes positivos en cada lado del asiento.
- La autorización queda vinculada al documento, período, movimientos y clasificación. Si se vuelve a cargar el mayor hay que confirmar nuevamente los ajustes aún no contabilizados. Se conserva la bitácora y se guarda el cargador inmutable con sus ajustes; al confirmar se guarda el débito en el historial para deduplicarlo con un mayor posterior. Las autorizaciones no realizadas no son movimientos reales.
- El auxiliar incluye hoja Ajustes residuales Bs; la propuesta se refleja con signo negativo en el neto por registrar. No se alteran los saldos originales, que conservan sus cuatro decimales.
## Pruebas
- Mayor real BEVAL, 199 movimientos / 91 grupos: documento 573|J408081997, saldo bruto -33.4925 Bs., 0.0002 USD; ajuste exacto a dos decimales 33.49 Bs. saldo proyectado 0.00 Bs. y 0.00 USD.
- Escenario aislado del documento, replicado en las cuatro casas con maestros de prueba: autorización, control de otra incidencia, retiro, cargador Excel balanceado, anulación, confirmación, recálculo sin mayor actualizado, recálculo con el asiento real incorporado y rechazo de discrepancia de importe. Cuenta ausente en plan exige autorización explícita.
- Regresión de cálculo con los mayores facilitados de las cuatro casas, control semanal, nómina, traspasos y pruebas UI; todos aprobados. Compilación TypeScript y npm run build aprobadas.
- Los archivos reales disponibles llegan hasta el corte aportado; no se consultó ni se modificó producción ni SFL.
Prueba nueva: node --import tsx tests/amortizaciones-residual-bs.test.ts [ruta mayor BEVAL opcional]
Prueba de UI del bundle activo: node tests/amortizaciones-residual-bs-ui.test.cjs
