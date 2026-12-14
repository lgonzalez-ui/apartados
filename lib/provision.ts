/**
 * Provisión semanal (por exigencia de Gerencia) de rubros como sistemas (7.1.3.41.1.900).
 *  - Cada rubro se provisiona en SU moneda del catálogo (VES = bolívares, USD = dólares). Cada semana = 25 % del
 *    apartado del mes anterior de ese rubro, en esa misma moneda (se puede cambiar el monto).
 *  - Las líneas llevan solo la moneda del rubro y un 0 en la otra, para que el reverso del apartado cierre exacto.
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
export const CUENTA_HCM = '1.1.4.01.1.015';
export function esHcm(it: Fila, codigo: string) {
  return String(it['Cuenta línea adicional'] || '').trim() === CUENTA_HCM || /SEG\s+CCS|SEGUROS?\s+CARACAS/i.test(codigo);
}
async function baseHcm(q: Q, ctx: Ctx, it: Fila, codigo: string) {
  const col = monedaDe(it) === 'VES' ? 'ves' : 'usd';
  const [r] = await q(`SELECT SUM(l.d_${col}-l.c_${col}) monto FROM lineas l JOIN apartados a ON a.id=l.apartado_id WHERE a.empresa_id=$1 AND a.periodo=$2 AND a.codigo=$3 AND l.cuenta=$4`, [ctx.empresaId,ctx.perAnt,codigo,CUENTA_HCM]);
  return r?.monto == null ? null : redondear(num(r.monto),2);
}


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

/** Líneas para transcribir en SFL, en la moneda del rubro (Bs o $): débito al gasto por centro de costo, crédito a la cuenta del apartado. */
export async function lineasProvision(q: Q, ctx: Ctx, it: Fila, codigo: string, monto: number, semana: number, hcm = 0): Promise<Linea[]> {
  const esVes = monedaDe(it) === 'VES';
  const ps = await pesos(q, ctx, it, codigo);
  if (hcm < 0 || hcm > monto) throw new Error('Retención HCM fuera del importe bruto semanal.');
  if (hcm && !ctx.cuentas[CUENTA_HCM]) throw new Error('Falta la cuenta HCM en el plan de cuentas.');
  const montos = repartir(redondear(monto-hcm,2), ps.map(p => p.pct), 2);
  // Mismos textos que el apartado del mes (fuente «APARTADO NOV.26» y la referencia del catálogo) para que SFL las unifique.
  const subs = sustituciones(ctx, esVes ? 0 : monto, esVes ? monto : 0);
  subs.NIT = String(it['NIT'] || '').trim();
  subs.PROVEEDOR = String(ctx.terceros[subs.NIT] || '').replace(/[.,]+\s*$/, '').trim().substring(0, 35);
  const fuente = plantilla(String(it['Tipo'] || '').toUpperCase() === 'INGRESO' ? ctx.cfg.FUENTE_INGRESO : ctx.cfg.FUENTE_GASTO, subs);
  // Sin el monto ({USD}, {VES}…): así las 4 semanas llevan la misma referencia y SFL las suma en un solo monto.
  const sinMonto = String(it['Plantilla referencia'] ?? '').replace(/\s*(\$|Bs\.?)?\s*\{(USD|USD_COMA|USD_ES|VES)\}/gi, '').trim();
  const ref = plantilla(sinMonto, subs).replace(/\s+/g, ' ').trim() || `${codigo} ${ctx.per}`;
  void semana;
  const nit = String(it['NIT'] || '').trim(), cta = String(it['Cuenta gasto/ingreso']).trim(), contra = String(it['Cuenta contrapartida']).trim();
  const ls: Linea[] = ps.map((p, i) => ({ cc: p.cc, cuenta: cta, desc: codigo, fuente, ref, nit, tasa: 0, dVES: esVes ? montos[i] : 0, dUSD: esVes ? 0 : montos[i], cVES: 0, cUSD: 0 })).filter(l => l.dVES || l.dUSD);
  if (hcm) ls.push({cc:ctx.ccContra, cuenta:CUENTA_HCM, desc:'Retenciones HCM', fuente, ref, nit, tasa:0, dVES:esVes?hcm:0, dUSD:esVes?0:hcm, cVES:0,cUSD:0});
  ls.push({ cc: ctx.ccContra, cuenta: contra, desc: codigo, fuente, ref, nit, tasa: 0, dVES: 0, dUSD: 0, cVES: esVes ? redondear(monto, 2) : 0, cUSD: esVes ? 0 : redondear(monto, 2) });
  if (esHcm(it,codigo)) {
    const tasa = String(it['Tasa'] || (esVes?'CORPORATIVA':'BCV')).trim().toUpperCase() === 'CORPORATIVA' ? ctx.tasaCorp : ctx.tasaBcv;
    if (!(tasa > 0)) throw new Error('Falta tasa de cambio para Seguros Caracas.');
    const deb = ls.slice(0,-1), pas = ls[ls.length-1];
    const conv = (v:number) => redondear(esVes?v/tasa:v*tasa,2);
    for (const l of deb) { l.tasa=tasa; if(esVes) l.dUSD=conv(l.dVES); else l.dVES=conv(l.dUSD); }
    pas.tasa=tasa;
    if(esVes) pas.cUSD=redondear(deb.reduce((a,l)=>a+l.dUSD,0),2); else pas.cVES=redondear(deb.reduce((a,l)=>a+l.dVES,0),2);
  }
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
    const hcm = esHcm(it,cod);
    const hcmAnterior = hcm ? await baseHcm(q,ctx,it,cod) : null;
    const hcmMensual = hcm ? (ctx.cfg['HCM_'+ctx.per+'_'+cod] ?? hcmAnterior) : null;
    filas.push({
      hcm, hcmAnterior, hcmMensual: hcmMensual == null ? null : num(hcmMensual),
      codigo: cod, moneda: mon, area, grupo, cuenta: String(it['Cuenta gasto/ingreso'] || ''), contra: String(it['Cuenta contrapartida'] || ''), base: redondear(b, 2),
      sugerido: redondear(b * PCT_SEMANA, 2), registrado: deEsta ? montoDe(deEsta) : null,
      acumulado: redondear(mias.reduce((s, r) => s + montoDe(r), 0), 2), semanas: mias.map(r => r.semana),
      sinBase: !b
    });
  }
  const semanas = [1, 2, 3, 4].map(n => {
    const rs = reg.filter(r => r.semana === n);
    return { semana: n, registrada: rs.length > 0, asiento: rs[0]?.asiento_sfl || '', asientoId: rs[0]?.asiento_id ?? null, anulado: !!rs[0]?.anulado_en, anuladoPor: rs[0]?.anulado_por || '', anulacionRef: rs[0]?.anulacion_ref || '', por: rs[0]?.registrada_por || '', total: redondear(rs.reduce((s, r) => s + num(r.monto_usd), 0), 2), totalUSD: redondear(rs.reduce((s, r) => s + num(r.monto_usd), 0), 2), totalVES: redondear(rs.reduce((s, r) => s + num(r.monto_ves), 0), 2), reversada: rs.length > 0 && rs.every(r => r.reversada) };
  });
  return { per: ctx.per, perAnt: ctx.perAnt, semana, pct: PCT_SEMANA, conReverso: esSi(ctx.cfg.PROV_SEM_REVERSO || 'NO'), filas, semanas, reversoPendiente: redondear(reg.filter(r => !r.reversada).reduce((s, r) => s + num(r.monto_usd), 0), 2), reversoPendienteVES: redondear(reg.filter(r => !r.reversada).reduce((s, r) => s + num(r.monto_ves), 0), 2) };
}

