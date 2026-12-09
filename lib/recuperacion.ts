/**
 * Recuperación de gastos de PRISMA (oficina 01) a las casas.
 *
 *  REAL: se sube la data de la oficina 01 del mes (hoja «DATOS OF.01» del archivo de facturación vinculado; el navegador
 *        la lee y manda solo las sumas por cuenta y centro de costo). Se toman los TIPO de RECUP_TIPOS (E y G) y la parte
 *        de cada casa ya calculada en la data (columnas «FEBECA BS / FEBECA $», etc.).
 *  ESTIMADOS: sale del apartado del mes de PRISMA que ya está en la herramienta (líneas 7.x de centros 01), repartido con
 *        RECUP_PORCENTAJES (y RECUP_EXCEPCIONES, ej. vigilancia 100 % FEBECA). No se sube nada.
 *
 *  Cada generación crea, en una sola transacción:
 *   - en PRISMA: un asiento con un apartado de INGRESO por casa (débito 1.1.4.01.3.004 con el RIF de la casa,
 *     crédito a las cuentas recuperadas: .997 / 7.1.1.10.1.002 en el real; las mismas .900 en estimados);
 *   - en cada casa: un asiento con su apartado de GASTO (débito según la tabla de cuentas, centro de costo con terminal 01,
 *     crédito 2.1.2.09.4.002 con el RIF de PRISMA). Los gastos puntuales (ej. IMPROFUEGO) van como otro apartado en la casa.
 *  Todo queda en Vigentes de cada casa y se libera por separado cuando PRISMA factura.
 */
import type { Q } from './db';
import type { Ctx, Linea } from './motor';
import { contexto, acceso, exigirConta, bitacora, crearAsientos, siguienteSecuencia, lote, tomarNumero, type Acceso, type ApRegistro } from './servicio';
import { num, redondear, plantilla, MESES } from './util';

export const DEF_RECUP: Record<string, string> = {
  RECUP_CASAS: 'FEBECA|J000033927|FEBECA;BEVAL|J311592210|BEVAL;SILLACA|J000033927|FEBECA QUINCALLA',
  RECUP_PORCENTAJES: 'FEBECA=60;BEVAL=20;SILLACA=20',
  RECUP_EXCEPCIONES: '7.1.3.38=FEBECA',
  RECUP_TIPOS: 'E,G',
  RECUP_EST_EXCLUIR: '7.1.1.',
  RECUP_NIT: 'J407240153',
  RECUP_CTA_COBRAR: '1.1.4.01.3.004',
  RECUP_CTA_PERSONAL: '7.1.1.10.1.002',
  RECUP_FUENTE: 'RECUP.{PER}',
  RECUP_REF_PRISMA_REAL: '{CASA} RECUP.GTOS.{PER} S/CONTRATO',
  RECUP_REF_PRISMA_EST: '{CASA} RECUP. GTOS. ESTIMADOS POR RECUPERAR {PER}',
  RECUP_CASA_CONTRA: '2.1.2.09.4.002',
  RECUP_CASA_PERSONAL: '7.1.1.09.1.900',
  RECUP_CASA_SEPARADAS: '7.1.2.01;7.1.3.38;7.1.3.41;7.1.3.52;7.1.3.53;7.1.3.59',
  RECUP_CASA_RESTO: '7.1.3.37.1.900',
  RECUP_REF_REAL: 'RECUPERACION GASTOS PRISMA {PER}',
  RECUP_REF_EST: 'RECUPERACION ESTIMADOS PRISMA {PER}',
  RECUP_REF_PUNTUAL: '{DESC} RECUP.GASTOS PRISMA {PER}',
  // Servicios que PRISMA cobra a las casas: prestado = % de la venta en $ del mes; administrativo = % de la recuperación real en Bs ÷ tasa BCV de cierre.
  RECUP_SERV_PRESTADO_PCT: 'FEBECA=1.3;BEVAL=1.1;SILLACA=1.1',
  RECUP_SERV_ADMIN_PCT: '1.5',
  RECUP_SERV_CTA_PRESTADO: '7.1.3.56.1.001',
  RECUP_SERV_CTA_ADMIN: '7.1.3.56.1.900',
  RECUP_SERV_CONTRA: '2.1.2.09.8.900',
  RECUP_SERV_CC: '01.01.080.01',
  RECUP_REF_SERV_PRESTADO: 'SERVICIOS PRESTADOS PRISMA {PER}',
  RECUP_REF_SERV_ADMIN: 'SERV.ADMINISTRATIVOS PRISMA {PER}',
  // Lado PRISMA de los servicios: por cobrar a la casa contra ingresos estimados.
  RECUP_SERV_PRISMA_COBRAR: '1.1.4.01.3.903',
  RECUP_SERV_PRISMA_CTA_ADMIN: '6.1.1.19.1.900',
  RECUP_SERV_PRISMA_CC_ADMIN: '01.01.080.01',
  RECUP_SERV_PRISMA_CTA_PRESTADO: '6.1.1.20.1.900',
  RECUP_SERV_PRISMA_CC_PRESTADO: '99.01.080.01',
  RECUP_REF_PRISMA_SERV: '{CASA} SERVICIOS CONTRATO {PER}',
  RECUP_REF_PRISMA_SERV_ADMIN: '{CASA} SERV. ADM. CONTRATO {PER}',
  RECUP_REF_PRISMA_SERV_PRESTADO: '{CASA} SERV.PRESTADOS CONTRATO {PER}'
};

