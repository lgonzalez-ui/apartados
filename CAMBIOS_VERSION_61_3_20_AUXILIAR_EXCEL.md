# V61.3.20 — Auxiliar Excel de amortización simplificado

Basado en V61.3.19. Cambio exclusivo de presentación del auxiliar descargable.
- **Resumen:** saldos reales, reconocidos, propuestas y saldo proyectado;
  estados de cierre e incidencias destacados; las cantidades de documentos no se
  presentan como importes monetarios.
- **Por registrar:** lista de diferencias por documento en Bs. y USD, con cuota
  prevista, monto reconocido y pendiente. El monto menor registrado en cierre
  se distingue en rojo. Ajustes residuales autorizados se separan de las cuotas,
  con sus signos originales; sus campos de cuota y reconocimiento quedan vacíos.
- **Por revisar:** incidencias, saldos y motivo.
- **Auxiliar Bs / Auxiliar USD:** columnas operativas visibles, técnicas
  ocultas (recuperables con Mostrar columnas), encabezados fijos, filtros,
  montos numéricos con dos decimales, saldos y propuestas resaltados.
- **Cuadre contable:** compara las dos cuentas con su saldo real y proyectado;
  conserva cuatro decimales de detalle y dos en total.
- Hojas técnicas originales ocultas, no eliminadas. Consultar con clic derecho
  en una pestaña de Excel > Mostrar. La hoja Auxiliar conserva las columnas
  originales y Resumen conserva A1/A2 para la carga de maestros.
- El nuevo auxiliar se obtiene al descargarlo desde un período ya guardado;
  no exige volver a cargar el mayor si no cambió.

## Conservado
Motor contable, reglas, permisos, cargador SFL, Neon, histórico, datos de los
períodos, controles de V61.3.19 y conciliaciones. No se requiere migración SQL.

## Validación
Pruebas de cierre: cuota 800/80, reconocimiento 200/20, pendiente 600/60,
cuadre real 820/82; reimportación del auxiliar y cierre sin pendiente.
Pruebas semanales y ajustes residuales USD. Compilación y TypeScript.