/** Líneas para transcribir en SFL con los montos indicados (sin guardar). */
export async function lineasSemana(q: Q, empresaId: number, a: Acceso, semana: number, montos: Record<string, unknown>) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const out: { codigo: string; moneda: MonedaProv; monto: number; usd: number; ves: number; lineas: Linea[]; error?: string }[] = [];
  for (const [cod, m] of Object.entries(montos || {})) {
    const entrada = m && typeof m === "object" ? m as {monto?:unknown; hcmMensual?:unknown} : {monto:m};
    const monto = redondear(num(entrada.monto), 2); if (!(monto > 0)) continue;
    const it = ctx.cat[cod]; if (!it) continue;
    const moneda = monedaDe(it), usd = moneda === 'USD' ? monto : 0, ves = moneda === 'VES' ? monto : 0;
    try {
      const [prev] = await q('SELECT lineas,monto_usd,monto_ves FROM provisiones_semanales WHERE empresa_id=$1 AND periodo=$2 AND semana=$3 AND codigo=$4',[empresaId,ctx.per,semana,cod]);
      if (prev) { out.push({codigo:cod,moneda,monto,usd:num(prev.monto_usd),ves:num(prev.monto_ves),lineas:typeof prev.lineas==='string'?JSON.parse(prev.lineas):prev.lineas}); continue; }
      let hcm=0;
      if(esHcm(it,cod)) {
        const raw = entrada.hcmMensual ?? ctx.cfg['HCM_'+ctx.per+'_'+cod] ?? await baseHcm(q,ctx,it,cod);
        if(raw == null || raw === '' || !Number.isFinite(Number(raw)) || Number(raw)<0) throw new Error('Indique la estimación mensual HCM (puede ser cero).');
        const mensual=Number(raw);
        hcm=redondear(mensual*semana*PCT_SEMANA,2)-redondear(mensual*(semana-1)*PCT_SEMANA,2);
      }
      const lineas = await lineasProvision(q, ctx, it, cod, monto, semana, redondear(hcm,2));
      out.push({ codigo: cod, moneda, monto, usd: redondear(lineas.reduce((a,l)=>a+l.cUSD,0),2), ves: redondear(lineas.reduce((a,l)=>a+l.cVES,0),2), lineas });
    }
    catch (e: any) { out.push({ codigo: cod, moneda, monto, usd, ves, lineas: [], error: e.message }); }
  }
  const totalUSD = redondear(out.reduce((s, x) => s + x.usd, 0), 2), totalVES = redondear(out.reduce((s, x) => s + x.ves, 0), 2);
  return { semana, per: ctx.per, items: out, total: totalUSD, totalUSD, totalVES, errores: out.filter(x => x.error).map(x => x.codigo + ': ' + x.error) };
}

