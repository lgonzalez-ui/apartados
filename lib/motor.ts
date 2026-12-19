/**
 * MOTOR DE CÁLCULO: reparto por centro de costo, conversión Bs/$ y armado de líneas.
 * Es el mismo del script de Google Sheets (validado contra los asientos reales de SEP.26).
 * No toca la base de datos: recibe el contexto ya cargado.
 */
import { num, redondear, suma, plantilla, fmtNum, fmtEs, esSi } from './util';

export type Fila = Record<string, any>;
export interface Ctx {
  empresaId: number; empresa: string; prefijo: string;
  cfg: Record<string, string>;
  periodo: Date; per: string; perAnt: string; prefijoId: string;
  tasaCorp: number; tasaBcv: number; dec: number; ccContra: string;
  terceros: Record<string, string>; cuentas: Record<string, string>;
  cat: Record<string, Fila>;
  ccs: { cc: string; colab: number; esLog: boolean; participa: boolean }[];
  ccValido: Record<string, boolean>; ccLogistica: string | null;
  dist: Record<string, { cc: string; pct: number }[]>;
  correosCargador: string[]; correosContabilidad: string[];
}
export interface Linea {
  cc: string; cuenta: string; desc: string; fuente: string; ref: string; nit: string; tasa: number;
  dVES: number; dUSD: number; cVES: number; cUSD: number;
}
export interface Apartado {
  id: string; clase: string; moneda: string; tasa: number; ref: string;
  totalVES: number; totalUSD: number; responsable: string; lineas: Linea[];
  area?: string; idRegistro?: string;
}

export const areaDe = (it: Fila) => String(it['Área'] || 'FIJOS').trim().toUpperCase();
export const reglaDe = (it: Fila) => { const n = parseInt(String(it['Regla distribución'] ?? '').trim().charAt(0), 10); return isNaN(n) ? 0 : n; };

export function sustituciones(ctx: Ctx, usd: number, ves: number): Record<string, string> {
  const u = fmtNum(usd);
  return { PER: ctx.per, PER_ANT: ctx.perAnt, USD: u, USD_COMA: u.replace('.', ','), USD_ES: fmtEs(usd), VES: fmtNum(ves) };
}