type Tipo = 'REAL' | 'EST' | 'SERV';
/** Servicios del mes por casa: venta en $ (para el servicio prestado) y, opcional, la base en Bs del administrativo (si no, la recuperación real generada). */
export interface ServCasa { casa: string; venta: number | ''; baseVes?: number | '' }
export interface FilaData { cuenta: string; cc: string; v: Record<string, [number, number]> }   // casa → [Bs, $]
export interface Puntual { casa: string; desc: string; cuenta: string; cc: string; usd: number | ''; ves?: number | '' }
/** Ajuste manual a la data (ej. un monto que se corrigió a mano en contabilidad). Se suma a la data antes de armar
 *  los cargadores, así PRISMA y las casas quedan iguales. casa vacía = se reparte con los porcentajes. */
export interface Ajuste { cuenta: string; cc: string; usd: number; ves?: number | ''; casa?: string; nota?: string }

const lista = (s: string) => String(s || '').split(/[;,\n]/).map(x => x.trim()).filter(Boolean);
function params(cfg: Record<string, string>) {
  const c = (k: string) => (cfg[k] !== undefined && cfg[k] !== '' ? cfg[k] : DEF_RECUP[k]);
  const casas = lista(c('RECUP_CASAS')).map(x => { const [codigo, nit, nombre] = x.split('|').map(y => (y || '').trim()); return { codigo: codigo.toUpperCase(), nit: (nit || '').toUpperCase(), nombre: nombre || codigo }; });
  const pct: Record<string, number> = {};
  lista(c('RECUP_PORCENTAJES')).forEach(x => { const [k, v] = x.split('='); pct[k.trim().toUpperCase()] = num(v) > 1 ? num(v) / 100 : num(v); });
  const exc = lista(c('RECUP_EXCEPCIONES')).map(x => { const [k, v] = x.split('='); return { pre: k.trim(), casa: String(v || '').trim().toUpperCase() }; });
  return {
    casas, pct, exc, tipos: lista(c('RECUP_TIPOS')).map(x => x.toUpperCase()), excluirEst: lista(c('RECUP_EST_EXCLUIR')),
    nit: c('RECUP_NIT').toUpperCase(), cobrar: c('RECUP_CTA_COBRAR'), personal: c('RECUP_CTA_PERSONAL'), fuente: c('RECUP_FUENTE'),
    refPrismaReal: c('RECUP_REF_PRISMA_REAL'), refPrismaEst: c('RECUP_REF_PRISMA_EST'),
    casaContra: c('RECUP_CASA_CONTRA'), casaPersonal: c('RECUP_CASA_PERSONAL'), separadas: lista(c('RECUP_CASA_SEPARADAS')), resto: c('RECUP_CASA_RESTO'),
    refReal: c('RECUP_REF_REAL'), refEst: c('RECUP_REF_EST'), refPuntual: c('RECUP_REF_PUNTUAL'),
    servPrestPct: (() => { const m: Record<string, number> = {}; lista(c('RECUP_SERV_PRESTADO_PCT')).forEach(x => { const [k, v] = x.split('='); m[k.trim().toUpperCase()] = num(v) / 100; }); return m; })(),
    servAdminPct: num(c('RECUP_SERV_ADMIN_PCT')) / 100, ctaServPrest: c('RECUP_SERV_CTA_PRESTADO'), ctaServAdmin: c('RECUP_SERV_CTA_ADMIN'),
    servContra: c('RECUP_SERV_CONTRA'), servCC: c('RECUP_SERV_CC'), refServPrest: c('RECUP_REF_SERV_PRESTADO'), refServAdmin: c('RECUP_REF_SERV_ADMIN'),
    pServCobrar: cfg.RECUP_SERV_PRISMA_COBRAR ?? DEF_RECUP.RECUP_SERV_PRISMA_COBRAR,   // vacío en Configuración = no se genera el lado PRISMA
    pServCtaAdmin: c('RECUP_SERV_PRISMA_CTA_ADMIN'), pServCcAdmin: c('RECUP_SERV_PRISMA_CC_ADMIN'), pServCtaPrest: c('RECUP_SERV_PRISMA_CTA_PRESTADO'), pServCcPrest: c('RECUP_SERV_PRISMA_CC_PRESTADO'),
    pRefServ: c('RECUP_REF_PRISMA_SERV'), pRefServAdmin: c('RECUP_REF_PRISMA_SERV_ADMIN'), pRefServPrest: c('RECUP_REF_PRISMA_SERV_PRESTADO')
  };
}
type Params = ReturnType<typeof params>;

/** Cuenta de PRISMA donde se acredita la recuperación real: personal → 7.1.1.10.1.002; resto → la cuenta a 5 niveles + .997 */
const ctaPrismaReal = (P: Params, cuenta: string) => cuenta.startsWith('7.1.1.') ? P.personal : cuenta.split('.').slice(0, 5).join('.') + '.997';
/** Cuenta de la casa: personal, las separadas (a 4 niveles + .1.900) o el resto agrupado */
function ctaCasa(P: Params, cuenta: string) {
  if (cuenta.startsWith('7.1.1.')) return P.casaPersonal;
  const g = cuenta.split('.').slice(0, 4).join('.');
  return P.separadas.indexOf(g) >= 0 ? g + '.1.900' : P.resto;
}
const ccCasa = (cc: string) => /^\d\d\.\d\d\.\d{3}\.\d\d$/.test(cc) ? cc.slice(0, -2) + '01' : cc;

