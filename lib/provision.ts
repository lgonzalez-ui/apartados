/**
 * Provisión semanal (por exigencia de Gerencia) de rubros como sistemas (7.1.3.41.1.900).
 *  - Cada rubro se provisiona en SU moneda del catálogo (VES = bolívares, USD = dólares). Cada semana = 25 % acumulado por semana del
 *    apartado del mes anterior de ese rubro, en esa misma moneda (se puede cambiar el monto).
 *  - Las líneas llevan ambas monedas, con la tasa semanal según catálogo.
 *  - Cada semana la app genera su CARGADOR SFL (con la misma fuente y referencia del apartado, para que se unifiquen).
 *  - Antes del apartado final, Contabilidad anula esos asientos en SFL (proceso de anulación del sistema)
 *    y los marca «anulado en SFL» aquí; la vista previa del apartado avisa si falta alguno.
 *  - Reverso automático en el apartado del mes: APAGADO mientras el equipo lo evalúa.
 *    Se enciende con la clave PROV_SEM_REVERSO = SI en Configuración.
 */
import type { Q } from './db';
import { num, redondear, ahoraCaracas, etiquetaFecha, esSi, listaCorreos, plantilla } from './util';
import { contexto, bitacora, type Acceso } from './servicio';
import { pesosRegla, reglaDe, repartir, sustituciones, type Ctx, type Fila, type Linea, type Apartado } from './motor';

export const CUENTA_SISTEMAS = '7.1.3.41.1.900';
export const PCT_SEMANA = 0.25;

export type MonedaProv = 'USD' | 'VES';
/** Moneda del rubro (la «Moneda» del catálogo): en ella se calcula, se registra y se reversa su provisión. */
export function monedaDe(it: Fila): MonedaProv { return String(it['Moneda'] ?? '').trim().toUpperCase() === 'VES' ? 'VES' : 'USD'; }
const f2 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** «$ 300.00», «Bs 5,000.00» o «$ 300.00 + Bs 5,000.00» según lo que haya. */
export function textoTotal(usd: number, ves: number): string {
  const p = [usd ? '$ ' + f2(usd) : '', ves ? 'Bs ' + f2(ves) : ''].filter(Boolean);
  return p.length ? p.join(' + ') : '$ 0.00';
}

function exigirConta(a: Acceso) { if (!a.conta) throw new Error('La provisión semanal es solo para Contabilidad.'); }

/** ¿El rubro lleva provisión semanal? «Provisión semanal» = SI/NO en el catálogo; vacío = automático por la cuenta de sistemas. */
export function llevaProvision(it: Fila): boolean {
  const f = String(it['Provisión semanal'] ?? '').trim().toUpperCase();
  if (f) return esSi(f);
  return String(it['Cuenta gasto/ingreso'] || '').trim() === CUENTA_SISTEMAS;
}

/** Semana del mes de trabajo (1 a 4; del 22 en adelante es la 4). */
export function semanaActual(ctx: Ctx): number {
  const hoy = ahoraCaracas();
  if (etiquetaFecha(hoy) !== ctx.per) return 1;
  return Math.min(4, Math.ceil(hoy.getDate() / 7));
}

/** Reparto de los gastos de un rubro: su regla (1-3) o, si la pone el área (regla 4), como se repartió el mes anterior. */
async function pesos(q: Q, ctx: Ctx, it: Fila, codigo: string): Promise<{ cc: string; pct: number }[]> {
  const r = reglaDe(it);
  if (r >= 1 && r <= 3) return pesosRegla(ctx, it, r);
  const col = monedaDe(it) === 'VES' ? 'd_ves' : 'd_usd';   // se reparte como el mes anterior, en la moneda del rubro
  const ls = await q(`SELECT l.cc, SUM(l.${col}) u FROM lineas l JOIN apartados a ON a.id = l.apartado_id
    WHERE a.empresa_id = $1 AND a.codigo = $2 AND a.periodo = $3 AND l.cuenta !~ '^[12]\\.' GROUP BY l.cc`, [ctx.empresaId, codigo, ctx.perAnt]);
  const t = ls.reduce((s, x) => s + num(x.u), 0);
  if (!t) throw new Error('no se sabe cómo repartirlo por centro de costo (no hubo apartado en ' + ctx.perAnt + ').');
  return ls.map(x => ({ cc: x.cc, pct: num(x.u) / t }));
}

