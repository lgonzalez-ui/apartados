# Apartados Global v61.3.19 — Alerta de amortización incompleta

Base: v61.3.18. No requiere cambios SQL ni migración de Neon.

## Comportamiento
- En S4 (100% acumulado), toda cuota ordinaria o manual de Mercadeo ya autorizada que tenga un importe pendiente se destaca en una alerta roja al principio de la pantalla. Se distingue entre un documento registrado por un importe inferior al previsto y uno sin registro de cuota; los reversos netos se indican aparte.
- Por documento se muestra cuota prevista al corte (registrado neto del mes + diferencia calculada), importe registrado y diferencia pendiente en Bs. y USD. La base contable y la propuesta del cargador no cambian.
- «Ver cuotas pendientes» filtra las partidas afectadas. La alerta no agrega una incidencia bloqueante: permite registrar el cargador de diferencia bajo los controles existentes. No incluye ajustes residuales ni partidas todavía sin clasificación o sin cuota autorizada.
- Si se importó el mayor definitivo, al recalcular se conserva evidencia de la diferencia entre el cargador confirmado original y el mayor para coincidencias inequívocas de asiento, cuenta y documento (incluidos los correlativos previamente enlazados con SFL). No se atribuyen errores manuales a coincidencias ambiguas. Cuando se completa la cuota, desaparece la alerta de pendiente; las diferencias originales del asiento quedan como evidencia histórica, no como una deuda nueva.
- Compatible con cálculos guardados en v61.3.18: el aviso se muestra al abrir el período sin reimportar; para incorporar la evidencia detallada del asiento, pulse Calcular diferencia sin archivos. Si una confirmación posterior al mayor aún no figura en el archivo, el registro del mes puede incluir esa confirmación interna.
- El auxiliar Excel incluye «Cuotas pendientes cierre» cuando corresponda y «Diferencias asientos SFL» cuando hay evidencia precisa de diferencia.

## Pruebas
- Se reprodujo un asiento confirmado con importe corregido en el mayor definitivo, y se verificaron las cuotas previstas, registradas y pendientes en ambas monedas; se conservan saldo contable, historial y cargador.
- Al completar la cuota mediante otro asiento, desaparece la alerta; la evidencia del asiento discrepante se conserva. Verificado con nueva recarga y arrastre a enero.
- Prueba de interfaz con importes del caso real (datos de proveedor sustituidos), visualización inmediata desde resultado anterior, filtro, diferencia de asiento, ajuste residual separado y no generar alerta de cierre durante S1–S3.
- Compilación y pruebas locales; no se accedió a Neon ni se modificó producción.
