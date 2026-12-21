/**
 * Operaciones del sistema de apartados sobre la base de datos.
 * Misma lógica del script de Google Sheets: carga por área → apartado → vigentes → liberación → cargador SFL.
 */
import type { Q } from './db';
import {
  Ctx, Fila, Apartado, Linea, construirApartado, construirLiberacion, grupoArchivo, areaDe, reglaDe, resumen, reglasMixtas, repartoMixto
} from './motor';
import {
  num, esSi, listaCorreos, etiquetaFecha, MESES, redondear, fechaISO, ahoraCaracas, iso, obligatorioEnMes, liberacionAutomatica,
  tocaHoy, siguienteNumero, fmtMiles, esc, prefijoEmpresa, compensaConPago, leerOficinas, oficinaDe } from './util';

export const AREAS = [
  { area: 'FIJOS', porCC: false, nit: false },
  { area: 'FIJOS OPERACIONAL', porCC: false, nit: false },
  { area: 'TESORERIA', porCC: false, nit: false },   // antes INTERESES
  { area: 'PERSONAL', porCC: true, nit: false },
  { area: 'FLETES', porCC: false, nit: true },
  // Opcional: solo aparece en las casas que tengan algún apartado de esta área en su catálogo (ej. REBATE en FEBECA y SILLACA).
  { area: 'REBATE', porCC: false, nit: false, opcional: true }
] as { area: string; porCC: boolean; nit: boolean; opcional?: boolean }[];
export const tabDe = (area: string) => {
  const t = AREAS.find(x => x.area === area);
  if (!t) throw new Error('Área desconocida: ' + area);
  return t;
};
const DEF: Record<string, string> = {
  FUENTE_GASTO: 'APARTADO {PER}', FUENTE_INGRESO: 'APARTADOS {PER}', FUENTE_LIBERACION: 'LIBERACION {PER}',
  SFL_PAQUETE: 'CG', SFL_TIPO_ASIENTO: 'CG', SFL_CONTABILIDAD: 'A', SEPARAR_INGRESOS: 'NO', DECIMALES: '4', CC_CONTRAPARTIDA: '00.00.000.00'
};

/* ================================================================ contexto */
export async function empresaPorCodigo(q: Q, codigo: string): Promise<{ id: number; codigo: string; prefijo: string }> {
  const [e] = await q('SELECT id, codigo, prefijo FROM empresas WHERE codigo = $1 AND activo', [String(codigo || '').toUpperCase()]);
  if (!e) throw new Error('Casa no registrada: ' + codigo);
  return e;
}

export async function contexto(q: Q, empresaId: number, exigirTasas = false, soloMaestros = false): Promise<Ctx> {
  const [e] = await q('SELECT id, codigo, prefijo FROM empresas WHERE id = $1', [empresaId]);
  if (!e) throw new Error('Casa no encontrada.');
  const cfg: Record<string, string> = {};
  (await q('SELECT clave, valor FROM config WHERE empresa_id = $1', [empresaId])).forEach(r => { cfg[r.clave] = r.valor; });
  Object.keys(DEF).forEach(k => { if (cfg[k] === undefined || cfg[k] === '') cfg[k] = DEF[k]; });
  const fecha = fechaISO(cfg.PERIODO) || (soloMaestros ? new Date(2000, 0, 1) : null);
  if (!fecha) throw new Error(e.codigo + ': falta el mes del asiento (PERIODO).');
  const ctx: Ctx = {
    empresaId, empresa: e.codigo, prefijo: e.prefijo || prefijoEmpresa(e.codigo), cfg, periodo: fecha,
    per: etiquetaFecha(fecha), perAnt: etiquetaFecha(new Date(fecha.getFullYear(), fecha.getMonth() - 1, 1)),
    prefijoId: (e.prefijo || prefijoEmpresa(e.codigo)) + '-' + String(fecha.getFullYear()).slice(-2) + String(fecha.getMonth() + 1).padStart(2, '0') + '-',
    tasaCorp: num(cfg.TASA_CORPORATIVA), tasaBcv: num(cfg.TASA_BCV_CIERRE),
    dec: cfg.DECIMALES === '' ? 4 : num(cfg.DECIMALES), ccContra: String(cfg.CC_CONTRAPARTIDA).trim(),
    terceros: {}, cuentas: {}, cat: {}, ccs: [], ccValido: {}, ccLogistica: null, dist: {},
    correosCargador: listaCorreos(cfg.CORREOS_CARGADOR), correosContabilidad: listaCorreos(cfg.CORREOS_CONTABILIDAD)
  };
  if (exigirTasas && (!(ctx.tasaCorp > 0) || !(ctx.tasaBcv > 0))) throw new Error(e.codigo + ': ingrese la tasa corporativa y la tasa BCV del mes.');
  const [ter, ctas, cat, ccs, dist] = await Promise.all([
    q('SELECT nit, razon_social FROM terceros WHERE empresa_id = $1', [empresaId]),
    q('SELECT cuenta, descripcion FROM plan_cuentas WHERE empresa_id = $1', [empresaId]),
    q('SELECT codigo, datos FROM catalogo WHERE empresa_id = $1', [empresaId]),
    q('SELECT cc, colaboradores, es_logistica, participa FROM centros_costo WHERE empresa_id = $1 ORDER BY orden, cc', [empresaId]),
    q('SELECT codigo, cc, pct FROM distribuciones WHERE empresa_id = $1 ORDER BY orden', [empresaId])
  ]);
  ter.forEach(r => { ctx.terceros[r.nit] = r.razon_social; });
  ctas.forEach(r => { ctx.cuentas[r.cuenta] = r.descripcion; });
  cat.forEach(r => { ctx.cat[r.codigo] = typeof r.datos === 'string' ? JSON.parse(r.datos) : r.datos; });
  ccs.forEach(r => {
    const o = { cc: r.cc, colab: num(r.colaboradores), esLog: !!r.es_logistica, participa: !!r.participa };
    ctx.ccs.push(o); ctx.ccValido[r.cc] = true; if (o.esLog) ctx.ccLogistica = r.cc;
  });
  dist.forEach(r => { (ctx.dist[r.codigo] = ctx.dist[r.codigo] || []).push({ cc: r.cc, pct: num(r.pct) }); });
  for(const [codigo,regla] of Object.entries(reglasMixtas(cfg))){
    // Una colisión con un perfil fijo importado se bloquea; jamás se cambia su reparto implícitamente.
    try{ctx.dist[codigo]=Object.prototype.hasOwnProperty.call(ctx.dist,codigo)?[]:repartoMixto(ctx,regla);}catch{ctx.dist[codigo]=[];}
  }

  return ctx;
}

/* ================================================================ permisos */
export interface Acceso { email: string; conta: boolean; areas: string[]; adminUnidad?: boolean; unidad?: string; preparada?: boolean }
import { esAdministrador } from './admins';
import { permisoUnidad } from './unidades';
export { esAdministrador };

export async function acceso(q: Q, empresaId: number, email: string): Promise<Acceso> {
  email = email.toLowerCase();
  const p = await permisoUnidad(q, empresaId, email);
  if (p.rol === 'DENEGADO') return { email, conta:false, areas:[], unidad:p.unidad, preparada:p.preparada };
  const [c] = await q("SELECT valor FROM config WHERE empresa_id = $1 AND clave = 'CORREOS_CONTABILIDAD'", [empresaId]);
  const conta = ['CORPORATIVO','ADMIN','CONTABILIDAD'].includes(p.rol) || (p.rol === 'LEGADO' && listaCorreos(c?.valor).indexOf(email) >= 0);
  const resp = await q('SELECT area, correos, usuarios FROM responsables WHERE empresa_id = $1', [empresaId]);
  const mias = resp.filter(r => listaCorreos(r.usuarios).concat(listaCorreos(r.correos)).indexOf(email) >= 0).map(r => r.area);
  const conCat = (await q('SELECT DISTINCT UPPER(TRIM(area)) AS area FROM catalogo WHERE empresa_id = $1', [empresaId])).map(r => r.area);
  const [oc] = await q("SELECT valor FROM config WHERE empresa_id = $1 AND clave = 'AREAS_OCULTAS'", [empresaId]);
  const ocultas = String(oc?.valor || '').toUpperCase().split(/[,;]+/).map(x => x.trim()).filter(Boolean);
  const visibles = AREAS.filter(t => (!t.opcional || conCat.indexOf(t.area) >= 0) && ocultas.indexOf(t.area) < 0).map(t => t.area);
  return { email, conta, areas: conta ? visibles : visibles.filter(a => mias.indexOf(a) >= 0), adminUnidad: ['CORPORATIVO','ADMIN'].includes(p.rol), unidad:p.unidad, preparada:p.preparada };
}
export function exigirConta(a: Acceso) { if (!a.conta) throw new Error('Esta acción es solo para Contabilidad.'); }
export function exigirArea(a: Acceso, area: string) { if (!a.conta && a.areas.indexOf(area) < 0) throw new Error('No tiene acceso al área ' + area + '.'); }

/** Casas en las que el usuario puede trabajar. */
export async function misEmpresas(q: Q, email: string) {
  const es = await q('SELECT id, codigo FROM empresas WHERE activo ORDER BY id');
  const out: { empresa: string; conta: boolean; areas: string[]; unidad?: string; preparada?: boolean; adminUnidad?: boolean }[] = [];
  for (const e of es) {
    const a = await acceso(q, e.id, email);
    if (a.conta || a.areas.length) out.push({ empresa: e.codigo, conta: a.conta, areas: a.areas, unidad:a.unidad, preparada:a.preparada, adminUnidad:a.adminUnidad });
  }
  return out;
}

export async function bitacora(q: Q, empresaId: number | null, usuario: string, accion: string, detalle: string) {
  await q('INSERT INTO bitacora (empresa_id, usuario, accion, detalle) VALUES ($1,$2,$3,$4)', [empresaId, usuario, accion, detalle.substring(0, 4000)]);
}

/* ================================================================ inicio */
async function gestionadosDelMes(q: Q, empresaId: number, per: string): Promise<Record<string, boolean>> {
  const h: Record<string, boolean> = {};
  (await q('SELECT codigo FROM apartados WHERE empresa_id = $1 AND periodo = $2', [empresaId, per])).forEach(r => { h[r.codigo] = true; });
  (await q('SELECT codigo FROM historial_cargas WHERE empresa_id = $1 AND periodo = $2', [empresaId, per])).forEach(r => { h[r.codigo] = true; });
  return h;
}

export async function inicio(q: Q, empresaId: number, a: Acceso) {
  const [e] = await q('SELECT codigo FROM empresas WHERE id=$1', [empresaId]);
  const cfg: Record<string,string> = {};
  (await q('SELECT clave, valor FROM config WHERE empresa_id=$1',[empresaId])).forEach(r=>{cfg[r.clave]=r.valor;});
  if (!fechaISO(cfg.PERIODO)) return {empresa:e.codigo, per:'', hoy:etiquetaFecha(ahoraCaracas()), conta:a.conta, misAreas:a.areas, tasaCorp:num(cfg.TASA_CORPORATIVA), tasaBcv:num(cfg.TASA_BCV_CIERRE), asiento:cfg.SFL_ASIENTO || '', periodoISO:'', areas:[]};
  const ctx = await contexto(q, empresaId);
  // El período de trabajo lo determina «Mes del asiento» en Datos del mes,
  // no el calendario del servidor. La fecha actual se conserva solo como referencia visual.
  const hoyD = ahoraCaracas(), hoy = etiquetaFecha(hoyD);
  const fechaTrabajo = ctx.periodo, perTrabajo = ctx.per;
  const hechos = await gestionadosDelMes(q, empresaId, perTrabajo);
  const cargas = await q("SELECT area, codigo, monto FROM cargas WHERE empresa_id = $1 AND estado <> 'ANULADO'", [empresaId]);
  const vig = await q("SELECT area, codigo, total_ves, total_usd, liberar FROM apartados WHERE empresa_id = $1 AND estado = 'VIGENTE'", [empresaId]);
  const areas = AREAS.filter(t => a.areas.indexOf(t.area) >= 0).map(t => {
    const conMonto: Record<string, boolean> = {};
    cargas.filter(c => c.area === t.area && c.monto !== null).forEach(c => { conMonto[c.codigo] = true; });
    const oblig = Object.keys(ctx.cat).filter(c => areaDe(ctx.cat[c]) === t.area && esSi(ctx.cat[c]['Activo']) && obligatorioEnMes(ctx.cat[c], fechaTrabajo));
    const v = vig.filter(x => x.area === t.area);
    return {
      area: t.area, obligatorios: oblig.length, faltan: oblig.filter(c => !hechos[c] && !conMonto[c]).sort(), listos: Object.keys(conMonto).length,
      vigentes: v.length, usd: v.reduce((s, x) => s + num(x.total_usd), 0), ves: v.reduce((s, x) => s + num(x.total_ves), 0), marcados: v.filter(x => x.liberar).length
    };
  });
  return {
    empresa: ctx.empresa, per: ctx.per, hoy, conta: a.conta, misAreas: a.areas, tasaCorp: ctx.tasaCorp, tasaBcv: ctx.tasaBcv,
    asiento: String(ctx.cfg.SFL_ASIENTO || ''), periodoISO: iso(ctx.periodo).slice(0, 7), areas
  };
}

