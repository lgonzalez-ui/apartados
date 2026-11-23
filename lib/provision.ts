/**
 * Provisión semanal (por exigencia de Gerencia) de rubros como sistemas (7.1.3.41.1.900).
 *  - Solo en dólares. Cada semana = 25 % del apartado del mes anterior de ese rubro (se puede cambiar el monto).
 *  - Semana 1: la app genera el CARGADOR SFL (usa un número de asiento) y la deja registrada.
 *  - Semanas 2 a 4: la app da las líneas y Contabilidad hace los cambios a mano en SFL; luego la marca «registrada».
 *  - Reverso automático en el apartado del mes: APAGADO mientras el equipo lo evalúa.
 *    Se enciende con la clave PROV_SEM_REVERSO = SI en Configuración.
 */
import type { Q } from './db';
import { num, redondear, ahoraCaracas, etiquetaFecha, esSi, listaCorreos } from './util';
import { contexto, bitacora, type Acceso } from './servicio';
import { pesosRegla, reglaDe, repartir, type Ctx, type Fila, type Linea, type Apartado } from './motor';

export const CUENTA_SISTEMAS = '7.1.3.41.1.900';
export const PCT_SEMANA = 0.25;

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
  const ls = await q(`SELECT l.cc, SUM(l.d_usd) u FROM lineas l JOIN apartados a ON a.id = l.apartado_id
    WHERE a.empresa_id = $1 AND a.codigo = $2 AND a.periodo = $3 AND l.cuenta !~ '^[12]\\.' GROUP BY l.cc`, [ctx.empresaId, codigo, ctx.perAnt]);
  const t = ls.reduce((s, x) => s + num(x.u), 0);
  if (!t) throw new Error('no se sabe cómo repartirlo por centro de costo (no hubo apartado en ' + ctx.perAnt + ').');
  return ls.map(x => ({ cc: x.cc, pct: num(x.u) / t }));
}

/** Líneas en dólares para transcribir en SFL: débito al gasto por centro de costo, crédito a la cuenta del apartado. */
export async function lineasProvision(q: Q, ctx: Ctx, it: Fila, codigo: string, usd: number, semana: number): Promise<Linea[]> {
  const ps = await pesos(q, ctx, it, codigo);
  const montos = repartir(usd, ps.map(p => p.pct), 2);
  const fuente = `PROVISION SEMANAL S${semana} ${ctx.per}`, ref = `PROV SEM S${semana} ${ctx.per} ${codigo}`.slice(0, 60);
  const nit = String(it['NIT'] || '').trim(), cta = String(it['Cuenta gasto/ingreso']).trim(), contra = String(it['Cuenta contrapartida']).trim();
  const ls: Linea[] = ps.map((p, i) => ({ cc: p.cc, cuenta: cta, desc: codigo, fuente, ref, nit, tasa: 0, dVES: 0, dUSD: montos[i], cVES: 0, cUSD: 0 })).filter(l => l.dUSD);
  ls.push({ cc: ctx.ccContra, cuenta: contra, desc: codigo, fuente, ref, nit, tasa: 0, dVES: 0, dUSD: 0, cVES: 0, cUSD: redondear(usd, 2) });
  return ls;
}

