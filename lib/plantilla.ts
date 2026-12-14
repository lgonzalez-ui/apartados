/**
 * Plantilla de datos de una casa (.xlsx) en el mismo formato que lee «Importar libro».
 *  - En blanco: para registrar una casa nueva.
 *  - Con los datos actuales de una casa: para corregir o completar en Excel y volver a importar.
 * Trae una hoja LEEME con instrucciones, listas desplegables y notas en los títulos.
 */
import type { Q } from './db';
import { AREAS } from './servicio';

const NAVY = 'FF000000', AMAR = 'FFFFF4D6';
const SI_NO = ['SI', 'NO'];
const REGLAS = ['1-UN SOLO CENTRO DE COSTO', '2-DISTRIBUCIÓN FIJA', '3-% LOGÍSTICA + RESTO REPARTIDO', '4-MONTO POR CENTRO DE COSTO (LO INDICA EL ÁREA)'];

type Col = { k: string; w: number; nota: string; lista?: string[]; fmt?: string; obligatoria?: boolean };

const CONFIG_BASE: [string, string, string][] = [
  ['EMPRESA', '', 'Código de la casa en mayúsculas, ej. PRISMA. Es la que se crea o actualiza al importar.'],
  ['PERIODO', '', 'Primer día del mes de trabajo, ej. 2026-11-01.'],
  ['SFL_ASIENTO', '', 'Próximo número de asiento en SFL, ej. CG00004012.'],
  ['TASA_CORPORATIVA', '', 'Tasa corporativa del mes (Bs por $).'],
  ['TASA_BCV_CIERRE', '', 'Tasa BCV de cierre del mes (Bs por $).'],
  ['CORREOS_CONTABILIDAD', '', 'Correos de Contabilidad de la casa, separados por coma.'],
  ['CORREOS_CARGADOR', '', 'Quién recibe por correo los cargadores que generan las áreas o el robot.'],
  ['SFL_CONTABILIDAD', 'A', 'Código de contabilidad en SFL.'],
  ['SFL_PAQUETE', 'CG', 'Paquete del asiento en SFL.'],
  ['SFL_TIPO_ASIENTO', 'CG', 'Tipo de asiento en SFL.'],
  ['CC_CONTRAPARTIDA', '00.00.000.00', 'Centro de costo de la línea de la cuenta del apartado.'],
  ['FUENTE_GASTO', 'APARTADOS {PER}', 'Texto de la columna Fuente en el apartado de gastos ({PER} = mes).'],
  ['FUENTE_INGRESO', 'APARTADOS {PER}', 'Texto de la columna Fuente en el apartado de ingresos.'],
  ['FUENTE_LIBERACION', 'LIBERACION {PER}', 'Texto de la columna Fuente en la liberación.'],
  ['DIA_LIBERACION_AUTOMATICA', 'FIN', 'Día del mes en que se liberan solos los de liberación automática (FIN = último día).'],
  ['LIBERAR_AUTOMATICO_CORREO', 'NO', 'SI = al recibir un aviso de pago se libera solo. NO = solo se marca para liberar.'],
  ['SEPARAR_INGRESOS', 'NO', 'SI = los ingresos van en un asiento aparte.'],
  ['DECIMALES', '4', 'Decimales de los montos en el cargador.'],
  ['HORA_RECORDATORIO', '8', 'Hora del día en que el robot deja los recordatorios en cola.'],
  ['CORREO_DIAS', '30', 'Días hacia atrás en que el robot busca avisos de pago.']
];

