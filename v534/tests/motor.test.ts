/**
 * Compara la app nueva con el script de Google Sheets (v3) usando los mismos libros:
 * mismos montos cargados → el apartado y la liberación deben dar las mismas líneas al céntimo.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { PGlite } from '@electric-sql/pglite';
import { importarLibro } from '../lib/importar';
import * as S from '../lib/servicio';
import type { Q } from '../lib/db';

const require = createRequire(import.meta.url);
// Carpeta del script de Google Sheets (v3) con mock.js y los libro_*.json de prueba
const V3 = (process.env.V3_DIR || new URL('../../v3/', import.meta.url).pathname).replace(/\/?$/, '/');
const { cargar } = require(V3 + 'mock.js');
const esquema = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');

const monto = (cod: string, cc = '') => { let h = 0; for (const ch of cod + '|' + cc) h = (h * 31 + ch.charCodeAt(0)) % 99991; return 500 + (h % 9000) + (h % 100) / 100; };
const r2 = (x: unknown) => Math.round(Number(x || 0) * 100) / 100;
let fallas = 0;
const ok = (c: boolean, m: string) => { if (!c) { fallas++; console.log('   ✖ ' + m); } };

async function casa(emp: string) {
  const pg = new PGlite(); await pg.exec(esquema);
  const q: Q = async (t, p = []) => (await pg.query(t, p as any[])).rows as any[];
  const libro = JSON.parse(fs.readFileSync(V3 + 'libro_' + emp + '.json', 'utf8'));
  // ---- Google Sheets (script v3 en el simulador)
  const gs = cargar(V3 + 'libro_' + emp + '.json');
  const setCfg = (k: string, v: unknown) => { const i = gs.sheets.CONFIG.d.findIndex((r: any) => r[0] === k); gs.sheets.CONFIG.set(i + 1, 2, v); };
  const hoy = new Date(); const per = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  setCfg('TASA_CORPORATIVA', 1000); setCfg('TASA_BCV_CIERRE', 889.5754); setCfg('SFL_ASIENTO', 'CG00005000'); setCfg('PERIODO', per);
  // ---- App nueva (mismo libro)
  libro.CONFIG = libro.CONFIG.map((r: any[]) => r[0] === 'TASA_CORPORATIVA' ? [r[0], 1000] : r[0] === 'TASA_BCV_CIERRE' ? [r[0], 889.5754] : r[0] === 'SFL_ASIENTO' ? [r[0], 'CG00005000'] : r[0] === 'PERIODO' ? [r[0], per.toISOString()] : r);
  const imp = await importarLibro(q, libro, { movimientos: true, usuario: 'prueba' });
  const eid = imp.empresaId;
  console.log(`== ${emp}: importado ${JSON.stringify(imp.conteo)}${imp.avisos.length ? ' · avisos ' + imp.avisos.length : ''}`);

  // Preparar el mes en ambos
  gs.sb.prepararMes_(gs.sb.contexto_(false));
  await S.prepararMes(q, eid, 'prueba');
  // Llenar montos idénticos (por código y centro de costo)
  for (const hoja of ['CARGA_FIJOS', 'CARGA_FIJOS_OPERACIONAL', 'CARGA_INTERESES', 'CARGA_PERSONAL', 'CARGA_FLETES']) {
    const t = gs.sb.leerTabla_(hoja), cM = t.headers.indexOf('Monto') + 1, cN = t.headers.indexOf('NIT proveedor') + 1;
    t.rows.forEach((r: any) => {
      if (!r['Apartado'] || r['Monto'] !== '') return;
      t.sheet.getRange(r._row, cM).setValue(monto(String(r['Apartado']), String(r['Centro de Costo'] || '')));
    });
    if (cN > 0) t.rows.forEach((r: any) => { if (r['Apartado'] && !r['NIT proveedor']) t.sheet.getRange(r._row, cN).setValue(Object.keys(gs.sb.contexto_(false).terceros)[0]); });
  }
  const ter0 = (await q('SELECT nit FROM terceros WHERE empresa_id = $1', [eid]))[0]?.nit;
  for (const c of await q('SELECT id, codigo, cc, area, nit FROM cargas WHERE empresa_id = $1 AND monto IS NULL', [eid])) await q('UPDATE cargas SET monto = $2 WHERE id = $1', [c.id, monto(c.codigo, c.cc)]);
  await q("UPDATE cargas SET nit = $2 WHERE empresa_id = $1 AND area = 'FLETES' AND nit = ''", [eid, ter0]);

  // Generar el apartado en ambos
  const ctxGs = gs.sb.contexto_(true);
  const res = gs.sb.procesarCarga_(ctxGs);
  if (res.errores.length) console.log('   (GS) errores:', res.errores.slice(0, 3));
  const num = gs.sb.numerosAsiento_(ctxGs, res.apartados);
  gs.sb.ejecutarApartado_(ctxGs, res, num);
  const lGs = gs.sb.leerTabla_('ASIENTO_APARTADO').rows;
  const pv = await S.previaApartado(q, eid);
  if (pv.errores.length) console.log('   (app) errores:', pv.errores.slice(0, 3));
  const gen = await S.generarApartado(q, eid, 'prueba');
  const lApp = await q('SELECT l.* FROM asiento_lineas l JOIN asientos s ON s.id = l.asiento_id WHERE s.empresa_id = $1 AND s.tipo = $2 ORDER BY l.consecutivo', [eid, 'APARTADO']);
  const clave = (o: any) => [o.apartado, o.cc, o.cuenta, o.nit, o.fuente, o.ref, r2(o.dv), r2(o.du), r2(o.cv), r2(o.cu)].join('|');
  const A = lGs.map((r: any) => clave({ apartado: r['Apartado'], cc: r['Centro De Costo'], cuenta: r['Cuenta Contable'], nit: r['Nit'], fuente: r['Fuente'], ref: r['Referencia'], dv: r['Débito Local'], du: r['Débito Dólar'], cv: r['Crédito Local'], cu: r['Crédito Dólar'] })).sort();
  const B = lApp.map((r: any) => clave({ apartado: r.codigo, cc: r.cc, cuenta: r.cuenta, nit: r.nit, fuente: r.fuente, ref: r.referencia, dv: r.d_ves, du: r.d_usd, cv: r.c_ves, cu: r.c_usd })).sort();
  const iguales = A.filter((x: string, i: number) => x === B[i]).length;
  console.log(`   Apartado: script ${res.apartados.length} apartados / ${A.length} líneas · app ${gen.mensaje}`);
  console.log(`   Líneas idénticas al céntimo: ${iguales}/${A.length}`);
  ok(A.length === B.length && iguales === A.length, emp + ': el apartado no coincide');
  if (iguales !== A.length) { const d = A.findIndex((x: string, i: number) => x !== B[i]); console.log('     script:', A[d], '\n     app   :', B[d]); }
  const [cfgA] = await q("SELECT valor FROM config WHERE empresa_id = $1 AND clave = 'SFL_ASIENTO'", [eid]);
  ok(cfgA.valor === 'CG00005001', 'el número de asiento no subió');

  // Liberación: marcar en ambos los vigentes del mes anterior importados + 3 recién generados
  const vigGs = gs.sb.leerTabla_('APARTADOS_VIGENTES');
  const ids = vigGs.rows.filter((r: any) => r['ID Registro']).map((r: any) => String(r['ID Registro']));
  const elegidos = ids.filter((_: string, i: number) => i % 3 === 0);
  // Los ID nuevos difieren (script: prefijo + mes; app: igual) → se comparan por código + período
  const cLib = vigGs.headers.indexOf('Liberar') + 1;
  vigGs.rows.forEach((r: any) => { if (elegidos.indexOf(String(r['ID Registro'])) >= 0) vigGs.sheet.getRange(r._row, cLib).setValue(true); });
  const marcaApp = await q("SELECT id_registro, codigo, periodo FROM apartados WHERE empresa_id = $1 AND estado = 'VIGENTE'", [eid]);
  const llaves = new Set(vigGs.rows.filter((r: any) => elegidos.indexOf(String(r['ID Registro'])) >= 0).map((r: any) => r['Apartado'] + '|' + gs.sb.etiqueta_(r['Período']) + '|' + r['ID Registro']));
  const acc = { email: 'prueba', conta: true, areas: S.AREAS.map(a => a.area) };
  await S.marcar(q, eid, acc, marcaApp.filter(r => llaves.has(r.codigo + '|' + r.periodo + '|' + r.id_registro)).map(r => ({ id: r.id_registro, liberar: true })));
  const prep = gs.sb.prepararLiberacion_(gs.sb.contexto_(false), (r: any) => r['Liberar'] === true);
  gs.sb.ejecutarLiberacion_(gs.sb.contexto_(false), prep, gs.sb.numerosAsiento_(gs.sb.contexto_(false), prep.aps), 'prueba');
  const lib = await S.liberar(q, eid, acc);
  const LG = gs.sb.leerTabla_('ASIENTO_LIBERACION').rows.map((r: any) => clave({ apartado: r['Apartado'], cc: r['Centro De Costo'], cuenta: r['Cuenta Contable'], nit: r['Nit'], fuente: r['Fuente'], ref: r['Referencia'], dv: r['Débito Local'], du: r['Débito Dólar'], cv: r['Crédito Local'], cu: r['Crédito Dólar'] })).sort();
  const LA = (await q('SELECT l.* FROM asiento_lineas l JOIN asientos s ON s.id = l.asiento_id WHERE s.empresa_id = $1 AND s.tipo = $2', [eid, 'LIBERACION']))
    .map((r: any) => clave({ apartado: r.codigo, cc: r.cc, cuenta: r.cuenta, nit: r.nit, fuente: r.fuente, ref: r.referencia, dv: r.d_ves, du: r.d_usd, cv: r.c_ves, cu: r.c_usd })).sort();
  const igualesL = LG.filter((x: string, i: number) => x === LA[i]).length;
  console.log(`   Liberación: script ${prep.aps.length} apartados / ${LG.length} líneas · app ${lib.mensaje}`);
  console.log(`   Líneas idénticas al céntimo: ${igualesL}/${LG.length}`);
  ok(LG.length === LA.length && igualesL === LG.length, emp + ': la liberación no coincide');
  const [quedan] = await q("SELECT COUNT(*)::int AS n FROM apartados WHERE empresa_id = $1 AND estado = 'VIGENTE'", [eid]);
  ok(quedan.n === gs.sb.leerTabla_('APARTADOS_VIGENTES').rows.filter((r: any) => r['ID Registro']).length, 'vigentes distintos tras liberar');
  const [cola] = await q('SELECT COUNT(*)::int AS n FROM correos_salida WHERE empresa_id = $1', [eid]);
  ok(cola.n === 2, 'deben quedar 2 correos con cargador en cola');
  await pg.close();
}

(async () => {
  for (const emp of ['FEBECA', 'BEVAL', 'SILLACA', 'PRISMA']) await casa(emp);
  console.log(fallas ? `\n✖ ${fallas} diferencia(s)` : '\n✔ La app nueva da exactamente lo mismo que el script en las 4 casas.');
  process.exit(fallas ? 1 : 0);
})();
