# Versión 61 — Constructor de catálogos de amortización
Base: versión 60.4 (auxiliar y control de duplicados).

## Operación
1. En la casa BEVAL, SILLACA o PRISMA, abrir Amortización de cargos diferidos > Catálogo maestro.
2. En Tabla de proveedores, seleccionar NIT_VE.txt. Se importan únicamente los registros de la casa activa en lotes de hasta 1000. Conserva ceros iniciales, normaliza NIT y no reemplaza razones sociales existentes. Se puede repetir sin duplicar. Los NIT ND o vacíos se omiten. No se incluyen datos privados en el código.
3. Elegir mes de corte (noviembre 2026 para los mayores suministrados), cargar mayor desde julio y confirmar la casa. La cuenta 1.2.1.01.2.006 es opcional, aunque es necesaria para verificar el saldo histórico si hay registros externos que la aplicación todavía no conoce.
4. Si se dispone de las contrapartidas históricas exportadas de CG/SFL, cargarlas en el campo opcional. Deben incluir fecha, asiento, cuenta contable, centro de costo, fuente, NIT, referencia y débitos/créditos en Bs y USD. La cuenta se sugiere solo al conciliar simultáneamente asiento, fecha, fuente, NIT, referencia y montos en ambas monedas; un centro/perfil no se infiere arbitrariamente si hay varias líneas.
5. Filtrar por NIT, proveedor o referencia y por estado. Elegir documentos, editar individualmente o aplicar campos informados a todos los seleccionados. Confirmar las cuentas/centros, contrapartidas, inicio y plazo. Solo se guardan documentos aprobados, sin requerir número de asiento ni crear un proceso de amortización. Se puede seguir aprobando grupos sin cargar de nuevo el mayor.
6. Exportar catálogo Excel; consultar el catálogo completo al volver a la pestaña. Calcular y verificar amortizaciones en el módulo semanal habitual.

## Reglas
- FEBECA mantiene su catálogo, distribuciones y motor semanal. Se aprovechan códigos de sus reglas y patrones por NIT + concepto como sugerencias para las otras casas; no se trasladan CC ni montos automáticamente.
- CESTATICKET: comisión escrita de alimentación 7.1.3.22.1.002; otras comisiones 7.1.3.22.1.003; alimentación sin comisión 2.1.2.09.1.014; BEE sin comisión 2.1.2.09.1.020; restantes conceptos de nómina sin comisión 2.1.2.09.1.006. Se separan componentes identificables por línea, con claves estables por cuenta; se preservan claves del catálogo anterior. Si hay líneas de nómina de distinto importe en el mismo asiento y referencia idéntica sin distinguir comisión, se requiere revisión del mayor.
- Membresías 7.1.3.24.1.001; combustible 7.1.3.35.1.001; embarques tránsito. Requieren confirmación de la casa.
- Recuperaciones de PRISMA: sugerencia de tránsito y revisar el tratamiento; no compensar entre NIT distintos.
- TOYO, INMACECA (paletas) y HERRAGRO: revisión, no se extrapolan reglas.
- No iniciar gasto diferido contra amortización en el mes del cargo; validar referencias con fechas inconsistentes.
- Los créditos históricos se muestran aparte. No se inventan cuentas destino a partir de las cuentas 121, ni se generan cargadores al construir catálogo. Si hay abonos en amortización, no se permite clasificar exclusivamente contra anticipos sin resolver el histórico.
- Saldo negativo, ausencia de cargo original o referencias ambiguas quedan bloqueados en el asistente. No se aplica una regla por importe de una posible comisión.
- El catálogo aprobado se guarda por empresa. No se reemplaza una clasificación existente en el constructor; editarla en amortización semanal. Se validan plan, CC, plazo y contrapartida. El historial confirmado y los cargadores pendientes están protegidos.

## Resultados verificados
Pruebas con los mayores reales de julio a noviembre 2026 y el NIT_VE.txt. Base de pruebas aislada, sin modificar producción ni aprobar cuentas reales:
| Empresa | Movimientos | NIT válidos distintos | Documentos/conceptos | Nombre encontrado | Saldo Bs. | Saldo USD | Sugerencias | Pendientes | Revisar | Sin saldo |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| BEVAL | 199 | 21694 | 91 | 85 | 62926727.73 | 66285.75 | 17 | 20 | 2 | 52 |
| SILLACA | 117 | 25833 | 56 | 52 | 32034977.45 | 32141.19 | 20 | 4 | 5 | 27 |
| PRISMA | 270 | 658 | 118 | 103 | 122588215.25 | 117354.41 | 16 | 33 | 10 | 59 |

Los estados son excluyentes; algunas filas a revisar tienen saldo cero. El TXT tiene 48.185 NIT válidos distintos para las tres casas (por empresa). No se clasifica automáticamente lo que falta. Los mayores 121 no incluyen cuentas de contrapartida; para verificar el cruce de asientos completo se requiere la exportación CG con esas cuentas. El cruce opcional se probó con casos sintéticos de coincidencia y rechazo por monto/NIT.
- npm run build: correcto.
- tests/amortizaciones-asistente.test.ts: tres mayores reales, NIT por empresa, saldos, aprobación transaccional, reimportación, clave de nómina y exportación: correcto.
- tests/amortizaciones-asistente-ui.test.cjs: vista previa, filtros, selección, edición masiva y bloqueo: correcto (simulación de interfaz).
- tests/amortizaciones.test.ts, amortizaciones-semanales.test.ts, amortizaciones-semanales-ui.test.cjs: correcto.
- tests/amortizaciones-diciembre.test.ts: saldo real de FEBECA a noviembre 227953927.80 Bs / 240628.82 USD; semanas y confirmación de diciembre simuladas, no duplicación y cierre: correcto.
- Sin nueva migración SQL. No se ha desplegado en Vercel o conectado a Neon productivo.