const HOJAS: Record<string, { titulo: string; cols: Col[] }> = {
  CATALOGO: { titulo: 'Catálogo de apartados: uno por fila', cols: [
    { k: 'Código', w: 30, nota: 'Nombre corto y único del apartado, ej. FOSPUCA.', obligatoria: true },
    { k: 'Área', w: 20, nota: 'Área que lo carga cada mes.', lista: AREAS.map(a => a.area), obligatoria: true },
    { k: 'Tipo', w: 10, nota: 'GASTO o INGRESO.', lista: ['GASTO', 'INGRESO'] },
    { k: 'Moneda', w: 10, nota: 'VES = bolívares, USD = dólares.', lista: ['VES', 'USD'], obligatoria: true },
    { k: 'Tasa', w: 15, nota: 'Vacío = automática (Bs con la corporativa, $ con la BCV).', lista: ['CORPORATIVA', 'BCV'] },
    { k: 'NIT', w: 14, nota: 'RIF del proveedor, ej. J500836759.' },
    { k: 'Razón social', w: 28, nota: 'Nombre del proveedor.' },
    { k: 'Cuenta gasto/ingreso', w: 18, nota: 'Cuenta de gasto (o de ingreso), formato 7.1.3.04.1.900. Debe estar en PLAN_CUENTAS.', obligatoria: true },
    { k: 'Cuenta contrapartida', w: 18, nota: 'Cuenta del apartado (pasivo), ej. 2.1.2.09.6.900. Debe estar en PLAN_CUENTAS.', obligatoria: true },
    { k: 'Regla distribución', w: 34, nota: 'Cómo se reparte entre centros de costo. 1 = todo a un centro (llenar CC único). 2 = una distribución (llenar Código distribución). 3 = % a Logística y el resto repartido (llenar % Logística). 4 = el área indica el monto por centro.', lista: REGLAS, obligatoria: true },
    { k: 'Código distribución', w: 18, nota: 'Reglas 2 y 3: código de la hoja DISTRIBUCIONES, o HC_SIN_LOG (colaboradores sin Logística) o HC_TOTAL (todos).' },
    { k: 'CC único', w: 15, nota: 'Regla 1: centro de costo, formato 01.01.089.01.' },
    { k: '% Logística', w: 12, nota: 'Regla 3: porcentaje para Logística, ej. 75%.', fmt: '0%' },
    { k: 'Monto fijo', w: 14, nota: 'Si siempre es el mismo monto, en la moneda del apartado. Vacío si cambia.', fmt: '#,##0.00' },
    { k: 'Recurrente (fijo)', w: 12, nota: 'SI = se coloca solo cada mes al «Preparar el mes».', lista: SI_NO },
    { k: 'Obligatorio', w: 16, nota: 'NO, SI, MESES IMPARES o MESES PARES. Los obligatorios no se pueden quitar de la carga.', lista: ['NO', 'SI', 'MESES IMPARES', 'MESES PARES'] },
    { k: 'Liberación', w: 14, nota: 'MANUAL = se marca para liberar. AUTOMÁTICA = se libera solo a fin de mes (nómina, seguros). COMPENSA CON PAGO = no se libera, se cierra con el pago en el pasivo (patente).', lista: ['MANUAL', 'AUTOMÁTICA', 'COMPENSA CON PAGO'] },
    { k: 'Responsable', w: 20, nota: 'Persona del área responsable (opcional).' },
    { k: 'Plantilla referencia', w: 30, nota: 'Referencia del asiento. {PER} = mes, {USD} = monto en $, {VES} = monto en Bs, {NIT}, {PROVEEDOR}.' },
    { k: 'Instrucciones', w: 34, nota: 'Lo que verá el área al cargar este apartado (opcional).' },
    { k: 'Provisión semanal', w: 14, nota: 'SI = lleva provisión semanal en dólares. Vacío = automático (solo la cuenta de sistemas 7.1.3.41.1.900).', lista: SI_NO },
    { k: 'Activo', w: 9, nota: 'NO = ya no se usa.', lista: SI_NO },
    { k: 'Observaciones', w: 30, nota: 'Notas internas.' }
  ] },
  CENTROS_COSTO: { titulo: 'Centros de costo y colaboradores', cols: [
    { k: 'Centro de Costo', w: 16, nota: 'Formato 01.01.089.01.', obligatoria: true },
    { k: 'Nombre', w: 32, nota: 'Nombre del centro.' },
    { k: 'N° Colaboradores', w: 15, nota: 'Personas del centro. Se usa para repartir por colaboradores.', fmt: '0' },
    { k: 'Es Logística', w: 12, nota: 'SI solo en el centro de Logística (uno por casa).', lista: SI_NO },
    { k: 'Participa en distribución', w: 16, nota: 'NO = no recibe gastos repartidos por colaboradores.', lista: SI_NO }
  ] },
  DISTRIBUCIONES: { titulo: 'Distribuciones fijas: una fila por centro de costo. Cada código debe sumar 100%', cols: [
    { k: 'Código', w: 18, nota: 'Nombre de la distribución, ej. PARSALUD.', obligatoria: true },
    { k: 'Centro de Costo', w: 16, nota: 'Debe estar en CENTROS_COSTO.', obligatoria: true },
    { k: '%', w: 10, nota: 'Porcentaje de este centro, ej. 25%. Cada código debe sumar 100%.', fmt: '0.00%', obligatoria: true }
  ] },
  PLAN_CUENTAS: { titulo: 'Cuentas contables que usan los apartados', cols: [
    { k: 'Cuenta', w: 18, nota: 'Formato SFL de 6 partes, ej. 7.1.3.04.1.900.', obligatoria: true },
    { k: 'Descripción', w: 50, nota: 'Nombre de la cuenta como en SFL.' }
  ] },
  TERCEROS: { titulo: 'Proveedores (NIT y razón social)', cols: [
    { k: 'NIT', w: 16, nota: 'RIF sin guiones, ej. J500836759.', obligatoria: true },
    { k: 'Razón Social', w: 50, nota: 'Nombre del proveedor.' }
  ] },
  RESPONSABLES: { titulo: 'Responsables y recordatorios por área', cols: [
    { k: 'Área', w: 20, nota: 'Una fila por área.', lista: AREAS.map(a => a.area), obligatoria: true },
    { k: 'Responsable', w: 24, nota: 'Nombre de la persona.' },
    { k: 'Correos recordatorio', w: 36, nota: 'A quién le llega el recordatorio, separados por coma.' },
    { k: 'Usuarios del área', w: 36, nota: 'Correos que pueden entrar a cargar esta área, separados por coma.' },
    { k: 'Días de recordatorio', w: 18, nota: 'Días del mes en que se envía el recordatorio, ej. 25,28,FIN.' },
    { k: 'Enviar recordatorio', w: 12, nota: 'SI o NO.', lista: SI_NO }
  ] }
};