/** Pantalla: rubros, base del mes anterior, monto de la semana y lo ya registrado en el mes. */
export async function provisionSemanal(q: Q, empresaId: number, a: Acceso, semanaPedida?: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const semana = semanaPedida && semanaPedida >= 1 && semanaPedida <= 4 ? semanaPedida : semanaActual(ctx);
  const base: Record<string, number> = {};
  (await q('SELECT codigo, SUM(total_usd) u FROM apartados WHERE empresa_id = $1 AND periodo = $2 GROUP BY codigo', [empresaId, ctx.perAnt])).forEach(r => { base[r.codigo] = num(r.u); });
  const reg = await q('SELECT * FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 ORDER BY semana, codigo', [empresaId, ctx.per]);
  const filas = [];
  for (const cod of Object.keys(ctx.cat).sort()) {
    const it = ctx.cat[cod];
    if (!llevaProvision(it) || !esSi(it['Activo'] ?? 'SI')) continue;
    const b = base[cod] || (String(it['Moneda']).toUpperCase() === 'USD' ? num(it['Monto fijo']) : 0);
    const mias = reg.filter(r => r.codigo === cod);
    const deEsta = mias.find(r => r.semana === semana);
    filas.push({
      codigo: cod, cuenta: String(it['Cuenta gasto/ingreso'] || ''), contra: String(it['Cuenta contrapartida'] || ''), base: redondear(b, 2),
      sugerido: redondear(b * PCT_SEMANA, 2), registrado: deEsta ? num(deEsta.monto_usd) : null,
      acumulado: redondear(mias.reduce((s, r) => s + num(r.monto_usd), 0), 2), semanas: mias.map(r => r.semana),
      sinBase: !b
    });
  }
  const semanas = [1, 2, 3, 4].map(n => {
    const rs = reg.filter(r => r.semana === n);
    return { semana: n, registrada: rs.length > 0, asiento: rs[0]?.asiento_sfl || '', asientoId: rs[0]?.asiento_id ?? null, por: rs[0]?.registrada_por || '', total: redondear(rs.reduce((s, r) => s + num(r.monto_usd), 0), 2), reversada: rs.length > 0 && rs.every(r => r.reversada) };
  });
  return { per: ctx.per, perAnt: ctx.perAnt, semana, pct: PCT_SEMANA, conReverso: esSi(ctx.cfg.PROV_SEM_REVERSO || 'NO'), filas, semanas, reversoPendiente: redondear(reg.filter(r => !r.reversada).reduce((s, r) => s + num(r.monto_usd), 0), 2) };
}