const CUENTA_HCM = '1.1.4.01.1.015';
function esSeguroHcm(codigo: string, it: Fila): boolean {
  return /^(SEG CCS MENSUAL|SEGUROS CARACAS)$/i.test(codigo.trim()) || (/SEG.*(?:CCS|CARACAS)/i.test(codigo) && String(it['Cuenta línea adicional'] || '').trim() === CUENTA_HCM);
}
async function baseHcm(q: Q, ctx: Ctx, codigo: string, it: Fila): Promise<number | null> {
  const col = monedaDe(it) === 'VES' ? 'd_ves - l.c_ves' : 'd_usd - l.c_usd';
  const [r] = await q(`SELECT SUM(l.${col}) monto FROM lineas l JOIN apartados a ON a.id=l.apartado_id WHERE a.empresa_id=$1 AND a.periodo=$2 AND a.codigo=$3 AND l.cuenta=$4`, [ctx.empresaId, ctx.perAnt, codigo, CUENTA_HCM]);
  return r?.monto == null ? null : redondear(num(r.monto), 2);
}
/** Líneas para transcribir en SFL, en la moneda del rubro (Bs o $): débito al gasto por centro de costo, crédito a la cuenta del apartado. */
export async function lineasProvision(q: Q, ctx: Ctx, it: Fila, codigo: string, monto: number, semana: number, hcmMensual?: number): Promise<Linea[]> {
  const esVes = monedaDe(it) === 'VES';
  const ps = await pesos(q, ctx, it, codigo);
  const tipo = String(it['Tasa'] || (esVes ? 'CORPORATIVA' : 'BCV')).trim().toUpperCase();
  if (!['BCV','CORPORATIVA'].includes(tipo)) throw new Error('Tipo de tasa inválido.');
  const tasa = tipo === 'BCV' ? ctx.tasaBcv : ctx.tasaCorp;
  if (!Number.isFinite(tasa) || tasa <= 0) throw new Error('Falta tasa ' + tipo);
  const usd = esVes ? redondear(monto / tasa, 2) : monto;
  const ves = esVes ? monto : redondear(monto * tasa, 2);
  let hU = 0, hV = 0;
  if (esSeguroHcm(codigo, it)) {
    const mensual = hcmMensual ?? await baseHcm(q, ctx, codigo, it);
    if (mensual == null || !Number.isFinite(mensual) || mensual < 0) throw new Error('Indique una estimación mensual HCM válida (puede ser cero).');
    const h = redondear(mensual * PCT_SEMANA * semana, 2);
    if (h > monto) throw new Error('La retención acumulada HCM supera el seguro bruto.');
    if (h && !ctx.cuentas[CUENTA_HCM]) throw new Error('La cuenta HCM no existe en el plan de cuentas.');
    hU = esVes ? redondear(h / tasa, 2) : h;
    hV = esVes ? h : redondear(h * tasa, 2);
  }
  const us = repartir(redondear(usd-hU,2), ps.map(p => p.pct), 2), vs = repartir(redondear(ves-hV,2), ps.map(p => p.pct), 2);
  // Mismos textos que el apartado del mes (fuente «APARTADO NOV.26» y la referencia del catálogo) para que SFL las unifique.
  const subs = sustituciones(ctx, usd, ves);
  subs.NIT = String(it['NIT'] || '').trim();
  subs.PROVEEDOR = String(ctx.terceros[subs.NIT] || '').replace(/[.,]+\s*$/, '').trim().substring(0, 35);
  const fuente = plantilla(String(it['Tipo'] || '').toUpperCase() === 'INGRESO' ? ctx.cfg.FUENTE_INGRESO : ctx.cfg.FUENTE_GASTO, subs);
  // Sin el monto ({USD}, {VES}…): así las 4 semanas llevan la misma referencia y SFL las suma en un solo monto.
  const sinMonto = String(it['Plantilla referencia'] ?? '').replace(/\s*(\$|Bs\.?)?\s*\{(USD|USD_COMA|USD_ES|VES)\}/gi, '').trim();
  const ref = plantilla(sinMonto, subs).replace(/\s+/g, ' ').trim() || `${codigo} ${ctx.per}`;
  void semana;
  const nit = String(it['NIT'] || '').trim(), cta = String(it['Cuenta gasto/ingreso']).trim(), contra = String(it['Cuenta contrapartida']).trim();
  const ls: Linea[] = ps.map((p, i) => ({ cc: p.cc, cuenta: cta, desc: codigo, fuente, ref, nit, tasa, dVES: vs[i], dUSD: us[i], cVES: 0, cUSD: 0 })).filter(l => l.dVES || l.dUSD);
  if (hU || hV) ls.push({ cc: ctx.ccContra, cuenta: CUENTA_HCM, desc: 'Retenciones HCM', fuente, ref, nit, tasa, dVES: hV, dUSD: hU, cVES: 0, cUSD: 0 });
  ls.push({ cc: ctx.ccContra, cuenta: contra, desc: codigo, fuente, ref, nit, tasa, dVES: 0, dUSD: 0, cVES: ves, cUSD: usd });
  return ls;
}

