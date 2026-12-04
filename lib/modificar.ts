/**
 * Cambiar el monto de un apartado vigente (ej. fletes o The Forest por decisión de gerencia).
 *  - DIARIO: el asiento aún está en el diario de SFL y se edita a mano allá. Aquí se corrigen las líneas del apartado y el
 *    cargador guardado (sin número nuevo), para quedar iguales.
 *  - MAYOR: el asiento ya está mayorizado. Sale un cargador nuevo con el REVERSO de lo asentado y el NUEVO monto, con la
 *    misma referencia; el apartado queda con el monto nuevo (al liberar se revierte ese).
 * El monto nuevo se reparte en los mismos centros y cuentas, en la misma proporción y a la misma tasa del apartado.
 * Si el cargador del ajuste se anula en SFL («Anulado en SFL»), el apartado vuelve a como estaba.
 */
import type { Q } from './db';
import type { Linea } from './motor';
import { sustituciones } from './motor';
import { contexto, exigirConta, bitacora, crearAsientos, lote, compensar, type Acceso } from './servicio';
import { num, redondear, plantilla, fmtNum } from './util';

const esBalance = (c: string) => /^[12]\./.test(c);

async function cargar(q: Q, empresaId: number, idRegistro: string) {
  const [ap] = await q(`SELECT id, id_registro, codigo, referencia, moneda, clase, tasa, total_ves, total_usd, estado, liberar, asiento_id, periodo, observaciones
    FROM apartados WHERE empresa_id = $1 AND id_registro = $2`, [empresaId, idRegistro]);
  if (!ap) throw new Error('No encuentro el apartado ' + idRegistro + '.');
  if (ap.estado !== 'VIGENTE') throw new Error(idRegistro + ' no está vigente.');
  if (ap.liberar) throw new Error(idRegistro + ' está marcado para liberar: desmárquelo primero.');
  if (String(ap.codigo).startsWith('RECUP ')) throw new Error('La recuperación PRISMA se ajusta desde su módulo (ajustes / complemento).');
  const ls = await q('SELECT id, n, nit, cc, cuenta, descripcion, fuente, referencia, d_ves, d_usd, c_ves, c_usd, tasa FROM lineas WHERE apartado_id = $1 ORDER BY n', [ap.id]);
  const ctx = await contexto(q, empresaId);
  const cuentaAdicional = String(ctx.cat[ap.codigo]?.['Cuenta línea adicional'] || '').trim();
  if (String(ctx.cat[ap.codigo]?.['Registro doble moneda'] || '').toUpperCase() === 'SI') throw new Error(idRegistro + ': este apartado está configurado en doble moneda. La modificación conjunta de Bs y USD debe realizarse mediante un ajuste específico; no use el modificador de una sola moneda.');
  const balances = ls.filter(l => esBalance(l.cuenta) && l.cuenta !== cuentaAdicional);
  if (balances.length !== 1) throw new Error(idRegistro + ': no se identifica una única cuenta de contrapartida; ajústelo a mano.');
  if (cuentaAdicional && ls.filter(l => l.cuenta === cuentaAdicional).length > 1) throw new Error(idRegistro + ': la línea adicional aparece más de una vez; requiere revisión manual.');
  return { ap, ls, cuentaAdicional };
}

