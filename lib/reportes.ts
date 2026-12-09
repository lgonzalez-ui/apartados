/**
 * Reporte de cuadre de apartados (.xlsx) para comparar con el mayor.
 *  Hoja "Cuadre":        por casa y cuenta: saldo según la app, columnas para escribir el saldo del mayor, diferencia y estado.
 *  Hoja "Movimiento":    saldo al inicio del mes + apartados del mes − liberaciones del mes = saldo actual.
 *  Hoja "Antigüedad":    cuánto del saldo tiene 0, 1-2, 3-6 o más de 6 meses (lo viejo es lo que hay que revisar o liberar).
 *  Hoja "Vigentes":      el detalle de cada apartado vigente (la hoja Cuadre suma desde aquí con fórmulas).
 *  Hoja "Liberados mes": lo liberado en el mes con su asiento.
 */
import type { Q } from './db';
import { contexto } from './servicio';
import { MESES, num, ahoraCaracas, leerOficinas, oficinaDe } from './util';

const NAVY = 'FF1F3A5F', AMARILLO = 'FFFFF4D6', GRIS = 'FFF2F4F7', VERDE = 'FFE6F4EA', ROJO = 'FFFDE7E9';
const FMT = '#,##0.00;[Red]-#,##0.00;"-"';

/** "AGO.26" → índice de mes absoluto (para la antigüedad). */
function mesAbs(et: string): number | null {
  const m = String(et || '').toUpperCase().match(/^([A-Z]{3})\.(\d{2})$/);
  if (!m) return null;
  const i = MESES.indexOf(m[1]);
  return i < 0 ? null : (2000 + +m[2]) * 12 + i;
}

// Cuenta de balance del apartado = su línea de contrapartida (pasivo 2.x, o activo 1.x en los de ingreso).
const CUENTA = `LEFT JOIN LATERAL (SELECT l.cuenta FROM lineas l WHERE l.apartado_id = a.id AND l.cuenta ~ '^[12]\\.' GROUP BY l.cuenta ORDER BY ABS(SUM(l.d_ves - l.c_ves)) + ABS(SUM(l.d_usd - l.c_usd)) DESC, MIN(l.n) LIMIT 1) c ON true`;

interface Casa { id: number; codigo: string; per: string; vig: any[]; lib: any[]; nuevos: any[]; cuentas: { cuenta: string; nombre: string; gestionada: boolean }[]; gastos: any[]; nombres: Map<string, string>; ofs: { pre: string; nombre: string }[] }