/** Bitácora de cambios de la casa (solo Contabilidad), con filtros: fechas, usuario, acción y texto libre. */
export async function leerBitacora(q: Q, empresaId: number, a: Acceso, f: { desde?: string; hasta?: string; usuario?: string; accion?: string; texto?: string; limite?: number } = {}) {
  exigirConta(a);
  const w = ['empresa_id = $1'], v: unknown[] = [empresaId];
  const add = (cond: string, val: unknown) => { v.push(val); w.push(cond.replace('?', '$' + v.length)); };
  if (f.desde) add("fecha >= (?::date AT TIME ZONE 'America/Caracas')", f.desde);
  if (f.hasta) add("fecha < ((?::date + 1) AT TIME ZONE 'America/Caracas')", f.hasta);
  if (f.usuario) add('usuario = ?', f.usuario);
  if (f.accion) add('accion = ?', f.accion);
  if (f.texto) { v.push('%' + f.texto + '%'); w.push(`(detalle ILIKE $${v.length} OR accion ILIKE $${v.length})`); }
  const lim = Math.min(Math.max(num(f.limite) || 300, 1), 2000);
  const filas = await q(`SELECT fecha, usuario, accion, detalle FROM bitacora WHERE ${w.join(' AND ')} ORDER BY fecha DESC, id DESC LIMIT ${lim}`, v);
  const usuarios = (await q('SELECT DISTINCT usuario FROM bitacora WHERE empresa_id = $1 ORDER BY 1', [empresaId])).map(r => r.usuario);
  const acciones = (await q('SELECT DISTINCT accion FROM bitacora WHERE empresa_id = $1 ORDER BY 1', [empresaId])).map(r => r.accion);
  return { filas: filas.map(b => ({ t: new Date(b.fecha).getTime(), usuario: b.usuario, accion: b.accion, detalle: String(b.detalle) })), usuarios, acciones, limite: lim };
}

/* ================================================================ carga por área */
export async function carga(q: Q, empresaId: number, a: Acceso, area: string) {
  exigirArea(a, area);
  const ctx = await contexto(q, empresaId), tab = tabDe(area), fechaTrabajo = ctx.periodo;
  const filas = await q('SELECT id, codigo, cc, nit, monto, monto_ves, monto_usd, ref_manual, cuenta_manual, observaciones, sugerencia_fijo, monto_adicional, estado FROM cargas WHERE empresa_id = $1 AND area = $2 ORDER BY orden, id', [empresaId, area]);
  const opciones = Object.keys(ctx.cat).filter(c => areaDe(ctx.cat[c]) === area && esSi(ctx.cat[c]['Activo'])).sort().map(c => {
    const it = ctx.cat[c];
    return { cod: c, moneda: String(it['Moneda'] || ''), cuenta: String(it['Descripción cuenta'] || '') || ctx.cuentas[String(it['Cuenta gasto/ingreso'] || '').trim()] || '', oblig: obligatorioEnMes(it, fechaTrabajo), fijo: esSi(it['Recurrente (fijo)']),
      dobleMoneda: esSi(it['Registro doble moneda']), regla: reglaDe(it), instr: String(it['Instrucciones'] || ''), cuentaAdicional: String(it['Cuenta línea adicional'] || ''), etiquetaAdicional: String(it['Etiqueta línea adicional'] || 'Retenciones HCM'), acum: esSi(it['Acumula en el ejercicio']), ant: null as number | null, vigente: null as number | null };
  });
  // Referencia para el área: lo apartado el mes anterior (en la moneda del apartado), total y por centro de costo, y el saldo vigente hoy.
  const perAnt = ctx.perAnt, cods = [...new Set(filas.map(f => f.codigo).concat(opciones.map(o => o.cod)))];
  const ant: Record<string, { usd: number; ves: number; cc: Record<string, { usd: number; ves: number }> }> = {}, vig: Record<string, { usd: number; ves: number }> = {};
  if (cods.length) {
    (await q(`SELECT codigo, SUM(total_usd) usd, SUM(total_ves) ves FROM apartados WHERE empresa_id = $1 AND periodo = $2 AND estado <> 'ANULADO' AND codigo = ANY($3) GROUP BY codigo`, [empresaId, perAnt, cods]))
      .forEach(r => { ant[r.codigo] = { usd: num(r.usd), ves: num(r.ves), cc: {} }; });
    (await q(`SELECT a.codigo, l.cc, SUM(ABS(l.d_usd - l.c_usd)) usd, SUM(ABS(l.d_ves - l.c_ves)) ves FROM apartados a JOIN lineas l ON l.apartado_id = a.id
      WHERE a.empresa_id = $1 AND a.periodo = $2 AND a.estado <> 'ANULADO' AND a.codigo = ANY($3) AND l.cuenta !~ '^[12]\\.' AND l.cc <> '' GROUP BY 1, 2`, [empresaId, perAnt, cods]))
      .forEach(r => { if (ant[r.codigo]) ant[r.codigo].cc[r.cc] = { usd: num(r.usd), ves: num(r.ves) }; });
    (await q(`SELECT codigo, SUM(total_usd) usd, SUM(total_ves) ves FROM apartados WHERE empresa_id = $1 AND estado = 'VIGENTE' AND codigo = ANY($2) GROUP BY codigo`, [empresaId, cods]))
      .forEach(r => { vig[r.codigo] = { usd: num(r.usd), ves: num(r.ves) }; });
  }
  const enMon = (cod: string, x?: { usd: number; ves: number }) => x ? (String(ctx.cat[cod]?.['Moneda'] || '').toUpperCase() === 'VES' ? x.ves : x.usd) : null;
  const refAnt = (cod: string, cc: string) => { const x = ant[cod]; if (!x) return null; return cc && Object.keys(x.cc).length ? enMon(cod, x.cc[cc] || { usd: 0, ves: 0 }) : enMon(cod, x); };
  opciones.forEach(o => { o.ant = enMon(o.cod, ant[o.cod]); o.vigente = enMon(o.cod, vig[o.cod]); });
  return {
    area, porCC: tab.porCC, nit: tab.nit, conta: a.conta, opciones, perAnt,
    filas: filas.map(f => ({ id: f.id, codigo: f.codigo, cc: f.cc, r4: !!ctx.cat[f.codigo] && reglaDe(ctx.cat[f.codigo]) === 4,
      ant: refAnt(f.codigo, f.cc), antTotal: enMon(f.codigo, ant[f.codigo]), vigente: enMon(f.codigo, vig[f.codigo]), acum: esSi(ctx.cat[f.codigo]?.['Acumula en el ejercicio']), nit: f.nit, monto: f.monto === null ? '' : num(f.monto), monto_ves: f.monto_ves === null ? '' : num(f.monto_ves), monto_usd: f.monto_usd === null ? '' : num(f.monto_usd), ref_manual: f.ref_manual,
      cuenta_manual: f.cuenta_manual, observaciones: f.observaciones, monto_adicional: f.monto_adicional === null ? '' : num(f.monto_adicional), sugerenciaFijo: f.sugerencia_fijo === null ? null : num(f.sugerencia_fijo), estado: f.estado, obligatorio: obligatorioEnMes(ctx.cat[f.codigo], fechaTrabajo) })),
    ccs: ctx.ccs.map(c => c.cc),
    ccsInfo: (tab.porCC || opciones.some(o => o.regla === 4)) ? (await q('SELECT cc, descripcion, participa FROM centros_costo WHERE empresa_id = $1 ORDER BY orden, cc', [empresaId])).map(c => ({ cc: c.cc, nombre: c.descripcion, participa: !!c.participa })) : [],
    terceros: tab.nit ? Object.keys(ctx.terceros).sort().map(n => ({ nit: n, nombre: ctx.terceros[n] })) : []
  };
}

export interface CambioCarga {
  id: number | null; original?: string; borrar?: boolean;
  valores: Partial<{ codigo: string; cc: string; nit: string; monto: number | string | null; monto_ves: number | string | null; monto_usd: number | string | null; ref_manual: string; cuenta_manual: string; observaciones: string; monto_adicional: number | string | null; estado: string }>;
}