async function datosCasa(q: Q, empresaId: number) {
  const cfg = await q('SELECT clave, valor FROM config WHERE empresa_id = $1 ORDER BY clave', [empresaId]);
  const cat = (await q('SELECT codigo, datos FROM catalogo WHERE empresa_id = $1 ORDER BY area, codigo', [empresaId])).map(r => ({ ...(typeof r.datos === 'string' ? JSON.parse(r.datos) : r.datos), 'Código': r.codigo }));
  const ccs = (await q('SELECT cc, descripcion, colaboradores, es_logistica, participa FROM centros_costo WHERE empresa_id = $1 ORDER BY orden, cc', [empresaId]))
    .map(r => ({ 'Centro de Costo': r.cc, 'Nombre': r.descripcion, 'N° Colaboradores': Number(r.colaboradores), 'Es Logística': r.es_logistica ? 'SI' : 'NO', 'Participa en distribución': r.participa ? 'SI' : 'NO' }));
  const dist = (await q('SELECT codigo, cc, pct FROM distribuciones WHERE empresa_id = $1 ORDER BY codigo, orden', [empresaId])).map(r => ({ 'Código': r.codigo, 'Centro de Costo': r.cc, '%': Number(r.pct) }));
  const ctas = (await q('SELECT cuenta, descripcion FROM plan_cuentas WHERE empresa_id = $1 ORDER BY cuenta', [empresaId])).map(r => ({ 'Cuenta': r.cuenta, 'Descripción': r.descripcion }));
  const ter = (await q('SELECT nit, razon_social FROM terceros WHERE empresa_id = $1 ORDER BY razon_social', [empresaId])).map(r => ({ 'NIT': r.nit, 'Razón Social': r.razon_social }));
  const resp = (await q('SELECT area, responsable, correos, usuarios, dias, enviar FROM responsables WHERE empresa_id = $1 ORDER BY area', [empresaId]))
    .map(r => ({ 'Área': r.area, 'Responsable': r.responsable, 'Correos recordatorio': r.correos, 'Usuarios del área': r.usuarios, 'Días de recordatorio': r.dias, 'Enviar recordatorio': r.enviar ? 'SI' : 'NO' }));
  return { cfg, filas: { CATALOGO: cat, CENTROS_COSTO: ccs, DISTRIBUCIONES: dist, PLAN_CUENTAS: ctas, TERCEROS: ter, RESPONSABLES: resp } as Record<string, any[]> };
}

