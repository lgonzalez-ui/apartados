/**
 * Catálogo de apartados editable desde la pantalla: cada apartado con su regla de reparto explicada
 * en palabras, el reparto real por centro de costo y validación antes de guardar.
 * Los cambios aplican a los apartados que se generen desde ese momento; los ya registrados no cambian.
 */
import type { Q } from './db';
import { num, esSi } from './util';
import { AREAS, bitacora, contexto, type Acceso } from './servicio';
import { construirApartado, pesosRegla, reglaDe, reglasMixtas, type Ctx, type Fila } from './motor';

function exigirConta(a: Acceso) { if (!a.conta) throw new Error('Solo Contabilidad o los administradores pueden cambiar el catálogo.'); }

export const REGLAS: Record<number, string> = {
  1: '1-UN SOLO CENTRO DE COSTO',
  2: '2-DISTRIBUCIÓN FIJA',
  3: '3-% LOGÍSTICA + RESTO REPARTIDO',
  4: '4-MONTO POR CENTRO DE COSTO (LO INDICA EL ÁREA)'
};
const HC: Record<string, string> = { HC_SIN_LOG: 'colaboradores (sin Logística)', HC_TOTAL: 'colaboradores (todos los centros)' };
const pctTxt = (p: number) => (Math.round(p * 10000) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' %';
const logPct = (v: unknown) => { let p = num(v); if (p > 1) p = p / 100; return p; };

/** Explicación en palabras + reparto efectivo por centro de costo. */
export function explicar(ctx: Ctx, it: Fila, nombres: Record<string, string>) {
  const regla = reglaDe(it);
  const cod = String(it['Código distribución'] || '').trim();
  let texto = '';
  if (regla === 1) texto = `Todo (100 %) al centro de costo ${String(it['CC único'] || '(sin definir)')}`;
  else if (regla === 2) {const m=reglasMixtas(ctx.cfg)[cod];texto=m?`Distribución ${cod}: ${m.pct}% al centro ${m.cc} y el resto por colaboradores de los demás centros`:`Distribución ${cod || '(sin definir)'}${HC[cod] ? ' = según ' + HC[cod] : ''}`;}
  else if (regla === 3) { const p = logPct(it['% Logística']); texto = `${pctTxt(p)} a Logística y el ${pctTxt(1 - p)} restante según ${HC[cod || 'HC_SIN_LOG'] || 'la distribución ' + cod}`; }
  else if (regla === 4) texto = 'El área escribe el monto de cada centro de costo al cargar';
  else texto = 'Regla no definida';
  let reparto: { cc: string; nombre: string; pct: number }[] = [], error = '';
  if (regla >= 1 && regla <= 3) {
    try { reparto = pesosRegla(ctx, it, regla).map(p => ({ cc: p.cc, nombre: nombres[p.cc] || '', pct: p.pct })); }
    catch (e: any) { error = e.message; }
  }
  return { regla, texto, reparto, error };
}

async function base(q: Q, empresaId: number) {
  const ctx = await contexto(q, empresaId, false, true);
  const ccs = await q('SELECT cc, descripcion, colaboradores, es_logistica, participa FROM centros_costo WHERE empresa_id = $1 ORDER BY orden, cc', [empresaId]);
  const nombres: Record<string, string> = {};
  ccs.forEach(c => { nombres[c.cc] = c.descripcion; });
  return { ctx, ccs, nombres };
}

export async function leerCatalogo(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const { ctx, ccs, nombres } = await base(q, empresaId);
  const usados = new Set((await q('SELECT DISTINCT codigo FROM apartados WHERE empresa_id = $1 UNION SELECT DISTINCT codigo FROM cargas WHERE empresa_id = $1', [empresaId])).map(r => r.codigo));
  const vig: Record<string, number> = {}, enCarga: Record<string, boolean> = {};
  (await q("SELECT codigo, COUNT(*)::int n FROM apartados WHERE empresa_id = $1 AND estado = 'VIGENTE' GROUP BY codigo", [empresaId])).forEach(r => { vig[r.codigo] = r.n; });
  (await q("SELECT DISTINCT codigo FROM cargas WHERE empresa_id = $1 AND estado <> 'ANULADO' AND (monto IS NOT NULL OR monto_ves IS NOT NULL OR monto_usd IS NOT NULL)", [empresaId])).forEach(r => { enCarga[r.codigo] = true; });
  const items = Object.keys(ctx.cat).sort().map(k => {
    const it = ctx.cat[k];
    return { codigo: k, datos: it, usado: usados.has(k), vigentes: vig[k] || 0, enCarga: !!enCarga[k], ...explicar(ctx, it, nombres) };
  }).sort((x, y) => String(x.datos['Área']).localeCompare(String(y.datos['Área'])) || x.codigo.localeCompare(y.codigo));
  return {
    items, areas: AREAS.map(x => x.area),
    distribuciones: [...Object.keys(HC), ...Object.keys(ctx.dist).sort()].map(c => ({ codigo: c, nombre: HC[c] ? 'Según ' + HC[c] : 'Distribución ' + c })),
    ccs: ccs.map(c => ({ cc: c.cc, nombre: c.descripcion, logistica: !!c.es_logistica })),
    cuentas: Object.keys(ctx.cuentas).sort().map(c => ({ cuenta: c, nombre: ctx.cuentas[c] })),
    terceros: Object.keys(ctx.terceros).sort().map(n => ({ nit: n, nombre: ctx.terceros[n] })),
    ejemploTasa: { corp: ctx.tasaCorp, bcv: ctx.tasaBcv }
  };
}

/** Limpia y valida lo que viene de la pantalla. */
function normalizar(d: Fila, ctx: Ctx): Fila {
  const t = (k: string) => String(d[k] ?? '').trim();
  const regla = parseInt(t('Regla distribución').charAt(0), 10);
  const o: Fila = {
    'Código': t('Código').toUpperCase(), 'Área': t('Área').toUpperCase(), 'Tipo': t('Tipo').toUpperCase() || 'GASTO',
    'Moneda': t('Moneda').toUpperCase(), 'Tasa': t('Tasa').toUpperCase(), 'NIT': limpiarRif(t('NIT')),
    'Cuenta gasto/ingreso': t('Cuenta gasto/ingreso'), 'Cuenta contrapartida': t('Cuenta contrapartida'),
    'Cuenta línea adicional': t('Cuenta línea adicional'), 'Etiqueta línea adicional': t('Etiqueta línea adicional') || 'Retenciones HCM',
    'Regla distribución': REGLAS[regla] || '', 'Código distribución': regla === 2 || regla === 3 ? t('Código distribución').toUpperCase() : '',
    'CC único': regla === 1 ? t('CC único') : '', '% Logística': regla === 3 ? logPct(d['% Logística']) : '',
    'Monto fijo': t('Monto fijo') === '' ? '' : num(d['Monto fijo']), 'Registro doble moneda': esSi(d['Registro doble moneda']) ? 'SI' : 'NO', 'Recurrente (fijo)': esSi(d['Recurrente (fijo)']) ? 'SI' : 'NO',
    'Acumula en el ejercicio': esSi(d['Acumula en el ejercicio']) ? 'SI' : 'NO',
    'Obligatorio': t('Obligatorio').toUpperCase() || 'NO', 'Liberación': t('Liberación').toUpperCase().indexOf('AUTOM') >= 0 ? 'AUTOMÁTICA' : t('Liberación').toUpperCase().indexOf('COMPENS') >= 0 ? 'COMPENSA CON PAGO' : 'MANUAL',
    'Responsable': t('Responsable'), 'Plantilla referencia': t('Plantilla referencia'), 'Observaciones': t('Observaciones'),
    'Instrucciones': String(d['Instrucciones'] ?? '').trim(),
    'Provisión semanal': ['SI', 'NO'].indexOf(t('Provisión semanal').toUpperCase()) >= 0 ? t('Provisión semanal').toUpperCase() : '',
    'Activo': esSi(d['Activo']) ? 'SI' : 'NO'
  };
  if (!o['Código']) throw new Error('Escriba el código del apartado.');
  if (o['Código'].length > 60 || /["'<>\\|]/.test(o['Código'])) throw new Error('El código no puede tener comillas ni los signos < > \\ | (máximo 60 caracteres).');
  if (!AREAS.some(x => x.area === o['Área'])) throw new Error('Elija el área.');
  if (o['Tipo'] !== 'GASTO' && o['Tipo'] !== 'INGRESO') throw new Error('El tipo debe ser Gasto o Ingreso.');
  if (o['Moneda'] !== 'VES' && o['Moneda'] !== 'USD') throw new Error('Elija la moneda (Bs o $).');
  // Tasa vacía = automática (igual que el motor): Bs → corporativa, $ → BCV.
  if (o['Tasa'] !== '' && o['Tasa'] !== 'CORPORATIVA' && o['Tasa'] !== 'BCV') throw new Error('La tasa debe ser automática, corporativa o BCV.');
  if (!REGLAS[regla]) throw new Error('Elija cómo se reparte el apartado.');
  if (regla === 3 && !(o['% Logística'] > 0 && o['% Logística'] < 1)) throw new Error('El % para Logística debe estar entre 0 y 100.');
  if (o['Monto fijo'] !== '' && (isNaN(o['Monto fijo']) || o['Monto fijo'] < 0)) throw new Error('El monto fijo no puede ser negativo.');
  if (o['Cuenta línea adicional'] && !ctx.cuentas[o['Cuenta línea adicional']]) throw new Error('La cuenta de la línea adicional no existe en el plan de cuentas.');
  if (o['Cuenta línea adicional'] && o['Tipo'] !== 'GASTO') throw new Error('La línea adicional solo está disponible para apartados de tipo GASTO.');
  if (o['Registro doble moneda'] === 'SI' && o['Cuenta línea adicional']) throw new Error('El registro en doble moneda no se combina con líneas adicionales en esta versión.');
  if (o['Registro doble moneda'] === 'SI' && (o['Monto fijo'] !== '' || o['Acumula en el ejercicio'] === 'SI')) throw new Error('El registro en doble moneda requiere importes independientes recibidos cada mes; no admite monto fijo ni acumulación automática. La opción «Se repite cada mes» sí puede permanecer activada.');
  return o;
}

/** Prueba el apartado con el motor real (sin guardar). Devuelve la explicación y el reparto. */
function probar(ctx: Ctx, it: Fila, nombres: Record<string, string>) {
  const regla = reglaDe(it);
  for (const k of ['Cuenta gasto/ingreso', 'Cuenta contrapartida']) {
    if (!it[k]) throw new Error('Falta la ' + k.toLowerCase() + '.');
    if (!ctx.cuentas[it[k]]) throw new Error('La cuenta ' + it[k] + ' no existe en el plan de cuentas.');
  }
  if (regla === 1 && !ctx.ccValido[it['CC único']]) throw new Error('Elija un centro de costo válido.');
  if ((regla === 2 || regla === 3) && it['Código distribución'] && !HC[it['Código distribución']] && !ctx.dist[it['Código distribución']])
    throw new Error('La distribución ' + it['Código distribución'] + ' no existe. Créela en «Porcentajes por distribución».');
  if (regla === 2 && !it['Código distribución']) throw new Error('Elija la distribución.');
  const ex = explicar(ctx, it, nombres);
  if (ex.error) throw new Error(ex.error.replace(/^regla \d: /, ''));
  if (regla !== 4) {   // arma el asiento de prueba (valida cuentas, centros y montos) con tasas de ejemplo si el mes no las tiene
    const c2: Ctx = { ...ctx, tasaCorp: ctx.tasaCorp || 1, tasaBcv: ctx.tasaBcv || 1 };
    construirApartado(c2, it, esSi(it['Registro doble moneda']) ? { montoVES: 1000, montoUSD: 1000 } : { monto: num(it['Monto fijo']) || 1000 }, null);
  }
  return ex;
}

export async function simularItem(q: Q, empresaId: number, a: Acceso, datos: Fila) {
  exigirConta(a);
  const { ctx, nombres } = await base(q, empresaId);
  try { return { ok: true, ...probar(ctx, normalizar(datos, ctx), nombres) }; }
  catch (e: any) { return { ...explicar(ctx, { ...datos, 'Regla distribución': String(datos['Regla distribución'] || '') }, nombres), ok: false, error: e.message as string }; }
}

export async function guardarItem(q: Q, empresaId: number, a: Acceso, datos: Fila, codigoAnterior: string) {
  exigirConta(a);
  const { ctx, nombres } = await base(q, empresaId);
  const it = normalizar(datos, ctx);
  const ant = String(codigoAnterior || '').trim();
  if (ant && ant !== it['Código']) throw new Error('El código no se puede cambiar. Si hace falta otro nombre, cree un apartado nuevo y desactive este.');
  if (!ant && ctx.cat[it['Código']]) throw new Error('Ya existe un apartado con el código ' + it['Código'] + '.');
  probar(ctx, it, nombres);
  const previo = ant ? ctx.cat[ant] || {} : {};
  const nuevo = { ...previo, ...it };    // conserva columnas del libro que no se editan aquí
  await q(`INSERT INTO catalogo (empresa_id, codigo, area, activo, datos) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (empresa_id, codigo) DO UPDATE SET area = EXCLUDED.area, activo = EXCLUDED.activo, datos = EXCLUDED.datos`,
    [empresaId, it['Código'], it['Área'], it['Activo'] === 'SI', JSON.stringify(nuevo)]);
  // Si cambió de área, lo que ya estaba en «Cargar apartados» del mes se muda a la pestaña nueva (con su monto).
  if (ant && previo['Área'] && String(previo['Área']).toUpperCase() !== String(it['Área']).toUpperCase())
    await q('UPDATE cargas SET area = $3 WHERE empresa_id = $1 AND codigo = $2', [empresaId, it['Código'], it['Área']]);
  // Al pasar un apartado del área PERSONAL de captura por centro a reparto automático por HC_TOTAL/HC_SIN_LOG,
  // consolida las antiguas filas por CC en una sola carga total, preservando la suma del gasto y el adicional si existiera.
  if (reglaDe(it) === 2 && ['HC_TOTAL', 'HC_SIN_LOG'].includes(String(it['Código distribución'] || '').toUpperCase())) {
    const filasCarga = await q('SELECT id, monto, monto_adicional FROM cargas WHERE empresa_id = $1 AND codigo = $2 ORDER BY orden, id', [empresaId, it['Código']]);
    if (filasCarga.length > 1) {
      const primera = filasCarga[0];
      const totalGasto = filasCarga.reduce((s, f) => s + num(f.monto), 0);
      const adicional = filasCarga.find(f => num(f.monto_adicional) !== 0)?.monto_adicional ?? null;
      await q("UPDATE cargas SET cc = '', monto = $2, monto_adicional = $3 WHERE id = $1", [primera.id, totalGasto, adicional]);
      await q('DELETE FROM cargas WHERE empresa_id = $1 AND codigo = $2 AND id <> $3', [empresaId, it['Código'], primera.id]);
    }
  }
  const cambios = Object.keys(it).filter(k => String(previo[k] ?? '') !== String(it[k] ?? '')).map(k => `${k}: ${String(previo[k] ?? '') || '∅'} → ${String(it[k] ?? '') || '∅'}`);
  await bitacora(q, empresaId, a.email, ant ? 'CATALOGO' : 'CATALOGO NUEVO', it['Código'] + (cambios.length ? ' · ' + cambios.join(' · ') : ' · sin cambios'));
  return leerCatalogo(q, empresaId, a);
}

/**
 * Elimina un apartado del catálogo (los que se hicieron una sola vez).
 * No se puede si tiene apartados vigentes: primero se liberan. El historial (apartados liberados y asientos) no se toca.
 * Se borran sus filas en «Cargar apartados». Los datos quedan en la bitácora por si hay que volver a crearlo.
 */
export async function eliminarItem(q: Q, empresaId: number, a: Acceso, codigo: string) {
  exigirConta(a);
  codigo = String(codigo || '').trim();
  const [c] = await q('SELECT datos FROM catalogo WHERE empresa_id = $1 AND codigo = $2', [empresaId, codigo]);
  if (!c) throw new Error('No existe el apartado ' + codigo + '.');
  const [v] = await q("SELECT COUNT(*)::int n, string_agg(id_registro, ', ' ORDER BY id_registro) ids FROM apartados WHERE empresa_id = $1 AND codigo = $2 AND estado = 'VIGENTE'", [empresaId, codigo]);
  if (v.n) throw new Error(`No se puede eliminar: ${codigo} tiene ${v.n} apartado(s) vigente(s) (${v.ids}). Libérelos primero o, si solo no quiere que aparezca más, desmarque «Activo».`);
  const borradas = (await q('DELETE FROM cargas WHERE empresa_id = $1 AND codigo = $2 RETURNING id', [empresaId, codigo])).length;
  await q('DELETE FROM catalogo WHERE empresa_id = $1 AND codigo = $2', [empresaId, codigo]);
  const datos = typeof c.datos === 'string' ? c.datos : JSON.stringify(c.datos);
  await bitacora(q, empresaId, a.email, 'CATALOGO ELIMINADO', codigo + (borradas ? ` · ${borradas} fila(s) de carga borradas` : '') + ' · datos: ' + datos);
  return leerCatalogo(q, empresaId, a);
}

/* ================================================================ plan de cuentas */
const FMT_CUENTA = /^\d\.\d\.\d\.\d{2}\.\d\.\d{3}$/;

/* ---------- Proveedores (RIF / NIT) ---------- */
export const limpiarRif = (x: unknown) => String(x ?? '').toUpperCase().replace(/[\s.\-]/g, '');
const FMT_RIF = /^([JVEGPC]\d{5,10}|ND)$/;   // J402566263, V12345678, E3101456382…

export async function leerTerceros(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId, false, true);
  const uso: Record<string, string[]> = {};
  Object.keys(ctx.cat).forEach(c => { const n = limpiarRif(ctx.cat[c]['NIT']); if (n) (uso[n] = uso[n] || []).push(c); });
  const mov = new Set((await q("SELECT DISTINCT l.nit FROM lineas l JOIN apartados a ON a.id = l.apartado_id WHERE a.empresa_id = $1 AND l.nit <> ''", [empresaId])).map(r => limpiarRif(r.nit)));
  const sinCrear = Object.keys(uso).filter(n => !ctx.terceros[n]).sort();
  return {
    terceros: Object.keys(ctx.terceros).sort((x, y) => ctx.terceros[x].localeCompare(ctx.terceros[y])).map(n => ({ nit: n, nombre: ctx.terceros[n], apartados: uso[n] || [], conMovimientos: mov.has(n) })),
    sinCrear: sinCrear.map(n => ({ nit: n, apartados: uso[n] }))
  };
}

export async function guardarTercero(q: Q, empresaId: number, a: Acceso, nit: string, nombre: string, nuevo: boolean) {
  exigirConta(a);
  nit = limpiarRif(nit); nombre = String(nombre || '').trim().toUpperCase();
  if (!FMT_RIF.test(nit)) throw new Error('El RIF debe empezar por J, V, E, G, P o C seguido solo de números, ej. J402566263 (sin guiones).');
  if (!nombre) throw new Error('Escriba el nombre o razón social.');
  const [ya] = await q('SELECT razon_social FROM terceros WHERE empresa_id = $1 AND nit = $2', [empresaId, nit]);
  if (nuevo && ya) throw new Error('El RIF ' + nit + ' ya existe (' + ya.razon_social + ').');
  await q('INSERT INTO terceros (empresa_id, nit, razon_social) VALUES ($1,$2,$3) ON CONFLICT (empresa_id, nit) DO UPDATE SET razon_social = EXCLUDED.razon_social', [empresaId, nit, nombre]);
  await bitacora(q, empresaId, a.email, 'PROVEEDORES', (ya ? 'Cambió ' : 'Nuevo ') + nit + ': ' + (ya ? ya.razon_social + ' → ' : '') + nombre);
  return leerTerceros(q, empresaId, a);
}

export async function eliminarTercero(q: Q, empresaId: number, a: Acceso, nit: string) {
  exigirConta(a);
  const l = (await leerTerceros(q, empresaId, a)).terceros.find(x => x.nit === limpiarRif(nit));
  if (!l) throw new Error('El RIF ' + nit + ' no existe.');
  if (l.apartados.length) throw new Error('No se puede eliminar: lo usan ' + l.apartados.join(', ') + '.');
  if (l.conMovimientos) throw new Error('No se puede eliminar: hay apartados registrados con este RIF.');
  await q('DELETE FROM terceros WHERE empresa_id = $1 AND nit = $2', [empresaId, l.nit]);
  await bitacora(q, empresaId, a.email, 'PROVEEDORES', 'Eliminó ' + l.nit + ' ' + l.nombre);
  return leerTerceros(q, empresaId, a);
}   // formato SFL: 7.1.3.04.1.900

export async function leerCuentas(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId, false, true);
  const usoCat: Record<string, string[]> = {};
  Object.keys(ctx.cat).forEach(c => ['Cuenta gasto/ingreso', 'Cuenta contrapartida'].forEach(k => {
    const x = String(ctx.cat[c][k] || '').trim(); if (x) (usoCat[x] = usoCat[x] || []).push(c);
  }));
  const usoMov = new Set((await q('SELECT DISTINCT l.cuenta FROM lineas l JOIN apartados a ON a.id = l.apartado_id WHERE a.empresa_id = $1', [empresaId])).map(r => r.cuenta));
  return Object.keys(ctx.cuentas).sort().map(c => ({ cuenta: c, nombre: ctx.cuentas[c], apartados: usoCat[c] || [], conMovimientos: usoMov.has(c) }));
}

export async function guardarCuenta(q: Q, empresaId: number, a: Acceso, cuenta: string, nombre: string, nueva: boolean) {
  exigirConta(a);
  cuenta = String(cuenta || '').trim(); nombre = String(nombre || '').trim();
  if (!FMT_CUENTA.test(cuenta)) throw new Error('La cuenta debe tener el formato de SFL: 6 partes, ej. 7.1.3.04.1.900.');
  if (!nombre) throw new Error('Escriba el nombre de la cuenta.');
  const [ya] = await q('SELECT descripcion FROM plan_cuentas WHERE empresa_id = $1 AND cuenta = $2', [empresaId, cuenta]);
  if (nueva && ya) throw new Error('La cuenta ' + cuenta + ' ya existe (' + ya.descripcion + ').');
  if (!nueva && !ya) throw new Error('La cuenta ' + cuenta + ' no existe.');
  await q('INSERT INTO plan_cuentas (empresa_id, cuenta, descripcion) VALUES ($1,$2,$3) ON CONFLICT (empresa_id, cuenta) DO UPDATE SET descripcion = EXCLUDED.descripcion', [empresaId, cuenta, nombre]);
  await bitacora(q, empresaId, a.email, 'PLAN DE CUENTAS', (nueva ? 'Nueva ' : 'Cambió ') + cuenta + ': ' + (ya ? ya.descripcion + ' → ' : '') + nombre);
  return leerCuentas(q, empresaId, a);
}

export async function eliminarCuenta(q: Q, empresaId: number, a: Acceso, cuenta: string) {
  exigirConta(a);
  const l = (await leerCuentas(q, empresaId, a)).find(x => x.cuenta === cuenta);
  if (!l) throw new Error('La cuenta ' + cuenta + ' no existe.');
  if (l.apartados.length) throw new Error('No se puede eliminar: la usan ' + l.apartados.join(', ') + '.');
  if (l.conMovimientos) throw new Error('No se puede eliminar: hay apartados registrados con esta cuenta.');
  await q('DELETE FROM plan_cuentas WHERE empresa_id = $1 AND cuenta = $2', [empresaId, cuenta]);
  await bitacora(q, empresaId, a.email, 'PLAN DE CUENTAS', 'Eliminó ' + cuenta + ' ' + l.nombre);
  return leerCuentas(q, empresaId, a);
}

/* ================================================================ alta sencilla */
/** Datos mínimos para crear un apartado: el resto lo completa la herramienta con lo más común de la casa. */
export interface Simple {
  codigo: string; area: string; tipo: string; moneda: string; cuenta: string;
  donde: string;            // CC | DIST | POR_CC  (o el texto de la plantilla: UN CENTRO / DISTRIBUCIÓN / POR CENTRO DE COSTO)
  ccODist?: string; nit?: string; fijo?: string | boolean; montoFijo?: string | number; responsable?: string; instrucciones?: string; copiaDe?: string;
}
const DONDE = (v: string) => { const t = String(v || '').toUpperCase(); return t.indexOf('POR') >= 0 || t === 'POR_CC' ? 4 : t.indexOf('DIST') >= 0 ? 2 : 1; };
/** Contrapartida más usada en el catálogo de la casa para ese tipo y moneda (si no hay, la habitual). */
function contraHabitual(ctx: Ctx, tipo: string, moneda: string) {
  const n: Record<string, number> = {};
  Object.values(ctx.cat).forEach(it => { if (String(it['Tipo']).toUpperCase() === tipo && String(it['Moneda']).toUpperCase() === moneda && it['Cuenta contrapartida']) n[it['Cuenta contrapartida']] = (n[it['Cuenta contrapartida']] || 0) + 1; });
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : tipo === 'INGRESO' ? '1.1.4.01.1.900' : moneda === 'VES' ? '2.1.2.09.1.900' : '2.1.2.09.6.900';
}
export function desdeSimple(ctx: Ctx, s: Simple, respArea: Record<string, string> = {}): Fila {
  const copia = s.copiaDe ? ctx.cat[String(s.copiaDe).trim().toUpperCase()] || ctx.cat[String(s.copiaDe).trim()] : null;
  const tipoTxt = String(s.tipo || copia?.['Tipo'] || 'GASTO').toUpperCase();
  const tipo = tipoTxt.indexOf('ING') >= 0 ? 'INGRESO' : 'GASTO';
  const monTxt = String(s.moneda || copia?.['Moneda'] || 'USD').toUpperCase();
  const moneda = monTxt.indexOf('BS') >= 0 || monTxt === 'VES' || monTxt.indexOf('BOL') >= 0 ? 'VES' : 'USD';
  const regla = s.donde ? DONDE(s.donde) : copia ? reglaDe(copia) : 1;
  const area = String(s.area || copia?.['Área'] || 'FIJOS').toUpperCase().trim();
  const codigo = String(s.codigo || '').trim().toUpperCase();
  const dest = String(s.ccODist || '').trim();
  const fijo = typeof s.fijo === 'boolean' ? s.fijo : esSi(s.fijo);
  return {
    ...(copia || {}),
    'Código': codigo, 'Área': area, 'Tipo': tipo, 'Moneda': moneda, 'Tasa': copia?.['Tasa'] || '',
    'Cuenta gasto/ingreso': String(s.cuenta || copia?.['Cuenta gasto/ingreso'] || '').trim(),
    'Cuenta contrapartida': (copia && String(copia['Tipo']).toUpperCase() === tipo && String(copia['Moneda']).toUpperCase() === moneda && copia['Cuenta contrapartida']) || contraHabitual(ctx, tipo, moneda),
    'Regla distribución': REGLAS[regla],
    'CC único': regla === 1 ? (dest || copia?.['CC único'] || '') : '',
    'Código distribución': regla === 2 ? (dest || copia?.['Código distribución'] || '').toUpperCase() : regla === 3 ? copia?.['Código distribución'] || '' : '',
    '% Logística': regla === 3 ? copia?.['% Logística'] : '',
    'NIT': String(s.nit || '').trim() ? s.nit : copia?.['NIT'] || 'ND',
    'Recurrente (fijo)': fijo ? 'SI' : 'NO', 'Monto fijo': s.montoFijo === '' || s.montoFijo == null ? '' : num(s.montoFijo),
    'Obligatorio': copia?.['Obligatorio'] || 'NO', 'Liberación': copia?.['Liberación'] || 'MANUAL', 'Provisión semanal': copia?.['Provisión semanal'] || '',
    'Responsable': String(s.responsable || '').trim() || respArea[area] || copia?.['Responsable'] || '',
    'Plantilla referencia': codigo.replace(/^ING\s+/, '') + ' {PER}',
    'Instrucciones': String(s.instrucciones || '').trim(), 'Observaciones': copia ? 'Creado a partir de ' + copia['Código'] : '', 'Activo': 'SI'
  };
}
async function respPorArea(q: Q, empresaId: number) {
  const m: Record<string, string> = {};
  (await q('SELECT area, responsable FROM responsables WHERE empresa_id = $1', [empresaId])).forEach(r => { if (r.responsable) m[r.area] = String(r.responsable).toUpperCase(); });
  return m;
}
/** Alta rápida desde la pantalla (o desde la plantilla sencilla). */
export async function crearSimple(q: Q, empresaId: number, a: Acceso, s: Simple) {
  exigirConta(a);
  const ctx = await contexto(q, empresaId, false, true);
  const datos = desdeSimple(ctx, s, await respPorArea(q, empresaId));
  return guardarItem(q, empresaId, a, datos, '');
}
/** Para la importación de la hoja APARTADOS_NUEVOS: valida y crea sin repetir los que ya existen. */
export async function importarSimples(q: Q, empresaId: number, usuario: string, filas: Simple[]) {
  const { ctx, nombres } = await base(q, empresaId);
  const resp = await respPorArea(q, empresaId);
  let creados = 0; const avisos: string[] = [];
  for (const [i, s] of filas.entries()) {
    const cod = String(s.codigo || '').trim().toUpperCase(); if (!cod) continue;
    try {
      if (ctx.cat[cod]) { avisos.push(`Fila ${i + 2} · ${cod}: ya existe en el catálogo; no se cambió (edítelo en la pantalla).`); continue; }
      const it = normalizar(desdeSimple(ctx, s, resp), ctx);
      probar(ctx, it, nombres);
      await q('INSERT INTO catalogo (empresa_id, codigo, area, activo, datos) VALUES ($1,$2,$3,true,$4)', [empresaId, cod, it['Área'], JSON.stringify(it)]);
      ctx.cat[cod] = it; creados++;
    } catch (e: any) { avisos.push(`Fila ${i + 2} · ${cod}: ${e.message}`); }
  }
  if (creados) await bitacora(q, empresaId, usuario, 'CATALOGO NUEVO', `${creados} apartado(s) desde la plantilla sencilla`);
  return { creados, avisos };
}