/** Mes «OCT.26» → «2026-10» (como viene AÑO_MES en la data) */
export function mesDato(per: string) { const m = per.match(/^([A-Z]{3})\.(\d\d)$/); return m ? `20${m[2]}-${String(MESES.indexOf(m[1]) + 1).padStart(2, '0')}` : ''; }

/** Agrupa montos y arma las líneas. `normal` = lado normal del monto positivo. Si Bs y $ quedan con signo contrario, se parte en dos líneas. */
function armarLineas(grupos: Map<string, { cuenta: string; cc: string; ves: number; usd: number }>, normal: 'D' | 'C', base: Omit<Linea, 'cc' | 'cuenta' | 'dVES' | 'dUSD' | 'cVES' | 'cUSD' | 'tasa' | 'desc'>, ctx: Ctx, dec: number): Linea[] {
  const out: Linea[] = [];
  const una = (cuenta: string, cc: string, ves: number, usd: number) => {
    const deb = (normal === 'D') === ((usd || ves) >= 0);
    const v = Math.abs(ves), u = Math.abs(usd);
    out.push({ ...base, cc, cuenta, desc: ctx.cuentas[cuenta] || '', tasa: v && u ? redondear(v / u, 4) : 0,
      dVES: deb ? v : 0, dUSD: deb ? u : 0, cVES: deb ? 0 : v, cUSD: deb ? 0 : u } as Linea);
  };
  [...grupos.values()].sort((a, b) => a.cuenta.localeCompare(b.cuenta) || a.cc.localeCompare(b.cc)).forEach(g => {
    const ves = redondear(g.ves, dec), usd = redondear(g.usd, dec);
    if (!ves && !usd) return;
    if (ves && usd && Math.sign(ves) !== Math.sign(usd)) { una(g.cuenta, g.cc, ves, 0); una(g.cuenta, g.cc, 0, usd); }
    else una(g.cuenta, g.cc, ves, usd);
  });
  return out;
}
const sumar = (m: Map<string, { cuenta: string; cc: string; ves: number; usd: number }>, cuenta: string, cc: string, ves: number, usd: number) => {
  const k = cuenta + '|' + cc; const x = m.get(k) || { cuenta, cc, ves: 0, usd: 0 }; x.ves += ves; x.usd += usd; m.set(k, x);
};
/** Cierra el asiento con la contrapartida por la diferencia (así cuadra exacto en Bs y en $). */
function contrapartida(ls: Linea[], cuenta: string, cc: string, base: any, ctx: Ctx) {
  const dv = ls.reduce((s, l) => s + l.dVES - l.cVES, 0), du = ls.reduce((s, l) => s + l.dUSD - l.cUSD, 0);
  const lado = (v: number) => v > 0 ? 'C' : 'D';
  const mk = (ves: number, usd: number, deb: boolean) => ({ ...base, cc, cuenta, desc: ctx.cuentas[cuenta] || '', tasa: ves && usd ? redondear(Math.abs(ves / usd), 4) : 0,
    dVES: deb ? Math.abs(ves) : 0, dUSD: deb ? Math.abs(usd) : 0, cVES: deb ? 0 : Math.abs(ves), cUSD: deb ? 0 : Math.abs(usd) }) as Linea;
  if (Math.sign(dv) === Math.sign(du) || !dv || !du) return [mk(redondear(dv, 4), redondear(du, 4), lado(dv || du) === 'D')];
  return [mk(redondear(dv, 4), 0, lado(dv) === 'D'), mk(0, redondear(du, 4), lado(du) === 'D')];
}
/** Monto del apartado = la contrapartida (cuenta por cobrar en PRISMA, por pagar en la casa). */
const total = (ls: Linea[], k: 'USD' | 'VES') => redondear(Math.abs(ls.filter(l => /^[12]\./.test(l.cuenta)).reduce((s, l) => s + (k === 'USD' ? l.dUSD - l.cUSD : l.dVES - l.cVES), 0)), 4);

interface Plan { prisma: { casa: string; nit: string; ref: string; lineas: Linea[] }[]; casas: { casa: string; aps: { codigo: string; ref: string; lineas: Linea[] }[] }[]; avisos: string[] }