/** Reparte el monto nuevo en las mismas líneas (misma proporción y tasa). Devuelve las líneas nuevas (mismo orden). */
function recalcular(ap: any, ls: any[], nuevo: number, dec: number) {
  const usd = String(ap.moneda).toUpperCase() === 'USD';
  const base = (l: any) => usd ? num(l.d_usd) - num(l.c_usd) : num(l.d_ves) - num(l.c_ves);   // con signo (débito +)
  const dist = ls.filter(l => !esBalance(l.cuenta));
  const viejo = dist.reduce((s, l) => s + base(l), 0);
  if (!viejo) throw new Error('El apartado tiene monto 0: no se puede repartir.');
  const signo = Math.sign(viejo), objetivo = signo * Math.abs(nuevo), f = objetivo / viejo;
  let acum = 0;
  const nuevas = ls.map(l => ({ ...l, d_ves: num(l.d_ves), d_usd: num(l.d_usd), c_ves: num(l.c_ves), c_usd: num(l.c_usd), tasa: num(l.tasa) }));
  const d = nuevas.filter(l => !esBalance(l.cuenta));
  d.forEach((l, i) => {
    const b = i === d.length - 1 ? redondear(objetivo - acum, dec) : redondear(base(l) * f, dec); acum += b;
    const t = l.tasa || num(ap.tasa) || (usd ? Math.abs((num(l.d_ves) - num(l.c_ves)) / (base(l) || 1)) : Math.abs(base(l) / ((num(l.d_usd) - num(l.c_usd)) || 1)));
    const otra = usd ? redondear(Math.abs(b) * t, dec) : redondear(Math.abs(b) / t, dec), deb = b >= 0;
    if (usd) { l.d_usd = deb ? Math.abs(b) : 0; l.c_usd = deb ? 0 : Math.abs(b); l.d_ves = deb ? otra : 0; l.c_ves = deb ? 0 : otra; }
    else { l.d_ves = deb ? Math.abs(b) : 0; l.c_ves = deb ? 0 : Math.abs(b); l.d_usd = deb ? otra : 0; l.c_usd = deb ? 0 : otra; }
    l.tasa = t;
  });
  const sv = d.reduce((s, l) => s + l.d_ves - l.c_ves, 0), su = d.reduce((s, l) => s + l.d_usd - l.c_usd, 0);
  const bl = nuevas.find(l => esBalance(l.cuenta))!, deb = sv < 0;
  bl.d_ves = deb ? redondear(-sv, dec) : 0; bl.c_ves = deb ? 0 : redondear(sv, dec); bl.d_usd = deb ? redondear(-su, dec) : 0; bl.c_usd = deb ? 0 : redondear(su, dec);
  return { nuevas, totalVes: redondear(Math.abs(sv), dec), totalUsd: redondear(Math.abs(su), dec), antes: Math.abs(viejo) };
}