export function construirApartado(ctx: Ctx, it: Fila, carga: { monto?: unknown; montoVES?: unknown; montoUSD?: unknown; refManual?: string; nitManual?: string },
  detalle: { cc: string; cuenta: string; monto: unknown }[] | null, adicional?: { cuenta: string; monto: unknown; descripcion?: string }): Apartado {
  const clase = String(it['Tipo'] || 'GASTO').trim().toUpperCase();
  const moneda = String(it['Moneda'] ?? '').trim().toUpperCase();
  if (moneda !== 'VES' && moneda !== 'USD') throw new Error('moneda inválida en el catálogo (use VES o USD).');
  const tipoTasa = String(it['Tasa'] || '').trim().toUpperCase() || (moneda === 'VES' ? 'CORPORATIVA' : 'BCV');
  if (tipoTasa !== 'CORPORATIVA' && tipoTasa !== 'BCV') throw new Error('tasa inválida en el catálogo (CORPORATIVA o BCV).');
  const dobleMoneda = esSi(it['Registro doble moneda']);
  const tasa = tipoTasa === 'CORPORATIVA' ? ctx.tasaCorp : ctx.tasaBcv;
  if (!dobleMoneda && !(tasa > 0)) throw new Error('falta la tasa ' + tipoTasa + ' del mes.');
  const ctaDist = String(it['Cuenta gasto/ingreso'] ?? '').trim();
  const ctaContra = String(it['Cuenta contrapartida'] ?? '').trim();
  const regla = reglaDe(it);

  let partes: { cc: string; cuenta: string; monto: number; ves?: number; usd?: number }[];
  const montoVES = num(carga.montoVES), montoUSD = num(carga.montoUSD);
  if (dobleMoneda && (montoVES < 0 || montoUSD < 0)) throw new Error('los importes en Bs y USD no pueden ser negativos.');
  if (regla === 4) {
    if (!detalle || !detalle.length) throw new Error('no hay líneas por centro de costo.');
    partes = detalle.map(d => {
      if (!d.cc) throw new Error('hay una línea sin centro de costo.');
      if (dobleMoneda && (num((d as any).montoVES) < 0 || num((d as any).montoUSD) < 0)) throw new Error('los importes en Bs y USD no pueden ser negativos.');
      if (dobleMoneda ? !(num((d as any).montoVES) > 0 || num((d as any).montoUSD) > 0) : !(num(d.monto) > 0)) throw new Error('el centro de costo ' + d.cc + ' no tiene monto.');
      return { cc: d.cc, cuenta: d.cuenta || ctaDist, monto: redondear(num(d.monto), ctx.dec), ...(dobleMoneda ? { ves: redondear(num((d as any).montoVES), ctx.dec), usd: redondear(num((d as any).montoUSD), ctx.dec) } : {}) };
    });
  } else {
    const total = dobleMoneda ? 1 : num(carga.monto);
    if (dobleMoneda ? !(montoVES > 0 || montoUSD > 0) : !(total > 0)) throw new Error(dobleMoneda ? 'ingrese el importe recibido en Bs y/o USD.' : 'falta el monto.');
    const pesos = pesosRegla(ctx, it, regla);
    const montos = dobleMoneda ? pesos.map(() => 1) : repartir(total, pesos.map(p => p.pct), ctx.dec);
    const vesDist = dobleMoneda ? repartir(montoVES, pesos.map(p => p.pct), ctx.dec) : [];
    const usdDist = dobleMoneda ? repartir(montoUSD, pesos.map(p => p.pct), ctx.dec) : [];
    partes = pesos.map((p, i) => ({ cc: p.cc, cuenta: ctaDist, monto: montos[i], ...(dobleMoneda ? { ves: vesDist[i], usd: usdDist[i] } : {}) })).filter(p => dobleMoneda ? (num(p.ves) !== 0 || num(p.usd) !== 0) : p.monto !== 0);
  }
  partes.forEach(p => {
    if (dobleMoneda) return;
    const c = moneda === 'VES' ? redondear(p.monto / tasa, ctx.dec) : redondear(p.monto * tasa, ctx.dec);
    p.ves = moneda === 'VES' ? p.monto : c;
    p.usd = moneda === 'USD' ? p.monto : c;
  });
  const totalGastoVES = redondear(suma(partes.map(p => num(p.ves))), ctx.dec);
  const totalGastoUSD = redondear(suma(partes.map(p => num(p.usd))), ctx.dec);
  if (dobleMoneda && (num(adicional?.monto) > 0)) throw new Error('La línea adicional no está habilitada para conceptos de doble moneda; cargue sus importes en el flujo correspondiente.');
  const montoAdicional = num(adicional?.monto);
  if (montoAdicional < 0) throw new Error('el monto adicional no puede ser negativo.');
  const adicionalVES = moneda === 'VES' ? montoAdicional : redondear(montoAdicional * tasa, ctx.dec);
  const adicionalUSD = moneda === 'USD' ? montoAdicional : redondear(montoAdicional / tasa, ctx.dec);
  if (montoAdicional > 0 && (!adicional?.cuenta || !ctx.cuentas[adicional.cuenta])) throw new Error('la cuenta de la línea adicional no existe en el plan de cuentas.');
  const totalVES = redondear(totalGastoVES + adicionalVES, ctx.dec);
  const totalUSD = redondear(totalGastoUSD + adicionalUSD, ctx.dec);

  const subs = sustituciones(ctx, totalUSD, totalVES);
  subs.NIT = String(carga.nitManual || it['NIT'] || '').trim();
  subs.PROVEEDOR = String(ctx.terceros[subs.NIT] || '').replace(/[.,]+\s*$/, '').trim().substring(0, 35);
  const ref = String(carga.refManual || '').trim() ? plantilla(String(carga.refManual).trim(), subs) : plantilla(String(it['Plantilla referencia'] ?? '').trim(), subs);
  const fuente = plantilla(clase === 'INGRESO' ? ctx.cfg.FUENTE_INGRESO : ctx.cfg.FUENTE_GASTO, subs);
  const nit = String(carga.nitManual || '').trim() || String(it['NIT'] || '').trim() || 'ND';

  const linea = (cc: string, cuenta: string, ves: number, usd: number, debito: boolean): Linea => {
    const desc = ctx.cuentas[cuenta];
    if (!desc) throw new Error('la cuenta ' + cuenta + ' no existe en el plan de cuentas.');
    return { cc, cuenta, desc, fuente, ref, nit, tasa: dobleMoneda ? 0 : tasa, dVES: debito ? ves : 0, dUSD: debito ? usd : 0, cVES: debito ? 0 : ves, cUSD: debito ? 0 : usd };
  };
  const dist = partes.map(p => {
    if (p.cc !== ctx.ccContra && !ctx.ccValido[p.cc]) throw new Error('el centro de costo ' + p.cc + ' no existe.');
    return linea(p.cc, p.cuenta, p.ves as number, p.usd as number, clase === 'GASTO');
  });
  const adicionalLinea = montoAdicional > 0 ? linea(ctx.ccContra, String(adicional!.cuenta), adicionalVES, adicionalUSD, clase === 'GASTO') : null;
  if (adicionalLinea && adicional?.descripcion) adicionalLinea.desc = adicional.descripcion;
  const contra = linea(ctx.ccContra, ctaContra, totalVES, totalUSD, clase !== 'GASTO');
  const debitos = adicionalLinea ? dist.concat([adicionalLinea]) : dist;
  return {
    id: String(it['Código']).trim(), clase, moneda, tasa: dobleMoneda ? 0 : tasa, ref, totalVES, totalUSD, responsable: String(it['Responsable'] || ''),
    lineas: clase === 'GASTO' ? debitos.concat([contra]) : [contra].concat(debitos)
  };
}