async function armar(q: Q, ctxP: Ctx, tipo: Tipo, per: string, filas: FilaData[], puntuales: Puntual[], ajustes: Ajuste[] = [], complemento = false): Promise<{ plan: Plan; ctxs: Record<string, Ctx> }> {
  const P = params(ctxP.cfg); const avisos: string[] = [];
  const ctxs: Record<string, Ctx> = {};
  for (const c of P.casas) {
    const [e] = await q("SELECT id FROM empresas WHERE codigo = $1 AND unidad = 'MAYOREO' AND preparada AND activo", [c.codigo]);
    if (!e) { avisos.push(`La casa ${c.codigo} no existe en la herramienta: no se genera su parte.`); continue; }
    ctxs[c.codigo] = { ...(await contexto(q, e.id)), per };
  }
  // Montos por casa: [cuenta, cc] → Bs, $
  const porCasa: Record<string, { cuenta: string; cc: string; ves: number; usd: number }[]> = {};
  // Complemento: la recuperación del mes ya se generó; solo se arman los ajustes y gastos puntuales (la data se usa para la tasa).
  if (complemento) { /* sin montos de la data ni del apartado */ }
  else if (tipo === 'REAL') {
    for (const f of filas) for (const c of P.casas) {
      const v = f.v[c.codigo]; if (!v || (!num(v[0]) && !num(v[1]))) continue;
      (porCasa[c.codigo] = porCasa[c.codigo] || []).push({ cuenta: f.cuenta, cc: f.cc, ves: num(v[0]), usd: num(v[1]) });
    }
  } else {
    const ls = await q(`SELECT l.cuenta, l.cc, SUM(l.d_ves - l.c_ves) ves, SUM(l.d_usd - l.c_usd) usd FROM lineas l JOIN apartados a ON a.id = l.apartado_id
      WHERE a.empresa_id = $1 AND a.periodo = $2 AND a.estado <> 'ANULADO' AND a.clase = 'GASTO' AND l.cuenta LIKE '7.%' AND l.cc LIKE '01.%'
        AND a.codigo NOT LIKE 'RECUP %' GROUP BY l.cuenta, l.cc ORDER BY l.cuenta, l.cc`, [ctxP.empresaId, per]);
    const activas = P.casas.filter(c => ctxs[c.codigo] && (P.pct[c.codigo] || 0) > 0);
    for (const l of ls) {
      if (P.excluirEst.some(x => l.cuenta.startsWith(x))) continue;
      const ex = P.exc.find(x => l.cuenta.startsWith(x.pre));
      const reparto = activas.map(c => ({ c: c.codigo, p: ex ? (ex.casa === c.codigo ? 1 : 0) : P.pct[c.codigo] })).filter(x => x.p > 0);
      let rv = num(l.ves), ru = num(l.usd);
      reparto.forEach((x, i) => {
        const ves = i === reparto.length - 1 ? rv : redondear(num(l.ves) * x.p, 4), usd = i === reparto.length - 1 ? ru : redondear(num(l.usd) * x.p, 4);
        rv -= ves; ru -= usd;
        (porCasa[x.c] = porCasa[x.c] || []).push({ cuenta: l.cuenta, cc: l.cc, ves, usd });
      });
    }
    if (!ls.length) avisos.push(`PRISMA no tiene apartado de ${per} con gastos en centros 01: genere primero el apartado del mes.`);
  }
  // ---- Ajustes manuales: se reparten igual que la data (o van completos a una casa) y se suman antes de armar.
  for (const aj of ajustes) {
    const cuenta = String(aj.cuenta || '').trim(), cc = String(aj.cc || '').trim(), usd = num(aj.usd);
    if (!cuenta || !cc || !usd) continue;
    if (!/^7\./.test(cuenta)) { avisos.push(`Ajuste ${cuenta}: debe ser una cuenta de gasto (7.x).`); continue; }
    let ves = aj.ves === '' || aj.ves === undefined || aj.ves === null ? NaN : num(aj.ves);
    if (isNaN(ves)) {
      // Sin Bs: se usa la tasa de esa cuenta y centro en la data; si no hay, la tasa BCV de PRISMA.
      const f = filas.find(x => x.cuenta === cuenta && x.cc === cc);
      const t = f ? Object.values(f.v).reduce((s, v) => s + num(v[0]), 0) / (Object.values(f.v).reduce((s, v) => s + num(v[1]), 0) || 1) : 0;
      ves = redondear(usd * (t || ctxP.tasaBcv || 0), 4);
      if (!t && !ctxP.tasaBcv) avisos.push(`Ajuste ${cuenta}: escriba el monto en Bs (PRISMA no tiene tasa BCV del mes).`);
    }
    const casa = String(aj.casa || '').trim().toUpperCase();
    const ex = P.exc.find(x => cuenta.startsWith(x.pre));
    const activas = P.casas.filter(c => ctxs[c.codigo]);
    const reparto = activas.map(c => ({ c: c.codigo, p: casa ? (casa === c.codigo ? 1 : 0) : ex ? (ex.casa === c.codigo ? 1 : 0) : (P.pct[c.codigo] || 0) })).filter(x => x.p > 0);
    if (!reparto.length) { avisos.push(`Ajuste ${cuenta}: la casa ${casa} no está en la recuperación.`); continue; }
    let rv = ves, ru = usd;
    reparto.forEach((x, i) => {
      const v = i === reparto.length - 1 ? rv : redondear(ves * x.p, 4), u = i === reparto.length - 1 ? ru : redondear(usd * x.p, 4);
      rv -= v; ru -= u;
      (porCasa[x.c] = porCasa[x.c] || []).push({ cuenta, cc, ves: v, usd: u });
    });
    avisos.push(`Ajuste aplicado: ${cuenta} ${cc} $ ${usd.toFixed(2)} (Bs ${ves.toFixed(2)}) ${casa ? 'a ' + casa : 'según porcentajes'}${aj.nota ? ' · ' + aj.nota : ''}.`);
  }
  const plan: Plan = { prisma: [], casas: [], avisos };
  for (const c of P.casas) {
    const cx = ctxs[c.codigo]; if (!cx) continue;
    const montos = porCasa[c.codigo] || [];
    const pts = tipo === 'REAL' ? puntuales.filter(p => p.casa === c.codigo && (num(p.usd) || num(p.ves))) : [];
    if (!montos.length && !pts.length) continue;
    const subs = { PER: per, CASA: c.nombre };
    // ---- PRISMA
    if (montos.length) {
      const g = new Map(); montos.forEach(m => sumar(g, tipo === 'REAL' ? ctaPrismaReal(P, m.cuenta) : m.cuenta, m.cc, m.ves, m.usd));
      const ref = ((complemento ? 'AJUSTE ' : '') + plantilla(tipo === 'REAL' ? P.refPrismaReal : P.refPrismaEst, subs)).slice(0, 60);
      const base = { fuente: plantilla(P.fuente, subs), ref, nit: c.nit };
      const ls = armarLineas(g, 'C', base, ctxP, ctxP.dec);
      plan.prisma.push({ casa: c.codigo, nit: c.nit, ref, lineas: ls.concat(contrapartida(ls, P.cobrar, ctxP.ccContra, base, ctxP)) });
    }
    // ---- Casa
    const aps: Plan['casas'][number]['aps'] = [];
    const fuenteCasa = plantilla(cx.cfg.FUENTE_GASTO, { PER: per });
    if (montos.length) {
      const g = new Map(); montos.forEach(m => sumar(g, ctaCasa(P, m.cuenta), ccCasa(m.cc), m.ves, m.usd));
      const ref = ((complemento ? 'AJUSTE ' : '') + plantilla(tipo === 'REAL' ? P.refReal : P.refEst, subs)).slice(0, 60);
      const base = { fuente: fuenteCasa, ref, nit: P.nit };
      const ls = armarLineas(g, 'D', base, cx, cx.dec);
      aps.push({ codigo: complemento ? (tipo === 'REAL' ? 'RECUP PRISMA AJUSTE' : 'RECUP ESTIMADOS PRISMA AJUSTE') : tipo === 'REAL' ? 'RECUP PRISMA' : 'RECUP ESTIMADOS PRISMA', ref, lineas: ls.concat(contrapartida(ls, P.casaContra, cx.ccContra, base, cx)) });
    }
    for (const p of pts) {
      // Se puede dar el monto en $, en Bs o en ambos; el que falte se calcula con la tasa BCV del mes de la casa.
      const dU = p.usd !== '' && p.usd != null && num(p.usd) !== 0, dV = p.ves !== '' && p.ves != null && num(p.ves) !== 0;
      if ((!dU || !dV) && !cx.tasaBcv) avisos.push(`${c.codigo}: falta la tasa BCV del mes para el gasto puntual «${p.desc}» (o escriba el monto en $ y en Bs).`);
      const usd = redondear(dU ? num(p.usd) : num(p.ves) / (cx.tasaBcv || 1), 4), ves = redondear(dV ? num(p.ves) : num(p.usd) * (cx.tasaBcv || 0), 4);
      const ref = plantilla(P.refPuntual, { ...subs, DESC: String(p.desc || '').trim().toUpperCase() }).slice(0, 60);
      const base = { fuente: fuenteCasa, ref, nit: P.nit };
      const g = new Map(); sumar(g, String(p.cuenta).trim(), String(p.cc).trim(), ves, usd);
      const ls = armarLineas(g, 'D', base, cx, cx.dec);
      aps.push({ codigo: 'RECUP PRISMA PUNTUAL', ref, lineas: ls.concat(contrapartida(ls, P.casaContra, cx.ccContra, base, cx)) });
    }
    plan.casas.push({ casa: c.codigo, aps });
    // Cuentas que no están en el plan de la casa
    const faltan = [...new Set(aps.flatMap(a => a.lineas.map(l => l.cuenta)).filter(x => !cx.cuentas[x]))];
    if (faltan.length) avisos.push(`${c.codigo}: se agregarán a su plan de cuentas de la herramienta (confirme que existen en SFL): ${faltan.join(', ')}.`);
  }
  const faltanP = [...new Set(plan.prisma.flatMap(a => a.lineas.map(l => l.cuenta)).filter(x => !ctxP.cuentas[x]))];
  if (faltanP.length) avisos.push(`PRISMA: se agregarán ${faltanP.length} cuentas a su plan de cuentas de la herramienta (las .997 de recuperación y la cuenta por cobrar).`);
  return { plan, ctxs };
}

