/**
 * Apartados preliminares → tasa de cierre.
 * Durante el mes se generan apartados con la tasa del momento; al cierre, en SFL se cambia la fecha del asiento y el sistema
 * reconvierte. Aquí se hace lo mismo para que la herramienta quede igual:
 *   - apartados en $  → se conservan los $ y se recalculan los Bs con la tasa BCV de cierre;
 *   - apartados en Bs → se conservan los Bs y se recalculan los $ con la tasa corporativa de cierre.
 * Se recalcula cada línea de reparto (como al generar) y la contrapartida queda por la suma, así el asiento cuadra.
 * Solo apartados del mes en curso, generados por la herramienta, vigentes y sin marcar para liberar. No toca la recuperación
 * PRISMA (sus Bs salen de la data) ni la provisión semanal. Se puede repetir: con las mismas tasas da lo mismo.
 */
import type { Q } from './db';
import { contexto, exigirConta, bitacora, type Acceso } from './servicio';
import { num, redondear } from './util';

const esBalance = (cuenta: string) => /^[12]\./.test(cuenta);

async function plan(q: Q, empresaId: number) {
  const ctx = await contexto(q, empresaId);
  const aps = await q(`SELECT a.id, a.id_registro, a.codigo, a.referencia, a.moneda, a.clase, a.tasa, a.total_ves, a.total_usd, a.asiento_id, s.numero
    FROM apartados a JOIN asientos s ON s.id = a.asiento_id
    JOIN catalogo c ON c.empresa_id = a.empresa_id AND c.codigo = a.codigo
    WHERE a.empresa_id = $1 AND a.periodo = $2 AND a.estado = 'VIGENTE' AND NOT a.liberar AND a.lib_asiento_id IS NULL
      AND COALESCE(c.datos->>'Registro doble moneda', 'NO') <> 'SI' AND a.codigo NOT LIKE 'RECUP %' AND s.tipo = 'APARTADO' AND s.anulado_en IS NULL ORDER BY a.id_registro`, [empresaId, ctx.per]);
  const avisos: string[] = [], filas: any[] = [];
  if (!(ctx.tasaBcv > 0) || !(ctx.tasaCorp > 0)) avisos.push('Faltan las tasas de cierre del mes (BCV y corporativa) en Datos del mes.');
  for (const a of aps) {
    const usd = String(a.moneda).toUpperCase() === 'USD', tasa = usd ? ctx.tasaBcv : ctx.tasaCorp;
    if (!(tasa > 0)) continue;
    const ls = await q('SELECT id, n, cuenta, d_ves, d_usd, c_ves, c_usd, tasa FROM lineas WHERE apartado_id = $1 ORDER BY n', [a.id]);
    const bal = ls.filter(l => esBalance(l.cuenta));
    if (bal.length !== 1) { avisos.push(`${a.id_registro} ${a.codigo}: tiene ${bal.length} líneas de balance; no se actualiza (revíselo a mano).`); continue; }
    const nuevas = ls.map(l => ({ ...l, d_ves: num(l.d_ves), d_usd: num(l.d_usd), c_ves: num(l.c_ves), c_usd: num(l.c_usd) }));
    let sv = 0, su = 0;
    for (const l of nuevas) {
      if (esBalance(l.cuenta)) continue;
      if (usd) { l.d_ves = redondear(l.d_usd * tasa, ctx.dec); l.c_ves = redondear(l.c_usd * tasa, ctx.dec); }
      else { l.d_usd = redondear(l.d_ves / tasa, ctx.dec); l.c_usd = redondear(l.c_ves / tasa, ctx.dec); }
      l.tasa = tasa; sv += l.d_ves - l.c_ves; su += l.d_usd - l.c_usd;
    }
    const b = nuevas.find(l => esBalance(l.cuenta))!;   // contrapartida = la suma, del lado contrario
    const deb = sv < 0 || (sv === 0 && su < 0);
    b.d_ves = deb ? redondear(-sv, ctx.dec) : 0; b.c_ves = deb ? 0 : redondear(sv, ctx.dec);
    b.d_usd = deb ? redondear(-su, ctx.dec) : 0; b.c_usd = deb ? 0 : redondear(su, ctx.dec); b.tasa = tasa;
    const tVes = redondear(Math.abs(sv), ctx.dec), tUsd = redondear(Math.abs(su), ctx.dec);
    const antes = usd ? num(a.total_ves) : num(a.total_usd), despues = usd ? tVes : tUsd;
    filas.push({ id: a.id, idRegistro: a.id_registro, codigo: a.codigo, ref: a.referencia, moneda: usd ? 'USD' : 'VES', asiento: a.numero, asientoId: a.asiento_id,
      tasaAntes: num(a.tasa), tasa, montoFijo: usd ? num(a.total_usd) : num(a.total_ves), antes, despues, dif: redondear(despues - antes, 2), cambia: Math.abs(despues - antes) >= 0.005,
      totalVes: tVes, totalUsd: tUsd, lineas: nuevas });
  }
  return { ctx, filas, avisos };
}

export async function previa(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const { ctx, filas, avisos } = await plan(q, empresaId);
  return { empresa: ctx.empresa, per: ctx.per, tasaBcv: ctx.tasaBcv, tasaCorp: ctx.tasaCorp, avisos,
    filas: filas.map(({ lineas, ...f }) => f), cambian: filas.filter(f => f.cambia).length,
    difVes: redondear(filas.filter(f => f.moneda === 'USD').reduce((s, f) => s + f.dif, 0), 2), difUsd: redondear(filas.filter(f => f.moneda === 'VES').reduce((s, f) => s + f.dif, 0), 2) };
}

export async function aplicar(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const { ctx, filas, avisos } = await plan(q, empresaId);
  if (avisos.some(x => x.startsWith('Faltan'))) throw new Error(avisos[0]);
  const hechas = filas.filter(f => f.cambia);
  for (const f of hechas) {
    for (const l of f.lineas) await q('UPDATE lineas SET d_ves = $2, d_usd = $3, c_ves = $4, c_usd = $5, tasa = $6 WHERE id = $1', [l.id, l.d_ves, l.d_usd, l.c_ves, l.c_usd, l.tasa]);
    await q('UPDATE apartados SET total_ves = $2, total_usd = $3, tasa = $4 WHERE id = $1', [f.id, f.totalVes, f.totalUsd, f.tasa]);
    // El cargador guardado (lo que se descarga) se actualiza igual, línea por línea y en el mismo orden.
    const al = await q('SELECT id FROM asiento_lineas WHERE asiento_id = $1 AND id_registro = $2 ORDER BY consecutivo', [f.asientoId, f.idRegistro]);
    if (al.length === f.lineas.length) for (let i = 0; i < al.length; i++) { const l = f.lineas[i]; await q('UPDATE asiento_lineas SET d_ves = $2, d_usd = $3, c_ves = $4, c_usd = $5 WHERE id = $1', [al[i].id, l.d_ves, l.d_usd, l.c_ves, l.c_usd]); }
    else avisos.push(`${f.idRegistro}: el cargador ${f.asiento} no se pudo actualizar línea por línea (el apartado sí).`);
  }
  if (hechas.length) await bitacora(q, empresaId, a.email, 'TASA DE CIERRE', `${ctx.per} · ${hechas.length} apartado(s) preliminares a tasa de cierre (BCV ${ctx.tasaBcv} para $, corporativa ${ctx.tasaCorp} para Bs) · asientos ${[...new Set(hechas.map(f => f.asiento))].join(', ')}`);
  return { actualizados: hechas.length, asientos: [...new Set(hechas.map(f => f.asiento))], avisos };
}