/** Recalcula apartados con una línea adicional independiente (p. ej. Retenciones HCM). */
function recalcularCompuesto(ap: any, ls: any[], cuentaAdicional: string, nuevoGasto: number, nuevoAdicional: number, dec: number) {
  const usd = String(ap.moneda).toUpperCase() === 'USD';
  const base = (l: any) => usd ? num(l.d_usd) - num(l.c_usd) : num(l.d_ves) - num(l.c_ves);
  const adicional = ls.find(l => l.cuenta === cuentaAdicional);
  const contra = ls.find(l => esBalance(l.cuenta) && l.cuenta !== cuentaAdicional);
  const distOriginal = ls.filter(l => !esBalance(l.cuenta));
  if (!adicional) throw new Error('No se encontró la línea de retenciones ' + cuentaAdicional + ' en el apartado. No se puede modificar sin reconstruir su asiento original.');
  if (!contra || !distOriginal.length) throw new Error('La estructura del apartado compuesto está incompleta.');
  if (!(nuevoGasto > 0) || nuevoAdicional < 0) throw new Error('El gasto debe ser mayor que cero y las retenciones no pueden ser negativas.');
  const viejoGasto = distOriginal.reduce((s,l)=>s+base(l),0);
  if (Math.abs(viejoGasto) < 0.0000001) throw new Error('El gasto original es cero; no se puede redistribuir.');
  const signoGasto = Math.sign(viejoGasto), objetivo = signoGasto * Math.abs(nuevoGasto), factor = objetivo / viejoGasto;
  const nuevas = ls.map(l => ({ ...l, d_ves:num(l.d_ves), d_usd:num(l.d_usd), c_ves:num(l.c_ves), c_usd:num(l.c_usd), tasa:num(l.tasa) }));
  const dist = nuevas.filter(l => !esBalance(l.cuenta));
  let acum = 0;
  dist.forEach((l,i)=>{
    const b = i === dist.length-1 ? redondear(objetivo-acum,dec) : redondear(base(l)*factor,dec); acum += b;
    const t = l.tasa || num(ap.tasa) || (usd ? Math.abs((num(l.d_ves)-num(l.c_ves))/(base(l)||1)) : Math.abs(base(l)/((num(l.d_usd)-num(l.c_usd))||1)));
    const otra = usd ? redondear(Math.abs(b)*t,dec) : redondear(Math.abs(b)/t,dec), deb=b>=0;
    if(usd){l.d_usd=deb?Math.abs(b):0;l.c_usd=deb?0:Math.abs(b);l.d_ves=deb?otra:0;l.c_ves=deb?0:otra;}
    else {l.d_ves=deb?Math.abs(b):0;l.c_ves=deb?0:Math.abs(b);l.d_usd=deb?otra:0;l.c_usd=deb?0:otra;}
    l.tasa=t;
  });
  const ad = nuevas.find(l=>l.cuenta===cuentaAdicional)!;
  const adSign = Math.sign(base(ad)) || 1, adBase = adSign * nuevoAdicional;
  const adTasa = ad.tasa || num(ap.tasa) || (usd ? Math.abs((num(ad.d_ves)-num(ad.c_ves))/(base(ad)||1)) : Math.abs(base(ad)/((num(ad.d_usd)-num(ad.c_usd))||1)));
  const adOtra = usd ? redondear(Math.abs(adBase)*adTasa,dec) : redondear(Math.abs(adBase)/adTasa,dec), adDeb=adBase>=0;
  if(usd){ad.d_usd=adDeb?Math.abs(adBase):0;ad.c_usd=adDeb?0:Math.abs(adBase);ad.d_ves=adDeb?adOtra:0;ad.c_ves=adDeb?0:adOtra;}
  else {ad.d_ves=adDeb?Math.abs(adBase):0;ad.c_ves=adDeb?0:Math.abs(adBase);ad.d_usd=adDeb?adOtra:0;ad.c_usd=adDeb?0:adOtra;}
  ad.tasa=adTasa;
  const sumV = nuevas.filter(l=>!esBalance(l.cuenta) || l.cuenta===cuentaAdicional).reduce((s,l)=>s+l.d_ves-l.c_ves,0);
  const sumU = nuevas.filter(l=>!esBalance(l.cuenta) || l.cuenta===cuentaAdicional).reduce((s,l)=>s+l.d_usd-l.c_usd,0);
  const bl=nuevas.find(l=>l.cuenta===contra.cuenta)!, deb=sumV<0;
  bl.d_ves=deb?redondear(-sumV,dec):0; bl.c_ves=deb?0:redondear(sumV,dec); bl.d_usd=deb?redondear(-sumU,dec):0; bl.c_usd=deb?0:redondear(sumU,dec);
  const totalV=redondear(Math.abs(sumV),dec), totalU=redondear(Math.abs(sumU),dec);
  return { nuevas, totalVes:totalV, totalUsd:totalU, antes:Math.abs(viejoGasto)+Math.abs(base(adicional)), gastoAntes:Math.abs(viejoGasto), adicionalAntes:Math.abs(base(adicional)), gastoNuevo:Math.abs(nuevoGasto), adicionalNuevo:Math.abs(nuevoAdicional) };
}