/** Base del servicio administrativo: Bs de la recuperación real del mes ya generada en la casa (con sus ajustes). */
async function baseAdmin(q: Q, empresaId: number, per: string) {
  const [r] = await q(`SELECT COALESCE(SUM(total_ves), 0) ves, COUNT(*) n FROM apartados WHERE empresa_id = $1 AND periodo = $2 AND estado <> 'ANULADO' AND codigo IN ('RECUP PRISMA', 'RECUP PRISMA AJUSTE')`, [empresaId, per]);
  return { ves: num(r.ves), hay: num(r.n) > 0 };
}
async function armarServ(q: Q, ctxP: Ctx, per: string, serv: ServCasa[]): Promise<{ plan: Plan; ctxs: Record<string, Ctx>; calc: any[] }> {
  const P = params(ctxP.cfg); const avisos: string[] = [], calc: any[] = [];
  const ctxs: Record<string, Ctx> = {};
  const plan: Plan = { prisma: [], casas: [], avisos };
  for (const c of P.casas) {
    const [e] = await q("SELECT id FROM empresas WHERE codigo = $1 AND unidad = 'MAYOREO' AND preparada AND activo", [c.codigo]);
    if (!e) { avisos.push(`La casa ${c.codigo} no existe en la herramienta.`); continue; }
    const cx = ctxs[c.codigo] = { ...(await contexto(q, e.id)), per };
    const s = (serv || []).find(x => String(x.casa).toUpperCase() === c.codigo) || { casa: c.codigo, venta: '' };
    const bcv = cx.tasaBcv;
    const b = await baseAdmin(q, cx.empresaId, per);
    const baseVes = s.baseVes !== '' && s.baseVes !== undefined && s.baseVes !== null && num(s.baseVes) ? num(s.baseVes) : b.ves;
    const pctP = P.servPrestPct[c.codigo] || 0, venta = num(s.venta);
    const prest = { usd: redondear(venta * pctP, 2), ves: 0 }; prest.ves = redondear(prest.usd * bcv, 4);
    const adm = { ves: redondear(baseVes * P.servAdminPct, 2), usd: 0 }; adm.usd = bcv ? redondear(adm.ves / bcv, 2) : 0;
    calc.push({ casa: c.codigo, venta, pctPrestado: pctP * 100, prestadoUsd: prest.usd, prestadoVes: prest.ves, baseVes, baseGenerada: b.ves, hayRecup: b.hay, pctAdmin: P.servAdminPct * 100, adminVes: adm.ves, adminUsd: adm.usd, bcv });
    if (!bcv) { avisos.push(`${c.codigo}: falta la tasa BCV de cierre en Datos del mes.`); continue; }
    if (!b.hay && !num(s.baseVes)) avisos.push(`${c.codigo}: todavía no se generó la recuperación real de ${per}; el servicio administrativo queda en 0 (o escriba la base en Bs).`);
    if (venta && !pctP) avisos.push(`${c.codigo}: no tiene % de servicio prestado en Ajustes (RECUP_SERV_PRESTADO_PCT).`);
    const subs = { PER: per, CASA: c.nombre };
    const fuente = plantilla(cx.cfg.FUENTE_GASTO, { PER: per });
    const aps: Plan['casas'][number]['aps'] = [];
    const uno = (codigo: string, cuenta: string, refT: string, m: { ves: number; usd: number }) => {
      if (!m.usd && !m.ves) return;
      const ref = plantilla(refT, subs).slice(0, 60), base = { fuente, ref, nit: P.nit };
      const g = new Map(); sumar(g, cuenta, P.servCC, m.ves, m.usd);
      const ls = armarLineas(g, 'D', base, cx, 4);
      ls.forEach(l => { l.tasa = bcv; });
      aps.push({ codigo, ref, lineas: ls.concat(contrapartida(ls, P.servContra, cx.ccContra, base, cx).map(l => ({ ...l, tasa: bcv }))) });
    };
    uno('RECUP SERV PRESTADOS', P.ctaServPrest, P.refServPrest, prest);
    uno('RECUP SERV ADMINISTRATIVOS', P.ctaServAdmin, P.refServAdmin, adm);
    if (aps.length) plan.casas.push({ casa: c.codigo, aps });
    // ---- PRISMA: por cobrar a la casa (una línea) contra el ingreso de cada servicio (cada línea con su referencia).
    if (aps.length && String(P.pServCobrar || '').trim()) {
      const fP = plantilla(P.fuente, subs), ref = plantilla(P.pRefServ, subs).slice(0, 60);
      const cred: Linea[] = [];
      const ing = (cuenta: string, cc: string, refT: string, m: { ves: number; usd: number }) => {
        if (!m.usd && !m.ves) return;
        const g = new Map(); sumar(g, cuenta, cc, m.ves, m.usd);
        armarLineas(g, 'C', { fuente: fP, ref: plantilla(refT, subs).slice(0, 60), nit: c.nit }, ctxP, 4).forEach(l => { l.tasa = bcv; cred.push(l); });
      };
      ing(P.pServCtaAdmin, P.pServCcAdmin, P.pRefServAdmin, adm);
      ing(P.pServCtaPrest, P.pServCcPrest, P.pRefServPrest, prest);
      const deb = contrapartida(cred, P.pServCobrar, ctxP.ccContra, { fuente: fP, ref, nit: c.nit }, ctxP).map(l => ({ ...l, tasa: bcv }));
      plan.prisma.push({ casa: c.codigo, nit: c.nit, ref, lineas: deb.concat(cred) });
    }
  }
  return { plan, ctxs, calc };
}

