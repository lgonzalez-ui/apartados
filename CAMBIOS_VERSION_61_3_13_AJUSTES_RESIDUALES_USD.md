# V61.3.13 — Ajustes residuales en dólares
Base: v61.3.12. Sin cambios de esquema SQL, importación del catálogo, cálculo semanal, edición múltiple ni corrección de líneas del mayor.

## Regla
- Ajuste residual en Bs. (exceso de amortización con USD conciliado): se conserva la cuenta 7.1.3.55.1.001 y las validaciones previas.
- Si Bs. está conciliado y solo queda USD, se propone diferencia en cambio contra 6.1.1.12.1.001. No es una amortización, no aplica la fracción semanal, ni cambia clasificación, plazo o referencia original del documento.
- Saldo acreedor USD: débito a la cuenta del saldo real y crédito a diferencia en cambio; saldo deudor: asiento inverso. Bs. cero en todas las líneas. Aplicable a gastos y activos fijos identificados en las cuatro casas. Se exige cargo de origen identificable, aplicaciones verificables, una cuenta de abono inequívoca y ausencia de otros cruces o errores. Nómina, Mercadeo, traspasos y partidas ambiguas no se ajustan automáticamente.
- En activo fijo se exige abono de activos identificable, sin duplicar referencias de activo. El caso de SILLACA F/007307 conserva su clasificación y usa 1.2.1.01.1.006, no la contrapartida teórica de amortización.
- La autorización individual con observación y validación de cuenta sigue siendo obligatoria. Si el mayor del ejercicio o el histórico no se verificaron, se bloquea la autorización. Los datos no se alteran hasta confirmar el asiento en SFL.
- El ajuste se registra en el historial por la cuenta realmente afectada; se reconcilia contra el mayor actualizado y no se suma dos veces. La vista de cuadre usa esa misma cuenta. El auxiliar separa los ajustes USD de los de Bs.

## Uso
1. Desplegar el ZIP sobre v61.3.12. Confirmar v61.3.13 en encabezado de Amortización.
2. Abrir SILLACA, diciembre, y pulsar Recalcular sobre la base corregida (sin volver a importar las líneas ajenas).
3. Pendientes: buscar 7307 y pulsar Ajustar saldo USD. Comprobar saldo Bs. 0, USD -31.75; débito USD 31.75 1.2.1.01.1.006, crédito USD 31.75 6.1.1.12.1.001. Centro de costo 00.00.000.00 de la regla de activo fijo.
4. Registrar soporte, confirmar cuenta en SFL si falta en plan local, autorizar y recalcular. Generar el cargador general cuando no existan otras incidencias. Confirmar en la aplicación únicamente después de registrar en SFL.

## Pruebas
- Mayor histórico SILLACA completo (56 documentos): exclusión simulada de dos aplicaciones duplicadas AF; saldo F/007307 Bs. 0 / USD -31.75 y cuadre partida vs. mayor Bs. 0 y USD 0.
- F/007307 aislada con movimientos reales; casos sintéticos FEBECA, BEVAL, PRISMA: ambos sentidos USD, autorización, cuenta en plan, control de huella, SFL en Excel, anulación, confirmación, mayor con/sin asiento confirmado, sin duplicación.
- BEVAL histórico: ajuste residual Bs. 33.49 conservado. Regresión de ajustes Bs. en cuatro casas, corrección de mayor y cálculo semanal.
- Pruebas de interfaz mediante DOM/RPC simulados. Build Next.js completo; aviso CSS preexistente de autoprefixer.
- Sin acceso ni modificaciones a Neon o Vercel de producción. Los datos de los usuarios permanecen en su base actual.