export async function previa(q: Q, empresaId: number, a: Acceso, idRegistro: string, nuevo: number, nuevoAdicional?: number) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const { ap, ls, cuentaAdicional } = await cargar(q, empresaId, idRegistro);
  if (!(num(nuevo) > 0)) throw new Error('Escriba el monto nuevo (mayor que 0). Para dejarlo en 0, libérelo.');
  const r = cuentaAdicional ? recalcularCompuesto(ap, ls, cuentaAdicional, num(nuevo), num(nuevoAdicional), ctx.dec) : recalcular(ap, ls, num(nuevo), ctx.dec);
  const [s] = ap.asiento_id ? await q('SELECT numero FROM asientos WHERE id = $1', [ap.asiento_id]) : [null];
  return { idRegistro, codigo: ap.codigo, ref: ap.referencia, moneda: ap.moneda, periodo: ap.periodo, asiento: s?.numero || '(carga inicial)', antes: r.antes, nuevo: num(nuevo), compuesto: !!cuentaAdicional, cuentaAdicional, gastoAntes: (r as any).gastoAntes, adicionalAntes: (r as any).adicionalAntes, gastoNuevo: (r as any).gastoNuevo, adicionalNuevo: (r as any).adicionalNuevo,
    lineas: r.nuevas.map((l, i) => ({ cuenta: l.cuenta, cc: l.cc, antesUsd: num(ls[i].d_usd) - num(ls[i].c_usd), antesVes: num(ls[i].d_ves) - num(ls[i].c_ves), usd: l.d_usd - l.c_usd, ves: l.d_ves - l.c_ves })),
    puedeDiario: !!ap.asiento_id };
}

