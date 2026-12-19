/**
 * Provisión semanal en las dos monedas: cada rubro se provisiona en SU moneda del catálogo (Bs o $).
 * No necesita el script de Google Sheets: arma una casa de prueba en una base PGlite en memoria.
 *   npm run test:provision
 */
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { importarLibro } from '../lib/importar';
import * as P from '../lib/provision';
import * as S from '../lib/servicio';
import type { Q } from '../lib/db';

const esquema = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
let fallas = 0;
const ok = (c: boolean, m: string) => { if (!c) { fallas++; console.log('   ✖ ' + m); } else console.log('   ✔ ' + m); };
const r2 = (x: unknown) => Math.round(Number(x || 0) * 100) / 100;

async function main() {
  const pg = new PGlite(); await pg.exec(esquema);
  const q: Q = async (t, p = []) => (await pg.query(t, p as any[])).rows as any[];
  const H = ['Código', 'Área', 'Tipo', 'Moneda', 'Tasa', 'NIT', 'Razón social', 'Cuenta gasto/ingreso', 'Cuenta contrapartida', 'Regla distribución', 'Código distribución', 'CC único', '% Logística', 'Monto fijo', 'Recurrente (fijo)', 'Obligatorio', 'Liberación', 'Responsable', 'Plantilla referencia', 'Instrucciones', 'Provisión semanal', 'Activo', 'Observaciones'];
  const fila = (o: Record<string, unknown>) => H.map(h => o[h] ?? '');
  const libro = {
    CONFIG: [['Clave', 'Valor'], ['EMPRESA', 'PRISMA'], ['PERIODO', '2026-11-01'], ['SFL_ASIENTO', 'CG00004012'], ['TASA_CORPORATIVA', 52.3], ['TASA_BCV_CIERRE', 51.8], ['CORREOS_CONTABILIDAD', 'conta@prueba.com'], ['SFL_CONTABILIDAD', 'A'], ['SFL_PAQUETE', 'CG'], ['SFL_TIPO_ASIENTO', 'CG'], ['CC_CONTRAPARTIDA', '00.00.000.00'], ['FUENTE_GASTO', 'APARTADOS {PER}'], ['FUENTE_INGRESO', 'APARTADOS {PER}'], ['FUENTE_LIBERACION', 'LIBERACION {PER}'], ['DECIMALES', '4']],
    PLAN_CUENTAS: [['Cuenta', 'Descripción'], ['7.1.3.41.1.900', 'Sistemas'], ['7.1.3.20.1.001', 'Vigilancia'], ['7.1.3.12.1.001', 'Alquileres'], ['2.1.2.09.6.900', 'Apartados']],
    CENTROS_COSTO: [['Centro de Costo', 'Nombre', 'N° Colaboradores', 'Es Logística', 'Participa en distribución'], ['01.01.080.01', 'Administración', 8, 'NO', 'SI'], ['01.01.082.01', 'Sistemas', 5, 'NO', 'SI'], ['01.01.089.01', 'Logística', 12, 'SI', 'SI']],
    DISTRIBUCIONES: [['Código', 'Centro de Costo', '%'], ['DIST_SIS', '01.01.080.01', 0.4], ['DIST_SIS', '01.01.082.01', 0.6]],
    TERCEROS: [['NIT', 'Razón Social'], ['J000000001', 'PROVEEDOR SISTEMAS'], ['J000000003', 'SEGURIDAD']],
    CATALOGO: [H,
      fila({ 'Código': 'SISTEMAS', 'Área': 'FIJOS', 'Tipo': 'GASTO', 'Moneda': 'USD', 'NIT': 'J000000001', 'Cuenta gasto/ingreso': '7.1.3.41.1.900', 'Cuenta contrapartida': '2.1.2.09.6.900', 'Regla distribución': '2-DISTRIBUCIÓN FIJA', 'Código distribución': 'DIST_SIS', 'Recurrente (fijo)': 'SI', 'Obligatorio': 'SI', 'Liberación': 'MANUAL', 'Plantilla referencia': 'SISTEMAS {PER} ${USD}', 'Activo': 'SI' }),
      fila({ 'Código': 'VIGILANCIA', 'Área': 'FIJOS', 'Tipo': 'GASTO', 'Moneda': 'VES', 'NIT': 'J000000003', 'Cuenta gasto/ingreso': '7.1.3.20.1.001', 'Cuenta contrapartida': '2.1.2.09.6.900', 'Regla distribución': '1-UN SOLO CENTRO DE COSTO', 'CC único': '01.01.089.01', 'Recurrente (fijo)': 'SI', 'Obligatorio': 'SI', 'Liberación': 'MANUAL', 'Plantilla referencia': 'VIGILANCIA {PER} Bs {VES}', 'Provisión semanal': 'SI', 'Activo': 'SI' }),
      fila({ 'Código': 'ALQUILER', 'Área': 'FIJOS', 'Tipo': 'GASTO', 'Moneda': 'VES', 'NIT': '', 'Cuenta gasto/ingreso': '7.1.3.12.1.001', 'Cuenta contrapartida': '2.1.2.09.6.900', 'Regla distribución': '1-UN SOLO CENTRO DE COSTO', 'CC único': '01.01.080.01', 'Monto fijo': 8000, 'Provisión semanal': 'SI', 'Activo': 'SI' })],
    RESPONSABLES: [['Área', 'Responsable', 'Correos recordatorio', 'Usuarios del área', 'Días de recordatorio', 'Enviar recordatorio'], ['FIJOS', 'Conta', 'conta@prueba.com', 'conta@prueba.com', 'FIN', 'NO']]
  };
  const imp = await importarLibro(q, libro as any, { movimientos: false, usuario: 'prueba' });
  const eid = imp.empresaId, a: any = { conta: true, areas: [], email: 'prueba@prueba.com' };
  const ins = `INSERT INTO apartados (empresa_id, id_registro, area, periodo, codigo, moneda, total_ves, total_usd) VALUES ($1,$2,'FIJOS','OCT.26',$3,$4,$5,$6)`;
  await q(ins, [eid, 'PRI-2610-0001', 'SISTEMAS', 'USD', 62760, 1200]);
  await q(ins, [eid, 'PRI-2610-0002', 'VIGILANCIA', 'VES', 18000, 344.17]);

  console.log('== Pantalla');
  const p = await P.provisionSemanal(q, eid, a, 1);
  const f = (c: string) => p.filas.find(x => x.codigo === c)!;
  ok(p.filas.length === 3, 'entran SISTEMAS (automático) y los rubros marcados SI, también los de Bs');
  ok(f('SISTEMAS').moneda === 'USD' && r2(f('SISTEMAS').base) === 1200 && r2(f('SISTEMAS').sugerido) === 300, 'SISTEMAS: base $ 1,200 → sugerido $ 300');
  ok(f('VIGILANCIA').moneda === 'VES' && r2(f('VIGILANCIA').base) === 18000 && r2(f('VIGILANCIA').sugerido) === 4500, 'VIGILANCIA (Bs): base Bs 18,000 → sugerido Bs 4,500');
  ok(f('ALQUILER').moneda === 'VES' && r2(f('ALQUILER').base) === 8000 && r2(f('ALQUILER').sugerido) === 2000, 'ALQUILER (Bs) sin apartado previo: parte del monto fijo en Bs (8,000 → 2,000)');

  console.log('== Líneas para SFL');
  const l = await P.lineasSemana(q, eid, a, 1, { SISTEMAS: 300, VIGILANCIA: 4500 });
  ok(!l.errores.length, 'sin errores: ' + l.errores.join(' | '));
  ok(r2(l.totalUSD) === 386.04 && r2(l.totalVES) === 20040, 'totales por moneda: $ 300 y Bs 4,500');
  const sis = l.items.find(x => x.codigo === 'SISTEMAS')!, vig = l.items.find(x => x.codigo === 'VIGILANCIA')!;
  const s = (ls: any[], k: string) => r2(ls.reduce((t, x) => t + x[k], 0));
  ok(s(sis.lineas, 'dUSD') === 300 && s(sis.lineas, 'cUSD') === 300 && s(sis.lineas, 'dVES') === 15540 && s(sis.lineas, 'cVES') === 15540, 'SISTEMAS ($): débitos = créditos = 300 en $ y 0 en Bs');
  ok(sis.lineas.length === 3 && s(sis.lineas.filter(x => x.cc === '01.01.082.01'), 'dUSD') === 180, 'SISTEMAS: reparte 40/60 por centro de costo');
  ok(s(vig.lineas, 'dVES') === 4500 && s(vig.lineas, 'cVES') === 4500 && s(vig.lineas, 'dUSD') === 86.04 && s(vig.lineas, 'cUSD') === 86.04, 'VIGILANCIA (Bs): débitos = créditos = 4,500 en Bs y 0 en $');
  ok(vig.lineas[0].cc === '01.01.089.01' && vig.lineas.length === 2, 'VIGILANCIA: un solo centro de costo + contrapartida');
  ok(!/\{|\$ 300|Bs 4/.test(vig.lineas[0].ref) && vig.lineas[0].ref === 'VIGILANCIA NOV.26', 'la referencia no lleva el monto (para que SFL sume las semanas)');

  console.log('== Cargador y registro');
  const reg = await S.crearAsientos ? await (async () => { let r: any; await pg.transaction(async tx => { const qq: Q = async (t, pr = []) => (await tx.query(t, pr as any[])).rows as any[]; r = await P.registrarSemana(qq, eid, a, 1, { SISTEMAS: 300, VIGILANCIA: 4500 }, '', true); }); return r; })() : null;
  ok(/generado/.test(reg.mensaje) && /\$ 386\.04 \+ Bs 20,040\.00/.test(reg.mensaje), 'mensaje: ' + reg.mensaje);
  const rows = await q('SELECT codigo, moneda, monto_usd, monto_ves FROM provisiones_semanales WHERE empresa_id = $1 ORDER BY codigo', [eid]);
  ok(rows.length === 2 && rows[0].moneda === 'USD' && r2(rows[0].monto_usd) === 300 && r2(rows[0].monto_ves) === 15540, 'se guarda SISTEMAS en USD');
  ok(rows[1].moneda === 'VES' && r2(rows[1].monto_ves) === 4500 && r2(rows[1].monto_usd) === 86.04, 'se guarda VIGILANCIA en Bs');
  const [tot] = await q('SELECT SUM(d_ves) dv, SUM(c_ves) cv, SUM(d_usd) du, SUM(c_usd) cu FROM asiento_lineas');
  ok(r2(tot.dv) === 20040 && r2(tot.cv) === 20040 && r2(tot.du) === 386.04 && r2(tot.cu) === 386.04, 'el cargador SFL cuadra en las dos monedas');
  const p2 = await P.provisionSemanal(q, eid, a, 1);
  const w1 = p2.semanas[0];
  ok(r2(w1.totalUSD) === 386.04 && r2(w1.totalVES) === 20040, 'la pantalla muestra el total de la semana en $ y en Bs');
  ok(r2(p2.filas.find(x => x.codigo === 'VIGILANCIA')!.acumulado) === 4500, 'acumulado de VIGILANCIA en Bs');
  const sa = await P.sinAnular(q, await S.contexto(q, eid));
  ok(sa.length === 1 && r2(sa[0].usd) === 386.04 && r2(sa[0].ves) === 20040, 'avisa que falta anular: $ 300 y Bs 4,500');

  console.log('== Reverso en el apartado del mes');
  await q(`INSERT INTO config (empresa_id, clave, valor) VALUES ($1,'PROV_SEM_REVERSO','SI') ON CONFLICT (empresa_id, clave) DO UPDATE SET valor = 'SI'`, [eid]);
  const rev = await P.reversoDelMes(q, await S.contexto(q, eid));
  ok(rev.aps.length === 2 && r2(rev.total) === 386.04 && r2(rev.totalVES) === 20040, 'reverso por $ 300 y Bs 4,500');
  const rv = rev.aps.find(x => x.id.startsWith('VIGILANCIA'))!;
  ok(rv.moneda === 'VES' && r2(rv.totalVES) === 4500, 'el reverso de VIGILANCIA queda en Bs');
  ok(s(rv.lineas, 'cVES') === 4500 && s(rv.lineas, 'dVES') === 4500 && rv.lineas.some(x => x.cc === '01.01.089.01' && x.cVES === 4500) && rv.lineas.some(x => /^2\./.test(x.cuenta) && x.dVES === 4500), 'invierte cada línea en Bs (crédito al gasto, débito al apartado)');

  const pSemana2 = await P.provisionSemanal(q, eid, a, 2);
  ok(pSemana2.filas.find(x => x.codigo === 'SISTEMAS')!.sugerido === 600, 'Semana 2 acumula 50%');
  const [registro] = await q('SELECT id FROM provisiones_semanales WHERE empresa_id=$1 AND semana=1 ORDER BY id LIMIT 1',[eid]);
  await P.confirmarSemana(q, eid, a, 1, Number(registro.id));
  await P.anularSemana(q, eid, a, 1, 'ANU-1', Number(registro.id));
  ok((await P.reversoDelMes(q, await S.contexto(q, eid))).aps.length === 0, 'No reversa lo anulado');
  const historico = await P.lineasSemana(q, eid, a, 1, {}, { tasaCorp: 100, tasaBcv: 100 });
  ok(historico.totalVES === 20040, 'Vista histórica conserva tasas originales');
  console.log('== Correo de los lunes');
  const c = await P.correoSemanal(q, eid, 'https://app.prueba', true);
  const [m] = await q('SELECT asunto, html FROM correos_salida ORDER BY id DESC LIMIT 1');
  ok(c.enviado && /Bs 6,500\.00/.test(m.asunto) && /\$ 300\.00/.test(m.asunto), 'asunto: ' + m.asunto);
  ok(/Moneda/.test(m.html) && /VIGILANCIA/.test(m.html), 'el correo trae la columna Moneda');

  console.log(fallas ? `\n✖ ${fallas} falla(s)` : '\n✔ Todo correcto');
  process.exit(fallas ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