function resumenPlan(plan: Plan) {
  const r = (ls: Linea[]) => ({ lineas: ls.length, usd: total(ls, 'USD'), ves: total(ls, 'VES'), cuadra: Math.abs(ls.reduce((s, l) => s + l.dUSD - l.cUSD, 0)) < 0.005 && Math.abs(ls.reduce((s, l) => s + l.dVES - l.cVES, 0)) < 0.05 });
  const porCuenta = (ls: Linea[]) => { const m: Record<string, number> = {}; ls.forEach(l => { if (!/^[12]\./.test(l.cuenta)) m[l.cuenta] = (m[l.cuenta] || 0) + l.dUSD - l.cUSD; }); return Object.entries(m).sort().map(([cuenta, usd]) => ({ cuenta, usd: redondear(usd, 2) })); };
  return {
    prisma: plan.prisma.map(p => ({ casa: p.casa, ref: p.ref, ...r(p.lineas), porCuenta: porCuenta(p.lineas).map(x => ({ ...x, usd: -x.usd })) })),
    casas: plan.casas.map(c => ({ casa: c.casa, aps: c.aps.map(a => ({ codigo: a.codigo, ref: a.ref, ...r(a.lineas), porCuenta: porCuenta(a.lineas) })) })),
    avisos: plan.avisos
  };
}

async function yaGenerado(q: Q, per: string, tipo: Tipo, P: Params) {
  const cod = tipo === 'REAL' ? ['RECUP PRISMA'] : tipo === 'EST' ? ['RECUP ESTIMADOS PRISMA'] : ['RECUP SERV PRESTADOS', 'RECUP SERV ADMINISTRATIVOS'].concat(P.casas.map(c => 'RECUP SERV ' + c.codigo));
  const r = await q(`SELECT e.codigo, a.id_registro FROM apartados a JOIN empresas e ON e.id = a.empresa_id WHERE e.unidad = 'MAYOREO' AND a.periodo = $1 AND a.codigo = ANY($2::text[]) AND a.estado <> 'ANULADO' AND e.codigo = ANY($3::text[])`,
    [per, cod, P.casas.map(c => c.codigo)]);
  return r.map(x => x.codigo + ' ' + x.id_registro);
}