export async function aplicar(q: Q, empresaId: number, a: Acceso, idRegistro: string, nuevo: number, nuevoAdicional: number | undefined, modo: string, motivo: string) {
  exigirConta(a);
  if (!String(motivo || '').trim()) throw new Error('Escriba el motivo (ej. decisión de gerencia, quién lo aprobó).');
  const ctx = await contexto(q, empresaId);
  const { ap, ls, cuentaAdicional } = await cargar(q, empresaId, idRegistro);
  if (!(num(nuevo) > 0)) throw new Error('Escriba el monto nuevo (mayor que 0).');
  const r = cuentaAdicional ? recalcularCompuesto(ap, ls, cuentaAdicional, num(nuevo), num(nuevoAdicional), ctx.dec) : recalcular(ap, ls, num(nuevo), ctx.dec);
  if (cuentaAdicional ? (Math.abs((r as any).gastoAntes - num(nuevo)) < 0.00005 && Math.abs((r as any).adicionalAntes - num(nuevoAdicional)) < 0.00005) : Math.abs(r.antes - num(nuevo)) < 0.00005) throw new Error('Los montos nuevos son iguales a los actuales.' );

  // La referencia del reverso conserva el USD original; la del nuevo apartado debe reflejar el USD corregido.
  // Preferimos reconstruirla desde la plantilla del catálogo para sustituir {USD}/{VES} con los nuevos totales.
  const primeraLinea = ls[0];
  const plantillaRef = String(ctx.cat[ap.codigo]?.['Plantilla referencia'] || '').trim();
  const subsRef = sustituciones(ctx, r.totalUsd, r.totalVes);
  const nitRef = String(primeraLinea?.nit || '').trim();
  subsRef.NIT = nitRef;
  subsRef.PROVEEDOR = String(ctx.terceros[nitRef] || '').replace(/[.,]+\s*$/, '').trim().substring(0, 35);
  let refNueva = plantillaRef ? plantilla(plantillaRef, subsRef) : String(ap.referencia || primeraLinea?.referencia || '');
  if (!plantillaRef) {
    // Para referencias manuales sin plantilla, actualiza el importe anterior si aparece literalmente.
    const anterior = fmtNum(num(ap.total_usd));
    const corregido = fmtNum(r.totalUsd);
    if (anterior && anterior !== '0' && anterior !== corregido) {
      const seguro = anterior.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      refNueva = refNueva.replace(new RegExp(`(^|[^0-9])${seguro}(?=$|[^0-9])`, 'g'), `$1${corregido}`);
    }
  }
  const nuevasConRef = r.nuevas.map(l => ({ ...l, referencia: refNueva }));
  const lineasAntes = ls.map(l => ({ id: l.id, d_ves: num(l.d_ves), d_usd: num(l.d_usd), c_ves: num(l.c_ves), c_usd: num(l.c_usd), tasa: l.tasa }));
  let asientoId: number | null = null, numero = '';
  if (modo === 'MAYOR') {
    // Reverso de lo asentado + nuevo monto, con la fuente del mes en curso y la MISMA referencia de cada línea.
    const fuente = plantilla(ap.clase === 'INGRESO' ? ctx.cfg.FUENTE_INGRESO : ctx.cfg.FUENTE_GASTO, { PER: ctx.per });
    const aLinea = (l: any, invertir: boolean): Linea => ({ cc: l.cc, cuenta: l.cuenta, desc: l.descripcion || ctx.cuentas[l.cuenta] || '', fuente, ref: l.referencia, nit: l.nit, tasa: num(l.tasa),
      dVES: num(invertir ? l.c_ves : l.d_ves), dUSD: num(invertir ? l.c_usd : l.d_usd), cVES: num(invertir ? l.d_ves : l.c_ves), cUSD: num(invertir ? l.d_usd : l.c_usd) });
    const lt = lote('AJ');
    const res = await crearAsientos(q, ctx, 'AJUSTE', [{ idRegistro: ap.id_registro, id: ap.codigo, clase: ap.clase, lineas: ls.map(l => aLinea(l, true)).concat(nuevasConRef.map(l => aLinea(l, false))) }], a.email, lt);
    asientoId = res.asientos[0].id; numero = res.asientos[0].numero;
  } else if (modo === 'DIARIO') {
    if (!ap.asiento_id) throw new Error('Este apartado vino de la carga inicial (no tiene cargador de la herramienta): use «reverso y nuevo asiento».');
    const al = await q('SELECT id FROM asiento_lineas WHERE asiento_id = $1 AND id_registro = $2 ORDER BY consecutivo', [ap.asiento_id, ap.id_registro]);
    if (al.length !== r.nuevas.length) throw new Error('El cargador guardado no coincide línea por línea con el apartado; use «reverso y nuevo asiento».');
    for (let i = 0; i < al.length; i++) { const l = nuevasConRef[i]; await q('UPDATE asiento_lineas SET d_ves = $2, d_usd = $3, c_ves = $4, c_usd = $5, referencia = $6 WHERE id = $1', [al[i].id, l.d_ves, l.d_usd, l.c_ves, l.c_usd, refNueva]); }
    const [s] = await q('SELECT numero FROM asientos WHERE id = $1', [ap.asiento_id]); numero = s.numero;
  } else throw new Error('Elija cómo se corrige en SFL.');
  for (const l of nuevasConRef) await q('UPDATE lineas SET d_ves = $2, d_usd = $3, c_ves = $4, c_usd = $5, tasa = $6, referencia = $7 WHERE id = $1', [l.id, l.d_ves, l.d_usd, l.c_ves, l.c_usd, l.tasa || null, refNueva]);
  await q('UPDATE apartados SET referencia = $2 WHERE id = $1', [ap.id, refNueva]);
  const mon = String(ap.moneda).toUpperCase() === 'USD' ? '$' : 'Bs';
  const nota = `${new Date().toISOString().slice(0, 10)} monto ${mon} ${r.antes.toFixed(2)} → ${(cuentaAdicional ? num(nuevo) + num(nuevoAdicional) : num(nuevo)).toFixed(2)} (${modo === 'MAYOR' ? 'reverso y nuevo asiento ' + numero : 'corregido en el diario, asiento ' + numero}): ${String(motivo).trim()}`;
  await q('UPDATE apartados SET total_ves = $2, total_usd = $3, observaciones = TRIM(BOTH \' | \' FROM observaciones || \' | \' || $4) WHERE id = $1', [ap.id, r.totalVes, r.totalUsd, nota]);
  await q(`INSERT INTO ajustes_apartado (empresa_id, apartado_id, modo, asiento_id, monto_antes, monto_nuevo, lineas_antes, totales_antes, motivo, usuario) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [empresaId, ap.id, modo, asientoId, r.antes, (cuentaAdicional ? num(nuevo) + num(nuevoAdicional) : num(nuevo)), JSON.stringify(lineasAntes), JSON.stringify({ ves: num(ap.total_ves), usd: num(ap.total_usd), obs: ap.observaciones || '' }), String(motivo).trim(), a.email]);
  await bitacora(q, empresaId, a.email, 'CAMBIO DE MONTO', `${ap.id_registro} ${ap.codigo} · ${nota}`);
  const totalFinal = cuentaAdicional ? num(nuevo) + num(nuevoAdicional) : num(nuevo);
  return { mensaje: modo === 'MAYOR' ? `Listo: ${ap.codigo} queda en ${mon} ${totalFinal.toFixed(2)}${cuentaAdicional ? ` (gasto ${num(nuevo).toFixed(2)} + retenciones ${num(nuevoAdicional).toFixed(2)})` : ''}. Cargador ${numero} (reverso + nuevo monto): descárguelo en Cargadores SFL y súbalo.`
    : `Listo: ${ap.codigo} queda en ${mon} ${totalFinal.toFixed(2)}${cuentaAdicional ? ` (gasto ${num(nuevo).toFixed(2)} + retenciones ${num(nuevoAdicional).toFixed(2)})` : ''}. Corrija a mano el asiento ${numero} en el diario de SFL con estos montos (o descargue de nuevo el cargador ${numero} para comparar).`, asiento: numero };
}

/**
 * Patente (se compensa con el pago): si el pago real fue mayor o menor que lo apartado, sale un cargador de ALCANCE por la
 * diferencia con las mismas cuentas, centros y referencia (mayor = más gasto contra el pasivo; menor = al revés), y el
 * apartado queda compensado. Pago igual = solo se compensa, sin cargador.
 */
export async function compensarConAlcance(q: Q, empresaId: number, a: Acceso, idRegistro: string, montoReal: number, nota: string) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId);
  const [ap0] = await q("SELECT id, liberar FROM apartados WHERE empresa_id = $1 AND id_registro = $2 AND estado = 'VIGENTE'", [empresaId, idRegistro]);
  if (!ap0) throw new Error(idRegistro + ' ya no está vigente.');
  if (ap0.liberar) await q('UPDATE apartados SET liberar = false WHERE id = $1', [ap0.id]);
  const { ap, ls } = await cargar(q, empresaId, idRegistro);
  const real = num(montoReal); if (!(real > 0)) throw new Error('Escriba el monto real pagado.');
  const usd = String(ap.moneda).toUpperCase() === 'USD', mon = usd ? '$' : 'Bs';
  const actual = ls.filter(l => !esBalance(l.cuenta)).reduce((t, l) => t + (usd ? num(l.d_usd) - num(l.c_usd) : num(l.d_ves) - num(l.c_ves)), 0);
  const dif = redondear(real - Math.abs(actual), 2);
  let numero = '';
  if (Math.abs(dif) >= 0.005) {
    const r = recalcular(ap, ls, Math.abs(dif), ctx.dec);   // mismas líneas y proporción, por el monto de la diferencia
    const fuente = plantilla(ctx.cfg.FUENTE_GASTO, { PER: ctx.per });
    // Cuenta de gasto = la del catálogo (patente: 7.1.3.04.1.003); el pasivo, el de la línea de balance del apartado.
    const ctaCat = String(ctx.cat[ap.codigo]?.['Cuenta gasto/ingreso'] || '').trim();
    const lineas: Linea[] = r.nuevas.map(l => { const inv = dif < 0, cta = !esBalance(l.cuenta) && ctaCat ? ctaCat : l.cuenta; return { cc: l.cc, cuenta: cta, desc: ctx.cuentas[cta] || l.descripcion || '', fuente, ref: l.referencia, nit: l.nit, tasa: num(l.tasa),
      dVES: inv ? l.c_ves : l.d_ves, dUSD: inv ? l.c_usd : l.d_usd, cVES: inv ? l.d_ves : l.c_ves, cUSD: inv ? l.d_usd : l.c_usd }; });
    const res = await crearAsientos(q, ctx, 'AJUSTE', [{ idRegistro: ap.id_registro, id: ap.codigo, clase: ap.clase, lineas }], a.email, lote('AL'));
    numero = res.asientos[0].numero;
    await q(`INSERT INTO ajustes_apartado (empresa_id, apartado_id, modo, asiento_id, monto_antes, monto_nuevo, lineas_antes, totales_antes, motivo, usuario) VALUES ($1,$2,'ALCANCE',$3,$4,$5,'[]',$6,$7,$8)`,
      [empresaId, ap.id, res.asientos[0].id, Math.abs(actual), real, JSON.stringify({ ves: num(ap.total_ves), usd: num(ap.total_usd), obs: ap.observaciones || '' }), String(nota || ''), a.email]);
  }
  const txt = `pago real ${mon} ${real.toFixed(2)} vs apartado ${mon} ${Math.abs(actual).toFixed(2)}` + (numero ? ` · alcance ${dif > 0 ? '+' : ''}${dif.toFixed(2)} en ${numero}` : ' · sin diferencia') + (nota ? ' · ' + String(nota).trim() : '');
  await compensar(q, empresaId, a, [idRegistro], txt);
  return { mensaje: numero ? `${ap.codigo} compensado. Alcance por ${mon} ${dif.toFixed(2)} (${dif > 0 ? 'pago mayor: más gasto' : 'pago menor: se reversa gasto'}) en el cargador ${numero}: descárguelo en Cargadores SFL y súbalo.` : `${ap.codigo} compensado: el pago fue igual a lo apartado, no hace falta alcance.`, asiento: numero, dif };
}

/** Al marcar «Anulado en SFL» un cargador de ajuste: el apartado vuelve a como estaba antes del ajuste. */
export async function revertirPorAnulacion(q: Q, asientoId: number) {
  const [aj] = await q('SELECT * FROM ajustes_apartado WHERE asiento_id = $1 AND NOT revertido', [asientoId]);
  if (!aj) return [];
  const [ult] = await q('SELECT id FROM ajustes_apartado WHERE apartado_id = $1 AND NOT revertido ORDER BY id DESC LIMIT 1', [aj.apartado_id]);
  const [ap] = await q('SELECT id_registro, codigo, estado FROM apartados WHERE id = $1', [aj.apartado_id]);
  if (aj.modo === 'ALCANCE') {   // el apartado vuelve a vigente (sin compensar) para registrar de nuevo el pago
    const ta = typeof aj.totales_antes === 'string' ? JSON.parse(aj.totales_antes) : aj.totales_antes;
    await q("UPDATE apartados SET estado = 'VIGENTE', lib_periodo = '', lib_fecha = NULL, lib_por = '', observaciones = $2 WHERE id = $1 AND estado = 'COMPENSADO'", [aj.apartado_id, ta.obs]);
    await q('UPDATE ajustes_apartado SET revertido = true WHERE id = $1', [aj.id]);
    return [ap.id_registro + ' ' + ap.codigo + ' vuelve a vigentes (sin compensar)'];
  }
  if (!ap || ap.estado !== 'VIGENTE' || ult.id !== aj.id) throw new Error(`No se puede revertir el ajuste de ${ap?.id_registro || ''}: ${!ap || ap.estado !== 'VIGENTE' ? 'el apartado ya no está vigente' : 'tiene un ajuste posterior; anule primero ese'}.`);
  const la = typeof aj.lineas_antes === 'string' ? JSON.parse(aj.lineas_antes) : aj.lineas_antes, ta = typeof aj.totales_antes === 'string' ? JSON.parse(aj.totales_antes) : aj.totales_antes;
  for (const l of la) await q('UPDATE lineas SET d_ves = $2, d_usd = $3, c_ves = $4, c_usd = $5, tasa = $6 WHERE id = $1', [l.id, l.d_ves, l.d_usd, l.c_ves, l.c_usd, l.tasa]);
  await q('UPDATE apartados SET total_ves = $2, total_usd = $3, observaciones = $4 WHERE id = $1', [aj.apartado_id, ta.ves, ta.usd, ta.obs]);
  await q('UPDATE ajustes_apartado SET revertido = true WHERE id = $1', [aj.id]);
  return [ap.id_registro + ' ' + ap.codigo + ' vuelve al monto anterior'];
}
