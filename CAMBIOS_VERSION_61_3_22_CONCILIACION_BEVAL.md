# Apartados Global V61.3.22 — conciliación de amortizaciones ya contabilizadas
Base: V61.3.21. No requiere migrar Neon ni cambiar los demás módulos.

## Hallazgo BEVAL (diciembre 2026)
El archivo de movimientos aportado contiene 24 líneas del asiento CG00003981, con fecha 21/12/2026, en ambas cuentas 121. El auxiliar descontaba los créditos de ese asiento nuevamente desde el histórico interno.
- Créditos en 1.2.1.01.1.006: Bs. 31.847.357,35 / USD 29.342,42.
- Créditos en 1.2.1.01.2.006: Bs. 6.223.874,41 / USD 7.022,19.
- Débito de ajuste residual Bs. 33,49, documento 573|J408081997, en la cuenta 1.2.1.01.1.006, en lugar de la cuenta 1.2.1.01.2.006 prevista por el cargador histórico.
- Doble descuento neto: Bs. 38.071.198,27 / USD 36.364,61.
- El saldo neto del auxiliar, eliminado exclusivamente el duplicado observado, pasa de Bs. -13.215.668,81 / USD -6.443,47 a Bs. 24.855.529,46 / USD 29.921,14. Validar el total contra el balance real del cierre.
- La referencia genérica PLZA HCM Y PRESTAMO NO COBRADA DIC.26/JUN.27 había quedado separada al emitirse el asiento con la referencia del mes DIC.26.

## Corrección
1. Detecta la coincidencia completa del asiento por período, documento/fuente, NIT, referencia de asiento normalizada y cuatro importes positivos del debe/haber (Bs/USD). Se exige coincidencia única e íntegra; no se aceptan coincidencias parciales o por total.
2. Acepta el débito por ajuste residual explícito en un asiento mixto. Si un ajuste Bs autorizado se contabilizó en la otra cuenta 121 con exactamente los mismos importes y referencia, registra la evidencia de ambas cuentas, sin cambiar el asiento real, el cargador original ni reclasificar el catálogo.
3. Vincula la referencia genérica ND al documento original solamente cuando toda la evidencia del asiento concuerda, evitando crear una partida adicional. El débito de ajuste residual en PREP no se interpreta como nuevo cargo diferido.
4. Normaliza el número CG cuando solo difieren los ceros iniciales. Mantiene los controles contra nuevos duplicados, saldos incorrectos y coincidencias ambiguas.
5. Un único consentimiento de Contabilidad guarda el vínculo del asiento completo en el JSON de amortizaciones_envios; el cálculo previo ya excluye el duplicado. La evidencia se conserva en el auxiliar. No se genera ni registra otro asiento por la conciliación. Al recargar el período se mantiene la relación y se validan los importes reales.
6. El saldo residual corregido al centavo no solicita un nuevo ajuste. Las diferencias reales permanecen visibles. Si el asiento vinculado cambia posteriormente en SFL, utilizar el mayor completo definitivo del mes para reconocer los nuevos importes.

## Uso de la actualización
1. Desplegar el ZIP completo. Entrar a BEVAL, diciembre de 2026 y Amortización semanal; dejar fecha 31/12/2026.
2. Si el archivo corregido ya se guardó en la aplicación, pulsar **Calcular diferencia** sin cargar otro archivo. No seleccionar Mayor definitivo con el archivo de 24 líneas: es un asiento, no el mayor completo de diciembre.
3. Si aparece **Confirmar asiento registrado**, revisar CG00003981, importes, y el cambio de cuenta del residual. Pulsar **Confirmar coincidencia** solo si corresponde al mismo asiento contabilizado.
4. Revisar las cuotas restantes, indicar un correlativo nuevo para S4, generar y confirmar después de registrar en SFL.

## Pruebas
- Prueba real acotada: las 24 líneas de CG00003981 y las partidas correspondientes reconstruidas desde el auxiliar (apertura y clasificaciones), con historial interno simulado a partir de la evidencia del duplicado. Se reconocieron Bs. 38.071.198,27 / USD 36.364,61 una sola vez; 573 quedó en cero al centavo; 0 partidas pendientes de revisión en las 24 partidas probadas; propuesta restante Bs. 2.145.800,88 / USD 2.405,03 (estimación por reconstrucción y redondeos, verificar producción).
- Caso sintético persistente en PostgreSQL local PGlite: conciliación, cambio de cuenta real, referencia ND, rechazo de importes alterados y recálculo sin duplicar.
- Pruebas UI, conciliación preexistente, residuales Bs/USD de las cuatro casas, mayor definitivo, cargador directo y control semanal: aprobadas.
- Compilación Next.js: aprobada.
- Los archivos Excel privados no se incluyen en el ZIP. No se accedió a los datos reales de Neon ni se efectuaron cambios en Softland.