/** Pantalla: rubros, base del mes anterior, monto de la semana y lo ya registrado en el mes. */
export async function provisionSemanal(q: Q, empresaId: number, a: Acceso, semanaPedida?: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const semana = semanaPedida && semanaPedida >= 1 && semanaPedida <= 4 ? semanaPedida : semanaActual(ctx);
  const base: Record<string, { u: number; v: number }> = {};
  (await q('SELECT codigo, SUM(total_usd) u, SUM(total_ves) v FROM apartados WHERE empresa_id = $1 AND periodo = $2 GROUP BY codigo', [empresaId, ctx.perAnt])).forEach(r => { base[r.codigo] = { u: num(r.u), v: num(r.v) }; });
  const reg = await q(`SELECT p.*, s.anulado_en, s.anulado_por, s.anulacion_ref FROM provisiones_semanales p LEFT JOIN asientos s ON s.id = p.asiento_id
    WHERE p.empresa_id = $1 AND p.periodo = $2 ORDER BY p.semana, p.codigo`, [empresaId, ctx.per]);
  const hcmGuardadas = await q("SELECT detalle, fecha FROM bitacora WHERE empresa_id=$1 AND accion='PROVISION HCM ESTIMACION' AND detalle LIKE $2 ORDER BY fecha DESC", [empresaId, ctx.per + '|%']);
  const hcmPorCodigo: Record<string, number> = {};
  for (const x of hcmGuardadas) { const p = String(x.detalle || '').split('|'); if (p.length >= 3 && p[0] === ctx.per && hcmPorCodigo[p[1]] === undefined) hcmPorCodigo[p[1]] = num(p[2]); }
  const filas = [];
  for (const cod of Object.keys(ctx.cat).sort()) {
    const it = ctx.cat[cod];
    if (!llevaProvision(it) || !esSi(it['Activo'] ?? 'SI')) continue;
    const mon = monedaDe(it), esVes = mon === 'VES';
    const montoDe = (r: any) => num(esVes ? r.monto_ves : r.monto_usd);   // lo registrado, en la moneda del rubro
    // Base: el apartado del mes anterior en la moneda del rubro; si no hubo, el monto fijo del catálogo (está en esa misma moneda).
    const b = (base[cod] ? (esVes ? base[cod].v : base[cod].u) : 0) || num(it['Monto fijo']);
    const mias = reg.filter(r => r.codigo === cod);
    const deEsta = mias.find(r => r.semana === semana);
    const area = String(it['Área'] || 'FIJOS').trim().toUpperCase();
    const grupo = area === 'TESORERIA' ? 'TESORERIA' : area === 'FLETES' ? 'FLETES' : area === 'REBATE' ? 'REBATE' : 'FIJO';
    filas.push({
      codigo: cod, moneda: mon, area, grupo, cuenta: String(it['Cuenta gasto/ingreso'] || ''), contra: String(it['Cuenta contrapartida'] || ''), base: redondear(b, 2),
      sugerido: redondear(b * PCT_SEMANA * semana, 2), registrado: deEsta ? montoDe(deEsta) : null,
      acumulado: redondear(mias.filter(r => !r.anulado_en && !r.reversada).reduce((s, r) => s + montoDe(r), 0), 2), semanas: mias.map(r => r.semana),
      hcm: esSeguroHcm(cod, it), hcmBase: esSeguroHcm(cod, it) ? (hcmPorCodigo[cod] !== undefined ? hcmPorCodigo[cod] : (mias.filter(r => r.hcm_mensual != null).sort((a,b) => new Date(b.registrada_en).getTime()-new Date(a.registrada_en).getTime())[0]?.hcm_mensual != null ? num(mias.filter(r => r.hcm_mensual != null).sort((a,b) => new Date(b.registrada_en).getTime()-new Date(a.registrada_en).getTime())[0].hcm_mensual) : await baseHcm(q, ctx, cod, it))) : null,
      sinBase: !b
    });
  }
  const lotes = Array.from(new Set(reg.map(r => JSON.stringify([r.semana, r.asiento_id, r.asiento_sfl])))).map(k => {
    const [semana, asientoId, asiento] = JSON.parse(k);
    const rs = reg.filter(r => r.semana === semana && r.asiento_id === asientoId && r.asiento_sfl === asiento);
    const r = rs[0];
    return { semana, asientoId, asiento, registroId: r.id, codigos: rs.map(x => x.codigo), anulado: !!r.anulado_en, confirmado: rs.every(x => !!x.confirmado_en), reversada: rs.some(x => x.reversada), totalUSD: redondear(rs.reduce((a,x)=>a+num(x.monto_usd),0),2), totalVES: redondear(rs.reduce((a,x)=>a+num(x.monto_ves),0),2) };
  });
  const semanas = [1, 2, 3, 4].map(n => {
    const rs = reg.filter(r => r.semana === n);
    return { semana: n, registrada: rs.length > 0, asiento: rs[0]?.asiento_sfl || '', asientoId: rs[0]?.asiento_id ?? null, anulado: !!rs[0]?.anulado_en, anuladoEn: rs[0]?.anulado_en ? String(rs[0].anulado_en) : "", confirmado: !!rs[0]?.confirmado_en, tasaCorp: rs[0]?.tasa_corp, tasaBcv: rs[0]?.tasa_bcv, anuladoPor: rs[0]?.anulado_por || '', anulacionRef: rs[0]?.anulacion_ref || '', por: rs[0]?.registrada_por || '', total: redondear(rs.reduce((s, r) => s + num(r.monto_usd), 0), 2), totalUSD: redondear(rs.reduce((s, r) => s + num(r.monto_usd), 0), 2), totalVES: redondear(rs.reduce((s, r) => s + num(r.monto_ves), 0), 2), reversada: rs.length > 0 && rs.every(r => r.reversada) };
  });
  return { per: ctx.per, perAnt: ctx.perAnt, semana, pct: PCT_SEMANA * semana, tasaCorp: ctx.tasaCorp, tasaBcv: ctx.tasaBcv, asiento: ctx.cfg.SFL_ASIENTO, conReverso: esSi(ctx.cfg.PROV_SEM_REVERSO || 'NO'), filas, semanas, lotes, reversoPendiente: redondear(reg.filter(r => !r.reversada && !r.anulado_en).reduce((s, r) => s + num(r.monto_usd), 0), 2), reversoPendienteVES: redondear(reg.filter(r => !r.reversada && !r.anulado_en).reduce((s, r) => s + num(r.monto_ves), 0), 2) };
}

/** Guarda la estimación HCM del período inmediatamente, sin esperar a generar la provisión. */
export async function guardarEstimacionHcm(q: Q, empresaId: number, a: Acceso, codigo: string, monto: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  codigo = String(codigo || '').trim();
  const it = ctx.cat[codigo];
  if (!it || !esSeguroHcm(codigo, it)) throw new Error('El rubro no corresponde a Seguros Caracas.');
  monto = Number(monto);
  if (!Number.isFinite(monto) || monto < 0) throw new Error('Indique un monto HCM válido, igual o mayor que cero.');
  await bitacora(q, empresaId, a.email, 'PROVISION HCM ESTIMACION', `${ctx.per}|${codigo}|${redondear(monto,2)}`);
  return { periodo: ctx.per, codigo, monto: redondear(monto,2), mensaje: 'Estimación HCM guardada para ' + ctx.per + '.' };
}