export function pesosRegla(ctx: Ctx, it: Fila, regla: number): { cc: string; pct: number }[] {
  if (regla === 1) {
    const cc = String(it['CC único'] || '').trim();
    if (!cc) throw new Error('regla 1: falta el "CC único" en el catálogo.');
    return [{ cc, pct: 1 }];
  }
  if (regla === 2) {
    const cod = String(it['Código distribución'] || '').trim();
    if (!cod) throw new Error('regla 2: falta el "Código distribución" en el catálogo.');
    return distribucion(ctx, cod);
  }
  if (regla === 3) {
    let pLog = num(it['% Logística']);
    if (pLog > 1) pLog = pLog / 100;
    if (!(pLog > 0 && pLog < 1)) throw new Error('regla 3: el "% Logística" debe estar entre 0% y 100%.');
    if (!ctx.ccLogistica) throw new Error('regla 3: no hay centro de costo marcado como logística.');
    const resto = distribucion(ctx, String(it['Código distribución'] || '').trim() || 'HC_SIN_LOG');
    return [{ cc: ctx.ccLogistica, pct: pLog }].concat(resto.map(p => ({ cc: p.cc, pct: p.pct * (1 - pLog) })));
  }
  throw new Error('regla de distribución no reconocida.');
}

export function distribucion(ctx: Ctx, codigo: string): { cc: string; pct: number }[] {
  const hc = codigo === 'HC_TOTAL' || codigo === 'HC_SIN_LOG';
  const lista = hc
    ? ctx.ccs.filter(c => c.participa && c.colab > 0 && (codigo === 'HC_TOTAL' || !c.esLog)).map(c => ({ cc: c.cc, pct: c.colab }))
    : (ctx.dist[codigo] || []).slice();
  if (!lista.length) throw new Error('la distribución "' + codigo + '" no tiene centros de costo' + (hc ? ' (cargue N° Colaboradores).' : '.'));
  const tot = suma(lista.map(p => p.pct));
  if (hc) {
    const d = ctx.cfg.DECIMALES_PCT_COLABORADORES;
    if (d !== '' && d !== undefined && d !== null) {
      const pcts = repartir(100, lista.map(p => p.pct), num(d));
      return lista.map((p, i) => ({ cc: p.cc, pct: pcts[i] / 100 }));
    }
  } else if (Math.abs(tot - 1) > 0.0001 && Math.abs(tot - 100) > 0.01) {
    throw new Error('la distribución "' + codigo + '" suma ' + tot + ' (debe sumar 100%).');
  }
  return lista.map(p => ({ cc: p.cc, pct: p.pct / tot }));
}

// Perfiles reutilizables de porcentajes mixtos: porcentaje fijo a un CC,
 // resto por colaboradores participantes, excluyendo siempre ese CC.