async function datosCasa(q: Q, id: number): Promise<Casa> {
  const ctx = await contexto(q, id);
  const nombres = new Map<string, string>((await q('SELECT cuenta, descripcion FROM plan_cuentas WHERE empresa_id = $1', [id])).map(r => [r.cuenta, r.descripcion]));
  const vig = await q(`SELECT a.*, c.cuenta AS cta, s.numero AS asiento_num FROM apartados a ${CUENTA}
    LEFT JOIN asientos s ON s.id = a.asiento_id WHERE a.empresa_id = $1 AND a.estado = 'VIGENTE'`, [id]);
  const lib = await q(`SELECT a.*, c.cuenta AS cta, s.numero AS lib_num FROM apartados a ${CUENTA}
    LEFT JOIN asientos s ON s.id = a.lib_asiento_id WHERE a.empresa_id = $1 AND a.estado IN ('LIBERADO', 'COMPENSADO') AND a.lib_periodo = $2`, [id, ctx.per]);
  const nuevos = await q(`SELECT a.*, c.cuenta AS cta, s.numero AS asiento_num FROM apartados a ${CUENTA}
    JOIN asientos s ON s.id = a.asiento_id WHERE a.empresa_id = $1 AND s.tipo = 'APARTADO' AND s.periodo = $2`, [id, ctx.per]);
  // Cuentas: las de apartados (2.1.2.09.*) del plan de cuentas + cualquier otra que tenga movimiento.
  const set = new Set<string>([...nombres.keys()].filter(c => c.startsWith('2.1.2.09.')));
  [...vig, ...lib, ...nuevos].forEach(r => set.add(r.cta || '(sin cuenta)'));
  const conMov = new Set([...vig, ...lib, ...nuevos].map(r => r.cta || '(sin cuenta)'));
  const cuentas = [...set].sort().map(c => ({ cuenta: c, nombre: nombres.get(c) || '', gestionada: conMov.has(c) }));
  for (const r of [...vig, ...lib, ...nuevos]) { r.cta = r.cta || '(sin cuenta)'; r.cta_nombre = nombres.get(r.cta) || ''; }
  vig.sort((a, b) => a.cta.localeCompare(b.cta) || (mesAbs(a.periodo) ?? 0) - (mesAbs(b.periodo) ?? 0) || a.id_registro.localeCompare(b.id_registro));
  // Líneas de gasto/ingreso de los vigentes (todo lo que no es la cuenta del apartado), con la cuenta que dice el catálogo.
  const gastos = await q(`SELECT a.id_registro, a.codigo, a.periodo, a.area, a.moneda, c.cuenta AS cta, l.cc, l.cuenta, l.d_usd - l.c_usd AS usd, l.d_ves - l.c_ves AS ves
    FROM apartados a ${CUENTA} JOIN lineas l ON l.apartado_id = a.id AND l.cuenta !~ '^[12]\\.'
    WHERE a.empresa_id = $1 AND a.estado = 'VIGENTE' ORDER BY l.cuenta, a.id_registro, l.n`, [id]);
  gastos.forEach(g => { g.cta = g.cta || '(sin cuenta)'; g.esperada = String(ctx.cat[g.codigo]?.['Cuenta gasto/ingreso'] ?? '').trim(); });
  const ofs = leerOficinas(ctx.cfg.OFICINAS);
  gastos.forEach(g => { g.ofi = ofs.length ? oficinaDe(g.cc, ofs) : ''; });
  return { id, codigo: ctx.empresa, per: ctx.per, vig, lib, nuevos, cuentas, gastos, nombres, ofs };
}