/** Marca la semana como registrada en SFL (guarda los montos y las líneas exactas, para reversarlas al cierre). */
export async function registrarSemana(q: Q, empresaId: number, a: Acceso, semana: number, montos: Record<string, unknown>, asientoSfl: string, conCargador = false) {
  exigirConta(a);
  semana = Math.round(num(semana));
  if (!(semana >= 1 && semana <= 4)) throw new Error('Semana no válida.');
  asientoSfl = String(asientoSfl || '').trim();
  if (!conCargador && !asientoSfl) throw new Error('Escriba el número de asiento que le dio SFL.');
  const ctx = await contexto(q, empresaId);
  const [ya] = await q('SELECT COUNT(*)::int n FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND semana = $3', [empresaId, ctx.per, semana]);
  if (ya.n) throw new Error(`La semana ${semana} de ${ctx.per} ya está registrada. Si hay que corregirla, primero «Deshacer registro».`);
  const l = await lineasSemana(q, empresaId, a, semana, montos);
  if (l.errores.length) throw new Error('Corrija primero: ' + l.errores.join(' | '));
  if (!l.items.length) throw new Error('No hay montos para registrar.');
  let asientoId: number | null = null, msg = '';
  if (conCargador) {
    const S = await import('./servicio');
    const c = await S.cargadorProvision(q, ctx, l.items, a.email);
    asientoSfl = c.usados.join(', '); asientoId = c.asientos[0].id;
    msg = `Cargador ${asientoSfl} generado (${c.asientos.reduce((s, x) => s + x.lineas, 0)} líneas, ${textoTotal(l.totalUSD, l.totalVES)}). Descárguelo y súbalo a SFL.`;
  }
  for (const x of l.items) {
    const entrada=montos[x.codigo] as {hcmMensual?:unknown};
    if(esHcm(ctx.cat[x.codigo],x.codigo) && entrada?.hcmMensual != null) {
      await q('INSERT INTO config (empresa_id,clave,valor) VALUES ($1,$2,$3) ON CONFLICT (empresa_id,clave) DO UPDATE SET valor=EXCLUDED.valor',[empresaId,'HCM_'+ctx.per+'_'+x.codigo,String(entrada.hcmMensual)]);
      await bitacora(q,empresaId,a.email,'HCM',`${ctx.per} S${semana} ${x.codigo}: estimación mensual ${entrada.hcmMensual} ${x.moneda}`);
    }
    await q(`INSERT INTO provisiones_semanales (empresa_id, periodo, semana, codigo, monto_usd, monto_ves, moneda, lineas, asiento_sfl, registrada_por, asiento_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [empresaId, ctx.per, semana, x.codigo, x.usd, x.ves, x.moneda, JSON.stringify(x.lineas), asientoSfl, a.email, asientoId]);
  }
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `S${semana} ${ctx.per} · ${conCargador ? 'cargador' : 'asiento SFL'} ${asientoSfl} · ${l.items.length} rubros · ${textoTotal(l.totalUSD, l.totalVES)}`);
  return { ...(await provisionSemanal(q, empresaId, a, semana)), mensaje: msg };
}

export async function deshacerSemana(q: Q, empresaId: number, a: Acceso, semana: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const rs = await q(`SELECT p.reversada, p.asiento_id, p.asiento_sfl, s.anulado_en FROM provisiones_semanales p LEFT JOIN asientos s ON s.id = p.asiento_id
    WHERE p.empresa_id = $1 AND p.periodo = $2 AND p.semana = $3`, [empresaId, ctx.per, semana]);
  if (!rs.length) throw new Error('Esa semana no está registrada.');
  if (rs[0].asiento_id && !rs[0].anulado_en) throw new Error(`Primero anule el asiento ${rs[0].asiento_sfl} en SFL y márquelo «Anulado en SFL»; después puede volver a generar la semana ${semana}.`);
  if (rs.some(r => r.reversada)) throw new Error('Esa semana ya se reversó en el apartado del mes: no se puede deshacer.');
  await q('DELETE FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND semana = $3', [empresaId, ctx.per, semana]);
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `Deshizo el registro de S${semana} ${ctx.per}`);
  return provisionSemanal(q, empresaId, a, semana);
}

/** Marca como anulado en SFL el cargador de una semana (la anulación se hace en SFL; aquí queda el control). */
export async function anularSemana(q: Q, empresaId: number, a: Acceso, semana: number, ref: string) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const [r] = await q('SELECT DISTINCT asiento_id, asiento_sfl FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND semana = $3 AND asiento_id IS NOT NULL', [empresaId, ctx.per, semana]);
  if (!r) throw new Error(`La semana ${semana} no tiene cargador generado.`);
  await q('UPDATE asientos SET anulado_en = now(), anulado_por = $2, anulacion_ref = $3 WHERE id = $1 AND anulado_en IS NULL', [r.asiento_id, a.email, String(ref || '').trim()]);
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `Anulado en SFL: S${semana} ${ctx.per} · asiento ${r.asiento_sfl}${ref ? ' · ' + ref : ''}`);
  return provisionSemanal(q, empresaId, a, semana);
}

/** Cargadores de provisión semanal del mes que todavía no se marcaron anulados en SFL. */
export async function sinAnular(q: Q, ctx: Ctx) {
  const rs = await q(`SELECT p.semana, p.asiento_sfl, SUM(p.monto_usd) usd, SUM(p.monto_ves) ves FROM provisiones_semanales p JOIN asientos s ON s.id = p.asiento_id
    WHERE p.empresa_id = $1 AND p.periodo = $2 AND s.anulado_en IS NULL GROUP BY p.semana, p.asiento_sfl ORDER BY p.semana`, [ctx.empresaId, ctx.per]);
  return rs.map(r => ({ semana: r.semana, asiento: r.asiento_sfl, usd: redondear(num(r.usd), 2), ves: redondear(num(r.ves), 2) }));
}

/** Reverso de las provisiones semanales registradas del mes, como "apartados" de solo líneas para el cargador del cierre. */
export async function reversoDelMes(q: Q, ctx: Ctx): Promise<{ aps: (Apartado & { idRegistro: string })[]; ids: number[]; total: number; totalVES: number }> {
  if (!esSi(ctx.cfg.PROV_SEM_REVERSO || 'NO')) return { aps: [], ids: [], total: 0, totalVES: 0 };
  const rs = await q('SELECT id, semana, codigo, moneda, monto_usd, monto_ves, lineas FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND NOT reversada ORDER BY codigo, semana', [ctx.empresaId, ctx.per]);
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
  const html = `<div style="font-family:Arial;font-size:13px"><p>Provisión semanal <b>S${sem}</b> de <b>${ctx.empresa} · ${ctx.per}</b> (25 % del apartado de ${ctx.perAnt}, en la moneda de cada rubro).</p>
    <table cellpadding="5" style="border-collapse:collapse;font-size:12px"><tr style="background:#eee"><th align="left">Rubro</th><th align="left">Cuenta</th><th align="left">Moneda</th><th align="right">Base ${ctx.perAnt}</th><th align="right">Semana</th><th align="right">Acumulado registrado</th></tr>
    ${p.filas.map(x => `<tr><td>${x.codigo}</td><td>${x.cuenta}</td><td>${x.moneda === 'VES' ? 'Bs' : '$'}</td><td align="right">${f2(x.base)}</td><td align="right"><b>${f2(x.sugerido)}</b></td><td align="right">${f2(x.acumulado)}</td></tr>`).join('')}
    <tr><td colspan="4"><b>Total semana</b></td><td align="right" colspan="2"><b>${tot}</b></td></tr></table>
    <p>Genere el cargador SFL de la semana desde <a href="${appUrl}">${appUrl}</a> › Provisión semanal.</p></div>`;
  await q('INSERT INTO correos_salida (empresa_id, para, asunto, html) VALUES ($1,$2,$3,$4)', [empresaId, para.join(','), `Provisión semanal S${sem} · ${ctx.empresa} · ${ctx.per} · ${tot}`, html]);
  await q(`INSERT INTO config (empresa_id, clave, valor) VALUES ($1,'PROV_SEM_ULTIMO_CORREO',$2) ON CONFLICT (empresa_id, clave) DO UPDATE SET valor = EXCLUDED.valor`, [empresaId, clave]);
  return { enviado: true, semana: sem };
}
