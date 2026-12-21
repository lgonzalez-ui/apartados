# V61.1 — Reglas de amortización por casa y control de pendientes

## Alcance
- Base: V61, sin sustituir el catálogo de FEBECA ni sus reglas históricas.
- Se incorporan 34 reglas para 109 documentos revisados de BEVAL (35), SILLACA (28) y PRISMA (46). Las 18 partidas sin decisión (4, 1, 13) se excluyen del aprendizaje automático, incluso si coinciden con similitudes históricas.
- Cada regla se limita a documentos expresamente confirmados o a la combinación de NIT y concepto revisado, según corresponda. Las decisiones por documento tienen prioridad; claves exactas semilla acotadas al ejercicio julio 2026–junio 2027.
- Nómina sin comisión: alimentación 2.1.2.09.1.014, BEE 2.1.2.09.1.020, restantes 2.1.2.09.1.006; 100% sin fraccionar. Comisiones: alimentación 7.1.3.22.1.002; otras de nómina 7.1.3.22.1.003. No se infiere comisión por el monto. Las comisiones de cobranza tienen reglas independientes revisadas.
- Gasto semanal conserva el 25% fijo y la diferencia acumulada; partidas sin cuenta/centro/plazo, exceso de aplicación o cruces dudosos no generan propuestas. Tránsito y activos fijos no se amortizan. Saldo cero no bloquea por falta de CC histórico; se puede conservar observación informativa. INTELIX requiere perfil válido por casa. No se inventa la distribución.
- Catálogo maestro: tres pestañas (Documentos y proveedores; Reglas de amortización; Importar / Asistente). Las nuevas reglas se pueden buscar, filtrar, editar o inactivar por empresa. Se persisten cuenta, CC/perfil, contrapartida, plazo y actividad según el tipo; las cuentas/plazos de nómina y las clasificaciones de tránsito/activo fijo están protegidas. La vista FEBECA muestra sus criterios históricos; sus excepciones se siguen editando por documento.
- No modifica asientos confirmados. Si existe un cargador abierto, se debe resolver primero. Al recalcular se valida el nuevo conjunto de líneas y el historial.

## Instalación
La tabla nueva `amortizaciones_reglas` se crea mediante el esquema aditivo habitual. No elimina tablas ni datos. Antes de actualizar la rama de pruebas, conservar el respaldo de la versión actualmente desplegada. Verificar los permisos de creación de tablas de la conexión. No se modifica producción desde este paquete.

## Pruebas ejecutadas
Mayores reales al 30/11/2026, reconstrucción desde julio, importación del auxiliar revisado de FEBECA. Plan/CC locales de prueba (PGlite), no conexión productiva. Simulación al lunes 21/12/2026 usando únicamente los saldos y movimientos disponibles al 30/11/2026, no movimientos reales de diciembre.

| Casa | Movimientos | Documentos | Saldo contable Bs | Saldo contable USD | Diferencia Bs/USD | Pendientes de decisión | Otras revisiones |
|---|---:|---:|---:|---:|---|---:|---:|
| FEBECA | 457 | 165 | 227.953.927,80 | 240.628,82 | 0 / 0 | 0 | 10 |
| BEVAL | 199 | 91 | 62.926.727,73 | 66.285,75 | 0 / 0 | 4 | 12 |
| SILLACA | 117 | 56 | 32.034.977,45 | 32.141,19 | 0 / 0 | 1 | 15 |
| PRISMA | 270 | 118 | 122.588.215,25 | 117.354,41 | 0 / 0 | 13 | 8 |

Además: 14 documentos de tránsito abierto (12 BEVAL, 2 PRISMA); 3 referencias ambiguas de saldo cero en SILLACA; 1 espera Mercadeo de FEBECA, sin bloqueo.

Validaciones: 109 decisiones aplicadas, 18 pendientes sin cuota, cuadre de mayor vs auxiliar y debe/haber, guardado y recálculo por empresa, validación de cuentas y centros, desactivación, perfil INTELIX válido simulado 12%/88%, pestañas y RPC de edición con DOM simulado. Regresiones: asistente NIT, aprobación, persistencia y exportación; apertura julio cero; nómina completa; semanas 1/3/4; deduplicación FEBECA; cambio de ejercicio. Compilación Next.js exitosa.
El cargador definitivo permanece bloqueado cuando hay incidencias. No se emitió ni registró un asiento real de diciembre.

### Repetir
- `npm ci`, `npm run build`
- `node tests/amortizaciones-reglas-ui.test.cjs`
- `node --import tsx tests/amortizaciones-reglas.test.ts "<auxiliar FEBECA revisado.xlsx>" "<mayor FEBECA.xlsx>" "<mayor BEVAL.xlsx>" "<mayor SILLACA.xlsx>" "<mayor PRISMA.xlsx>"`
- `npm run test:amortizaciones-semanales`

El archivo Excel de validaciones entregado por separado es de control y no un archivo directo de importación al catálogo.