export async function reporteCuadre(q: Q, ids: number[], usuario: string): Promise<{ buf: Buffer; nombre: string }> {
  const casas: Casa[] = [];
  for (const id of ids) casas.push(await datosCasa(q, id));
  const per = casas[0]?.per || '';
  const mesHoy = mesAbs(per) ?? 0;
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portal de apartados';
  wb.calcProperties.fullCalcOnLoad = true;
  // Si el cuadre corresponde a una sola filial, usa su identidad corporativa.
  // Los reportes consolidados de varias casas conservan el tema neutro para no privilegiar una marca.
  const brand = casas.length === 1 ? ({
    COFERSA: { main: 'FF009EE3', dark: 'FF006591', ink: 'FFFFFFFF' },
    'MUNDIAL DE PARTES': { main: 'FFCCDB2A', dark: 'FF5B640F', ink: 'FF172000' },
    FEBECA: { main: 'FF009EE3', dark: 'FF006591', ink: 'FFFFFFFF' },
    BEVAL: { main: 'FFCCDB2A', dark: 'FF5B640F', ink: 'FF172000' },
    SILLACA: { main: 'FFE5007D', dark: 'FF940051', ink: 'FFFFFFFF' },
    PRISMA: { main: 'FFC6C6C6', dark: 'FF4A4A4A', ink: 'FF202A34' }
  } as Record<string, {main:string;dark:string;ink:string}>)[casas[0].codigo.toUpperCase()] : null;
  const brandMain = brand?.main || NAVY;
  const brandDark = brand?.dark || NAVY;
  const brandInk = brand?.ink || 'FFFFFFFF';

  const encabezado = (ws: any, fila: number, cols: string[]) => {
    const r = ws.getRow(fila); r.values = cols; r.height = 30;
    r.eachCell((c: any) => { c.font = { bold: true, color: { argb: brandInk } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brandMain } }; c.alignment = { vertical: 'middle', wrapText: true }; });
  };
  const titulo = (ws: any, t: string, sub: string) => {
    ws.getCell('A1').value = t; ws.getCell('A1').font = { bold: true, size: 15, color: { argb: brandDark } };
    ws.getCell('A2').value = sub; ws.getCell('A2').font = { color: { argb: 'FF5D6877' } };
  };
  const generado = `Casas: ${casas.map(c => c.codigo).join(', ')} · Mes de trabajo ${per} · Generado ${ahoraCaracas().toLocaleString('es-VE')} por ${usuario}`;

  const finV = Math.max(4 + casas.reduce((n, c) => n + c.vig.length, 0), 5);
  const R = (col: string) => `Vigentes!$${col}$5:$${col}$${finV}`;   // rangos para SUMIFS (hoja Vigentes)

  /* ---------------- Cuadre */
  const wc = wb.addWorksheet('Cuadre', { views: [{ state: 'frozen', ySplit: 7 }] });
  titulo(wc, `Cuadre de apartados · ${per}`, generado);
  wc.getCell('A3').value = 'Escriba en las columnas amarillas el saldo de cada cuenta según el mayor de SFL (en positivo). La diferencia y el estado se calculan solos.';
  wc.getCell('A3').font = { italic: true };
  wc.getCell('A4').value = 'Tolerancia $'; wc.getCell('B4').value = 0.05;
  wc.getCell('C4').value = 'Tolerancia Bs'; wc.getCell('D4').value = 1;
  ['B4', 'D4'].forEach(k => { wc.getCell(k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMARILLO } }; wc.getCell(k).numFmt = '#,##0.00'; });
  const colsC = ['Casa', 'Cuenta', 'Nombre', 'Moneda', 'Apartados vigentes', 'Saldo app $', 'Saldo app Bs', 'Saldo mayor $', 'Saldo mayor Bs', 'Diferencia $ (mayor − app)', 'Diferencia Bs (mayor − app)', 'Estado', 'Nota', 'Observaciones del cuadre'];
  encabezado(wc, 7, colsC);
  let fc = 8;
  for (const c of casas) {
    const ini = fc;
    for (const k of c.cuentas) {
      const vs = c.vig.filter(r => r.cta === k.cuenta);
      const mon = [...new Set(vs.map(r => r.moneda === 'VES' ? 'Bs' : '$'))].join(' y ') || (k.cuenta.includes('.6.') || k.cuenta.includes('.8.') ? '$' : '');
      const row = wc.getRow(fc);
      const crit = `${R('A')},$A${fc},${R('B')},$B${fc}`;
      row.values = [c.codigo, k.cuenta, k.nombre, mon,
        { formula: `COUNTIFS(${crit})`, result: vs.length },
        { formula: `SUMIFS(${R('L')},${crit})`, result: vs.reduce((s, r) => s + num(r.total_usd), 0) },
        { formula: `SUMIFS(${R('M')},${crit})`, result: vs.reduce((s, r) => s + num(r.total_ves), 0) },
        null, null,
        { formula: `IF(H${fc}="","",H${fc}-F${fc})` }, { formula: `IF(I${fc}="","",I${fc}-G${fc})` },
        { formula: `IF(AND(H${fc}="",I${fc}=""),"Falta saldo del mayor",IF(AND(ABS(N(J${fc}))<=$B$4,ABS(N(K${fc}))<=$D$4),"✔ Cuadra","✖ Revisar"))` },
        k.gestionada ? '' : 'Sin apartados en la app (cuenta aún no gestionada aquí)', ''];
      ['H', 'I'].forEach(L => { wc.getCell(L + fc).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMARILLO } }; });
      fc++;
    }
    const st = wc.getRow(fc);
    st.values = [c.codigo, 'Total ' + c.codigo, '', '', { formula: `SUBTOTAL(9,E${ini}:E${fc - 1})` }, { formula: `SUBTOTAL(9,F${ini}:F${fc - 1})` }, { formula: `SUBTOTAL(9,G${ini}:G${fc - 1})` },
      { formula: `SUBTOTAL(9,H${ini}:H${fc - 1})` }, { formula: `SUBTOTAL(9,I${ini}:I${fc - 1})` }, { formula: `SUBTOTAL(9,J${ini}:J${fc - 1})` }, { formula: `SUBTOTAL(9,K${ini}:K${fc - 1})` }];
    st.font = { bold: true }; st.eachCell({ includeEmpty: true }, (x: any, n: number) => { if (n <= 14) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS } }; });
    fc += 2;
  }
  [9, 16, 34, 8, 11, 16, 18, 16, 18, 16, 18, 20, 30, 34].forEach((w, i) => { wc.getColumn(i + 1).width = w; });
  for (let i = 6; i <= 11; i++) wc.getColumn(i).numFmt = FMT;
  wc.addConditionalFormatting({ ref: `L8:L${fc}`, rules: [
    { type: 'containsText', operator: 'containsText', text: 'Cuadra', priority: 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: VERDE } }, font: { color: { argb: 'FF1B5E20' }, bold: true } } },
    { type: 'containsText', operator: 'containsText', text: 'Revisar', priority: 2, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: ROJO } }, font: { color: { argb: 'FFB3261E' }, bold: true } } }] } as any);

  /* ---------------- Movimiento del mes */
  const wm = wb.addWorksheet('Movimiento', { views: [{ state: 'frozen', ySplit: 5 }] });
  titulo(wm, `Movimiento de ${per} por cuenta`, 'Saldo al inicio del mes + apartados generados en el mes − liberaciones del mes = saldo actual. Sirve para cuadrar contra los asientos del mes en SFL.');
  const colsM = ['Casa', 'Cuenta', 'Nombre', 'Saldo inicio $', 'Saldo inicio Bs', '+ Apartados del mes $', '+ Apartados del mes Bs', '− Liberaciones del mes $', '− Liberaciones del mes Bs', '= Saldo actual $', '= Saldo actual Bs', 'Asientos de apartado', 'Asientos de liberación'];
  encabezado(wm, 5, colsM);
  let fm = 6;
  const suma = (rs: any[], k: string) => rs.reduce((s, r) => s + num(r[k]), 0);
  for (const c of casas) for (const k of c.cuentas.filter(x => x.gestionada)) {
    const v = c.vig.filter(r => r.cta === k.cuenta), n = c.nuevos.filter(r => r.cta === k.cuenta), l = c.lib.filter(r => r.cta === k.cuenta);
    const iniU = suma(v, 'total_usd') - suma(n, 'total_usd') + suma(l, 'total_usd'), iniV = suma(v, 'total_ves') - suma(n, 'total_ves') + suma(l, 'total_ves');
    wm.getRow(fm).values = [c.codigo, k.cuenta, k.nombre, iniU, iniV, suma(n, 'total_usd'), suma(n, 'total_ves'), suma(l, 'total_usd'), suma(l, 'total_ves'),
      { formula: `D${fm}+F${fm}-H${fm}`, result: suma(v, 'total_usd') }, { formula: `E${fm}+G${fm}-I${fm}`, result: suma(v, 'total_ves') },
      [...new Set(n.map(r => r.asiento_num))].join(', '), [...new Set(l.map(r => r.lib_num).filter(Boolean))].join(', ')];
    fm++;
  }
  [9, 16, 34, 16, 18, 16, 18, 16, 18, 16, 18, 22, 22].forEach((w, i) => { wm.getColumn(i + 1).width = w; });
  for (let i = 4; i <= 11; i++) wm.getColumn(i).numFmt = FMT;

  /* ---------------- Antigüedad */
  const wa = wb.addWorksheet('Antigüedad', { views: [{ state: 'frozen', ySplit: 5 }] });
  titulo(wa, 'Antigüedad del saldo vigente', 'Lo que lleva varios meses apartado es lo primero a revisar: o ya se pagó y falta liberarlo (gasto duplicado en el GyP), o hay que confirmarlo con el área.');
  const tramos: [string, (m: number) => boolean][] = [['Mes actual', m => m <= 0], ['1-2 meses', m => m >= 1 && m <= 2], ['3-6 meses', m => m >= 3 && m <= 6], ['Más de 6 meses', m => m > 6]];
  encabezado(wa, 5, ['Casa', 'Cuenta', 'Nombre', ...tramos.flatMap(([t]) => [t + ' $', t + ' Bs']), 'Apartados con más de 2 meses']);
  let fa = 6;
  for (const c of casas) for (const k of c.cuentas.filter(x => x.gestionada)) {
    const v = c.vig.filter(r => r.cta === k.cuenta);
    if (!v.length) continue;
    const edad = (r: any) => { const m = mesAbs(r.periodo); return m === null ? 0 : mesHoy - m; };
    wa.getRow(fa++).values = [c.codigo, k.cuenta, k.nombre, ...tramos.flatMap(([, f]) => { const x = v.filter(r => f(edad(r))); return [suma(x, 'total_usd'), suma(x, 'total_ves')]; }), v.filter(r => edad(r) > 2).length];
  }
  [9, 16, 34, 14, 17, 14, 17, 14, 17, 14, 17, 14].forEach((w, i) => { wa.getColumn(i + 1).width = w; });
  for (let i = 4; i <= 11; i++) wa.getColumn(i).numFmt = FMT;

  /* ---------------- Vigentes (detalle; las demás hojas suman desde aquí) */
  const wv = wb.addWorksheet('Vigentes', { views: [{ state: 'frozen', ySplit: 4 }] });
  titulo(wv, 'Apartados vigentes · detalle', generado);
  const colsV = ['Casa', 'Cuenta', 'Nombre cuenta', 'ID Registro', 'Área', 'Mes', 'Meses de antigüedad', 'Apartado', 'Referencia', 'Moneda', 'Tipo', 'Total $', 'Total Bs', 'Tasa', 'Origen', 'Factura', 'Marcado ☑', 'Observaciones'];
  encabezado(wv, 4, colsV);
  let fv = 5;
  for (const c of casas) for (const r of c.vig) {
    const m = mesAbs(r.periodo);
    wv.getRow(fv++).values = [c.codigo, r.cta, r.cta_nombre, r.id_registro, r.area, r.periodo, m === null ? null : mesHoy - m, r.codigo, r.referencia,
      r.moneda === 'VES' ? 'Bs' : '$', r.clase === 'INGRESO' ? 'Ingreso' : 'Gasto', num(r.total_usd), num(r.total_ves), r.tasa === null ? null : num(r.tasa),
      r.asiento_num ? 'Asiento ' + r.asiento_num : 'Carga inicial', r.estatus_factura, r.liberar ? 'Sí' : '', r.observaciones];
  }
  wv.autoFilter = { from: { row: 4, column: 1 }, to: { row: finV, column: colsV.length } };
  [9, 16, 30, 15, 16, 9, 10, 26, 38, 8, 9, 15, 18, 12, 20, 12, 10, 40].forEach((w, i) => { wv.getColumn(i + 1).width = w; });
  [12, 13].forEach(i => { wv.getColumn(i).numFmt = FMT; }); wv.getColumn(14).numFmt = '#,##0.0000';

  /* ---------------- Cuentas de gasto (control) */
  const wg = wb.addWorksheet('Cuentas de gasto', { views: [{ state: 'frozen', ySplit: 5 }] });
  titulo(wg, 'Saldo vigente por cuenta de gasto/ingreso', 'Cuánto de lo apartado está en cada cuenta de gasto o ingreso. «Revisar» = alguna línea no está en la cuenta que hoy dice el catálogo para ese apartado.');
  encabezado(wg, 5, ['Casa', 'Cuenta de gasto/ingreso', 'Nombre', 'Cuenta del apartado', 'Apartados', 'Saldo $', 'Saldo Bs', 'Control', 'Apartados a revisar']);
  let fg = 6;
  for (const c of casas) {
    const grupos = new Map<string, any[]>();
    c.gastos.forEach(g => { const k = g.cuenta + '|' + g.cta; grupos.set(k, [...(grupos.get(k) || []), g]); });
    for (const [k, gs] of [...grupos.entries()].sort()) {
      const [cuenta, cta] = k.split('|');
      const malos = [...new Set(gs.filter(g => g.esperada && g.esperada !== g.cuenta).map(g => g.codigo))];
      wg.getRow(fg++).values = [c.codigo, cuenta, c.nombres.get(cuenta) || '', cta, new Set(gs.map(g => g.id_registro)).size,
        Math.abs(gs.reduce((x, g) => x + num(g.usd), 0)), Math.abs(gs.reduce((x, g) => x + num(g.ves), 0)), malos.length ? '✖ Revisar' : '✔', malos.join(', ')];
    }
  }
  [9, 18, 34, 16, 11, 16, 18, 11, 50].forEach((w, i) => { wg.getColumn(i + 1).width = w; });
  [6, 7].forEach(i => { wg.getColumn(i).numFmt = FMT; });
  wg.addConditionalFormatting({ ref: `H6:H${Math.max(fg, 6)}`, rules: [
    { type: 'containsText', operator: 'containsText', text: 'Revisar', priority: 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: ROJO } }, font: { color: { argb: 'FFB3261E' }, bold: true } } }] } as any);

  /* ---------------- Detalle de líneas de gasto (control por apartado) */
  const wd = wb.addWorksheet('Gasto por apartado', { views: [{ state: 'frozen', ySplit: 4 }] });
  titulo(wd, 'Líneas de gasto/ingreso de cada apartado vigente', 'Filtre la columna «¿Cuenta correcta?» en «No» para ver lo que está en una cuenta distinta a la del catálogo.');
  encabezado(wd, 4, ['Casa', 'ID Registro', 'Apartado', 'Área', 'Mes', 'Centro de costo', 'Cuenta de gasto/ingreso', 'Nombre', 'Cuenta según catálogo', '¿Cuenta correcta?', 'Cuenta del apartado', '$', 'Bs', 'Oficina']);
  let fd = 5;
  for (const c of casas) for (const g of c.gastos) {
    wd.getRow(fd++).values = [c.codigo, g.id_registro, g.codigo, g.area, g.periodo, g.cc, g.cuenta, c.nombres.get(g.cuenta) || '', g.esperada || '(no está en el catálogo)',
      !g.esperada ? 'Sin catálogo' : g.esperada === g.cuenta ? 'Sí' : 'No', g.cta, Math.abs(num(g.usd)), Math.abs(num(g.ves)), g.ofi];
  }
  wd.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(fd - 1, 5), column: 14 } };
  [9, 15, 28, 16, 9, 15, 18, 32, 20, 12, 16, 15, 18, 24].forEach((w, i) => { wd.getColumn(i + 1).width = w; });
  [12, 13].forEach(i => { wd.getColumn(i).numFmt = FMT; });
  wd.addConditionalFormatting({ ref: `J5:J${Math.max(fd, 5)}`, rules: [
    { type: 'cellIs', operator: 'equal', formulae: ['"No"'], priority: 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: ROJO } }, font: { color: { argb: 'FFB3261E' }, bold: true } } }] } as any);

  /* ---------------- Por oficina (casas con OFICINAS en su configuración, ej. PRISMA) */
  const conOfi = casas.filter(c => c.ofs.length);
  if (conOfi.length) {
    const wo = wb.addWorksheet('Por oficina', { views: [{ state: 'frozen', ySplit: 4 }] });
    titulo(wo, 'Gasto vigente por oficina', 'Según los 2 primeros dígitos del centro de costo (ej. PRISMA: 01 = recuperación de gastos, 99 = gastos propios). No incluye la cuenta del apartado ni prepagados.');
    const nombresOfi = [...new Set(conOfi.flatMap(c => c.gastos.map(g => g.ofi)))].sort();
    encabezado(wo, 4, ['Casa', 'ID Registro', 'Apartado', 'Mes', 'Cuenta del apartado', ...nombresOfi.map(o => o + ' $'), 'Total $', ...nombresOfi.map(o => o + ' Bs'), 'Total Bs']);
    let fo = 5;
    for (const c of conOfi) {
      const porAp = new Map<string, any>();
      c.gastos.forEach(g => { const x = porAp.get(g.id_registro) || { g, usd: {}, ves: {} }; x.usd[g.ofi] = (x.usd[g.ofi] || 0) + num(g.usd); x.ves[g.ofi] = (x.ves[g.ofi] || 0) + num(g.ves); porAp.set(g.id_registro, x); });
      const ini = fo;
      for (const [idr, x] of [...porAp.entries()].sort()) {
        const us = nombresOfi.map(o => Math.abs(x.usd[o] || 0)), vs = nombresOfi.map(o => Math.abs(x.ves[o] || 0));
        wo.getRow(fo++).values = [c.codigo, idr, x.g.codigo, x.g.periodo, x.g.cta, ...us, us.reduce((a, b) => a + b, 0), ...vs, vs.reduce((a, b) => a + b, 0)];
      }
      const tot = wo.getRow(fo++); tot.values = [c.codigo, 'TOTAL'];
      for (let k = 6; k <= 5 + 2 * (nombresOfi.length + 1); k++) { const L = wo.getColumn(k).letter; tot.getCell(k).value = { formula: `SUM(${L}${ini}:${L}${fo - 2})` } as any; }
      tot.font = { bold: true }; tot.eachCell((cl: any) => { cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS } }; });
    }
    [9, 15, 32, 9, 16].forEach((w, i) => { wo.getColumn(i + 1).width = w; });
    for (let k = 6; k <= 5 + 2 * (nombresOfi.length + 1); k++) { wo.getColumn(k).width = 18; wo.getColumn(k).numFmt = FMT; }
  }

  /* ---------------- Liberados del mes */
  const wl = wb.addWorksheet('Liberados del mes', { views: [{ state: 'frozen', ySplit: 4 }] });
  titulo(wl, `Apartados liberados en ${per}`, generado);
  encabezado(wl, 4, ['Casa', 'Cuenta', 'ID Registro', 'Área', 'Mes original', 'Apartado', 'Referencia', 'Total $', 'Total Bs', 'Asiento de liberación', 'Liberado por', 'Fecha']);
  let fl = 5;
  for (const c of casas) for (const r of c.lib.sort((a, b) => a.cta.localeCompare(b.cta))) {
    wl.getRow(fl++).values = [c.codigo, r.cta, r.id_registro, r.area, r.periodo, r.codigo, r.referencia, num(r.total_usd), num(r.total_ves), r.lib_num || '', r.lib_por, r.lib_fecha ? new Date(r.lib_fecha) : null];
  }
  if (fl === 5) wl.getCell('A5').value = 'No hay liberaciones en el mes.';
  [9, 16, 15, 16, 10, 26, 38, 15, 18, 16, 28, 16].forEach((w, i) => { wl.getColumn(i + 1).width = w; });
  [8, 9].forEach(i => { wl.getColumn(i).numFmt = FMT; }); wl.getColumn(12).numFmt = 'dd/mm/yyyy hh:mm';

  wb.worksheets.forEach((ws: any) => { ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; });
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return { buf, nombre: `Cuadre_Apartados_${per}_${casas.map(c => c.codigo).join('-')}.xlsx` };
}