/** Estado del módulo para un mes: parámetros, lo ya generado y los cargadores. */
async function validarCasasRecup(q: Q, id: number, a: Acceso) {
  const ctx = await contexto(q,id);
  if (ctx.empresa !== 'PRISMA') throw new Error('Solo PRISMA.');
  for (const c of params(ctx.cfg).casas) {
    const [e] = await q("SELECT id FROM empresas WHERE codigo=$1 AND unidad='MAYOREO' AND preparada AND activo",[c.codigo]);
    if (e && !(await acceso(q,e.id,a.email)).conta) throw new Error('Sin acceso de Contabilidad a '+c.codigo);
  }
}
export async function datos(q: Q, empresaId: number, a: Acceso, per?: string) {
  exigirConta(a);
  await validarCasasRecup(q, empresaId, a);
  const ctx = await contexto(q, empresaId);
  // Deja los parámetros en la configuración de PRISMA (así se ven y se cambian en Configuración).
  for (const [k, v] of Object.entries(DEF_RECUP)) await q('INSERT INTO config (empresa_id, clave, valor) VALUES ($1,$2,$3) ON CONFLICT (empresa_id, clave) DO NOTHING', [empresaId, k, v]);
  const P = params((await contexto(q, empresaId)).cfg);
  per = per || ctx.per;
  const gen = await q(`SELECT e.codigo AS casa, a.codigo, a.id_registro, a.referencia, a.estado, a.total_usd, s.id AS asiento_id, s.numero, s.anulado_en FROM apartados a
    JOIN empresas e ON e.id = a.empresa_id LEFT JOIN asientos s ON s.id = a.asiento_id
    WHERE e.unidad = 'MAYOREO' AND a.periodo = $1 AND (a.codigo LIKE 'RECUP %') AND e.codigo = ANY($2::text[]) ORDER BY a.codigo, e.codigo`, [per, P.casas.map(c => c.codigo).concat([ctx.empresa])]);
  return { per, perActual: ctx.per, mesDato: mesDato(per), params: P, generados: gen.map(g => ({ casa: g.casa, codigo: g.codigo, id: g.id_registro, ref: g.referencia, estado: g.estado, usd: num(g.total_usd), asientoId: g.asiento_id, asiento: g.numero, anulado: !!g.anulado_en })) };
}

export async function previa(q: Q, empresaId: number, a: Acceso, tipo: Tipo, per: string, filas: FilaData[], puntuales: Puntual[], ajustes: Ajuste[] = [], complemento = false) {
  exigirConta(a);
  await validarCasasRecup(q, empresaId, a);
  const ctxP = { ...(await contexto(q, empresaId)), per };
  const ya = await yaGenerado(q, per, tipo, params(ctxP.cfg));
  if (tipo === 'SERV') { const { plan, calc } = await armarServ(q, ctxP, per, (filas as any) || []); return { ...resumenPlan(plan), yaGenerado: ya, complemento: false, calc }; }
  const { plan } = await armar(q, ctxP, tipo, per, filas || [], puntuales || [], ajustes || [], complemento);
  return { ...resumenPlan(plan), yaGenerado: ya, complemento };
}