/** Líneas para transcribir en SFL con los montos indicados (sin guardar). */
export async function lineasSemana(q: Q, empresaId: number, a: Acceso, semana: number, montos: Record<string, unknown>) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const out: { codigo: string; usd: number; lineas: Linea[]; error?: string }[] = [];
  for (const [cod, m] of Object.entries(montos || {})) {
    const usd = redondear(num(m), 2); if (!(usd > 0)) continue;
    const it = ctx.cat[cod]; if (!it) continue;
    try { out.push({ codigo: cod, usd, lineas: await lineasProvision(q, ctx, it, cod, usd, semana) }); }
    catch (e: any) { out.push({ codigo: cod, usd, lineas: [], error: e.message }); }
  }
  return { semana, per: ctx.per, items: out, total: redondear(out.reduce((s, x) => s + x.usd, 0), 2), errores: out.filter(x => x.error).map(x => x.codigo + ': ' + x.error) };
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
    msg = `Cargador ${asientoSfl} generado (${c.asientos.reduce((s, x) => s + x.lineas, 0)} líneas, $ ${l.total.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}). Descárguelo y súbalo a SFL.`;
  }
  for (const x of l.items) {
    await q(`INSERT INTO provisiones_semanales (empresa_id, periodo, semana, codigo, monto_usd, lineas, asiento_sfl, registrada_por, asiento_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [empresaId, ctx.per, semana, x.codigo, x.usd, JSON.stringify(x.lineas), asientoSfl, a.email, asientoId]);
  }
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `S${semana} ${ctx.per} · ${conCargador ? 'cargador' : 'asiento SFL'} ${asientoSfl} · ${l.items.length} rubros · $ ${l.total.toFixed(2)}`);
  return { ...(await provisionSemanal(q, empresaId, a, semana)), mensaje: msg };
}

export async function deshacerSemana(q: Q, empresaId: number, a: Acceso, semana: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const rs = await q('SELECT reversada, asiento_id, asiento_sfl FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND semana = $3', [empresaId, ctx.per, semana]);
  if (!rs.length) throw new Error('Esa semana no está registrada.');
  if (rs[0].asiento_id) throw new Error(`La semana ${semana} se generó con el cargador ${rs[0].asiento_sfl}, que ya usó su número de asiento: no se puede deshacer. Corrija la diferencia a mano en SFL.`);
  if (rs.some(r => r.reversada)) throw new Error('Esa semana ya se reversó en el apartado del mes: no se puede deshacer.');
  await q('DELETE FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND semana = $3', [empresaId, ctx.per, semana]);
  await bitacora(q, empresaId, a.email, 'PROVISION SEMANAL', `Deshizo el registro de S${semana} ${ctx.per}`);
  return provisionSemanal(q, empresaId, a, semana);
}

/** Reverso de las provisiones semanales registradas del mes, como "apartados" de solo líneas para el cargador del cierre. */
export async function reversoDelMes(q: Q, ctx: Ctx): Promise<{ aps: (Apartado & { idRegistro: string })[]; ids: number[]; total: number }> {
  if (!esSi(ctx.cfg.PROV_SEM_REVERSO || 'NO')) return { aps: [], ids: [], total: 0 };
  const rs = await q('SELECT id, semana, codigo, monto_usd, lineas FROM provisiones_semanales WHERE empresa_id = $1 AND periodo = $2 AND NOT reversada ORDER BY codigo, semana', [ctx.empresaId, ctx.per]);
  const fuente = `REVERSO PROVISION SEMANAL ${ctx.per}`;
  const aps = rs.map(r => {
    const ls: Linea[] = (typeof r.lineas === 'string' ? JSON.parse(r.lineas) : r.lineas).map((l: Linea) => ({
      ...l, fuente, ref: `REV PROV SEM S${r.semana} ${ctx.per} ${r.codigo}`.slice(0, 60), dVES: 0, cVES: 0, dUSD: num(l.cUSD), cUSD: num(l.dUSD)
    }));
    // Mismo orden que un apartado de gasto: primero los centros de costo, al final la cuenta del apartado.
    ls.sort((x, y) => (/^[12]\./.test(x.cuenta) ? 1 : 0) - (/^[12]\./.test(y.cuenta) ? 1 : 0));
    return { id: r.codigo + ' · reverso provisión S' + r.semana, idRegistro: '', clase: 'GASTO', moneda: 'USD', tasa: 0, ref: '', totalVES: 0, totalUSD: num(r.monto_usd), responsable: '', lineas: ls };
  });
  return { aps, ids: rs.map(r => r.id), total: redondear(rs.reduce((s, r) => s + num(r.monto_usd), 0), 2) };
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
  const f2 = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tot = p.filas.reduce((s, x) => s + x.sugerido, 0);
  const html = `<div style="font-family:Arial;font-size:13px"><p>Provisión semanal <b>S${sem}</b> de <b>${ctx.empresa} · ${ctx.per}</b> (25 % del apartado de ${ctx.perAnt}, en dólares).</p>
    <table cellpadding="5" style="border-collapse:collapse;font-size:12px"><tr style="background:#eee"><th align="left">Rubro</th><th align="left">Cuenta</th><th align="right">Base ${ctx.perAnt} $</th><th align="right">Semana $</th><th align="right">Acumulado registrado $</th></tr>
    ${p.filas.map(x => `<tr><td>${x.codigo}</td><td>${x.cuenta}</td><td align="right">${f2(x.base)}</td><td align="right"><b>${f2(x.sugerido)}</b></td><td align="right">${f2(x.acumulado)}</td></tr>`).join('')}
    <tr><td colspan="3"><b>Total semana</b></td><td align="right"><b>${f2(tot)}</b></td><td></td></tr></table>
    <p>${sem === 1 ? 'Semana 1: genere el cargador SFL desde' : 'Haga los cambios a mano en SFL; las líneas por centro de costo están en'} <a href="${appUrl}">${appUrl}</a> › Provisión semanal.</p></div>`;
  await q('INSERT INTO correos_salida (empresa_id, para, asunto, html) VALUES ($1,$2,$3,$4)', [empresaId, para.join(','), `Provisión semanal S${sem} · ${ctx.empresa} · ${ctx.per} · $ ${f2(tot)}`, html]);
  await q(`INSERT INTO config (empresa_id, clave, valor) VALUES ($1,'PROV_SEM_ULTIMO_CORREO',$2) ON CONFLICT (empresa_id, clave) DO UPDATE SET valor = EXCLUDED.valor`, [empresaId, clave]);
  return { enviado: true, semana: sem };
}