/** Líneas para transcribir en SFL con los montos indicados (sin guardar). */
export async function lineasSemana(q: Q, empresaId: number, a: Acceso, semana: number, montos: Record<string, unknown>, tasas?: { tasaCorp: number; tasaBcv: number }) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  if (tasas) { ctx.tasaCorp = Number(tasas.tasaCorp); ctx.tasaBcv = Number(tasas.tasaBcv); if (![ctx.tasaCorp, ctx.tasaBcv].every(t => Number.isFinite(t) && t > 0)) throw new Error("Indique ambas tasas positivas."); }
  const guardadas = await q('SELECT * FROM provisiones_semanales WHERE empresa_id=$1 AND periodo=$2 AND semana=$3', [empresaId, ctx.per, semana]);
  const out: { codigo: string; moneda: MonedaProv; monto: number; usd: number; ves: number; lineas: Linea[]; error?: string }[] = [];
  for (const [cod, m] of Object.entries(montos || {})) {
    const entrada: { monto: unknown; hcmMensual?: unknown } = m && typeof m === "object" ? m as { monto: unknown; hcmMensual?: unknown } : { monto: m };
    const monto = redondear(num(entrada.monto), 2); if (!(monto > 0)) continue;
    if (guardadas.some(r => r.codigo === cod)) throw new Error('Rubro ya registrado en esta semana: ' + cod);
    const it = ctx.cat[cod]; if (!it || !llevaProvision(it) || !esSi(it["Activo"] ?? "SI")) throw new Error("Rubro no habilitado: " + cod);
    const moneda = monedaDe(it), usd = moneda === 'USD' ? monto : 0, ves = moneda === 'VES' ? monto : 0;
    try { const hcm = entrada.hcmMensual === undefined ? undefined : Number(entrada.hcmMensual); const lineas = await lineasProvision(q, ctx, it, cod, monto, semana, hcm); out.push({ codigo: cod, moneda, monto, usd: redondear(lineas.reduce((s,l)=>s+l.dUSD,0),2), ves: redondear(lineas.reduce((s,l)=>s+l.dVES,0),2), lineas }); }
    catch (e: any) { out.push({ codigo: cod, moneda, monto, usd, ves, lineas: [], error: e.message }); }
  }
  const totalUSD = redondear(out.reduce((s, x) => s + x.usd, 0), 2), totalVES = redondear(out.reduce((s, x) => s + x.ves, 0), 2);
  return { semana, per: ctx.per, items: out, total: totalUSD, totalUSD, totalVES, errores: out.filter(x => x.error).map(x => x.codigo + ': ' + x.error) };
}