export async function generar(q: Q, empresaId: number, a: Acceso, tipo: Tipo, per: string, filas: FilaData[], puntuales: Puntual[], ajustes: Ajuste[] = [], complemento = false) {
  exigirConta(a);
  await validarCasasRecup(q, empresaId, a);
  const ctxP = { ...(await contexto(q, empresaId)), per };
  const P = params(ctxP.cfg);
  const ya = await yaGenerado(q, per, tipo, P);
  if (tipo === 'SERV') { if (ya.length) throw new Error(`Los servicios de PRISMA de ${per} ya se generaron (${ya.join(', ')}). Si hay que rehacerlos, anule esos cargadores en SFL y márquelos «Anulado en SFL» en Cargadores SFL.`); }
  else if (complemento) {
    if (!ya.length) throw new Error(`La recuperación de ${per} todavía no se ha generado: genere la recuperación completa (incluye los ajustes).`);
    if (!(ajustes || []).some(x => num(x.usd)) && !(puntuales || []).some(x => num(x.usd) || num(x.ves))) throw new Error('No hay ajustes ni gastos puntuales para generar.');
  } else if (tipo === 'REAL' && !(filas || []).length) throw new Error('Elija primero el archivo de facturación vinculado del mes.');
  else if (ya.length) throw new Error(`La recuperación ${tipo === 'REAL' ? 'real' : 'de estimados'} de ${per} ya se generó (${ya.join(', ')}). Si hay que rehacerla, anule esos cargadores en SFL y márquelos «Anulado en SFL» en Cargadores SFL.`);
  const { plan, ctxs } = tipo === 'SERV' ? await armarServ(q, ctxP, per, (filas as any) || []) : await armar(q, ctxP, tipo, per, filas || [], puntuales || [], ajustes || [], complemento);
  if (!plan.prisma.length && !plan.casas.length) throw new Error('No hay montos para generar.' + (plan.avisos.length ? ' ' + plan.avisos.join(' ') : ''));
  for (const c of plan.casas) { const ac = await acceso(q, ctxs[c.casa].empresaId, a.email); if (!ac.conta) throw new Error(`No tiene acceso de Contabilidad en ${c.casa}.`); }
  const lt = lote(tipo === 'REAL' ? 'RP' : tipo === 'EST' ? 'RE' : 'RS');
  const nomTipo = tipo === 'REAL' ? 'real' : tipo === 'EST' ? 'de estimados' : 'servicios';
  const hechos: string[] = [], asientos: { casa: string; id: number; numero: string; lineas: number }[] = [];
  const registrar = async (cx: Ctx, aps: { codigo: string; ref: string; clase: string; lineas: Linea[]; nit: string; nombre: string }[]) => {
    await tomarNumero(q, cx.empresaId);
    let seq = await siguienteSecuencia(q, cx);
    const regs: (ApRegistro & { ref: string })[] = aps.map(x => ({ idRegistro: cx.prefijoId + String(seq++).padStart(4, '0'), id: x.codigo, clase: x.clase, lineas: x.lineas, ref: x.ref }));
    for (const l of aps.flatMap(x => x.lineas)) {
      if (!cx.cuentas[l.cuenta]) {
        const [o] = await q("SELECT descripcion FROM plan_cuentas WHERE cuenta = $1 AND descripcion <> '' LIMIT 1", [l.cuenta]);
        const desc = o?.descripcion || l.desc || 'Recuperación PRISMA';
        await q('INSERT INTO plan_cuentas (empresa_id, cuenta, descripcion) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [cx.empresaId, l.cuenta, desc]); cx.cuentas[l.cuenta] = desc; l.desc = l.desc || desc;
      }
    }
    for (const x of aps) if (x.nit && !cx.terceros[x.nit]) { await q('INSERT INTO terceros (empresa_id, nit, razon_social) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [cx.empresaId, x.nit, x.nombre]); cx.terceros[x.nit] = x.nombre; }
    const r = await crearAsientos(q, cx, 'RECUPERACION', regs, a.email, lt);
    for (const ap of regs) {
      // Total con signo: negativo cuando el apartado reduce el saldo (ej. un ajuste que resta), para que Vigentes y el cuadre lo resten.
      const neto = (k: 'USD' | 'VES') => redondear(ap.lineas.filter(l => /^[12]\./.test(l.cuenta)).reduce((s, l) => s + (k === 'USD' ? l.cUSD - l.dUSD : l.cVES - l.dVES), 0) * (ap.clase === 'GASTO' ? 1 : -1), 4);
      const usd = neto('USD'), ves = neto('VES');
      const [row] = await q(`INSERT INTO apartados (empresa_id, id_registro, area, periodo, codigo, referencia, moneda, clase, tasa, total_ves, total_usd, responsable, asiento_id, lote, observaciones)
        VALUES ($1,$2,'FIJOS',$3,$4,$5,'USD',$6,NULL,$7,$8,'CONTABILIDAD',$9,$10,$11) RETURNING id`,
        [cx.empresaId, ap.idRegistro, per, ap.id, ap.ref, ap.clase, ves, usd, r.asientos[0].id, lt, (tipo === 'SERV' ? 'Servicios PRISMA ' : 'Recuperación PRISMA ' + nomTipo + ' ') + per]);
      let n = 1;
      for (const l of ap.lineas) await q(`INSERT INTO lineas (apartado_id, n, nit, cc, cuenta, descripcion, fuente, referencia, d_ves, d_usd, c_ves, c_usd, tasa) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [row.id, n++, l.nit, l.cc, l.cuenta, l.desc, l.fuente, l.ref, l.dVES, l.dUSD, l.cVES, l.cUSD, l.tasa || null]);
      hechos.push(`${cx.empresa} ${ap.idRegistro}`);
    }
    r.asientos.forEach(x => asientos.push({ casa: cx.empresa, ...x }));
    await bitacora(q, cx.empresaId, a.email, 'RECUPERACION PRISMA', `${tipo === 'REAL' ? 'Real' : tipo === 'EST' ? 'Estimados' : 'Servicios (prestado y administrativo)'} ${per} · ${lt} · asiento ${r.usados.join(', ')} · ${regs.length} apartado(s)${(ajustes || []).filter(x => num(x.usd)).length ? ' · ajustes manuales: ' + ajustes.filter(x => num(x.usd)).map(x => `${x.cuenta} ${x.cc} $${num(x.usd)}${x.nota ? ' (' + x.nota + ')' : ''}`).join('; ') : ''}`);
  };
  if (plan.prisma.length) await registrar(ctxP, plan.prisma.map(p => ({ codigo: (tipo === 'REAL' ? 'RECUP ' : tipo === 'SERV' ? 'RECUP SERV ' : 'RECUP EST ') + (complemento ? 'AJ ' : '') + p.casa, ref: p.ref, clase: 'INGRESO', lineas: p.lineas, nit: p.nit, nombre: P.casas.find(c => c.codigo === p.casa)?.nombre || p.casa })));
  for (const c of plan.casas) await registrar(ctxs[c.casa], c.aps.map(x => ({ ...x, clase: 'GASTO', nit: P.nit, nombre: 'PRISMA SISTEMAS DE INFORMACION, C.A.' })));
  return { mensaje: `${tipo === 'SERV' ? 'Servicios PRISMA' : 'Recuperación ' + nomTipo} ${per}: ${asientos.length} cargador(es) · ${asientos.map(x => x.casa + ' ' + x.numero).join(' · ')}.`, asientos, avisos: plan.avisos };
}
