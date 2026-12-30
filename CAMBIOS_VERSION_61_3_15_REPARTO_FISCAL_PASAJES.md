# Apartados Global · V61.3.15
## Amortización de cargos diferidos: pasajes al exterior 50/50

Base: V61.3.14 (incluye conciliación de asientos en Softland y todos los controles previos).

- En Amortización semanal → Editar, activar «Boletos al exterior · 50% deducible / 50% no deducible». En FEBECA se completan los dos códigos confirmados por Contabilidad:
  - 7.1.3.43.1.003 — Gastos de Pasajes al Exterior (Pte ded.).
  - 7.1.3.43.1.998 — Gastos de Viajes ND.
  Los códigos se incorporan al plan local solo si faltan; nunca se alteran descripciones existentes. No se crean cuentas en Softland.
- Se preservan el documento/NIT, centro o distribución, contrapartida, inicio y plazo. No se clasifica automáticamente por nombre de proveedor, viaje o país. Marcar solo documentos que realmente correspondan a los pasajes sujetos a la regla, no hoteles, viáticos ni otros componentes automáticamente.
- Para otros planes venezolanos el reparto es optativo y las dos cuentas se seleccionan de su propio plan. No se habilita en COFERSA/MUNDIAL.
- Se calcula primero la cuota pendiente de acuerdo con el motor vigente, incluidas las cuatro semanas y créditos confirmados. Se distribuye por CC y se divide en las dos cuentas en bolívares y USD; los centavos se asignan acumulativamente para conservar el total. Un solo crédito por documento contra su cuenta de diferido. No se duplica documento, el saldo, el crédito o los registros de historial.
- Si el documento ya tiene créditos o amortizaciones, se impide cambiar su reparto sin revisión del histórico. Los ajustes residuales y Mercadeo no se dividen. Se conservan autorizaciones previas.
- El auxiliar incluye una columna de segunda cuenta y hoja «Reparto fiscal 50-50», con importes por cuenta y centro. El catálogo exportado conserva la configuración. Los auxiliares de salida no se convierten en catálogo.
- El respaldo no contiene la data del usuario: las pruebas reproducen sus montos con identificadores ficticios.
- Base de datos Neon existente: migración automática aditiva de una columna nullable en amortizaciones_documentos. El marcador interno 62 ejecuta solo ese ALTER TABLE desde revisión 61; no se recrean las tablas ni se borra información. Conservar DATABASE_URL y demás variables de entorno. No requiere migración manual ni cambio de proveedor.

## Uso inmediato
1. Desplegar el ZIP en el proyecto Vercel actual.
2. Entrar a FEBECA → Amortización de cargos diferidos → Amortización semanal, abrir el período existente y pulsar Recalcular.
3. Editar las partidas de los pasajes (también se permite editar las dos en un lote), activar 50/50 y confirmar CC, contrapartida, inicio y plazo. Guardar y recalcular.
4. Si el viaje corresponde a ENE.27, inicio 2027-01; conservar el 100% diferido en diciembre conforme a la regla de inicio vigente.
5. En el período de amortización revisar «Ver 50/50» y el auxiliar antes de emitir el cargador. Confirmar el asiento únicamente después de registrarlo en SFL.

## Pruebas
- Caso de reparto fiscal: datos del ejemplo, semana 1 y semana 4, cálculos independientes Bs/USD y centavos, distribución 60/40, normalización, catálogo y exportación, controles de historial, no afectar hotel, una contrapartida por documento y saldo final cero. Migración 61 → 62 en PGlite.
- UI: activación, cuentas exactas preconfiguradas de FEBECA, desactivación y envío individual en lote.
- Regresiones: conciliación SFL (26 componentes del caso diciembre), residual USD en las cuatro casas, amortización semanal, edición múltiple y arranque Neon.