export const PREFIJO_MIXTO='DIST_MIXTA:';
export type ReglaMixta={cc:string;pct:number};
export function reglasMixtas(cfg:Record<string,string>):Record<string,ReglaMixta>{
  const out:Record<string,ReglaMixta>=Object.create(null);
  for(const [k,v] of Object.entries(cfg))if(k.startsWith(PREFIJO_MIXTO)){
    const codigo=k.slice(PREFIJO_MIXTO.length);
    if(!/^[A-Z0-9_.-]+$/.test(codigo)||['HC_TOTAL','HC_SIN_LOG'].includes(codigo))continue;
    try{const x=JSON.parse(v);out[codigo]={cc:String(x.cc||''),pct:Number(x.pct)};}catch{out[codigo]={cc:'',pct:0};}
  }
  return out;
}
export function repartoMixto(ctx:Ctx,r:ReglaMixta){
  if(!ctx.ccs.some(c=>c.cc===r.cc)||r.cc==='00.00.000.00')throw new Error('Seleccione el centro de costo fijo (CD).');
  if(!Number.isFinite(r.pct)||r.pct<=0||r.pct>=100)throw new Error('El porcentaje fijo debe estar entre 0 y 100.');
  const ccs=ctx.ccs.filter(c=>c.cc!==r.cc&&c.cc!=='00.00.000.00');
  const resto=distribucion({...ctx,ccs},'HC_TOTAL').filter(x=>x.pct>0);
  return [{cc:r.cc,pct:r.pct/100},...resto.map(x=>({cc:x.cc,pct:x.pct*(1-r.pct/100)}))];
}
export function repartir(total: number, pesos: number[], dec: number): number[] {
  const sumaP = suma(pesos);
  if (!sumaP) return pesos.map(() => 0);
  const r = pesos.map(p => redondear(total * p / sumaP, dec));
  const dif = redondear(total - suma(r), dec);
  if (dif !== 0) {
    let iMax = 0;
    pesos.forEach((p, i) => { if (Math.abs(p) > Math.abs(pesos[iMax])) iMax = i; });
    r[iMax] = redondear(r[iMax] + dif, dec);
  }
  return r;
}

/** Liberación: las mismas líneas del apartado con débito y crédito invertidos (montos Bs y $ originales). */
export function construirLiberacion(ctx: Ctx, ap: { totalUSD: number; totalVES: number }, originales: Linea[]): Linea[] {
  const fuente = plantilla(ctx.cfg.FUENTE_LIBERACION, sustituciones(ctx, ap.totalUSD, ap.totalVES));
  const pref = String(ctx.cfg.PREFIJO_REF_LIBERACION || '');
  return originales.map(l => ({
    cc: l.cc, cuenta: l.cuenta, desc: l.desc, fuente, ref: (pref + l.ref).substring(0, 250), nit: l.nit, tasa: l.tasa,
    dVES: num(l.cVES), dUSD: num(l.cUSD), cVES: num(l.dVES), cUSD: num(l.dUSD)
  }));
}

/** Ingresos y gastos en cargadores separados solo si SEPARAR_INGRESOS = SI. */
export function grupoArchivo(ctx: Ctx, clase: string): string {
  return esSi(ctx.cfg.SEPARAR_INGRESOS) ? (String(clase).toUpperCase() === 'INGRESO' ? 'INGRESO' : 'GASTO') : 'TODO';
}

/** ¿Cuadra? Totales por clase para mostrar antes de confirmar. */
export function resumen(aps: Apartado[]) {
  const t: Record<string, { n: number; dV: number; cV: number; dU: number; cU: number }> = {};
  aps.forEach(ap => {
    const k = ap.clase === 'INGRESO' ? 'Ingresos' : 'Gastos';
    t[k] = t[k] || { n: 0, dV: 0, cV: 0, dU: 0, cU: 0 };
    t[k].n++;
    ap.lineas.forEach(l => { t[k].dV += l.dVES; t[k].cV += l.cVES; t[k].dU += l.dUSD; t[k].cU += l.cUSD; });
  });
  return Object.keys(t).sort().map(k => ({ clase: k, ...t[k], cuadra: Math.abs(t[k].dV - t[k].cV) < 0.01 && Math.abs(t[k].dU - t[k].cU) < 0.01 }));
}