/** empresaId null = plantilla en blanco para una casa nueva. */
export async function plantillaCasa(q: Q, empresaId: number | null, codigo: string): Promise<{ buf: Buffer; nombre: string }> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = 'Portal de apartados';
  const d = empresaId ? await datosCasa(q, empresaId) : null;

  // ---- LEEME
  const ws0 = wb.addWorksheet('LEEME', { properties: { tabColor: { argb: 'FF000000' } } });
  ws0.getColumn(1).width = 4; ws0.getColumn(2).width = 110;
  const lineas: [string, boolean?][] = [
    [empresaId ? `Datos de ${codigo}: corrija o complete y vuelva a importar` : 'Plantilla para registrar una casa nueva', true], [''],
    ['Cómo se usa', true],
    ['1. Llene las hojas en el orden de las pestañas: CONFIG, PLAN_CUENTAS, CENTROS_COSTO, DISTRIBUCIONES, TERCEROS, CATALOGO y RESPONSABLES.'],
    ['2. Una fila por registro. No cambie los títulos de la fila 1 ni el nombre de las pestañas.'],
    ['3. Las celdas con lista desplegable solo aceptan esos valores. Pase el ratón sobre cada título para ver qué va en esa columna.'],
    ['4. En el portal: Contabilidad → Importar libro → elija este archivo → Importar. Deje SIN marcar «Incluir movimientos».'],
    [''],
    ['Importante', true],
    ['• Cada pestaña que traiga el archivo REEMPLAZA esos datos de la casa. Si no quiere tocar una pestaña, elimínela del archivo antes de importar.'],
    ['• La casa que se actualiza es la que dice EMPRESA en la hoja CONFIG, no la que esté elegida en el portal.'],
    ['• Una casa nueva solo la puede registrar un administrador del portal. Para el logo de la casa nueva, avise al equipo que mantiene el portal.'],
    ['• Las cuentas que use el CATALOGO deben estar en PLAN_CUENTAS, y los centros de costo de DISTRIBUCIONES deben estar en CENTROS_COSTO.'],
    ['• Los apartados ya registrados (vigentes y liberados) no se tocan con esta plantilla.'],
    [''],
    ['Ejemplo de fila del CATALOGO', true],
    ['FOSPUCA · FIJOS · GASTO · USD · (tasa vacía) · J500836759 · FOSPUCA · 7.1.3.04.1.900 · 2.1.2.09.6.900 · 3-% LOGÍSTICA + RESTO REPARTIDO · HC_SIN_LOG · · 75% · 2.069 · SI · NO · MANUAL']
  ];
  lineas.forEach(([t, neg], i) => { const c = ws0.getCell(i + 2, 2); c.value = t; c.font = neg ? { bold: true, size: i === 0 ? 15 : 12 } : { size: 11 }; c.alignment = { wrapText: true, vertical: 'top' }; });

  // ---- CONFIG
  const wc = wb.addWorksheet('CONFIG', { views: [{ state: 'frozen', ySplit: 1 }] });
  wc.columns = [{ width: 30 }, { width: 34 }, { width: 90 }];
  wc.addRow(['Clave', 'Valor', 'Qué es']);
  const actual: Record<string, string> = {};
  (d?.cfg || []).forEach((r: any) => { actual[r.clave] = r.valor; });
  const vistas = new Set<string>();
  CONFIG_BASE.forEach(([k, def, ayuda]) => { vistas.add(k); wc.addRow([k, empresaId ? (actual[k] ?? def) : (k === 'EMPRESA' ? '' : def), ayuda]); });
  Object.keys(actual).filter(k => !vistas.has(k)).sort().forEach(k => wc.addRow([k, actual[k], '']));
  estiloTitulos(wc.getRow(1), 3);
  for (let r = 2; r <= wc.rowCount; r++) { wc.getCell(r, 2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMAR } }; wc.getCell(r, 3).font = { color: { argb: 'FF666666' } }; wc.getCell(r, 2).numFmt = '@'; }

  // ---- Hojas de maestros
  for (const nombre of ['PLAN_CUENTAS', 'CENTROS_COSTO', 'DISTRIBUCIONES', 'TERCEROS', 'CATALOGO', 'RESPONSABLES']) {
    const h = { ...HOJAS[nombre] };
    // Columnas que ya tenga la casa y la plantilla no conoce: se agregan al final para no perderlas al reimportar.
    if (d && nombre === 'CATALOGO') {
      const conocidas = new Set(h.cols.map(c => c.k)), extra = new Set<string>();
      d.filas.CATALOGO.forEach(f => Object.keys(f).forEach(k => { if (!conocidas.has(k)) extra.add(k); }));
      h.cols = [...h.cols, ...[...extra].sort().map(k => ({ k, w: 24, nota: 'Columna adicional del libro original (se conserva).' }))];
    }
    const ws = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = h.cols.map(c => ({ width: c.w }));
    const t = ws.getRow(1); t.values = h.cols.map(c => c.k); estiloTitulos(t, h.cols.length);
    h.cols.forEach((c, i) => { ws.getCell(1, i + 1).note = { texts: [{ text: (c.obligatoria ? 'OBLIGATORIA. ' : '') + c.nota }] } as any; });
    const filas = d?.filas[nombre] || [];
    filas.forEach(f => ws.addRow(h.cols.map(c => { const v = f[c.k]; return v === undefined || v === null ? '' : v; })));
    const hasta = Math.max(filas.length + 300, 500);
    h.cols.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      if (c.fmt) col.numFmt = c.fmt;
      if (c.lista) for (let r = 2; r <= hasta; r++) ws.getCell(r, i + 1).dataValidation = { type: 'list', allowBlank: true, formulae: ['"' + c.lista.join(',') + '"'], showErrorMessage: true, errorTitle: 'Valor no válido', error: 'Elija un valor de la lista: ' + c.lista.join(', ') };
      if (/Cuenta|Centro de Costo|CC único|NIT/.test(c.k) && !c.fmt) col.numFmt = '@';
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: h.cols.length } };
  }
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return { buf, nombre: empresaId ? `Datos_${codigo}.xlsx` : 'Plantilla_casa_nueva.xlsx' };
}