export async function guardarCarga(q: Q, empresaId: number, a: Acceso, area: string, cambios: CambioCarga[]) {
  exigirArea(a, area);
  const ctx = await contexto(q, empresaId), tab = tabDe(area), fechaTrabajo = ctx.periodo;
  const validos: Record<string, boolean> = {};
  Object.keys(ctx.cat).forEach(c => { if (areaDe(ctx.cat[c]) === area && esSi(ctx.cat[c]['Activo'])) validos[c] = true; });
  const actuales: Record<number, any> = {};
  (await q('SELECT id, codigo, cc, monto FROM cargas WHERE empresa_id = $1 AND area = $2', [empresaId, area])).forEach(r => { actuales[r.id] = r; });
  const [mx] = await q('SELECT COALESCE(MAX(orden), 0) AS m FROM cargas WHERE empresa_id = $1 AND area = $2', [empresaId, area]);
  let orden = num(mx.m) + 1;
  const errores: string[] = []; let hechos = 0;
  const monto = (v: unknown) => { if (v === '' || v === null || v === undefined) return null; const n = typeof v === 'number' ? v : num(v); if (isNaN(n)) throw new Error('monto inválido "' + v + '"'); return n; };
  for (let i = 0; i < (cambios || []).length; i++) {
    const c = cambios[i], v = c.valores || {};
    try {
      if (c.id) {
        const r = actuales[c.id];
        if (!r || r.codigo !== String(c.original || '').trim()) throw new Error('la fila cambió desde que abrió la pantalla. Recargue.');
        const cod = String(v.codigo ?? r.codigo).trim();
        const quita = c.borrar || cod !== r.codigo || String(v.estado || '').toUpperCase() === 'ANULADO';
        let borrarCentroSinSaldo = false;
        if (c.borrar && tab.porCC) {
          const montoFila = num(r.monto);
          if (montoFila !== 0) throw new Error('No se puede eliminar este centro porque tiene un importe cargado. Deje el monto en cero y guarde primero.');
          const [saldoCC] = await q(`SELECT COALESCE(ABS(SUM(l.d_usd-l.c_usd)) + ABS(SUM(l.d_ves-l.c_ves)),0) AS saldo
            FROM apartados a JOIN lineas l ON l.apartado_id = a.id
            WHERE a.empresa_id=$1 AND a.codigo=$2 AND l.cc=$3 AND a.estado='VIGENTE'`, [empresaId, r.codigo, String(r.cc || '')]);
          if (num(saldoCC?.saldo) > 0.000001) throw new Error('No se puede eliminar: este centro de costo mantiene saldo vigente.');
          borrarCentroSinSaldo = true;
        }
        if (quita && !borrarCentroSinSaldo && !a.conta && obligatorioEnMes(ctx.cat[r.codigo], fechaTrabajo) && esSi(ctx.cat[r.codigo]?.['Activo'])) throw new Error('"' + r.codigo + '" es obligatorio este mes. Solo Contabilidad puede quitarlo o anularlo.');
        if (c.borrar) { await q('DELETE FROM cargas WHERE id = $1', [c.id]); hechos++; continue; }
        if (!validos[cod]) throw new Error('"' + cod + '" no es un apartado activo de ' + area + '.');
        validar(ctx, tab, v);
        const campos: string[] = [], vals: unknown[] = [];
        const poner = (k: string, val: unknown) => { vals.push(val); campos.push(k + ' = $' + vals.length); };
        if (v.codigo !== undefined) { poner('codigo', cod); if (cod !== r.codigo) poner('sugerencia_fijo', null); }
        if (v.cc !== undefined) poner('cc', String(v.cc).trim());
        if (v.nit !== undefined) poner('nit', String(v.nit).trim().toUpperCase());
        if (v.monto !== undefined) poner('monto', monto(v.monto));
        if (v.monto_ves !== undefined) poner('monto_ves', monto(v.monto_ves));
        if (v.monto_usd !== undefined) poner('monto_usd', monto(v.monto_usd));
        if (v.ref_manual !== undefined) poner('ref_manual', String(v.ref_manual).trim());
        if (v.cuenta_manual !== undefined) poner('cuenta_manual', String(v.cuenta_manual).trim());
        if (v.observaciones !== undefined) poner('observaciones', String(v.observaciones).trim());
        if (v.monto_adicional !== undefined) { const ma = monto(v.monto_adicional); if (ma !== null && ma < 0) throw new Error('el monto adicional no puede ser negativo.'); poner('monto_adicional', ma); }
        if (v.estado !== undefined) poner('estado', String(v.estado).toUpperCase() === 'ANULADO' ? 'ANULADO' : 'PENDIENTE');
        poner('actualizado_por', a.email); vals.push(c.id);
        await q(`UPDATE cargas SET ${campos.join(', ')}, actualizado_en = now() WHERE id = $${vals.length}`, vals);
        hechos++;
      } else if (!c.borrar) {
        const cod = String(v.codigo || '').trim();
        if (!cod) continue;
        if (!validos[cod]) throw new Error('"' + cod + '" no es un apartado activo de ' + area + '.');
        validar(ctx, tab, v);
        await q(`INSERT INTO cargas (empresa_id, area, codigo, cc, nit, monto, ref_manual, cuenta_manual, observaciones, monto_adicional, monto_ves, monto_usd, estado, orden, actualizado_por)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [empresaId, area, cod, String(v.cc || '').trim(), String(v.nit || '').trim().toUpperCase(), monto(v.monto), String(v.ref_manual || '').trim(),
            String(v.cuenta_manual || '').trim(), String(v.observaciones || '').trim(), monto(v.monto_adicional), monto(v.monto_ves), monto(v.monto_usd), String(v.estado || '').toUpperCase() === 'ANULADO' ? 'ANULADO' : 'PENDIENTE', orden++, a.email]);
        hechos++;
      }
    } catch (e: any) { errores.push('Línea ' + (i + 1) + ': ' + e.message); }
  }
  if (hechos) await bitacora(q, empresaId, a.email, 'CARGA', area + ' · ' + hechos + ' cambio(s)' + (errores.length ? ' · ' + errores.length + ' rechazado(s)' : ''));
  return { guardados: hechos, errores, datos: await carga(q, empresaId, a, area) };
}
function validar(ctx: Ctx, tab: { nit: boolean; porCC: boolean }, v: CambioCarga['valores']) {
  if (tab.nit && v.nit && !ctx.terceros[String(v.nit).trim().toUpperCase()]) throw new Error('el NIT ' + v.nit + ' no está registrado en Terceros.');
  if (v.cc && !ctx.ccValido[String(v.cc).trim()]) throw new Error('el centro de costo ' + v.cc + ' no existe.');
}

/** Coloca en cada área los fijos y obligatorios del mes que falten (no duplica). */
export async function prepararMes(q: Q, empresaId: number, usuario: string) {
  const ctx = await contexto(q, empresaId);
  // Preparar siempre el período seleccionado en «Datos del mes» (PERIODO).
  // No usar ahoraCaracas(): al cambiar de mes calendario no debe saltar de período
  // si Contabilidad todavía está cerrando el mes anterior.
  const fechaTrabajo = ctx.periodo;
  const per = ctx.per;
  const hechos = await gestionadosDelMes(q, empresaId, per);
  // Áreas de gastos fijos: además de los marcados «se repite cada mes», se colocan los que se apartaron el mes anterior.
  const perAnt = ctx.perAnt;
  const anterior: Record<string, { usd: number; ves: number; fijo: number; cc: Record<string, { monto: number; fijo: number }> }> = {};
  (await q("SELECT codigo, SUM(total_usd) usd, SUM(total_ves) ves FROM apartados WHERE empresa_id = $1 AND periodo = $2 AND estado <> 'ANULADO' GROUP BY codigo", [empresaId, perAnt]))
    .forEach(r => { anterior[r.codigo] = { usd: num(r.usd), ves: num(r.ves), fijo: 0, cc: {} }; });
  // La metadata del historial permite separar el fijo ya incluido el mes pasado del componente variable.
  // Así, si noviembre fue 18.000 + 4.500, diciembre vuelve a sugerir 18.000 + 4.500 y no 27.000.
  (await q("SELECT codigo, cc, monto, sugerencia_fijo FROM historial_cargas WHERE empresa_id = $1 AND periodo = $2 AND id_registro <> 'ANULADO'", [empresaId, perAnt]))
    .forEach(r => {
      const x = anterior[r.codigo] || (anterior[r.codigo] = { usd: 0, ves: 0, fijo: 0, cc: {} });
      const m = num(r.monto), f = num(r.sugerencia_fijo);
      x.fijo += f;
      const cc = String(r.cc || '');
      if (cc) x.cc[cc] = { monto: (x.cc[cc]?.monto || 0) + m, fijo: (x.cc[cc]?.fijo || 0) + f };
    });
  // Completa la distribución por CC desde las líneas contables cuando el historial no tiene CC (por ejemplo, cargas antiguas).
  (await q(`SELECT a.codigo, l.cc, SUM(ABS(l.d_usd - l.c_usd)) usd, SUM(ABS(l.d_ves - l.c_ves)) ves
    FROM apartados a JOIN lineas l ON l.apartado_id = a.id
    WHERE a.empresa_id = $1 AND a.periodo = $2 AND a.estado <> 'ANULADO' AND l.cuenta !~ '^[12]\\.' AND l.cc <> ''
    GROUP BY a.codigo, l.cc`, [empresaId, perAnt])).forEach(r => {
      const x = anterior[r.codigo] || (anterior[r.codigo] = { usd: 0, ves: 0, fijo: 0, cc: {} });
      if (!x.cc[r.cc]) x.cc[r.cc] = { monto: num(String(ctx.cat[r.codigo]?.['Moneda']).toUpperCase() === 'VES' ? r.ves : r.usd), fijo: 0 };
    });
  const AREAS_FIJAS = ['FIJOS', 'FIJOS OPERACIONAL'];
  let total = 0; const detalle: string[] = [], omitidos: { area: string; codigo: string; motivo: string; tipo: string }[] = [];
  const genMes: Record<string, string> = {};
  (await q('SELECT codigo, id_registro FROM apartados WHERE empresa_id = $1 AND periodo = $2', [empresaId, per])).forEach(r => { genMes[r.codigo] = r.id_registro; });
  for (const tab of AREAS) {
    const ya: Record<string, boolean> = {};
    (await q('SELECT codigo FROM cargas WHERE empresa_id = $1 AND area = $2', [empresaId, tab.area])).forEach(r => { ya[r.codigo] = true; });
    const [mx] = await q('SELECT COALESCE(MAX(orden), 0) AS m FROM cargas WHERE empresa_id = $1 AND area = $2', [empresaId, tab.area]);
    let orden = num(mx.m) + 1, n = 0;
    for (const cod of Object.keys(ctx.cat).sort()) {
      const it = ctx.cat[cod];
      if (areaDe(it) !== tab.area) continue;
      const fijo = esSi(it['Recurrente (fijo)']), oblig = obligatorioEnMes(it, fechaTrabajo);
      // Fijos/obligatorios que NO se colocan: se informa el motivo para que Contabilidad lo vea.
      if (!esSi(it['Activo']) || ya[cod] || hechos[cod]) {
        if ((fijo || oblig) && !ya[cod]) omitidos.push({ area: tab.area, codigo: cod, tipo: !esSi(it['Activo']) ? 'otro' : 'hecho', motivo: !esSi(it['Activo']) ? 'está inactivo en el catálogo'
          : genMes[cod] ? `ya se generó en el apartado de ${per} (${genMes[cod]})` : `ya se procesó en ${per} (está en el historial: se generó o se anuló)` });
        continue;
      }
      const delMesAnterior = AREAS_FIJAS.indexOf(tab.area) >= 0 && !!anterior[cod];
      if (!fijo && !oblig && !delMesAnterior) continue;
      const ant = anterior[cod], esVES = String(it['Moneda']).toUpperCase() === 'VES';
      const montoAnt = ant ? (esVES ? ant.ves : ant.usd) : 0;
      const monAnt = ant ? (esVES ? 'Bs ' + ant.ves.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '$ ' + ant.usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : '';
      const mf = Math.max(0, num(it['Monto fijo'])), mon = esVES ? 'Bs ' : '$ ', fmtM = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const porCC = reglaDe(it) === 4;
      const ccs = porCC ? await centrosPara(q, ctx, empresaId, cod) : [''];
      const tieneAnterior = !!ant && montoAnt > 0;
      const totalVariable = Math.max(0, montoAnt - num(ant?.fijo));
      const totalSugerido = mf > 0 ? totalVariable + mf : montoAnt;
      const obsBase = (oblig ? 'Obligatorio del mes' : fijo ? 'Fijo del mes' : `Se apartó en ${perAnt}${tieneAnterior ? ' por ' + monAnt : ''}`);
      for (const cc of ccs) {
        let sugerido: number | null = null, fijoFila: number | null = null;
        if (mf > 0 && (tieneAnterior || fijo)) {
          if (!porCC) { sugerido = totalSugerido || mf; fijoFila = mf; }
          else {
            const pesos = ccs.map(k => Math.max(0, num(ant?.cc[k]?.monto)));
            const sumaPesos = pesos.reduce((a, b) => a + b, 0);
            const i = ccs.indexOf(cc), pct = sumaPesos > 0 ? pesos[i] / sumaPesos : 1 / Math.max(ccs.length, 1);
            const variableCC = sumaPesos > 0 ? Math.max(0, num(ant?.cc[cc]?.monto) - num(ant?.cc[cc]?.fijo)) : totalVariable / Math.max(ccs.length, 1);
            sugerido = variableCC + mf * pct;
            fijoFila = mf * pct;
          }
        }
        const obs = obsBase + (sugerido !== null
          ? ` · sugerencia ${mon}${fmtM(sugerido)} (variable ${mon}${fmtM(Math.max(0, sugerido - (fijoFila || 0)))} + fijo ${mon}${fmtM(fijoFila || 0)}) · revise o ajuste antes de generar`
          : mf ? ` · monto fijo de referencia ${mon}${fmtM(mf)}` : '')
          + (esSi(it['Acumula en el ejercicio']) ? ' (solo el del mes: se suma al acumulado vigente del ejercicio)' : '');
        await q(`INSERT INTO cargas (empresa_id, area, codigo, cc, monto, sugerencia_fijo, observaciones, orden, actualizado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [empresaId, tab.area, cod, cc, sugerido, fijoFila, obs, orden++, usuario]);
        n++;
      }
    }
    if (n) { total += n; detalle.push(tab.area + ': ' + n); }
  }
  if (total) await bitacora(q, empresaId, usuario, 'PREPARAR MES', per + ' · ' + detalle.join(' · '));
  // Se apartaron el mes anterior en un área de fijos, pero su código ya no está (o está escrito distinto) en el catálogo.
  for (const r of await q('SELECT DISTINCT codigo, area FROM apartados WHERE empresa_id = $1 AND periodo = $2', [empresaId, perAnt])) {
    if (!ctx.cat[r.codigo] && AREAS_FIJAS.indexOf(String(r.area).toUpperCase()) >= 0) omitidos.push({ area: r.area, codigo: r.codigo, tipo: 'catalogo', motivo: `se apartó en ${perAnt} pero ese código no está en el catálogo (si se repite, créelo en Distribuciones)` });
  }
  // Fijos cuyo «Área» no es una pestaña de carga: nunca aparecerían.
  for (const cod of Object.keys(ctx.cat)) {
    const it = ctx.cat[cod];
    if (esSi(it['Recurrente (fijo)']) && esSi(it['Activo']) && !AREAS.some(t => t.area === areaDe(it))) omitidos.push({ area: areaDe(it), codigo: cod, tipo: 'otro', motivo: 'su área no existe en «Cargar apartados»' });
  }
  return { total, detalle, per, omitidos };
}
/** Centros de costo con los que se coloca un apartado por centro: todos los que participan, más los que se usaron la última vez. */
async function centrosPara(q: Q, ctx: Ctx, empresaId: number, cod: string): Promise<string[]> {
  const out = ctx.ccs.filter(c => c.participa).map(c => c.cc);
  (await ultimosCC(q, empresaId, cod)).forEach(c => { if (c && out.indexOf(c) < 0) out.push(c); });
  return out.length ? out : [''];
}

/** Agrega a «Cargar apartados» (área por centro de costo) las filas de los centros que falten, sin monto. */
export async function completarCentros(q: Q, empresaId: number, a: Acceso, area: string) {
  exigirArea(a, area);
  const ctx = await contexto(q, empresaId), tab = tabDe(area);
  const filas = (await q("SELECT codigo, cc FROM cargas WHERE empresa_id = $1 AND area = $2 AND estado <> 'ANULADO'", [empresaId, area]))
    .filter(f => ctx.cat[f.codigo] && reglaDe(ctx.cat[f.codigo]) === 4);
  if (!filas.length) throw new Error(area + ': no hay apartados que se carguen por centro de costo.');
  const [mx] = await q('SELECT COALESCE(MAX(orden), 0) AS m FROM cargas WHERE empresa_id = $1 AND area = $2', [empresaId, area]);
  let orden = num(mx.m) + 1, n = 0;
  for (const cod of [...new Set(filas.map(f => f.codigo))]) {
    const tiene = new Set(filas.filter(f => f.codigo === cod).map(f => f.cc));
    for (const cc of await centrosPara(q, ctx, empresaId, cod)) {
      if (!cc || tiene.has(cc)) continue;
      if (tiene.has('')) { await q("UPDATE cargas SET cc = $4 WHERE id = (SELECT id FROM cargas WHERE empresa_id = $1 AND area = $2 AND codigo = $3 AND cc = '' LIMIT 1)", [empresaId, area, cod, cc]); tiene.delete(''); tiene.add(cc); n++; continue; }
      await q('INSERT INTO cargas (empresa_id, area, codigo, cc, monto, observaciones, orden, actualizado_por) VALUES ($1,$2,$3,$4,NULL,$5,$6,$7)', [empresaId, area, cod, cc, '', orden++, a.email]);
      tiene.add(cc); n++;
    }
  }
  return { agregadas: n, datos: await carga(q, empresaId, a, area) };
}

async function ultimosCC(q: Q, empresaId: number, cod: string): Promise<string[]> {
  const [u] = await q(`SELECT id_registro FROM historial_cargas WHERE empresa_id = $1 AND codigo = $2 AND cc <> '' ORDER BY fecha DESC, id DESC LIMIT 1`, [empresaId, cod]);
  if (!u) return [''];
  return (await q('SELECT cc FROM historial_cargas WHERE empresa_id = $1 AND codigo = $2 AND id_registro = $3 ORDER BY id', [empresaId, cod, u.id_registro])).map(r => r.cc);
}

/* ================================================================ apartado */
interface ApCarga extends Apartado { area: string; origen: any[]; reemplaza?: { id: number; idRegistro: string; periodo: string; usd: number; ves: number }[]; acum?: { anterior: number; mes: number; total: number } }

/** Meses del ejercicio en curso hasta `per` (ej. JUL.26 … NOV.26), según EJERCICIO_INICIO (JUL por defecto). */
export function mesesEjercicio(ctx: Ctx, per = ctx.per): string[] {
  const ini = Math.max(0, MESES.indexOf(String(ctx.cfg.EJERCICIO_INICIO || 'JUL').trim().toUpperCase().slice(0, 3)));
  const m = MESES.indexOf(per.slice(0, 3)), y = 2000 + Number(per.slice(-2));
  let yi = m >= ini ? y : y - 1; const out: string[] = []; let mi = ini;
  while (true) { out.push(MESES[mi] + '.' + String(yi).slice(-2)); if (mi === m && (yi === y)) break; mi++; if (mi > 11) { mi = 0; yi++; } if (out.length > 12) break; }
  return out;
}

export async function procesarCarga(q: Q, ctx: Ctx) {
  const errores: string[] = [], apartados: ApCarga[] = [], sinMonto: string[] = [], anulados: any[] = [];
  const todas = await q('SELECT * FROM cargas WHERE empresa_id = $1 ORDER BY area, orden, id', [ctx.empresaId]);
  for (const tab of AREAS) {
    const filas = todas.filter(r => r.area === tab.area && r.codigo);
    filas.filter(r => r.estado === 'ANULADO').forEach(r => anulados.push(r));
    // Por centro de costo: únicamente los apartados con regla 4. PERSONAL también puede usar regla 2 + HC_TOTAL para distribuir un monto global por colaboradores.
    const esCC = (r: any) => !!ctx.cat[r.codigo] && reglaDe(ctx.cat[r.codigo]) === 4;
    let pend = filas.filter(r => r.estado !== 'ANULADO');
    const conMonto: Record<string, boolean> = {};
    const tieneMonto = (r: any) => (r.monto !== null && num(r.monto) !== 0) || (r.monto_adicional !== null && num(r.monto_adicional) !== 0) || num(r.monto_ves) !== 0 || num(r.monto_usd) !== 0;   // los centros en blanco o en 0 no se toman en cuenta
    pend.forEach(r => { if (esCC(r) && tieneMonto(r)) conMonto[r.codigo] = true; });
    pend = pend.filter(r => {
      if (esCC(r)) { if (!conMonto[r.codigo]) { if (sinMonto.indexOf(r.codigo) < 0) sinMonto.push(r.codigo); return false; } return tieneMonto(r); }
      if (r.monto === null && !(num(r.monto_adicional) > 0) && !(num(r.monto_ves) > 0 || num(r.monto_usd) > 0)) { sinMonto.push(r.codigo); return false; } return true;
    });
    const grupos: { id: string; filas: any[]; cc: boolean }[] = [];
    const porCod: Record<string, { id: string; filas: any[]; cc: boolean }> = {};
    pend.forEach(r => {
      if (!esCC(r)) { if (!porCod[r.codigo]) { porCod[r.codigo] = { id: r.codigo, filas: [], cc: false }; grupos.push(porCod[r.codigo]); } porCod[r.codigo].filas.push(r); return; }
      if (!porCod[r.codigo]) { porCod[r.codigo] = { id: r.codigo, filas: [], cc: true }; grupos.push(porCod[r.codigo]); } porCod[r.codigo].filas.push(r);
    });
    for (const g of grupos) {
      try {
        const it = ctx.cat[g.id];
        if (!it) throw new Error('no existe en el catálogo.');
        if (!esSi(it['Activo'])) throw new Error('está inactivo en el catálogo.');
        const r4 = reglaDe(it) === 4;
        if (areaDe(it) !== tab.area) throw new Error('es del área ' + areaDe(it) + '.');
        const r0 = g.filas[0];
        const doble = esSi(it['Registro doble moneda']);
        const detalle = g.cc ? g.filas.filter(r => doble ? (num(r.monto_ves) !== 0 || num(r.monto_usd) !== 0) : r.monto !== null && num(r.monto) !== 0).map(r => ({ cc: String(r.cc || '').trim(), cuenta: String(r.cuenta_manual || '').trim(), monto: num(r.monto), montoVES: num(r.monto_ves), montoUSD: num(r.monto_usd) })) : null;
        const cuentaAdicional = String(it['Cuenta línea adicional'] || '').trim();
        const montoAdicional = num(r0.monto_adicional);
        if (montoAdicional > 0 && !cuentaAdicional) throw new Error('hay un monto adicional pero el catálogo no tiene configurada la cuenta de esa línea.');
        let nit = '';
        if (tab.nit) {
          nit = String(r0.nit || '').trim().toUpperCase();
          if (!nit) throw new Error('falta el NIT del proveedor.');
          if (!ctx.terceros[nit]) throw new Error('el NIT ' + nit + ' no está en Terceros.');
        }
        let ap = construirApartado(ctx, it, { monto: num(r0.monto), montoVES: num(r0.monto_ves), montoUSD: num(r0.monto_usd), refManual: r0.ref_manual, nitManual: nit }, detalle, { cuenta: cuentaAdicional, monto: montoAdicional, descripcion: String(it['Etiqueta línea adicional'] || 'Retenciones HCM') }) as ApCarga;
        // Acumulado del ejercicio (ej. honorarios de auditoría): se reversa lo vigente del ejercicio y se aparta el acumulado nuevo.
        if (esSi(it['Acumula en el ejercicio']) && !g.cc) {
          const prev = await q(`SELECT id, id_registro, periodo, total_usd, total_ves FROM apartados WHERE empresa_id = $1 AND codigo = $2 AND estado = 'VIGENTE' AND NOT liberar AND periodo = ANY($3::text[]) ORDER BY id`,
            [ctx.empresaId, g.id, mesesEjercicio(ctx)]);
          if (prev.length) {
            const usd = String(it['Moneda']).toUpperCase() !== 'VES';
            const anterior = prev.reduce((t, r) => t + num(usd ? r.total_usd : r.total_ves), 0);
            ap = construirApartado(ctx, it, { monto: redondear(anterior + num(r0.monto), ctx.dec), refManual: r0.ref_manual, nitManual: nit }, null) as ApCarga;
            ap.reemplaza = prev.map(r => ({ id: r.id, idRegistro: r.id_registro, periodo: r.periodo, usd: num(r.total_usd), ves: num(r.total_ves) }));
            ap.acum = { anterior: redondear(anterior, 2), mes: num(r0.monto), total: redondear(anterior + num(r0.monto), 2) };
          }
        }
        ap.area = areaDe(it); ap.origen = g.filas;
        apartados.push(ap);
      } catch (e: any) { errores.push(tab.area + ' · ' + g.id + ': ' + e.message); }
    }
  }
  return { apartados, errores, sinMonto, anulados };
}

/** Números de asiento SFL por grupo (TODO, o GASTO/INGRESO si se separan). */
export function numerosAsiento(ctx: Ctx, aps: { clase: string }[], base: string) {
  base = String(base || '').trim();
  if (!/\d+$/.test(base)) throw new Error(ctx.empresa + ': coloque el próximo número de asiento de SFL (ej. CG00003467) en Datos del mes.');
  const grupos: string[] = [];
  aps.forEach(ap => { const k = grupoArchivo(ctx, ap.clase); if (grupos.indexOf(k) < 0) grupos.push(k); });
  grupos.sort();
  const mapa: Record<string, string> = {}, usados: string[] = []; let n = base;
  grupos.forEach(k => { mapa[k] = n; usados.push(n); n = siguienteNumero(n); });
  const texto = 'Asiento SFL: ' + grupos.map(k => mapa[k] + (k === 'TODO' ? '' : ' (' + (k === 'INGRESO' ? 'ingresos' : 'gastos') + ')')).join(' · ') + ' · fecha del cargador: hoy';
  return { mapa, usados, siguiente: n, texto };
}

export async function previaApartado(q: Q, empresaId: number) {
  const ctx0 = await contexto(q, empresaId);
  if (!(ctx0.tasaCorp > 0) || !(ctx0.tasaBcv > 0)) return { faltanTasas: true, aps: [], errores: [], sinMonto: [], anulados: 0, asiento: '', per: ctx0.per, avisos: [] as string[] };
  const ctx = await contexto(q, empresaId, true);
  const res = await procesarCarga(q, ctx);
  let asiento = '';
  if (res.apartados.length && !res.errores.length) { try { asiento = numerosAsiento(ctx, res.apartados, ctx.cfg.SFL_ASIENTO).texto; } catch (e: any) { res.errores.push(e.message); } }
  const P = await import('./provision');
  const rev = await P.reversoDelMes(q, ctx);
  return {
    reversoSemanal: { total: rev.total, totalVES: rev.totalVES, n: rev.aps.length }, provSinAnular: await P.sinAnular(q, ctx),
    faltanTasas: false, per: ctx.per, asiento, sinMonto: res.sinMonto, anulados: res.anulados.length, errores: res.errores, avisos: avisoMes(ctx),
    aps: res.apartados.map(ap => ({ apartado: ap.id, area: ap.area, moneda: ap.moneda, usd: ap.totalUSD, ves: ap.totalVES, lineas: ap.lineas.length, ref: ap.ref,
      acum: ap.acum ? { ...ap.acum, reversa: (ap.reemplaza || []).map(r => r.idRegistro + ' ' + r.periodo) } : null })),
    cuadre: resumen((res.apartados as Apartado[]).concat(rev.aps)),
    porCuenta: porCuentaGasto(ctx, res.apartados)
  };
}
/** Total por cuenta de gasto/ingreso (las líneas que no son la contrapartida) y aviso si una cuenta no es la del catálogo. */
function porCuentaGasto(ctx: Ctx, aps: Apartado[]) {
  const m: Record<string, { cuenta: string; nombre: string; apartados: string[]; usd: number; ves: number; distinta: string[] }> = {};
  for (const ap of aps) {
    const it = ctx.cat[ap.id] || {}, esperada = String(it['Cuenta gasto/ingreso'] || '').trim();
    for (const l of ap.lineas) {
      if (/^[12]\./.test(l.cuenta)) continue;
      const x = m[l.cuenta] = m[l.cuenta] || { cuenta: l.cuenta, nombre: ctx.cuentas[l.cuenta] || '', apartados: [], usd: 0, ves: 0, distinta: [] };
      x.usd += l.dUSD - l.cUSD; x.ves += l.dVES - l.cVES;
      if (x.apartados.indexOf(ap.id) < 0) x.apartados.push(ap.id);
      if (esperada && l.cuenta !== esperada && x.distinta.indexOf(ap.id) < 0) x.distinta.push(ap.id);
    }
  }
  return Object.values(m).sort((a, b) => a.cuenta.localeCompare(b.cuenta)).map(x => ({ ...x, usd: Math.abs(x.usd), ves: Math.abs(x.ves) }));
}
function avisoMes(ctx: Ctx): string[] {
  const h = ahoraCaracas(), hoy = etiquetaFecha(h), ant = etiquetaFecha(new Date(h.getFullYear(), h.getMonth() - 1, 1));
  return ctx.per !== hoy && ctx.per !== ant ? ['El mes del asiento es ' + ctx.per + ' (hoy es ' + hoy + '). ¿Es correcto?'] : [];
}

/** Bloquea el número de asiento de la casa durante la transacción (evita dos asientos con el mismo número). */
export async function tomarNumero(q: Q, empresaId: number): Promise<string> {
  const r = await q("SELECT valor FROM config WHERE empresa_id = $1 AND clave = 'SFL_ASIENTO' FOR UPDATE", [empresaId]);
  return r[0]?.valor || '';
}

export interface ApRegistro { idRegistro: string; id: string; clase: string; lineas: Linea[] }
/** Crea los asientos (uno por número SFL) con sus líneas de cargador. Devuelve [{id, numero, lineas}]. */
export async function crearAsientos(q: Q, ctx: Ctx, tipo: 'APARTADO' | 'LIBERACION' | 'PROVISION' | 'RECUPERACION' | 'AJUSTE', aps: ApRegistro[], usuario: string, lote: string) {
  const num0 = await tomarNumero(q, ctx.empresaId);
  const nums = numerosAsiento(ctx, aps, num0);
  const hoy = iso(ahoraCaracas());
  const asientos: Record<string, { id: number; numero: string; lineas: number }> = {};
  const consec: Record<string, number> = {};
  for (const k of Object.keys(nums.mapa).sort()) {
    const [a] = await q(`INSERT INTO asientos (empresa_id, numero, tipo, periodo, fecha, grupo, lote, creado_por, paquete, tipo_asiento, contabilidad)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [ctx.empresaId, nums.mapa[k], tipo, ctx.per, hoy, k, lote, usuario, ctx.cfg.SFL_PAQUETE, ctx.cfg.SFL_TIPO_ASIENTO, ctx.cfg.SFL_CONTABILIDAD]);
    asientos[k] = { id: a.id, numero: nums.mapa[k], lineas: 0 };
  }
  for (const ap of aps) {
    const k = grupoArchivo(ctx, ap.clase);
    for (const l of ap.lineas) {
      consec[k] = (consec[k] || 0) + 1; asientos[k].lineas++;
      await q(`INSERT INTO asiento_lineas (asiento_id, consecutivo, nit, cc, cuenta, fuente, referencia, d_ves, d_usd, c_ves, c_usd, clase, codigo, descripcion, razon_social, id_registro)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [asientos[k].id, consec[k], l.nit, l.cc, l.cuenta, l.fuente, l.ref, l.dVES, l.dUSD, l.cVES, l.cUSD, ap.clase, ap.id, l.desc, ctx.terceros[String(l.nit).trim()] || 'NO DEFINIDO', ap.idRegistro]);
    }
  }
  await q("UPDATE config SET valor = $2 WHERE empresa_id = $1 AND clave = 'SFL_ASIENTO'", [ctx.empresaId, nums.siguiente]);
  return { asientos: Object.values(asientos), usados: nums.usados };
}

