# V59.13 — Reglas confirmadas de amortización FEBECA

## Cambios desde V59.12
- Membresías y cuotas identificadas (VENAMCHAM, ERICH HARTKOPF y Cámara de Comercio): gasto 7.1.3.24.1.001. Se usa el centro histórico 01.01.080.01 para los casos revisados; para nuevos NIT con centro incierto se requiere revisión. Las cuatro referencias del piloto corresponden a diciembre de 2026, un mes.
- Documentos generados para embarques: tránsito; se conserva el saldo sin cuota de amortización.
- VENRUEDAS F/2572: gasto de alquiler 7.1.3.47.1.001, CC histórico 01.01.089.01, un mes completo en diciembre de 2026 (15/11 al 15/12).
- I.C.T. F/6611: los asientos CP00125197 y CG00003952 se conservan como activo fijo, sin compensarlos ni amortizarlos. Autorización limitada a ambos movimientos y sus importes originales; un cambio requiere revisión.
- Combustible de camionetas y gasoil para planta eléctrica: gasto 7.1.3.35.1.001. No se inventan destinos ni porcentajes. El perfil DISTRIBUCION_GASOIL debe configurarse al 100% con los centros reales. Para camionetas, debe elegirse un CC o perfil válido no neutro. No se confunde combustible con nómina o comisión. En los casos revisados se sugiere noviembre para gasoil y diciembre para camioneta.
- Obsequio HERRAGRO CICOMP001414: 7.1.3.19.1.012, estado ESPERA MERCADEO; saldo conservado, cuota cero y ninguna línea SFL. Solo se reactiva con respuesta de Mercadeo confirmada y período, plazo y centro válidos; persistencia de esa autorización ante reimportación. Esta espera deliberada se muestra por separado y no bloquea las otras partidas aprobadas.
- TOYO F/5188, 5210, 5225, 5242 e INMACECA F/795, 802: conservar en revisión sin inventar plazo ni clasificación.
- Se conservan reglas anteriores de CESTATICKET/nómina y cruce de documentos. Las cuentas indicadas se incorporan al plan FEBECA si no existen, sin sobrescribir descripciones oficiales. No requiere nueva migración sobre V59.12.
- Los procesos guardados en V59.12 pueden recalcularse desde el botón Actualizar proceso guardado sin volver a cargar mayor. La nueva versión usa bundle V5913.

## Resultados reales del piloto
Archivos de entrada: Copia de Auxiliar_Amortizacion_FEBECA_202611.xlsx y 121.01.1006-121.01.2006 febeca .xlsx (no incluidos en el ZIP).
Corte noviembre 2026; catálogo original 105 documentos, 42 NIT, 24 cuentas destino. 147 grupos tras 11 cruces, 138 clasificados (incluye espera y clasificaciones incompletas), 26 nuevos automáticos sin incidencia, 8 pendientes de revisión, 1 espera Mercadeo y 9 sin identificar (incluye los de saldo cero). Antes: 17 pendientes; 8 resueltos y 1 separado como espera; 8 en revisión.
Cuota preliminar: Bs 926.597,42 / USD 921,07, igual a V59.12. Saldo después de la propuesta: Bs 227.027.330,40 / USD 239.707,77. El SFL permanece bloqueado por los 8 pendientes; auxiliar disponible. El catálogo histórico al 24/11 no equivale a certificación del cierre al fin de mes.

## Validación
Pruebas reales y sintéticas en PostgreSQL embebido y ExcelJS: conservación de saldos y cruce, saldo y cuota en dos monedas, protección contra cambios en los débitos I.C.T., bloqueo HERRAGRO y autorización explícita persistente, distribución incompleta bloqueada y completa operativa (40/60 exclusivamente como datos ficticios en la prueba), actualización de proceso V59.12, aislamiento por empresa, exportación auxiliar y exportación SFL en fixture sin incidencias. Pruebas UI simuladas y 14 verificaciones de permisos/unidades.
El perfil Intelix pendiente del histórico deberá configurarse antes del período que lo requiera. No se conecta Neon ni Softland productivos. Pruebas ajenas históricas: motor.test.ts requiere fixture externo v3/mock.js no incluido; provision.test.ts presenta 1 fallo preexistente de tasas de vista histórica. No se modificaron estos módulos.

## Despliegue
Desplegar primero en laboratorio de Vercel. En FEBECA > Amortización > Procesamiento mensual: elegir noviembre 2026, actualizar proceso guardado de V59.12 o subir de nuevo mayor; revisar 8 partidas; visualizar HERRAGRO en filtro Espera Mercadeo. Mantener el perfil de gasoil sin porcentajes hasta validarlos. Probar SFL de laboratorio antes de producción. 
Para repetir: npm ci; npm run test:amortizaciones -- "/ruta/auxiliar.xlsx" "/ruta/mayor.xlsx"; node tests/amortizaciones-ui.test.cjs; node tests/roles-ui.test.cjs; node --import tsx tests/unidades.test.ts; npm run build.