function estiloTitulos(r: any, n: number) {
  r.height = 26;
  for (let i = 1; i <= n; i++) { const c = r.getCell(i); c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { vertical: 'middle' }; }
}

/** Plantilla sencilla para crear varios apartados nuevos en el catálogo de una casa (hoja APARTADOS_NUEVOS). */
export async function plantillaNuevos(q: Q, empresaId: number, codigo: string): Promise<{ buf: Buffer; nombre: string }> {
  const ExcelJS = (await import('exceljs')).default;
  const { contexto } = await import('./servicio');
  const ctx = await contexto(q, empresaId);
  const wb = new ExcelJS.Workbook(); wb.creator = 'Portal de apartados';
  const areas = AREAS.map(a => a.area);
  const ccs = (await q('SELECT cc, descripcion FROM centros_costo WHERE empresa_id = $1 ORDER BY orden, cc', [empresaId])).map(r => r.cc + (r.descripcion ? ' · ' + r.descripcion : ''));
  const dists = ['HC_SIN_LOG · según colaboradores (sin Logística)', 'HC_TOTAL · según colaboradores (todos)', ...Object.keys(ctx.dist).sort()];
  const ctas = Object.keys(ctx.cuentas).filter(c => /^[67]\./.test(c)).sort().map(c => c + ' · ' + ctx.cuentas[c]);
  const ters = Object.keys(ctx.terceros).sort((a, b) => String(ctx.terceros[a]).localeCompare(String(ctx.terceros[b]))).map(n => n + ' · ' + ctx.terceros[n]);
  const cats = Object.keys(ctx.cat).sort();

  const w0 = wb.addWorksheet('LEEME'); w0.getColumn(1).width = 4; w0.getColumn(2).width = 115;
  [[`Apartados nuevos · ${codigo}`, true], [''],
   ['1. En la hoja APARTADOS_NUEVOS escriba un apartado por fila. Solo las columnas amarillas son obligatorias; el resto se elige de las listas.'],
   ['2. «¿Dónde va?»: UN CENTRO DE COSTO (elija el centro), DISTRIBUCIÓN (elija la distribución) o POR CENTRO DE COSTO (el área escribe el monto de cada centro al cargar).'],
   ['3. «Copiar el resto de»: si el nuevo se parece a uno que ya existe, elíjalo y se copian la tasa, la liberación, el obligatorio y la provisión semanal.'],
   ['4. Lo que no pide esta hoja lo completa la herramienta: la cuenta del apartado (la más usada en la casa para ese tipo y moneda), liberación manual, activo,'],
   ['    el responsable del área y la referencia «NOMBRE {PER}». Todo se puede ajustar después en Distribuciones › Catálogo.'],
   ['5. En el portal: Inicio › Importar libro › «Agregar sin borrar» › elija este archivo. No se borra nada; si un nombre ya existe en el catálogo, se salta y se avisa.'],
   [''], ['Ejemplo', true],
   ['NETUNO INTERNET · FIJOS · GASTO · $ · 7.1.3.30.1.900 · UN CENTRO DE COSTO · 01.01.080.01 · J-xxxxxxxx · SI · (vacío) · ADMINISTRACION']
  ].forEach(([t, b], i) => { const c = w0.getCell(i + 2, 2); c.value = t as string; c.font = b ? { bold: true, size: i === 0 ? 15 : 12 } : { size: 11 }; });

  const wc = wb.addWorksheet('CONFIG'); wc.columns = [{ width: 14 }, { width: 14 }, { width: 70 }];
  wc.addRow(['Clave', 'Valor', 'Qué es']); wc.addRow(['EMPRESA', codigo, 'Casa en la que se crean los apartados. No la cambie.']); estiloTitulos(wc.getRow(1), 3);

  // Listas en una hoja aparte (las listas largas no caben en la validación directa).
  const wl = wb.addWorksheet('LISTAS', { state: 'veryHidden' });
  const listas: Record<string, string[]> = { areas, tipo: ['GASTO', 'INGRESO'], moneda: ['$', 'Bs'], donde: ['UN CENTRO DE COSTO', 'DISTRIBUCIÓN', 'POR CENTRO DE COSTO'],
    destino: [...ccs, ...dists], cuentas: ctas, rif: ters, sino: ['SI', 'NO'], copia: cats };
  const rango: Record<string, string> = {};
  Object.entries(listas).forEach(([k, xs], i) => {
    const col = wl.getColumn(i + 1); xs.forEach((x, r) => { wl.getCell(r + 1, i + 1).value = x; });
    const L = col.letter; rango[k] = `LISTAS!$${L}$1:$${L}$${Math.max(xs.length, 1)}`;
  });
  const cols: { k: string; w: number; nota: string; lista?: string; obl?: boolean }[] = [
    { k: 'Nombre del apartado', w: 34, nota: 'Código del apartado (único en la casa), ej. NETUNO INTERNET.', obl: true },
    { k: 'Área', w: 18, nota: 'Pestaña donde se carga cada mes.', lista: 'areas', obl: true },
    { k: 'Gasto o ingreso', w: 14, nota: 'GASTO o INGRESO.', lista: 'tipo', obl: true },
    { k: 'Moneda', w: 9, nota: '$ o Bs.', lista: 'moneda', obl: true },
    { k: 'Cuenta', w: 46, nota: 'Cuenta de gasto o ingreso (estimado).', lista: 'cuentas', obl: true },
    { k: '¿Dónde va?', w: 24, nota: 'UN CENTRO DE COSTO, DISTRIBUCIÓN o POR CENTRO DE COSTO.', lista: 'donde', obl: true },
    { k: 'Centro de costo o distribución', w: 40, nota: 'El centro (si va a uno solo) o la distribución. Vacío si es POR CENTRO DE COSTO.', lista: 'destino' },
    { k: 'RIF del proveedor', w: 40, nota: 'Opcional. Vacío = ND.', lista: 'rif' },
    { k: '¿Se repite cada mes?', w: 12, nota: 'SI = «Preparar el mes» lo coloca todos los meses.', lista: 'sino' },
    { k: 'Monto fijo', w: 12, nota: 'Opcional: si cada mes es el mismo monto.' },
    { k: 'Responsable', w: 18, nota: 'Opcional. Vacío = el responsable del área.' },
    { k: 'Instrucciones para el área', w: 40, nota: 'Opcional: lo que ve el área al cargarlo.' },
    { k: 'Copiar el resto de (opcional)', w: 34, nota: 'Un apartado parecido que ya existe.', lista: 'copia' }
  ];
  const ws = wb.addWorksheet('APARTADOS_NUEVOS', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = cols.map(c => ({ width: c.w }));
  ws.getRow(1).values = cols.map(c => c.k); estiloTitulos(ws.getRow(1), cols.length);
  cols.forEach((c, i) => {
    ws.getCell(1, i + 1).note = { texts: [{ text: (c.obl ? 'OBLIGATORIA. ' : '') + c.nota }] } as any;
    for (let r = 2; r <= 101; r++) {
      const cell = ws.getCell(r, i + 1);
      if (c.obl) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMAR } };
      if (c.lista) cell.dataValidation = { type: 'list', allowBlank: true, formulae: [rango[c.lista]], showErrorMessage: c.lista !== 'rif' && c.lista !== 'destino', errorTitle: 'Valor no válido', error: 'Elija un valor de la lista.' };
    }
  });
  ws.getColumn(10).numFmt = '#,##0.00';
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return { buf, nombre: `Apartados_nuevos_${codigo}.xlsx` };
}