export async function siguienteSecuencia(q: Q, ctx: Ctx): Promise<number> {
  const r = await q('SELECT id_registro FROM apartados WHERE empresa_id = $1 AND id_registro LIKE $2', [ctx.empresaId, ctx.prefijoId + '%']);
  return r.reduce((m, x) => Math.max(m, parseInt(String(x.id_registro).slice(ctx.prefijoId.length), 10) || 0), 0) + 1;
}

/** Cargador SFL de la provisión semanal (semana 1): un asiento con un bloque de líneas por rubro. Debe correr en transacción. */
export async function cargadorProvision(q: Q, ctx: Ctx, items: { codigo: string; lineas: Linea[] }[], usuario: string) {
  await tomarNumero(q, ctx.empresaId);
  const lt = lote('PS');
  const aps: ApRegistro[] = items.map(x => ({ idRegistro: '', id: x.codigo, clase: 'GASTO', lineas: x.lineas }));
  const { asientos, usados } = await crearAsientos(q, ctx, 'PROVISION', aps, usuario, lt);
  return { asientos, usados, lote: lt };
}

export function lote(prefijo: string) { const d = ahoraCaracas(); return prefijo + '-' + iso(d).replace(/-/g, '') + '-' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, '0')).join(''); }

/** Genera el apartado del mes con todo lo cargado (debe correr dentro de una transacción). */
export async function generarApartado(q: Q, empresaId: number, usuario: string) {
  const ctx = await contexto(q, empresaId, true);
  await tomarNumero(q, empresaId);
  const res = await procesarCarga(q, ctx);
  if (res.errores.length) throw new Error('Corrija primero: ' + res.errores.join(' | '));
  if (!res.apartados.length) throw new Error('No hay apartados con monto para generar.');
  const lt = lote('AP');
  let seq = await siguienteSecuencia(q, ctx);
  res.apartados.forEach(ap => { ap.idRegistro = ctx.prefijoId + String(seq++).padStart(4, '0'); });
  // Reverso de la provisión semanal registrada en SFL este mes: va en el mismo cargador (no usa otro número de asiento).
  const rev = await (await import('./provision')).reversoDelMes(q, ctx);
  // Acumulados del ejercicio: el reverso de lo vigente va en el mismo cargador, antes del acumulado nuevo (misma referencia de cada línea).
  const reversos: ApRegistro[] = [];
  for (const ap of res.apartados) for (const r of ap.reemplaza || []) {
    const ls = await q('SELECT nit, cc, cuenta, descripcion, referencia, d_ves, d_usd, c_ves, c_usd, tasa FROM lineas WHERE apartado_id = $1 ORDER BY n', [r.id]);
    const fuente = ap.lineas[0]?.fuente || '';
    reversos.push({ idRegistro: r.idRegistro, id: ap.id, clase: ap.clase, lineas: ls.map(l => ({ cc: l.cc, cuenta: l.cuenta, desc: l.descripcion, fuente, ref: l.referencia, nit: l.nit, tasa: num(l.tasa),
      dVES: num(l.c_ves), dUSD: num(l.c_usd), cVES: num(l.d_ves), cUSD: num(l.d_usd) })) });
  }
  const { asientos, usados } = await crearAsientos(q, ctx, 'APARTADO', reversos.concat(res.apartados as ApRegistro[]).concat(rev.aps as ApRegistro[]), usuario, lt);
  const asientoDe = (clase: string) => asientos.find(a => a.numero === numerosDe(ctx, asientos, clase))?.id ?? asientos[0].id;
  if (rev.ids.length) await q('UPDATE provisiones_semanales SET reversada = true, reverso_asiento_id = $2 WHERE id = ANY($1::int[])', [rev.ids, asientoDe('GASTO')]);
  for (const ap of res.apartados) {
    const [a] = await q(`INSERT INTO apartados (empresa_id, id_registro, area, periodo, codigo, referencia, moneda, clase, tasa, total_ves, total_usd, responsable, asiento_id, lote)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [empresaId, ap.idRegistro, ap.area, ctx.per, ap.id, ap.ref, ap.moneda, ap.clase, ap.tasa, ap.totalVES, ap.totalUSD, ap.responsable, asientoDe(ap.clase), lt]);
    let n = 1;
    for (const l of ap.lineas) {
      await q(`INSERT INTO lineas (apartado_id, n, nit, cc, cuenta, descripcion, fuente, referencia, d_ves, d_usd, c_ves, c_usd, tasa) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [a.id, n++, l.nit, l.cc, l.cuenta, l.desc, l.fuente, l.ref, l.dVES, l.dUSD, l.cVES, l.cUSD, l.tasa]);
    }
    if (ap.reemplaza && ap.reemplaza.length) {
      await q('UPDATE apartados SET observaciones = $2 WHERE id = $1', [a.id, `Acumulado del ejercicio: ${ap.acum!.anterior} anterior + ${ap.acum!.mes} de ${ctx.per} (reversa ${ap.reemplaza.map(r => r.idRegistro).join(', ')})`]);
      await q(`UPDATE apartados SET estado = 'LIBERADO', liberar = false, lib_asiento_id = $2, lib_periodo = $3, lib_fecha = now(), lib_por = $4,
          observaciones = TRIM(BOTH ' | ' FROM observaciones || ' | ' || $5) WHERE id = ANY($1::int[])`,
        [ap.reemplaza.map(r => r.id), asientoDe(ap.clase), ctx.per, usuario, 'Reversado y reapartado en el acumulado ' + ap.idRegistro]);
    }
    for (const o of ap.origen) {
      await q(`INSERT INTO historial_cargas (empresa_id, periodo, area, codigo, cc, nit, monto, ref_manual, cuenta_manual, observaciones, sugerencia_fijo, monto_ves, monto_usd, id_registro, usuario)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [empresaId, ctx.per, ap.area, ap.id, o.cc, o.nit, o.monto, o.ref_manual, o.cuenta_manual, o.observaciones, o.sugerencia_fijo, o.monto_ves, o.monto_usd, ap.idRegistro, usuario]);
      await q('DELETE FROM cargas WHERE id = $1', [o.id]);
    }
  }
  for (const o of res.anulados) {
    await q(`INSERT INTO historial_cargas (empresa_id, periodo, area, codigo, cc, nit, observaciones, id_registro, usuario) VALUES ($1,$2,$3,$4,$5,$6,$7,'ANULADO',$8)`,
      [empresaId, ctx.per, o.area, o.codigo, o.cc, o.nit, o.observaciones, usuario]);
    await q('DELETE FROM cargas WHERE id = $1', [o.id]);
  }
  const nLineas = asientos.reduce((s, a) => s + a.lineas, 0);
  await bitacora(q, empresaId, usuario, 'APARTADO', lt + ' · asiento ' + usados.join(', ') + ' · ' + res.apartados.length + ' apartados · ' + nLineas + ' líneas');
  await encolarCargador(q, ctx, 'APARTADO', asientos, res.apartados, usuario, []);
  return { mensaje: 'Apartado ' + ctx.per + ': ' + res.apartados.length + ' apartados, ' + nLineas + ' líneas. Asiento ' + usados.join(', ') + '.' + (rev.ids.length ? ` Incluye el reverso de la provisión semanal: $ ${rev.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.` : ''), asientos, cuadre: resumen((res.apartados as Apartado[]).concat(rev.aps)) };
}
function numerosDe(ctx: Ctx, asientos: { numero: string }[], clase: string) {
  if (!esSi(ctx.cfg.SEPARAR_INGRESOS) || asientos.length === 1) return asientos[0].numero;
  return clase === 'INGRESO' ? asientos[asientos.length - 1].numero : asientos[0].numero;   // grupos ordenados: GASTO, INGRESO
}

/* ================================================================ vigentes y liberación */
export async function vigentes(q: Q, empresaId: number, a: Acceso) {
  const ctx = await contexto(q, empresaId);
  // Cuenta de balance del apartado (pasivo, o activo en los de ingreso): la contrapartida, que es la línea de balance de mayor monto.
  // (Ej.: SEG CCS debita una parte a 1.1.4.01.1.015 prepagado y acredita el total a 2.1.2.09.6.900: la cuenta del apartado es la segunda.)
  const ofs = leerOficinas(ctx.cfg.OFICINAS);
  const filas = await q(`SELECT a.*, c.cuenta AS cta, COALESCE(pc.descripcion, '') AS cta_nombre, gs.gastos, oc.ofis, ad.usd AS monto_adicional_usd, ad.ves AS monto_adicional_ves,
      COALESCE(lp.usd, 0) AS parcial_usd FROM apartados a
    LEFT JOIN LATERAL (SELECT l.cuenta FROM lineas l WHERE l.apartado_id = a.id AND l.cuenta ~ '^[12]\\.' GROUP BY l.cuenta ORDER BY ABS(SUM(l.d_ves - l.c_ves)) + ABS(SUM(l.d_usd - l.c_usd)) DESC, MIN(l.n) LIMIT 1) c ON true
    LEFT JOIN plan_cuentas pc ON pc.empresa_id = a.empresa_id AND pc.cuenta = c.cuenta
    LEFT JOIN catalogo cat ON cat.empresa_id = a.empresa_id AND cat.codigo = a.codigo
    LEFT JOIN LATERAL (SELECT SUM(monto_usd) AS usd FROM liberaciones_fletes_parciales WHERE empresa_id = a.empresa_id AND apartado_id = a.id) lp ON true
    LEFT JOIN LATERAL (SELECT ABS(SUM(l.d_usd - l.c_usd)) AS usd, ABS(SUM(l.d_ves - l.c_ves)) AS ves
      FROM lineas l WHERE l.apartado_id = a.id AND NULLIF(TRIM(cat.datos->>'Cuenta línea adicional'), '') IS NOT NULL
      AND l.cuenta = TRIM(cat.datos->>'Cuenta línea adicional')) ad ON true
    LEFT JOIN LATERAL (SELECT json_agg(json_build_object('cuenta', g.cuenta, 'usd', g.usd, 'ves', g.ves)) AS gastos FROM (
      SELECT l.cuenta, ABS(SUM(l.d_usd - l.c_usd)) usd, ABS(SUM(l.d_ves - l.c_ves)) ves FROM lineas l WHERE l.apartado_id = a.id AND l.cuenta !~ '^[12]\\.' GROUP BY l.cuenta) g) gs ON true
    LEFT JOIN LATERAL (SELECT json_agg(json_build_object('cc', o.cc, 'usd', o.usd, 'ves', o.ves)) AS ofis FROM (
      SELECT l.cc, ABS(SUM(l.d_usd - l.c_usd)) usd, ABS(SUM(l.d_ves - l.c_ves)) ves FROM lineas l WHERE l.apartado_id = a.id AND l.cuenta !~ '^[12]\\.' GROUP BY l.cc) o) oc ON $2
    WHERE a.empresa_id = $1 AND a.estado = 'VIGENTE' ORDER BY a.id`, [empresaId, ofs.length > 0]);
  // Gasto de cada apartado por oficina (solo si la casa tiene OFICINAS en su configuración, ej. PRISMA: 01 recuperación, 99 propios).
  const porOfi = (r: any) => {
    if (!ofs.length || r.clase !== 'GASTO') return undefined;
    const m = new Map<string, { ofi: string; usd: number; ves: number }>();
    (typeof r.ofis === 'string' ? JSON.parse(r.ofis) : r.ofis || []).forEach((o: any) => { const k = oficinaDe(o.cc, ofs); const x = m.get(k) || { ofi: k, usd: 0, ves: 0 }; x.usd += num(o.usd); x.ves += num(o.ves); m.set(k, x); });
    return [...m.values()].sort((x, y) => x.ofi.localeCompare(y.ofi));
  };
  return {
    conta: a.conta, per: ctx.per, perAnt: ctx.perAnt,
    filas: filas.filter(r => a.conta || a.areas.indexOf(r.area) >= 0).map(r => {
      const it = ctx.cat[r.codigo];
      return { id: r.id_registro, area: r.area, per: r.periodo, apartado: r.codigo, ref: r.referencia, moneda: r.moneda, ves: num(r.total_ves), usd: num(r.total_usd),
        parcialUsd: num(r.parcial_usd), saldoParcialUsd: Math.max(0, num(r.total_usd) - num(r.parcial_usd)),
        cuentaAdicional: String(it?.['Cuenta línea adicional'] || '').trim(), etiquetaAdicional: String(it?.['Etiqueta línea adicional'] || 'Retenciones HCM'), montoAdicionalUsd: num(r.monto_adicional_usd), montoAdicionalVes: num(r.monto_adicional_ves),
        cuenta: r.cta || String(it?.['Cuenta contrapartida'] ?? ''), cuentaNombre: r.cta_nombre || '',
        gastos: (typeof r.gastos === 'string' ? JSON.parse(r.gastos) : r.gastos || []).map((g: any) => ({ cuenta: g.cuenta, nombre: ctx.cuentas[g.cuenta] || '', usd: num(g.usd), ves: num(g.ves) })),
        cuentaCatalogo: String(it?.['Cuenta gasto/ingreso'] ?? '').trim(), ofis: porOfi(r),
        factura: r.estatus_factura, liberar: !!r.liberar, marcadoPor: r.marcado_por, obs: r.observaciones, clase: r.clase,
        auto: liberacionAutomatica(it), compensa: compensaConPago(it, r.codigo), fijo: !!(it && esSi(it['Recurrente (fijo)'])) };
    })
  };
}

export async function marcar(q: Q, empresaId: number, a: Acceso, cambios: { id: string; liberar?: boolean; factura?: string; obs?: string }[], quien?: string) {
  const errores: string[] = []; let n = 0;
  for (const x of cambios || []) {
    const [r] = await q("SELECT id, area, liberar, referencia, codigo FROM apartados WHERE empresa_id = $1 AND id_registro = $2 AND estado = 'VIGENTE'", [empresaId, x.id]);
    if (!r) { errores.push(x.id + ': ya no está vigente.'); continue; }
    if (x.liberar && compensaConPago((await contexto(q, empresaId)).cat[r.codigo], r.codigo)) { errores.push(x.id + ' (' + r.codigo + '): no se libera, se compensa con el pago. Use «Compensado con pago».'); continue; }
    if (!a.conta && a.areas.indexOf(r.area) < 0) { errores.push(x.id + ': es de otra área.'); continue; }
    if (x.liberar !== undefined && !!x.liberar !== !!r.liberar) {
      await q('UPDATE apartados SET liberar = $2, marcado_por = $3, fecha_marca = $4 WHERE id = $1',
        [r.id, !!x.liberar, x.liberar ? (quien || a.email) : '', x.liberar ? new Date() : null]);
    }
    if (x.factura !== undefined) await q('UPDATE apartados SET estatus_factura = $2 WHERE id = $1', [r.id, String(x.factura).toUpperCase()]);
    if (x.obs !== undefined) await q('UPDATE apartados SET observaciones = $2 WHERE id = $1', [r.id, String(x.obs)]);
    n++;
  }
  return { actualizados: n, errores, datos: await vigentes(q, empresaId, a) };
}

/** Cierra apartados que no se liberan (patente): se compensaron con el pago en la cuenta de pasivo. No genera cargador. */
export async function compensar(q: Q, empresaId: number, a: Acceso, ids: string[], nota: string) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const hechos: string[] = [];
  for (const id of ids || []) {
    const [r] = await q("SELECT id, codigo, observaciones FROM apartados WHERE empresa_id = $1 AND id_registro = $2 AND estado = 'VIGENTE'", [empresaId, id]);
    if (!r) throw new Error(id + ': ya no está vigente.');
    if (!compensaConPago(ctx.cat[r.codigo], r.codigo)) throw new Error(id + ' (' + r.codigo + '): este apartado se libera; no se compensa con el pago.');
    const obs = [String(r.observaciones || '').trim(), 'Compensado con pago' + (nota ? ': ' + String(nota).trim() : '')].filter(Boolean).join(' · ');
    await q("UPDATE apartados SET estado = 'COMPENSADO', liberar = false, lib_periodo = $2, lib_fecha = now(), lib_por = $3, observaciones = $4 WHERE id = $1", [r.id, ctx.per, a.email, obs]);
    hechos.push(id + ' ' + r.codigo);
  }
  await bitacora(q, empresaId, a.email, 'COMPENSADO CON PAGO', hechos.join(', ') + (nota ? ' · ' + nota : ''));
  return { mensaje: hechos.length + ' apartado(s) cerrado(s) por compensación con el pago. No se generó cargador.', datos: await vigentes(q, empresaId, a) };
}

/** Un cargador se anuló en SFL: se marca aquí. Si es de liberación, sus apartados vuelven a vigentes; si es de compensación no aplica. */
export async function anularCargador(q: Q, empresaId: number, a: Acceso, asientoId: number, ref: string) {
  exigirConta(a);
  const [s] = await q('SELECT id, numero, tipo, anulado_en FROM asientos WHERE empresa_id = $1 AND id = $2', [empresaId, asientoId]);
  if (!s) throw new Error('Ese cargador no existe.');
  if (s.anulado_en) throw new Error('El cargador ' + s.numero + ' ya está marcado como anulado.');
  if (s.tipo === 'APARTADO') throw new Error('El cargador ' + s.numero + ' es de un apartado del mes. Para anular un apartado escríbame: se hace con cuidado porque deja sin registro lo cargado por las áreas.');
  if (s.tipo === 'RECUPERACION') {
    const lib = await q("SELECT id_registro FROM apartados WHERE asiento_id = $1 AND estado <> 'VIGENTE' AND estado <> 'ANULADO'", [s.id]);
    if (lib.length) throw new Error('No se puede anular: ya se liberaron ' + lib.map(r => r.id_registro).join(', ') + '. Anule primero esa liberación.');
  }
  await q('UPDATE asientos SET anulado_en = now(), anulado_por = $2, anulacion_ref = $3 WHERE id = $1', [s.id, a.email, String(ref || '').trim()]);
  let devueltos: string[] = [];
  if (s.tipo === 'RECUPERACION') devueltos = (await q("UPDATE apartados SET estado = 'ANULADO' WHERE empresa_id = $1 AND asiento_id = $2 RETURNING id_registro || ' ' || codigo AS x", [empresaId, s.id])).map(r => 'anulado ' + r.x);
  if (s.tipo === 'AJUSTE') devueltos = await (await import('./modificar')).revertirPorAnulacion(q, s.id);
  if (s.tipo === 'LIBERACION') {
    devueltos = (await q(`UPDATE apartados SET estado = 'VIGENTE', lib_asiento_id = NULL, lib_periodo = '', lib_fecha = NULL, lib_por = '', liberar = false, marcado_por = '', fecha_marca = NULL
      WHERE empresa_id = $1 AND lib_asiento_id = $2 AND estado = 'LIBERADO' RETURNING id_registro, codigo`, [empresaId, s.id])).map(r => r.id_registro + ' ' + r.codigo);
  }
  await bitacora(q, empresaId, a.email, 'ANULADO EN SFL', s.tipo + ' ' + s.numero + (ref ? ' · ' + ref : '') + (devueltos.length ? ' · vuelven a vigentes: ' + devueltos.join(', ') : ''));
  return { mensaje: `Cargador ${s.numero} marcado como anulado en SFL.` + (devueltos.length ? (s.tipo === 'AJUSTE' ? ' ' + devueltos.join(', ') + '.' : s.tipo === 'RECUPERACION' ? ` Apartados anulados: ${devueltos.map(x => x.replace(/^anulado /, '')).join(', ')}. Anule también los de las otras casas de la misma recuperación.` : ` Volvieron a vigentes: ${devueltos.join(', ')}.`) : ''), devueltos };
}

export async function marcarFijos(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const v = await vigentes(q, empresaId, a);
  const ids = v.filas.filter(f => f.per === v.perAnt && f.fijo && !f.liberar && !f.compensa).map(f => ({ id: f.id, liberar: true }));
  const r = await marcar(q, empresaId, a, ids, a.email + ' (fijos)');
  return { ...r, mensaje: ids.length ? 'Se marcaron ' + ids.length + ' apartados fijos de ' + v.perAnt + '.' : 'No hay fijos de ' + v.perAnt + ' por marcar.' };
}

type FiltroLib = { soloMarcados: boolean; areas: string[] | null; ids?: string[]; automaticos?: boolean; excluirPer?: string };

async function prepararLiberacion(q: Q, ctx: Ctx, f: FiltroLib) {
  const filas = await q("SELECT * FROM apartados WHERE empresa_id = $1 AND estado = 'VIGENTE' ORDER BY id", [ctx.empresaId]);
  const elegidos = filas.filter(r =>
    (!f.soloMarcados || r.liberar) && (!f.areas || f.areas.indexOf(r.area) >= 0) && (!f.ids || f.ids.indexOf(r.id_registro) >= 0) &&
    (!f.automaticos || liberacionAutomatica(ctx.cat[r.codigo])) && (!f.excluirPer || r.periodo !== f.excluirPer) && !compensaConPago(ctx.cat[r.codigo], r.codigo));
  const errores: string[] = [], aps: (ApRegistro & { dbId: number; r: any; totalVES: number; totalUSD: number })[] = [];
  for (const r of elegidos) {
    const ls = await q('SELECT * FROM lineas WHERE apartado_id = $1 ORDER BY n', [r.id]);
    if (!ls.length) { errores.push(r.codigo + ' (' + r.id_registro + '): no se encontraron sus líneas.'); continue; }
    let orig: Linea[] = ls.map(l => ({ cc: l.cc, cuenta: l.cuenta, desc: l.descripcion, fuente: l.fuente, ref: l.referencia, nit: l.nit, tasa: num(l.tasa),
      dVES: num(l.d_ves), dUSD: num(l.d_usd), cVES: num(l.c_ves), cUSD: num(l.c_usd) }));
    let tot = { totalVES: num(r.total_ves), totalUSD: num(r.total_usd) };
    // Si Fletes tuvo liberaciones parciales, la liberación final solo invierte el saldo restante.
    if (String(r.area).toUpperCase() === 'FLETES') {
      const previos = await q('SELECT monto_usd, lineas FROM liberaciones_fletes_parciales WHERE empresa_id = $1 AND apartado_id = $2 ORDER BY id', [ctx.empresaId, r.id]);
      if (previos.length) {
        const usadas: Record<number, { usd: number; ves: number }> = {};
        for (const p of previos) {
          const detalle = typeof p.lineas === 'string' ? JSON.parse(p.lineas) : p.lineas;
          for (const x of detalle || []) {
            const k = Number(x.n); usadas[k] = usadas[k] || { usd: 0, ves: 0 };
            usadas[k].usd += num(x.usd); usadas[k].ves += num(x.ves);
          }
        }
        let liberadoVES = 0;
        orig = orig.map((l, i) => {
          const n = Number(ls[i].n), usado = usadas[n] || { usd: 0, ves: 0 };
          const netU = l.dUSD - l.cUSD, netV = l.dVES - l.cVES;
          if (netV >= 0) liberadoVES += usado.ves;
          const remU = Math.max(0, Math.abs(netU) - usado.usd), remV = Math.max(0, Math.abs(netV) - usado.ves);
          return { ...l, dUSD: netU >= 0 ? remU : 0, cUSD: netU < 0 ? remU : 0,
            dVES: netV >= 0 ? remV : 0, cVES: netV < 0 ? remV : 0 };
        });
        tot = { totalUSD: Math.max(0, num(r.total_usd) - previos.reduce((s, x) => s + num(x.monto_usd), 0)),
          totalVES: Math.max(0, num(r.total_ves) - liberadoVES) };
      }
    }
    aps.push({ dbId: r.id, r, idRegistro: r.id_registro, id: r.codigo, clase: r.clase || 'GASTO', ...tot, lineas: construirLiberacion(ctx, tot, orig) });
  }
  return { aps, errores };
}

export async function previaLiberacion(q: Q, empresaId: number, a: Acceso) {
  const ctx = await contexto(q, empresaId);
  const p = await prepararLiberacion(q, ctx, { soloMarcados: true, areas: a.conta ? null : a.areas });
  let asiento = '';
  if (p.aps.length) { try { asiento = numerosAsiento(ctx, p.aps, ctx.cfg.SFL_ASIENTO).texto; } catch (e: any) { p.errores.push(e.message); } }
  return { per: ctx.per, asiento, errores: p.errores,
    aps: p.aps.map(ap => ({ id: ap.idRegistro, apartado: ap.id, per: ap.r.periodo, usd: ap.totalUSD, ves: ap.totalVES, lineas: ap.lineas.length, mismoMes: ap.r.periodo === ctx.per })) };
}

async function ejecutarLiberacion(q: Q, ctx: Ctx, f: FiltroLib, quien: string, motivo: string, extra: string[]) {
  await tomarNumero(q, ctx.empresaId);
  const p = await prepararLiberacion(q, ctx, f);
  if (p.errores.length) throw new Error(p.errores.join(' | '));
  if (!p.aps.length) return null;
  const lt = lote('LB');
  const { asientos, usados } = await crearAsientos(q, ctx, 'LIBERACION', p.aps, quien, lt);
  for (const ap of p.aps) {
    const k = asientos.length === 1 ? asientos[0].id : asientos.find(x => x.numero === numerosDe(ctx, asientos, ap.clase))!.id;
    await q("UPDATE apartados SET estado = 'LIBERADO', lib_asiento_id = $2, lib_periodo = $3, lib_fecha = now(), lib_por = $4 WHERE id = $1", [ap.dbId, k, ctx.per, quien]);
  }
  const nLineas = asientos.reduce((s, x) => s + x.lineas, 0);
  await bitacora(q, ctx.empresaId, quien, 'LIBERACION', lt + (motivo ? ' · ' + motivo : '') + ' · asiento ' + usados.join(', ') + ' · ' + p.aps.length + ' apartados · ' + nLineas + ' líneas');
  await encolarCargador(q, ctx, 'LIBERACION', asientos, p.aps.map(ap => ({ ...ap, area: ap.r.area, moneda: ap.r.moneda, ref: ap.r.referencia } as any)), quien, extra, motivo);
  return { mensaje: 'Liberación ' + ctx.per + ': ' + p.aps.length + ' apartados, ' + nLineas + ' líneas. Asiento ' + usados.join(', ') + '.', asientos, liberados: p.aps.length };
}

export async function liberar(q: Q, empresaId: number, a: Acceso) {
  const ctx = await contexto(q, empresaId);
  const areasCorreo = a.conta ? [] : (await q('SELECT correos FROM responsables WHERE empresa_id = $1 AND area = ANY($2)', [empresaId, a.areas])).flatMap(r => listaCorreos(r.correos));
  const r = await ejecutarLiberacion(q, ctx, { soloMarcados: true, areas: a.conta ? null : a.areas }, a.email, '', areasCorreo);
  if (!r) throw new Error('No hay apartados marcados ☑ para liberar.');
  return r;
}

/** Último día del mes (o forzado): libera los de liberación automática (nómina) de meses anteriores. */
export async function liberarNomina(q: Q, empresaId: number, quien: string, forzar: boolean) {
  const ctx = await contexto(q, empresaId);
  const hoy = ahoraCaracas();
  if (!forzar && !tocaHoy(ctx.cfg.DIA_LIBERACION_AUTOMATICA || 'FIN', hoy)) return { liberados: 0 };
  const mes = etiquetaFecha(hoy);
  const r = await ejecutarLiberacion(q, ctx, { soloMarcados: false, areas: null, automaticos: true, excluirPer: mes }, quien, 'automático fin de mes ' + mes, []);
  return { liberados: r ? r.liberados : 0, mensaje: r?.mensaje };
}


/** Libera parcialmente un apartado de FLETES. El apartado sigue vigente y cada línea
 * usa su tasa histórica; el acumulado no puede superar el saldo original. */
export async function liberarFletesParcial(q: Q, empresaId: number, a: Acceso, idRegistro: string, montoUSD: number) {
  exigirConta(a);
  const monto = redondear(num(montoUSD), 2);
  if (!(monto > 0)) throw new Error('Indique un monto en USD mayor que cero.');
  const [ap] = await q(`SELECT * FROM apartados WHERE empresa_id = $1 AND id_registro = $2 AND estado = 'VIGENTE' FOR UPDATE`, [empresaId, idRegistro]);
  if (!ap) throw new Error('El apartado no está vigente o no existe.');
  if (String(ap.area).toUpperCase() !== 'FLETES' || String(ap.moneda).toUpperCase() !== 'USD') throw new Error('La liberación parcial solo aplica a apartados de FLETES en USD.');
  const originales = await q('SELECT * FROM lineas WHERE apartado_id = $1 ORDER BY n', [ap.id]);
  const previos = await q('SELECT monto_usd, lineas FROM liberaciones_fletes_parciales WHERE empresa_id = $1 AND apartado_id = $2 ORDER BY id', [empresaId, ap.id]);
  const usados: Record<number, number> = {};
  for (const p of previos) {
    const ls = typeof p.lineas === 'string' ? JSON.parse(p.lineas) : p.lineas;
    for (const l of ls || []) usados[Number(l.n)] = (usados[Number(l.n)] || 0) + num(l.usd);
  }
  const restantes = originales.map(l => {
    const original = Math.abs(num(l.d_usd) - num(l.c_usd));
    const usd = Math.max(0, original - (usados[Number(l.n)] || 0));
    return { l, usd, tasa: num(l.tasa) || num(ap.tasa) };
  });
  const saldo = Math.max(0, num(ap.total_usd) - previos.reduce((s, p) => s + num(p.monto_usd), 0));
  if (monto > saldo + 0.005) throw new Error(`La liberación excede el saldo pendiente de $ ${fmtMiles(saldo)}.`);
  const factor = monto / Math.max(0.000001, saldo);
  const elegibles = restantes.filter(x => x.usd > 0);
  const ultimos: Record<string, number> = {};
  elegibles.forEach((x, i) => { const lado = num(x.l.d_usd) - num(x.l.c_usd) >= 0 ? 'D' : 'C'; ultimos[lado] = i; });
  const asignado: Record<string, number> = { D: 0, C: 0 };
  const detalle = elegibles.map((x, i) => {
    const lado = num(x.l.d_usd) - num(x.l.c_usd) >= 0 ? 'D' : 'C';
    let usd = i === ultimos[lado] ? redondear(monto - asignado[lado], 2) : redondear(x.usd * factor, 2);
    usd = Math.max(0, Math.min(x.usd, usd)); asignado[lado] += usd;
    const ves = redondear(usd * x.tasa, 2);
    return { n: Number(x.l.n), usd, ves, tasa: x.tasa };
  }).filter(x => x.usd > 0);
  const lados = detalle.reduce((o: any, x: any) => { const orig = originales.find((l: any) => Number(l.n) === x.n); const lado = num(orig?.d_usd) - num(orig?.c_usd) >= 0 ? 'D' : 'C'; o[lado] += x.usd; return o; }, { D: 0, C: 0 });
  if (!detalle.length || Math.abs(lados.D - monto) > 0.02 || Math.abs(lados.C - monto) > 0.02) throw new Error('No fue posible distribuir la liberación proporcionalmente entre los débitos y créditos originales.');
  const byN = new Map(detalle.map(x => [x.n, x]));
  const totalBs = detalle.reduce((s, x) => {
    const original = originales.find((l: any) => Number(l.n) === x.n);
    return s + (num(original?.d_ves) - num(original?.c_ves) >= 0 ? x.ves : 0);
  }, 0);
  const lineas: Linea[] = originales.flatMap(l => {
    const d = byN.get(Number(l.n)); if (!d) return [];
    const netU = num(l.d_usd) - num(l.c_usd), netV = num(l.d_ves) - num(l.c_ves);
    // Conserva el sentido contable original y revierte proporcionalmente cada línea.
    const usd = d.usd, ves = d.ves;
    return [{
      cc: l.cc, cuenta: l.cuenta, desc: `Liberación parcial Fletes · ${l.descripcion}`,
      fuente: 'LIBERACION PARCIAL FLETES', ref: `LIBERACION PARCIAL FLETES ${ap.id_registro} · ${ap.periodo}`,
      nit: l.nit, tasa: d.tasa,
      dVES: netV < 0 ? ves : 0, dUSD: netU < 0 ? usd : 0,
      cVES: netV >= 0 ? ves : 0, cUSD: netU >= 0 ? usd : 0
    }];
  });
  const virtual: any = { idRegistro: ap.id_registro, id: ap.codigo, clase: ap.clase || 'GASTO', lineas };
  const lt = lote('LP');
  const { asientos, usados: nums } = await crearAsientos(q, await contexto(q, empresaId), 'LIBERACION', [virtual], a.email, lt);
  const asiento = asientos[0];
  await q(`INSERT INTO liberaciones_fletes_parciales (empresa_id, apartado_id, monto_usd, lineas, asiento_id, creado_por)
    VALUES ($1,$2,$3,$4,$5,$6)`, [empresaId, ap.id, monto, JSON.stringify(detalle), asiento.id, a.email]);
  await q('UPDATE apartados SET liberar = false, marcado_por = \'\', fecha_marca = NULL WHERE id = $1', [ap.id]);
  await bitacora(q, empresaId, a.email, 'LIBERACION PARCIAL FLETES',
    `${ap.id_registro} · USD ${fmtMiles(monto)} · Bs ${fmtMiles(totalBs)} · tasa histórica por línea · asiento ${nums.join(', ')}`);
  await encolarCargador(q, await contexto(q, empresaId), 'LIBERACION', asientos, [{ ...virtual, totalUSD: monto, totalVES: totalBs, ref: ap.referencia, moneda: 'USD' }], a.email, [], `Liberación parcial de Fletes ${ap.id_registro}`);
  return { mensaje: `Liberación parcial generada: $ ${fmtMiles(monto)} · Bs ${fmtMiles(totalBs)}. El apartado conserva un saldo de $ ${fmtMiles(saldo - monto)}.`, asientos, saldoUSD: saldo - monto };
}

/* ================================================================ configuración y asientos */
export async function guardarConfig(q: Q, empresaId: number, a: Acceso, v: { asiento?: string; tasaCorp?: number | string; tasaBcv?: number | string; periodo?: string }) {
  exigirConta(a);
  const poner = (k: string, val: string) => q('INSERT INTO config (empresa_id, clave, valor) VALUES ($1,$2,$3) ON CONFLICT (empresa_id, clave) DO UPDATE SET valor = EXCLUDED.valor', [empresaId, k, val]);
  const cambios: string[] = [];
  if (v.asiento !== undefined && String(v.asiento).trim()) {
    if (!/\d+$/.test(String(v.asiento).trim())) throw new Error('El número de asiento debe terminar en dígitos (ej. CG00003467).');
    await poner('SFL_ASIENTO', String(v.asiento).trim().toUpperCase()); cambios.push('asiento');
  }
  if (v.tasaCorp !== undefined && v.tasaCorp !== '') { const n = num(v.tasaCorp); if (!(n > 0)) throw new Error('Tasa corporativa inválida.'); await poner('TASA_CORPORATIVA', String(n)); cambios.push('tasa corporativa'); }
  if (v.tasaBcv !== undefined && v.tasaBcv !== '') { const n = num(v.tasaBcv); if (!(n > 0)) throw new Error('Tasa BCV inválida.'); await poner('TASA_BCV_CIERRE', String(n)); cambios.push('tasa BCV'); }
  if (v.periodo) { const m = String(v.periodo).match(/^(\d{4})-(0[1-9]|1[0-2])$/); if (!m) throw new Error('Mes inválido.'); await poner('PERIODO', m[1] + '-' + m[2] + '-01'); cambios.push('mes'); }
  if (cambios.length) await bitacora(q, empresaId, a.email, 'DATOS DEL MES', cambios.join(', '));
  return inicio(q, empresaId, a);
}

export async function listaAsientos(q: Q, empresaId: number, a: Acceso) {
  const filas = await q(`SELECT s.id, s.numero, s.tipo, s.periodo, s.fecha, s.creado_por, s.creado_en, s.anulado_en, s.anulacion_ref, COUNT(l.id) AS lineas,
      COALESCE(SUM(l.d_ves),0) AS dves, COALESCE(SUM(l.d_usd),0) AS dusd
    FROM asientos s LEFT JOIN asiento_lineas l ON l.asiento_id = s.id WHERE s.empresa_id = $1 GROUP BY s.id ORDER BY s.creado_en DESC, s.id DESC LIMIT 100`, [empresaId]);
  return filas.filter(f => a.conta || f.tipo === 'LIBERACION').map(f => ({
    id: f.id, numero: f.numero, tipo: f.tipo, per: f.periodo, fecha: fechaTexto(f.fecha), por: f.creado_por, t: new Date(f.creado_en).getTime(),
    lineas: num(f.lineas), ves: num(f.dves), usd: num(f.dusd), anulado: !!f.anulado_en, anulacion: f.anulacion_ref || ''
  }));
}

/** Columna date de Postgres → 'AAAA-MM-DD' (llega como texto o como fecha a medianoche UTC). */
export function fechaTexto(v: unknown): string { return v instanceof Date ? v.toISOString().slice(0, 10) : String(v || '').slice(0, 10); }

export async function lineasAsiento(q: Q, asientoId: number) {
  const [s] = await q('SELECT s.*, e.codigo AS empresa FROM asientos s JOIN empresas e ON e.id = s.empresa_id WHERE s.id = $1', [asientoId]);
  if (!s) throw new Error('Asiento no encontrado.');
  const ls = await q('SELECT * FROM asiento_lineas WHERE asiento_id = $1 ORDER BY consecutivo', [asientoId]);
  return { asiento: s, lineas: ls };
}

/* ================================================================ correos (los envía el robot) */
async function encolarCargador(q: Q, ctx: Ctx, tipo: string, asientos: { id: number; numero: string; lineas: number }[], aps: any[], usuario: string, extra: string[], motivo = '') {
  // Si lo generó Contabilidad desde el portal, no se envía: lo descarga en "Cargadores SFL".
  // Sí se envía cuando lo genera un área o el robot (liberación automática o por correo de pago).
  if (usuario.indexOf('@') > 0 && (await acceso(q, ctx.empresaId, usuario)).conta) return;
  const para = Array.from(new Set(ctx.correosCargador.concat(usuario.indexOf('@') > 0 ? [usuario.toLowerCase()] : []).concat(extra)));
  if (!para.length) return;
  const cuadre = resumen(aps);
  const html = `<div style="font-family:Arial;font-size:13px"><p>Se generó el asiento de <b>${tipo === 'APARTADO' ? 'APARTADO' : 'LIBERACIÓN'} ${esc(ctx.per)}</b> de <b>${esc(ctx.empresa)}</b>.</p>
    <p>Asiento SFL: <b>${asientos.map(a => esc(a.numero)).join(', ')}</b> · Generado por: ${esc(usuario)}${motivo ? ' · ' + esc(motivo) : ''}</p>
    <p>${cuadre.map(c => `${c.clase}: ${c.n} apartados · Bs ${fmtMiles(c.dV)} · $ ${fmtMiles(c.dU)} ${c.cuadra ? '✔ cuadra' : '✖ NO cuadra'}`).join('<br>')}</p>
    <table style="border-collapse:collapse;font-size:12px"><tr style="background:#1f3a5f;color:#fff"><th style="padding:4px 8px">ID Registro</th><th style="padding:4px 8px">Apartado</th><th style="padding:4px 8px">Total $</th><th style="padding:4px 8px">Total Bs</th></tr>
    ${aps.slice(0, 80).map(ap => `<tr><td style="padding:3px 8px;border-bottom:1px solid #ddd">${esc(ap.idRegistro)}</td><td style="padding:3px 8px;border-bottom:1px solid #ddd">${esc(ap.id)}</td><td style="padding:3px 8px;border-bottom:1px solid #ddd;text-align:right">${fmtMiles(ap.totalUSD)}</td><td style="padding:3px 8px;border-bottom:1px solid #ddd;text-align:right">${fmtMiles(ap.totalVES)}</td></tr>`).join('')}
    </table><p>El cargador dinámico SFL va adjunto.</p></div>`;
  const autoLiberacion = tipo === 'LIBERACION' && String(usuario).toLowerCase() === 'robot';
  await q('INSERT INTO correos_salida (empresa_id, para, asunto, html, asiento_ids, auto_liberacion) VALUES ($1,$2,$3,$4,$5,$6)',
    [ctx.empresaId, para.join(','), `Cargador SFL ${tipo === 'APARTADO' ? 'APARTADO' : 'LIBERACIÓN'} ${ctx.per} · ${ctx.empresa} · ${asientos.map(a => a.numero).join(', ')}`, html, asientos.map(a => a.id), autoLiberacion]);
}

/** Recordatorios del día por área (si forzar, a todas las activas). */
export async function recordatorios(q: Q, empresaId: number, forzar: boolean, appUrl: string, prueba?: string) {
  const ctx = await contexto(q, empresaId);
  const hoyD = ahoraCaracas(), per = etiquetaFecha(hoyD), hechos = await gestionadosDelMes(q, empresaId, per), enviados: string[] = [];
  const resp = await q('SELECT * FROM responsables WHERE empresa_id = $1', [empresaId]);
  const cargas = await q("SELECT area, codigo, monto FROM cargas WHERE empresa_id = $1 AND estado <> 'ANULADO'", [empresaId]);
  const vig = await q("SELECT * FROM apartados WHERE empresa_id = $1 AND estado = 'VIGENTE' ORDER BY id", [empresaId]);
  const bloques: string[] = [];
  for (const r of resp) {
    // En modo prueba se arma el recordatorio de cada área, pero va solo al correo de quien prueba.
    const correos = prueba ? [prueba] : listaCorreos(r.correos);
    if (!prueba && (!r.enviar || !correos.length)) continue;
    if (!forzar && !tocaHoy(r.dias, hoyD)) continue;
    const conMonto: Record<string, boolean> = {};
    cargas.filter(c => c.area === r.area && c.monto !== null).forEach(c => { conMonto[c.codigo] = true; });
    const oblig = Object.keys(ctx.cat).filter(c => areaDe(ctx.cat[c]) === r.area && esSi(ctx.cat[c]['Activo']) && obligatorioEnMes(ctx.cat[c], hoyD)).sort();
    const faltan = oblig.filter(c => !hechos[c] && !conMonto[c]);
    const porLiberar = vig.filter(v => v.area === r.area && !liberacionAutomatica(ctx.cat[v.codigo]));
    const lista = (arr: string[]) => arr.length ? '<ul>' + arr.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '<p style="color:#1b5e20">✔ Nada pendiente.</p>';
    const aviso = prueba ? `<p style="background:#fff4d6;padding:8px;border:1px solid #f5b82e">PRUEBA: este es el recordatorio que recibiría <b>${esc(listaCorreos(r.correos).join(', ') || '(sin correo configurado)')}</b>${r.enviar ? '' : ' (recordatorio desactivado para esta área)'}.</p>` : '';
    const html = `<div style="font-family:Arial;font-size:13px">${aviso}<p>Hola${r.responsable ? ' ' + esc(r.responsable) : ''},</p>
      <p>Recordatorio de apartados de <b>${esc(r.area)}</b> · <b>${esc(ctx.empresa)}</b> · mes <b>${per}</b>.</p>
      <h3 style="color:#b3261e">Obligatorios por cargar (${faltan.length})</h3>${lista(faltan)}
      <p><a href="${esc(appUrl)}" style="background:#1f3a5f;color:#fff;padding:8px 14px;border-radius:4px;text-decoration:none">Abrir el portal de apartados</a></p>
      <h3>Apartados vigentes de su área (${porLiberar.length})</h3>
      ${porLiberar.length ? '<table style="border-collapse:collapse;font-size:12px"><tr style="background:#1f3a5f;color:#fff"><th style="padding:4px 8px">ID Registro</th><th style="padding:4px 8px">Mes</th><th style="padding:4px 8px">Apartado</th><th style="padding:4px 8px">Total $</th><th style="padding:4px 8px">Factura</th></tr>' +
        porLiberar.slice(0, 60).map(v => `<tr><td style="padding:3px 8px;border-bottom:1px solid #ddd"><b>${esc(v.id_registro)}</b></td><td style="padding:3px 8px;border-bottom:1px solid #ddd">${esc(v.periodo)}</td><td style="padding:3px 8px;border-bottom:1px solid #ddd">${esc(v.codigo)}</td><td style="padding:3px 8px;border-bottom:1px solid #ddd;text-align:right">${fmtMiles(num(v.total_usd))}</td><td style="padding:3px 8px;border-bottom:1px solid #ddd">${esc(v.estatus_factura)}</td></tr>`).join('') +
        `</table><p>Si ya llegó la factura o se pagó, márquelo ☑ en el portal y genere la liberación, o responda indicando el <b>ID Registro</b> (ej. ${esc(porLiberar[0].id_registro)}) y la referencia del pago.</p>` : '<p>No hay apartados vigentes.</p>'}</div>`;
    if (prueba) bloques.push(html);   // en prueba: un solo correo por casa con todas las áreas
    else await q('INSERT INTO correos_salida (empresa_id, para, asunto, html) VALUES ($1,$2,$3,$4)',
      [empresaId, correos.join(','), `Recordatorio apartados ${r.area} · ${ctx.empresa} · ${per} · ${faltan.length} por cargar`, html]);
    enviados.push(r.area + ' → ' + correos.join(', ') + ' (' + faltan.length + ' por cargar)');
  }
  if (prueba && bloques.length) {
    await q('INSERT INTO correos_salida (empresa_id, para, asunto, html) VALUES ($1,$2,$3,$4)',
      [empresaId, prueba, `[PRUEBA] Recordatorios de apartados · ${ctx.empresa} · ${per} · ${bloques.length} áreas`, bloques.join('<hr style="margin:24px 0">')]);
    enviados.splice(0, enviados.length, `1 correo de prueba a ${prueba} con ${bloques.length} áreas`);
  }
  if (enviados.length) await bitacora(q, empresaId, prueba || 'robot', prueba ? 'RECORDATORIOS PRUEBA' : 'RECORDATORIOS', enviados.join(' | '));
  return { enviados };
}

/** Bandeja de salida: últimos correos de la casa y si el robot los está enviando. */
export async function bandeja(q: Q, empresaId: number) {
  const filas = await q('SELECT id, para, asunto, creado_en, enviado_en, error FROM correos_salida WHERE empresa_id = $1 ORDER BY id DESC LIMIT 25', [empresaId]);
  const [p] = await q("SELECT COUNT(*)::int n, MIN(creado_en) viejo FROM correos_salida WHERE empresa_id = $1 AND enviado_en IS NULL AND error = ''", [empresaId]);
  const [u] = await q('SELECT MAX(enviado_en) ultimo FROM correos_salida WHERE enviado_en IS NOT NULL');
  const minutos = p.viejo ? Math.round((Date.now() - new Date(p.viejo).getTime()) / 60000) : 0;
  return {
    pendientes: p.n, minutosEnCola: minutos, ultimoEnvio: u.ultimo,
    correos: filas.map(c => ({ id: c.id, para: c.para, asunto: c.asunto, creado: c.creado_en, enviado: c.enviado_en, error: c.error,
      estado: c.enviado_en ? 'ENVIADO' : c.error ? 'ERROR' : 'EN COLA' }))
  };
}

/** Vuelve a poner en cola un correo que dio error. */
export async function reintentarCorreo(q: Q, empresaId: number, id: number) {
  await q("UPDATE correos_salida SET error = '' WHERE id = $1 AND empresa_id = $2 AND enviado_en IS NULL", [id, empresaId]);
  return bandeja(q, empresaId);
}

/** Liberaciones que el robot generó y cuyo cargador fue enviado a Contabilidad. */
export async function liberacionesAutomaticas(q: Q, empresaId: number) {
  return q(`SELECT c.id, c.para, c.asunto, c.creado_en, c.enviado_en, c.error,
      c.gmail_message_id, c.erp_confirmado_en, c.erp_confirmado_por,
      COALESCE(string_agg(DISTINCT a.numero, ', '), '') AS asientos,
      COALESCE(string_agg(DISTINCT a.periodo, ', '), '') AS periodos
    FROM correos_salida c
    LEFT JOIN LATERAL unnest(c.asiento_ids) AS ids(asiento_id) ON true
    LEFT JOIN asientos a ON a.id = ids.asiento_id
    WHERE c.empresa_id = $1 AND c.auto_liberacion = true
    GROUP BY c.id ORDER BY c.creado_en DESC LIMIT 100`, [empresaId]);
}

/** Contabilidad confirma que el cargador de una liberación automática ya fue incorporado al ERP. */
export async function confirmarCargaERP(q: Q, empresaId: number, id: number, usuario: string) {
  const [c] = await q(`SELECT id, enviado_en, erp_confirmado_en FROM correos_salida
    WHERE id = $1 AND empresa_id = $2 AND auto_liberacion = true`, [id, empresaId]);
  if (!c) throw new Error('No se encontró una liberación automática para confirmar.');
  if (!c.enviado_en) throw new Error('No se puede confirmar: Gmail todavía no registra el envío del cargador.');
  if (c.erp_confirmado_en) throw new Error('Esta liberación ya fue confirmada como incorporada al ERP.');
  const actualizado = await q('UPDATE correos_salida SET erp_confirmado_en = now(), erp_confirmado_por = $3 WHERE id = $1 AND empresa_id = $2 AND erp_confirmado_en IS NULL RETURNING id', [id, empresaId, usuario]);
  if (!actualizado.length) throw new Error('La confirmación ya fue registrada por otro usuario. Actualice la pantalla.');
  await bitacora(q, empresaId, usuario, 'CARGADOR ERP CONFIRMADO', 'Liberación automática · correo #' + id + ' · cargador(es) incorporado(s) al ERP');
  return { ok: true };
}

/**
 * Correo de pagos: el robot envía los mensajes de remitentes autorizados; se marcan ☑ los apartados cuyo ID Registro aparezca.
 * Si LIBERAR_AUTOMATICO_CORREO = SI, se genera la liberación de una vez.
 */
/** Solo la configuración de correo: no releer terceros, cuentas, catálogo ni centros de costo. */
export async function configCorreoRobot(q: Q, empresaId: number): Promise<Record<string, string>> {
  const datos = await q("SELECT clave, valor FROM config WHERE empresa_id = $1 AND clave IN ('CORREOS_CONTABILIDAD','CORREO_REMITENTES_EXTRA','CORREO_DIAS','CORREO_BUSQUEDA_EXTRA')", [empresaId]);
  return Object.fromEntries(datos.map(r => [r.clave, r.valor]));
}

export async function remitentesAutorizados(q: Q, empresaId: number, configCorreo?: Record<string, string>): Promise<string[]> {
  const cfg = configCorreo || await configCorreoRobot(q, empresaId);
  const p = new Set(listaCorreos(cfg.CORREOS_CONTABILIDAD).concat(listaCorreos(cfg.CORREO_REMITENTES_EXTRA)));
  (await q('SELECT correos, usuarios FROM responsables WHERE empresa_id = $1', [empresaId])).forEach(r => listaCorreos(r.usuarios).concat(listaCorreos(r.correos)).forEach(x => p.add(x)));
  return Array.from(p);
}

export async function procesarCorreos(q: Q, empresaId: number, mensajes: { id: string; de: string; asunto: string; cuerpo: string; fecha: string }[]) {
  const ctx = await contexto(q, empresaId);
  const pref = ctx.prefijo + '-';
  const permitidos = await remitentesAutorizados(q, empresaId, ctx.cfg);
  const marcados: string[] = [], ids: string[] = [];
  for (const m of mensajes) {
    const de = (String(m.de).match(/[\w.+-]+@[\w.-]+/) || [''])[0].toLowerCase();
    if (permitidos.indexOf(de) < 0) continue;
    const texto = (m.asunto + '\n' + m.cuerpo).toUpperCase();
    const menciona = texto.indexOf(ctx.empresa) >= 0;
    for (const id of texto.match(/\b[A-Z]{2,3}-\d{4}-\d{4}\b/g) || []) {
      if (!(id.indexOf(pref) === 0 || (id.indexOf('AP-') === 0 && menciona))) continue;   // AP- = IDs antiguos: exige el nombre de la casa
      if (ids.indexOf(id) >= 0) continue;
      const [r] = await q("SELECT id, codigo, liberar, observaciones FROM apartados WHERE empresa_id = $1 AND id_registro = $2 AND estado = 'VIGENTE'", [empresaId, id]);
      if (!r || r.liberar) continue;
      const f = new Date(m.fecha);
      await q('UPDATE apartados SET liberar = true, marcado_por = $2, fecha_marca = $3, observaciones = $4 WHERE id = $1',
        [r.id, 'correo: ' + de, isNaN(f.getTime()) ? new Date() : f,
          (r.observaciones ? r.observaciones + ' | ' : '') + 'Pago notificado por correo ' + (isNaN(f.getTime()) ? '' : iso(f)) + ': ' + String(m.asunto).substring(0, 80)]);
      ids.push(id); marcados.push(id + ' ' + r.codigo + ' (' + de + ')');
    }
  }
  let liberados = 0;
  if (marcados.length) {
    await bitacora(q, empresaId, 'robot', 'CORREO', 'Marcados para liberar: ' + marcados.join(', '));
    if (esSi(ctx.cfg.LIBERAR_AUTOMATICO_CORREO)) {
      const r = await ejecutarLiberacion(q, ctx, { soloMarcados: true, areas: null, ids }, 'robot', 'pago notificado por correo', []);
      liberados = r ? r.liberados : 0;
    } else if (ctx.correosCargador.length) {
      await q('INSERT INTO correos_salida (empresa_id, para, asunto, html) VALUES ($1,$2,$3,$4)',
        [empresaId, ctx.correosCargador.join(','), 'Apartados marcados para liberar desde el correo · ' + ctx.empresa + ' · ' + marcados.length,
          '<div style="font-family:Arial;font-size:13px"><p>Se recibieron notificaciones de pago y se marcaron ☑ para liberar:</p><ul>' + marcados.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><p>Revise Vigentes en el portal y genere la liberación.</p></div>']);
    }
  }
  return { marcados, liberados };
}