/** Marca la semana como registrada en SFL (guarda los montos y las líneas exactas, para reversarlas al cierre). */
export async function registrarSemana(q: Q, empresaId: number, a: Acceso, semana: number, montos: Record<string, unknown>, asientoSfl: string, conCargador = false, tasas?: { tasaCorp: number; tasaBcv: number }) {
  exigirConta(a);
  semana = Math.round(num(semana));
  if (!(semana >= 1 && semana <= 4)) throw new Error('Semana no válida.');
  asientoSfl = String(asientoSfl || '').trim();
  if (!conCargador && !asientoSfl) throw new Error('Escriba el número de asiento que le dio SFL.');
  const ctx = await contexto(q, empresaId);
  const S = await import('./servicio');
  await S.tomarNumero(q, empresaId);
  const l = await lineasSemana(q, empresaId, a, semana, montos, tasas);
  if (l.errores.length) throw new Error('Corrija primero: ' + l.errores.join(' | '));
  if (!l.items.length) throw new Error('No hay montos para registrar.');
  let asientoId: number | null = null, msg = '';
  if (conCargador) {
    if (!asientoSfl) asientoSfl = await S.tomarNumero(q, empresaId);
    if (asientoSfl) {
      asientoSfl = asientoSfl.toUpperCase();
      if (!/\d+$/.test(asientoSfl)) throw new Error('Número SFL inválido.');
      const dup = await q('SELECT id FROM asientos WHERE empresa_id=$1 AND numero=$2 AND periodo=$3', [empresaId, asientoSfl, ctx.per]);
      if (dup.length) throw new Error('Número SFL ya utilizado en este mes.');
      await q("UPDATE config SET valor=$2 WHERE empresa_id=$1 AND clave='SFL_ASIENTO'", [empresaId, asientoSfl]);
    }
    const c = await S.cargadorProvision(q, ctx, l.items, a.email);
    asientoSfl = c.usados.join(', '); asientoId = c.asientos[0].id;
    msg = `Cargador ${asientoSfl} generado (${c.asientos.reduce((s, x) => s + x.lineas, 0)} líneas, ${textoTotal(l.totalUSD, l.totalVES)}). Descárguelo y súbalo a SFL.`;
  }
  for (const x of l.items) {
    await q(`INSERT INTO provisiones_semanales (empresa_id, periodo, semana, codigo, monto_usd, monto_ves, moneda, lineas, asiento_sfl, registrada_por, asiento_id, tasa_corp, tasa_bcv, hcm_mensual) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [empresaId, ctx.per, semana, x.codigo, x.usd, x.ves, x.moneda, JSON.stringify(x.lineas), asientoSfl, a.email, asientoId, tasas?.tasaCorp ?? ctx.tasaCorp, tasas?.tasaBcv ?? ctx.tasaBcv, montos[x.codigo] && typeof montos[x.codigo] === 'object' && 'hcmMensual' in (montos[x.codigo] as any) ? Number((montos[x.codigo] as any).hcmMensual) : null]);
  }
  for (const x of l.items) {
    if (!esSeguroHcm(x.codigo, ctx.cat[x.codigo])) continue;
    const entrada = montos[x.codigo];
    const base = await baseHcm(q, ctx, x.codigo, ctx.cat[x.codigo]);
    const mensual = entrada && typeof entrada === 'object' && 'hcmMensual' in entrada ? Number(entrada.hcmMensual) : base;
    await bitacora(q, empresaId, a.email, 'PROVISION HCM', `${ctx.per} S${semana} ${x.codigo} ${x.moneda} · base anterior ${base ?? 'sin dato'} · estimación mensual ${mensual} · asiento ${asientoSfl}`);
  }
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `S${semana} ${ctx.per} · ${conCargador ? 'cargador' : 'asiento SFL'} ${asientoSfl} · ${l.items.length} rubros · ${textoTotal(l.totalUSD, l.totalVES)}`);
  return { ...(await provisionSemanal(q, empresaId, a, semana)), mensaje: msg };
}

export async function deshacerSemana(q: Q, empresaId: number, a: Acceso, semana: number, registroId: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  await (await import('./servicio')).tomarNumero(q, empresaId);
  const [objetivo] = await q('SELECT asiento_id, asiento_sfl FROM provisiones_semanales WHERE empresa_id=$1 AND periodo=$2 AND semana=$3 AND id=$4', [empresaId,ctx.per,semana,registroId]);
  if (!objetivo) throw new Error('Seleccione un asiento válido.');

  const rs = await q(`SELECT p.reversada, p.asiento_id, p.asiento_sfl, s.anulado_en FROM provisiones_semanales p LEFT JOIN asientos s ON s.id = p.asiento_id
    WHERE p.empresa_id = $1 AND p.periodo = $2 AND p.semana = $3 AND p.asiento_id IS NOT DISTINCT FROM $4 AND p.asiento_sfl=$5`, [empresaId, ctx.per, semana, objetivo.asiento_id, objetivo.asiento_sfl]);
  if (!rs.length) throw new Error('Esa semana no está registrada.');
  if (rs.some(r => r.asiento_id && !r.anulado_en)) throw new Error(`Primero anule el asiento ${rs[0].asiento_sfl} en SFL y márquelo «Anulado en SFL»; después puede volver a generar la semana ${semana}.`);
  if (rs.some(r => r.reversada)) throw new Error('Esa semana ya se reversó en el apartado del mes: no se puede deshacer.');
  await q('DELETE FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND semana = $3 AND asiento_id IS NOT DISTINCT FROM $4 AND asiento_sfl=$5', [empresaId, ctx.per, semana, objetivo.asiento_id, objetivo.asiento_sfl]);
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `Deshizo el registro de S${semana} ${ctx.per}`);
  return provisionSemanal(q, empresaId, a, semana);
}

/** Marca como anulado en SFL el cargador de una semana (la anulación se hace en SFL; aquí queda el control). */
export async function anularSemana(q: Q, empresaId: number, a: Acceso, semana: number, ref: string, registroId: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  await (await import('./servicio')).tomarNumero(q, empresaId);
  const [objetivo] = await q('SELECT asiento_id, asiento_sfl FROM provisiones_semanales WHERE empresa_id=$1 AND periodo=$2 AND semana=$3 AND id=$4', [empresaId,ctx.per,semana,registroId]);
  if (!objetivo) throw new Error('Seleccione un asiento válido.');

  if (!String(ref || '').trim()) throw new Error('Indique la referencia de anulación.');
  const [r] = await q('SELECT DISTINCT asiento_id, asiento_sfl FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND semana = $3 AND asiento_id=$4', [empresaId, ctx.per, semana, objetivo.asiento_id]);
  if (!r) throw new Error(`La semana ${semana} no tiene cargador generado.`);
  const rev = await q("SELECT id FROM provisiones_semanales WHERE asiento_id=$1 AND reversada", [r.asiento_id]);
  if (rev.length) throw new Error("La provisión ya fue reversada al cierre.");
  await q('UPDATE asientos SET anulado_en = now(), anulado_por = $2, anulacion_ref = $3 WHERE id = $1 AND anulado_en IS NULL', [r.asiento_id, a.email, String(ref || '').trim()]);
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `Anulado en SFL: S${semana} ${ctx.per} · asiento ${r.asiento_sfl}${ref ? ' · ' + ref : ''}`);
  return provisionSemanal(q, empresaId, a, semana);
}

/** Cargadores de provisión semanal del mes que todavía no se marcaron anulados en SFL. */
export async function sinAnular(q: Q, ctx: Ctx) {
  const rs = await q(`SELECT p.semana, p.asiento_sfl, SUM(p.monto_usd) usd, SUM(p.monto_ves) ves FROM provisiones_semanales p JOIN asientos s ON s.id = p.asiento_id
    WHERE p.empresa_id = $1 AND p.periodo = $2 AND s.anulado_en IS NULL AND NOT p.reversada GROUP BY p.semana, p.asiento_sfl ORDER BY p.semana`, [ctx.empresaId, ctx.per]);
  return rs.map(r => ({ semana: r.semana, asiento: r.asiento_sfl, usd: redondear(num(r.usd), 2), ves: redondear(num(r.ves), 2) }));
}

/** Reverso de las provisiones semanales registradas del mes, como "apartados" de solo líneas para el cargador del cierre. */
export async function reversoDelMes(q: Q, ctx: Ctx): Promise<{ aps: (Apartado & { idRegistro: string })[]; ids: number[]; total: number; totalVES: number }> {
  if (!esSi(ctx.cfg.PROV_SEM_REVERSO || 'NO')) return { aps: [], ids: [], total: 0, totalVES: 0 };
  const rs = await q('SELECT id, semana, codigo, moneda, monto_usd, monto_ves, lineas FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND NOT reversada AND NOT EXISTS (SELECT 1 FROM asientos s WHERE s.id = provisiones_semanales.asiento_id AND s.anulado_en IS NOT NULL) ORDER BY codigo, semana', [ctx.empresaId, ctx.per]);
  const fuente = `REVERSO PROVISION SEMANAL ${ctx.per}`;
  const aps = rs.map(r => {
    const ls: Linea[] = (typeof r.lineas === 'string' ? JSON.parse(r.lineas) : r.lineas).map((l: Linea) => ({
      ...l, fuente, ref: `REV PROV SEM S${r.semana} ${ctx.per} ${r.codigo}`.slice(0, 60), dVES: num(l.cVES), cVES: num(l.dVES), dUSD: num(l.cUSD), cUSD: num(l.dUSD)
    }));
    // Mismo orden que un apartado de gasto: primero los centros de costo, al final la cuenta del apartado.
    ls.sort((x, y) => (/^[12]\./.test(x.cuenta) ? 1 : 0) - (/^[12]\./.test(y.cuenta) ? 1 : 0));
    return { id: r.codigo + ' · reverso provisión S' + r.semana, idRegistro: '', clase: 'GASTO', moneda: r.moneda === 'VES' ? 'VES' : 'USD', tasa: 0, ref: '', totalVES: num(r.monto_ves), totalUSD: num(r.monto_usd), responsable: '', lineas: ls };
  });
  return { aps, ids: rs.map(r => r.id), total: redondear(rs.reduce((s, r) => s + num(r.monto_usd), 0), 2), totalVES: redondear(rs.reduce((s, r) => s + num(r.monto_ves), 0), 2) };
}

/** Correo de los lunes a Contabilidad con los montos de la semana. */
export async function correoSemanal(q: Q, empresaId: number, appUrl: string, forzar = false) {
  const ctx = await contexto(q, empresaId);
  const hoy = ahoraCaracas();
  if (!forzar && hoy.getDay() !== 1) return { enviado: false, motivo: 'solo los lunes' };
  const sem = semanaActual(ctx), clave = `${ctx.per}-S${sem}`;
  if (!forzar && String(ctx.cfg.PROV_SEM_ULTIMO_CORREO || '') === clave) return { enviado: false, motivo: 'ya se envió ' + clave };
  const p = await provisionSemanal(q, empresaId, { conta: true, areas: [], email: 'robot' } as any, sem);
  if (!p.filas.length) return { enviado: false, motivo: 'no hay rubros con provisión semanal' };
  const para = listaCorreos(ctx.cfg.CORREOS_CONTABILIDAD);
  if (!para.length) return { enviado: false, motivo: 'falta CORREOS_CONTABILIDAD' };
  const tot = textoTotal(redondear(p.filas.filter(x => x.moneda === 'USD').reduce((s, x) => s + x.sugerido, 0), 2), redondear(p.filas.filter(x => x.moneda === 'VES').reduce((s, x) => s + x.sugerido, 0), 2));
  const html = `<div style="font-family:Arial;font-size:13px"><p>Provisión semanal <b>S${sem}</b> de <b>${ctx.empresa} · ${ctx.per}</b> (${sem * 25} % acumulado del apartado de ${ctx.perAnt}, en la moneda de cada rubro).</p>
    <table cellpadding="5" style="border-collapse:collapse;font-size:12px"><tr style="background:#eee"><th align="left">Rubro</th><th align="left">Cuenta</th><th align="left">Moneda</th><th align="right">Base ${ctx.perAnt}</th><th align="right">Semana</th><th align="right">Acumulado registrado</th></tr>
    ${p.filas.map(x => `<tr><td>${x.codigo}</td><td>${x.cuenta}</td><td>${x.moneda === 'VES' ? 'Bs' : '$'}</td><td align="right">${f2(x.base)}</td><td align="right"><b>${f2(x.sugerido)}</b></td><td align="right">${f2(x.acumulado)}</td></tr>`).join('')}
    <tr><td colspan="4"><b>Total semana</b></td><td align="right" colspan="2"><b>${tot}</b></td></tr></table>
    <p>Genere el cargador SFL de la semana desde <a href="${appUrl}">${appUrl}</a> › Provisión semanal.</p></div>`;
  await q('INSERT INTO correos_salida (empresa_id, para, asunto, html) VALUES ($1,$2,$3,$4)', [empresaId, para.join(','), `Provisión semanal S${sem} · ${ctx.empresa} · ${ctx.per} · ${tot}`, html]);
  await q(`INSERT INTO config (empresa_id, clave, valor) VALUES ($1,'PROV_SEM_ULTIMO_CORREO',$2) ON CONFLICT (empresa_id, clave) DO UPDATE SET valor = EXCLUDED.valor`, [empresaId, clave]);
  return { enviado: true, semana: sem };
}

export async function confirmarSemana(q: Q, empresaId: number, a: Acceso, semana: number, registroId: number) {
  exigirConta(a); const ctx = await contexto(q, empresaId);
  await (await import('./servicio')).tomarNumero(q, empresaId);
  const [objetivo] = await q('SELECT asiento_id, asiento_sfl FROM provisiones_semanales WHERE empresa_id=$1 AND periodo=$2 AND semana=$3 AND id=$4', [empresaId,ctx.per,semana,registroId]);
  if (!objetivo) throw new Error('Seleccione un asiento válido.');

  const rs = await q(`UPDATE provisiones_semanales p SET confirmado_en=now(), confirmado_por=$4 FROM asientos s WHERE p.asiento_id=s.id AND p.empresa_id=$1 AND p.periodo=$2 AND p.semana=$3 AND s.anulado_en IS NULL AND NOT p.reversada AND p.confirmado_en IS NULL AND p.asiento_id=$5 RETURNING p.id`, [empresaId,ctx.per,semana,a.email,objetivo.asiento_id]);
  if (!rs.length) throw new Error('No hay cargador pendiente de confirmar.');
  await bitacora(q,empresaId,a.email,'PROVISION SEMANAL',`Contabilizado en SFL: S${semana} ${ctx.per}`);
  return provisionSemanal(q,empresaId,a,semana);
}


/** Auxiliar mensual de Seguros Caracas: importes originales en USD y estado de facturación. */
export async function leerAuxiliarSegurosCaracas(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  if (!/FEBECA|BEVAL|SILLACA/i.test(ctx.empresa)) throw new Error('El auxiliar de Seguros Caracas solo está disponible para las empresas Mayoreo.');
  return await q(`SELECT periodo, anticipo_usd, retenciones_hcm_usd,
      (anticipo_usd-retenciones_hcm_usd) AS gasto_neto_usd, tasa_cierre, facturado,
      observaciones, actualizado_por, actualizado_en
    FROM seguros_caracas_auxiliar WHERE empresa_id=$1 ORDER BY periodo`, [empresaId]);
}

export async function guardarAuxiliarSegurosCaracas(q: Q, empresaId: number, a: Acceso, dato: {
  periodo: string; anticipo: number; retenciones: number; tasa?: number | null;
  facturado?: boolean; observaciones?: string;
}) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  if (!/FEBECA|BEVAL|SILLACA/i.test(ctx.empresa)) throw new Error('El auxiliar de Seguros Caracas solo está disponible para las empresas Mayoreo.');
  const periodoEntrada = String(dato.periodo || '').trim();
  // Acepta YYYY-MM, YYYY-MM-DD y formatos YYYY/MM enviados por algunos controles regionales.
  const periodoMatch = periodoEntrada.match(/^(\d{4})[-/](0[1-9]|1[0-2])(?:[-/]\d{1,2})?$/);
  const periodo = periodoMatch ? `${periodoMatch[1]}-${periodoMatch[2]}` : '';
  if (!periodo) throw new Error('Seleccione un período válido (mes y año).');
  const anticipo = Number(dato.anticipo), retenciones = Number(dato.retenciones);
  if (!Number.isFinite(anticipo) || anticipo < 0 || !Number.isFinite(retenciones) || retenciones < 0 || retenciones > anticipo)
    throw new Error('Revise los importes: las retenciones deben estar entre cero y el anticipo.');
  const tasa = dato.tasa == null || dato.tasa === 0 ? null : Number(dato.tasa);
  if (tasa !== null && (!Number.isFinite(tasa) || tasa <= 0)) throw new Error('La tasa de cierre debe ser positiva.');
  await q(`INSERT INTO seguros_caracas_auxiliar
      (empresa_id,periodo,anticipo_usd,retenciones_hcm_usd,tasa_cierre,facturado,observaciones,actualizado_por,actualizado_en)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
    ON CONFLICT (empresa_id,periodo) DO UPDATE SET
      anticipo_usd=EXCLUDED.anticipo_usd, retenciones_hcm_usd=EXCLUDED.retenciones_hcm_usd,
      tasa_cierre=EXCLUDED.tasa_cierre, facturado=EXCLUDED.facturado,
      observaciones=EXCLUDED.observaciones, actualizado_por=EXCLUDED.actualizado_por, actualizado_en=now()`,
    [empresaId,periodo,redondear(anticipo,2),redondear(retenciones,2),tasa,!!dato.facturado,String(dato.observaciones||''),a.email]);
  await bitacora(q,empresaId,a.email,'SEGUROS CARACAS AUXILIAR',`${periodo}|${redondear(anticipo,2)}|${redondear(retenciones,2)}|${!!dato.facturado}`);
  return { periodo, anticipo, retenciones, gastoNeto:redondear(anticipo-retenciones,2), facturado:!!dato.facturado };
}


/** Auxiliar genérico de compromisos: una fila por concepto y mes de reconocimiento. */
export async function leerAuxiliaresCompromisos(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  await contexto(q, empresaId);
  return q(`SELECT id, concepto, proveedor, periodo, monto_mensual, moneda,
      frecuencia_facturacion, momento_facturacion, facturado, observaciones
    FROM auxiliares_compromisos WHERE empresa_id=$1 ORDER BY periodo, concepto`, [empresaId]);
}

export async function guardarAuxiliarCompromiso(q: Q, empresaId: number, a: Acceso, dato: any) {
  exigirConta(a);
  await contexto(q, empresaId);
  const concepto = String(dato.concepto || '').trim();
  const proveedor = String(dato.proveedor || '').trim();
  const rawPeriodo = String(dato.periodo || '').trim();
  const m = rawPeriodo.match(/^(\d{4})[-/](0[1-9]|1[0-2])(?:[-/]\d{1,2})?$/);
  const periodo = m ? `${m[1]}-${m[2]}` : '';
  const monto = Number(dato.monto);
  const moneda = String(dato.moneda || 'USD').toUpperCase();
  const frecuencia = String(dato.frecuencia || 'MENSUAL').toUpperCase();
  const momento = String(dato.momento || 'VENCIDA').toUpperCase();
  if (!concepto || !periodo) throw new Error('Indique concepto y mes de reconocimiento.');
  if (!Number.isFinite(monto) || monto < 0) throw new Error('Indique un importe mensual válido.');
  if (!['USD','VES'].includes(moneda)) throw new Error('Moneda no válida.');
  if (!['MENSUAL','TRIMESTRAL','SEMESTRAL','ANUAL'].includes(frecuencia)) throw new Error('Frecuencia de facturación no válida.');
  if (!['VENCIDA','ANTICIPADA'].includes(momento)) throw new Error('Momento de facturación no válido.');
  const facturado = !!dato.facturado;
  await q(`INSERT INTO auxiliares_compromisos
    (empresa_id,concepto,proveedor,periodo,monto_mensual,moneda,frecuencia_facturacion,momento_facturacion,facturado,observaciones,actualizado_por,actualizado_en)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())
    ON CONFLICT (empresa_id,concepto,periodo) DO UPDATE SET
      proveedor=EXCLUDED.proveedor,monto_mensual=EXCLUDED.monto_mensual,moneda=EXCLUDED.moneda,
      frecuencia_facturacion=EXCLUDED.frecuencia_facturacion,momento_facturacion=EXCLUDED.momento_facturacion,
      facturado=EXCLUDED.facturado,observaciones=EXCLUDED.observaciones,
      actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()`,
    [empresaId,concepto,proveedor,periodo,redondear(monto,2),moneda,frecuencia,momento,facturado,String(dato.observaciones||''),a.email]);
  await bitacora(q,empresaId,a.email,'AUXILIAR COMPROMISO',`${concepto}|${periodo}|${redondear(monto,2)}|${moneda}|${frecuencia}|${momento}|${facturado}`);
  return { concepto, periodo, monto: redondear(monto,2), moneda, facturado };
}


/** Auxiliar de utilidades: acumulación mensual en USD por centro de costo. */
export async function leerAuxiliarUtilidades(q: Q, empresaId: number, a: Acceso, codigo: string) {
  exigirConta(a);
  await contexto(q, empresaId);
  const cod = String(codigo || '').trim();
  if (!/UTILIDAD/i.test(cod)) throw new Error('El auxiliar solo aplica a apartados de utilidades.');
  return q(`SELECT periodo, cc, monto_usd, facturado, observaciones
    FROM utilidades_auxiliar WHERE empresa_id=$1 AND codigo=$2 ORDER BY periodo, cc`, [empresaId,cod]);
}
export async function guardarAuxiliarUtilidades(q: Q, empresaId: number, a: Acceso, dato: any) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const cc = String(dato.cc || '').trim();
  const raw = String(dato.periodo || '').trim();
  const m = raw.match(/^(\d{4})[-/](0[1-9]|1[0-2])(?:[-/]\d{1,2})?$/);
  const periodo = m ? `${m[1]}-${m[2]}` : '';
  const monto = Number(dato.monto);
  // Resolver el concepto desde el catálogo de PERSONAL; no depender del texto que envía el navegador.
  const solicitado = String(dato.codigo || '').trim();
  const codigo = (solicitado && ctx.cat[solicitado] && /UTILIDAD/i.test(solicitado))
    ? solicitado
    : Object.keys(ctx.cat).find(k => /UTILIDAD/i.test(k) && areaDe(ctx.cat[k]) === 'PERSONAL');
  if (!codigo) throw new Error('No se encontró UTILIDADES CONVENCIONALES activo en el catálogo de Personal.');
  if (!cc) throw new Error('Seleccione un centro de costo.');
  if (!periodo) throw new Error('Seleccione el mes de reconocimiento.');
  if (!Number.isFinite(monto) || monto < 0) throw new Error('Indique un importe válido en USD.');
  if (!ctx.ccValido[cc]) throw new Error('El centro de costo ' + cc + ' no está activo en la empresa.');
  await q(`INSERT INTO utilidades_auxiliar
    (empresa_id,codigo,periodo,cc,monto_usd,facturado,observaciones,actualizado_por,actualizado_en)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,now())
    ON CONFLICT(empresa_id,codigo,periodo,cc) DO UPDATE SET
      monto_usd=EXCLUDED.monto_usd,facturado=EXCLUDED.facturado,observaciones=EXCLUDED.observaciones,
      actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()`,
    [empresaId,codigo,periodo,cc,redondear(monto,2),!!dato.facturado,String(dato.observaciones||''),a.email]);
  await bitacora(q,empresaId,a.email,'AUXILIAR UTILIDADES',`${codigo}|${periodo}|${cc}|${redondear(monto,2)}|${!!dato.facturado}`);
  return {codigo,periodo,cc,monto:redondear(monto,2),facturado:!!dato.facturado};
}

/** Guarda en una sola operación la distribución mensual completa de utilidades por centro de costo. */
export async function guardarAuxiliarUtilidadesLote(q: Q, empresaId: number, a: Acceso, datos: any[]) {
  exigirConta(a);
  if (!Array.isArray(datos)) throw new Error('Formato de distribución inválido.');
  const conMonto = datos.filter(d => String(d?.monto ?? '').trim() !== '');
  if (!conMonto.length) throw new Error('Introduce al menos un importe; los centros en blanco se ignoran.');
  const vistos = new Set<string>();
  const resultados = [];
  for (const dato of conMonto) {
    const cc = String(dato.cc || '').trim();
    if (!cc || vistos.has(cc)) throw new Error('Hay un centro de costo vacío o repetido entre los importes capturados.');
    vistos.add(cc);
    resultados.push(await guardarAuxiliarUtilidades(q, empresaId, a, dato));
  }
  return { guardados: resultados.length, resultados };
}
