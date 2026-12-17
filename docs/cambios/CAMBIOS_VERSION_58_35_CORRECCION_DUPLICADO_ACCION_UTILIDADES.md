# V58.35 - Corrección del build de Utilidades

- Elimina la declaración duplicada de `guardarAuxiliarUtilidadesLote` en `app/acciones.ts`.
- Conserva una única acción transaccional que delega en `P.guardarAuxiliarUtilidadesLote`.
- No modifica la lógica del auxiliar ni la distribución por centros de costo.
- Mantiene la configuración `porCC` de PERSONAL.
- Actualiza la referencia del bundle del navegador a `portal-v5835.js?v=5835`.

Validaciones ejecutadas:
- Generador de esquema `node scripts/esquema.mjs`.
- Sintaxis JavaScript del bundle activo.
- Verificación de una sola declaración de la acción duplicada.
Pendiente: build completo de Next.js/TypeScript en Vercel.
