# Apartados Global · 61.3.7 — Cobertura del catálogo de amortizaciones

## Origen de la diferencia
Los archivos IMPORTABLE.xlsx anteriores tenían 22 documentos (5 BEVAL, 9 SILLACA y 8 PRISMA), exclusivamente conceptos de nómina. No representaban la totalidad de las reglas definidas previamente. El motor ya contenía 48 reglas y 125 claves distintas para estas tres casas. La vista anterior separaba documentos importados y reglas sin mostrar claramente la cobertura.

| Casa | Reglas incorporadas | Claves vinculadas | Copias anteriores | Vinculadas sin copia |
| --- | ---: | ---: | ---: | ---: |
| BEVAL | 18 | 39 | 5 | 34 |
| SILLACA | 12 | 29 | 9 | 20 |
| PRISMA | 18 | 57 | 8 | 49 |
| Total | 48 | 125 | 22 | 103 |

Las 125 claves incluyen reglas de tránsito, activo fijo y criterios pendientes de completar. No representan 125 gastos aprobados para contabilizar.

## Uso
1. Desplegar en la rama de pruebas, sin cambiar las variables de Neon ni ejecutar SQL.
2. Abrir Amortización de cargos diferidos > Catálogo maestro > Reglas de amortización. Para BEVAL, SILLACA y PRISMA, esta vista se selecciona al cambiar de casa.
3. Verificar los totales de la tabla anterior y desplegar «Ver ... partidas»; permite buscar también por clave, NIT y referencia disponible.
4. Si ya se importaron los Excel, conservarlos. Las copias exactas de las reglas base (fuente AMORTIZACION BS) del ejercicio 2026-2027 no anulan la regla general al editarla o desactivarla. Los registros manuales o las clasificaciones distintas se conservan y mantienen su prioridad. No se borran datos.
5. Si faltan cuentas en el plan, revisar sus códigos antes de usar «Incorporar cuentas faltantes». Esta acción voluntaria agrega códigos ya presentes en las reglas, únicamente de la casa activa, preservando las descripciones existentes. Las nuevas descripciones quedan explícitamente pendientes de validar. No crea centros de costos ni distribuciones.
6. Completar los centros, perfiles y plazos que falten. Los nombres de proveedores se consultan de los terceros existentes o de documentos importados; si no consta una referencia individual, se muestra la clave. Las referencias originales se obtienen del mayor en el cálculo.
7. Procesar o recalcular en Amortización semanal con el mayor correspondiente. No confirmar un asiento hasta revisar las partidas pendientes y los totales. KUENTRO y NORD SECURITY siguen pendientes en PRISMA.

No se requiere volver a importar las 48 reglas ni los 22 documentos. No se modifica el contenido base de las reglas, la política semanal, el historial confirmado ni el esquema de base de datos. FEBECA conserva su catálogo histórico y sus reglas editables.

## Pruebas ejecutadas localmente
- Compilación Next.js de producción: correcta (TypeScript y generación de páginas incluidos).
- Regresión de importación de los tres Excel anteriores y catálogo de FEBECA (105 documentos): lectura, guardado, reimportación, conservación de revisión manual, persistencia al cerrar/reabrir PostgreSQL local.
- Cálculo con mayores reales de las cuatro casas: FEBECA 457, BEVAL 199, SILLACA 117, PRISMA 270 movimientos hasta noviembre; noviembre y cálculo de diciembre con los archivos disponibles. Saldo contable coincide con el mayor en Bs y USD; diferencia de cuadre 0; asientos balanceados; partidas pendientes no proponen cuota. El cálculo de diciembre de las tres casas usa los movimientos disponibles en sus archivos, no constituye un cierre de diciembre real.
- Cobertura antes y después de importar: 48 reglas y 125 claves; identificación exacta de 22 copias; incorporación idempotente de cuentas; edición, desactivación, protección de cuentas de nómina, prioridad de revisión individual; validación de distribución INTELIX.
- Pruebas sintéticas de amortización e historial y pruebas de interfaz sobre el bundle activo: correctas. Las pruebas de interfaz simulan DOM y acciones, no son una sesión real en Vercel.
- No se conectó ni modificó Neon de producción. Centros y perfiles de prueba fueron configurados localmente; deben contrastarse con la configuración real de cada casa.
