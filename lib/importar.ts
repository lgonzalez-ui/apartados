/**
 * Importa un libro de apartados (el Excel/Google Sheets de cada casa) a la base de datos.
 *  - Maestros: CONFIG, CATALOGO, CENTROS_COSTO, DISTRIBUCIONES, PLAN_CUENTAS, TERCEROS, RESPONSABLES.
 *  - Movimientos (opcional, para el arranque): pestañas CARGA_*, APARTADOS_VIGENTES + LINEAS_VIGENTES,
 *    LIBERADOS e HISTORICO_CARGAS.
 *  - Modo «agregar»: no borra nada. Los maestros se completan (en el CATALOGO solo cambian las columnas que vengan llenas)
 *    y los APARTADOS_VIGENTES se suman a los que ya hay (un ID Registro que ya existe se salta).
 */
import type { Q } from './db';
import { prefijoEmpresa, esSi, num, iso, etiquetaFecha } from './util';

export type Libro = Record<string, unknown[][]>;

const HOJAS_CARGA: Record<string, string> = {
  CARGA_FIJOS: 'FIJOS', CARGA_FIJOS_OPERACIONAL: 'FIJOS OPERACIONAL', CARGA_INTERESES: 'TESORERIA', CARGA_TESORERIA: 'TESORERIA', CARGA_PERSONAL: 'PERSONAL', CARGA_FLETES: 'FLETES', CARGA_REBATE: 'REBATE'
};

function aFecha(v: unknown): Date | null {
  // Las fechas de Excel llegan a medianoche UTC: se toman sus componentes UTC para no correrse un día.
  if (v instanceof Date && !isNaN(v.getTime())) return new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate(), v.getUTCHours(), v.getUTCMinutes(), v.getUTCSeconds());
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) { const d = new Date(v.length === 10 ? v + 'T00:00:00' : v); return isNaN(d.getTime()) ? null : d; }
  if (typeof v === 'number' && v > 20000 && v < 80000) { const u = new Date(Math.round((v - 25569) * 86400000)); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()); } // número de serie de Excel
  return null;
}
function texto(v: unknown): string {
  if (v === null || v === undefined) return '';
  const d = v instanceof Date ? aFecha(v) : null;
  if (d) return iso(d);
  if (typeof v === 'object' && v && 'result' in (v as any)) return texto((v as any).result);   // celdas con fórmula (exceljs)
  if (typeof v === 'object' && v && 'text' in (v as any)) return String((v as any).text);
  return String(v).trim();
}
function valor(v: unknown): unknown {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in (v as any)) return (v as any).result;
    if ('text' in (v as any)) return (v as any).text;
    if ('richText' in (v as any)) return (v as any).richText.map((x: any) => x.text).join('');
  }
  return v;
}

/** Filas de una hoja como objetos con sus títulos. Ignora filas vacías. */
export function tabla(libro: Libro, nombre: string): Record<string, any>[] {
  const d = libro[nombre];
  if (!d || !d.length) return [];
  const h = (d[0] as unknown[]).map(x => texto(valor(x)));
  const out: Record<string, any>[] = [];
  for (let i = 1; i < d.length; i++) {
    const fila = (d[i] || []) as unknown[];
    const o: Record<string, any> = {}; let vacio = true;
    h.forEach((k, j) => { if (!k) return; const v = valor(fila[j]); o[k] = v === undefined || v === null ? '' : v; if (v !== '' && v !== null && v !== undefined && v !== false) vacio = false; });
    if (!vacio) out.push(o);
  }
  return out;
}

export interface ResultadoImport { empresa: string; empresaId: number; conteo: Record<string, number>; avisos: string[] }

// La autorización y la importación deben resolver exactamente la misma empresa.
export function empresaLibro(libro: Libro): string {
  const filas=(libro.CONFIG||[]).slice(1).filter(r=>texto(valor(r[0])).toUpperCase()==='EMPRESA');
  if (filas.length!==1) throw new Error('CONFIG debe contener exactamente una fila EMPRESA.');
  return texto(valor(filas[0][1])).toUpperCase();
}
export async function importarLibro(q: Q, libro: Libro, opciones: { movimientos: boolean; usuario: string; agregar?: boolean }): Promise<ResultadoImport> {
  const agregar = !!opciones.agregar;
  const cfgFilas = (libro.CONFIG || []).slice(1) as unknown[][];
  const cfg: Record<string, unknown> = {};
  cfgFilas.forEach(r => { const k = texto(valor(r[0])).toUpperCase(); if (k && /^[A-Z0-9_]+$/.test(k)) cfg[k] = valor(r[1]); });
  const empresa = empresaLibro(libro);
  if (!empresa) throw new Error('El libro no tiene la EMPRESA en la hoja CONFIG.');
  const avisos: string[] = [], conteo: Record<string, number> = {};

  const [e] = await q(`INSERT INTO empresas (codigo, prefijo) VALUES ($1, $2)
    ON CONFLICT (codigo) DO UPDATE SET codigo = EXCLUDED.codigo RETURNING id`, [empresa, prefijoEmpresa(empresa)]);
  const id = e.id as number;

  // ---- CONFIG (en modo agregar solo se usa EMPRESA: no se cambia la configuración de la casa)
  for (const [k, v] of Object.entries(agregar ? {} : cfg)) {
    if (k === 'ETIQUETA_PERIODO') continue;
    let s = texto(v);
    if (k === 'PERIODO') { const d = aFecha(v); s = d ? iso(new Date(d.getFullYear(), d.getMonth(), 1)) : s; }
    await q(`INSERT INTO config (empresa_id, clave, valor) VALUES ($1,$2,$3) ON CONFLICT (empresa_id, clave) DO UPDATE SET valor = EXCLUDED.valor`, [id, k, s]);
  }
  conteo.config = Object.keys(cfg).length;

  // ---- Maestros (se reemplazan)
  // Cada maestro se reemplaza SOLO si su pestaña viene en el archivo (así se puede importar una pestaña suelta).
  const hay = (h: string) => !agregar && Array.isArray(libro[h]) && (libro[h] as unknown[]).length > 0;
  const cat = tabla(libro, 'CATALOGO').filter(r => texto(r['Código']));
  if (hay('CATALOGO')) await q('DELETE FROM catalogo WHERE empresa_id = $1', [id]);
  for (const r of cat) {
    const datos: Record<string, unknown> = {};
    Object.keys(r).forEach(k => { const v = r[k] instanceof Date ? iso(r[k]) : r[k]; if (!agregar || (v !== '' && v !== null && v !== undefined)) datos[k] = v; });
    if (agregar) {
      const [ya] = await q('SELECT area, activo, datos FROM catalogo WHERE empresa_id = $1 AND codigo = $2', [id, texto(r['Código'])]);
      if (ya) {
        const viejo = typeof ya.datos === 'string' ? JSON.parse(ya.datos) : ya.datos || {};
        const nuevo = { ...viejo, ...datos };
        if (nuevo['% Logística'] !== '' && nuevo['% Logística'] !== undefined && num(nuevo['% Logística']) > 1) nuevo['% Logística'] = num(nuevo['% Logística']) / 100;
        await q('UPDATE catalogo SET area = $3, activo = $4, datos = $5 WHERE empresa_id = $1 AND codigo = $2',
          [id, texto(r['Código']), (texto(nuevo['Área']) || ya.area).toUpperCase(), datos['Activo'] !== undefined ? esSi(datos['Activo']) : ya.activo, JSON.stringify(nuevo)]);
        continue;
      }
    }
    // % Logística: acepta 75 o 75% (se guarda como 0,75)
    if (datos['% Logística'] !== '' && datos['% Logística'] !== undefined && num(datos['% Logística']) > 1) datos['% Logística'] = num(datos['% Logística']) / 100;
    await q(`INSERT INTO catalogo (empresa_id, codigo, area, activo, datos) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (empresa_id, codigo) DO UPDATE SET area = EXCLUDED.area, activo = EXCLUDED.activo, datos = EXCLUDED.datos`,
      [id, texto(r['Código']), (texto(r['Área']) || 'FIJOS').toUpperCase(), esSi(r['Activo']), JSON.stringify(datos)]);
  }
  conteo.catalogo = cat.length;

  const ccs = tabla(libro, 'CENTROS_COSTO').filter(r => texto(r['Centro de Costo']));
  if (hay('CENTROS_COSTO')) await q('DELETE FROM centros_costo WHERE empresa_id = $1', [id]);
  let oc = 0;
  for (const r of ccs) await q(`INSERT INTO centros_costo (empresa_id, cc, descripcion, colaboradores, es_logistica, participa, orden) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
    [id, texto(r['Centro de Costo']), texto(r['Nombre'] ?? r['Descripción']), num(r['N° Colaboradores']), esSi(r['Es Logística']), esSi(r['Participa en distribución']), oc++]);
  conteo.centros_costo = ccs.length;

  const dist = tabla(libro, 'DISTRIBUCIONES').filter(r => texto(r['Código']) && texto(r['Centro de Costo']));
  if (hay('DISTRIBUCIONES')) await q('DELETE FROM distribuciones WHERE empresa_id = $1', [id]);
  // %: acepta 25 o 25% (se guarda como 0,25). Si un código suma más de 1,5 se toma como escrito en números enteros.
  const sumaCod: Record<string, number> = {}; dist.forEach(r => { sumaCod[texto(r['Código'])] = (sumaCod[texto(r['Código'])] || 0) + num(r['%']); });
  let orden = 0;
  for (const r of dist) await q(`INSERT INTO distribuciones (empresa_id, codigo, cc, pct, orden) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (empresa_id, codigo, cc) DO UPDATE SET pct = ${agregar ? 'EXCLUDED.pct' : 'distribuciones.pct + EXCLUDED.pct'}`, [id, texto(r['Código']), texto(r['Centro de Costo']), sumaCod[texto(r['Código'])] > 1.5 ? num(r['%']) / 100 : num(r['%']), orden++]);
  conteo.distribuciones = dist.length;

  const ctas = tabla(libro, 'PLAN_CUENTAS').filter(r => texto(r['Cuenta']));
  if (hay('PLAN_CUENTAS')) await q('DELETE FROM plan_cuentas WHERE empresa_id = $1', [id]);
  for (const r of ctas) await q(`INSERT INTO plan_cuentas (empresa_id, cuenta, descripcion) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [id, texto(r['Cuenta']), texto(r['Descripción'])]);
  conteo.plan_cuentas = ctas.length;

  const ter = tabla(libro, 'TERCEROS').filter(r => texto(r['NIT']));
  if (hay('TERCEROS')) await q('DELETE FROM terceros WHERE empresa_id = $1', [id]);
  for (const r of ter) await q(`INSERT INTO terceros (empresa_id, nit, razon_social) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [id, texto(r['NIT']).toUpperCase(), texto(r['Razón Social'])]);
  conteo.terceros = ter.length;

  const resp = tabla(libro, 'RESPONSABLES').filter(r => texto(r['Área']));
  if (hay('RESPONSABLES')) await q('DELETE FROM responsables WHERE empresa_id = $1', [id]);
  if (!agregar) for (const r of resp) await q(`INSERT INTO responsables (empresa_id, area, responsable, correos, usuarios, dias, enviar) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
    [id, texto(r['Área']).toUpperCase(), texto(r['Responsable']), texto(r['Correos recordatorio']), texto(r['Usuarios del área']), texto(r['Días de recordatorio']), esSi(r['Enviar recordatorio'])]);
  conteo.responsables = resp.length;

  // ---- Apartados nuevos en formato sencillo (plantilla «Apartados nuevos»): se completan con lo más común de la casa.
  const simples = tabla(libro, 'APARTADOS_NUEVOS').filter(r => texto(r['Nombre del apartado']));
  if (simples.length) {
    const { importarSimples } = await import('./catalogo');
    const r = await importarSimples(q, id, opciones.usuario, simples.map(x => ({
      codigo: texto(x['Nombre del apartado']), area: texto(x['Área']), tipo: texto(x['Gasto o ingreso']), moneda: texto(x['Moneda']), cuenta: texto(x['Cuenta']).split(' · ')[0],
      donde: texto(x['¿Dónde va?']), ccODist: texto(x['Centro de costo o distribución']).split(' · ')[0], nit: texto(x['RIF del proveedor']).split(' · ')[0],
      fijo: texto(x['¿Se repite cada mes?']), montoFijo: x['Monto fijo'] === '' || x['Monto fijo'] == null ? '' : num(x['Monto fijo']),
      responsable: texto(x['Responsable']), instrucciones: texto(x['Instrucciones para el área']), copiaDe: texto(x['Copiar el resto de (opcional)'])
    })));
    conteo.apartados_nuevos = r.creados; avisos.push(...r.avisos);
  }

  if (!opciones.movimientos && !agregar) {
    await q(`INSERT INTO bitacora (empresa_id, usuario, accion, detalle) VALUES ($1,$2,'IMPORTACION',$3)`, [id, opciones.usuario, 'Maestros: ' + Object.entries(conteo).map(([k, v]) => k.replace('_', ' ') + ' ' + v).join(' · ')]);
    return { empresa, empresaId: id, conteo, avisos };
  }

  // ---- Movimientos (arranque): se reemplazan los de esta casa. En modo agregar no se borra nada.
  if (!agregar) {
    await q('DELETE FROM cargas WHERE empresa_id = $1', [id]);
    await q('DELETE FROM historial_cargas WHERE empresa_id = $1', [id]);
    await q('UPDATE apartados SET asiento_id = NULL, lib_asiento_id = NULL WHERE empresa_id = $1', [id]);
    await q('DELETE FROM apartados WHERE empresa_id = $1', [id]);
    await q('DELETE FROM asientos WHERE empresa_id = $1', [id]);
  }

  let nCargas = 0;
  if (!agregar) for (const [hoja, area] of Object.entries(HOJAS_CARGA)) {
    let i = 0;
    for (const r of tabla(libro, hoja)) {
      const cod = texto(r['Apartado']);
      if (!cod) continue;
      const m = r['Monto'];
      await q(`INSERT INTO cargas (empresa_id, area, codigo, cc, nit, monto, ref_manual, cuenta_manual, observaciones, estado, orden, actualizado_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [id, area, cod, texto(r['Centro de Costo']), texto(r['NIT proveedor']).toUpperCase(), m === '' || m === null || m === undefined ? null : num(m),
          texto(r['Referencia manual (opcional)']), texto(r['Cuenta (opcional)']), texto(r['Observaciones']), (texto(r['Estado']) || 'PENDIENTE').toUpperCase(), i++, opciones.usuario]);
      nCargas++;
    }
  }
  conteo.cargas = nCargas;

  const lineas: Record<string, Record<string, any>[]> = {};
  tabla(libro, 'LINEAS_VIGENTES').forEach(l => { const k = texto(l['ID Registro']); (lineas[k] = lineas[k] || []).push(l); });
  const per = (v: unknown) => { const d = aFecha(v); return d ? etiquetaFecha(d) : texto(v).toUpperCase(); };
  let nVig = 0, nLin = 0, nLib = 0;
  for (const r of tabla(libro, 'APARTADOS_VIGENTES')) {
    const idr = texto(r['ID Registro']);
    if (!idr) continue;
    if (agregar) {
      const [ya] = await q(`SELECT id_registro FROM apartados WHERE empresa_id = $1 AND (id_registro = $2 OR (periodo = $3 AND codigo = $4 AND referencia = $5 AND estado = 'VIGENTE'))`,
        [id, idr, per(r['Período']), texto(r['Apartado']), texto(r['Referencia'])]);
      if (ya) { avisos.push(`${idr} ${texto(r['Referencia'])}: ya estaba (${ya.id_registro}); no se agregó.`); continue; }
    }
    const [a] = await q(`INSERT INTO apartados (empresa_id, id_registro, area, periodo, codigo, referencia, moneda, clase, tasa, total_ves, total_usd, responsable,
        estatus_factura, observaciones, liberar, marcado_por, fecha_marca, estado, lote, creado_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'VIGENTE',$18,$19) RETURNING id`,
      [id, idr, texto(r['Área']).toUpperCase(), per(r['Período']), texto(r['Apartado']), texto(r['Referencia']), texto(r['Moneda']).toUpperCase(), (texto(r['Clase']) || 'GASTO').toUpperCase(),
        r['Tasa'] === '' ? null : num(r['Tasa']), num(r['Total Bs']), num(r['Total $']), texto(r['Responsable']), texto(r['Estatus factura']) || 'PENDIENTE', texto(r['Observaciones']),
        r['Liberar'] === true || String(r['Liberar']).toUpperCase() === 'TRUE', texto(r['Marcado por']), aFecha(r['Fecha marca']), texto(r['Lote']) || 'IMPORTADO', aFecha(r['Fecha generación']) || new Date()]);
    nVig++;
    const ls = (lineas[idr] || []).sort((x, y) => num(x['Línea']) - num(y['Línea']));
    if (!ls.length) avisos.push(idr + ' ' + texto(r['Apartado']) + ': no tiene líneas en LINEAS_VIGENTES (no se podrá liberar).');
    for (const l of ls) {
      await q(`INSERT INTO lineas (apartado_id, n, nit, cc, cuenta, descripcion, fuente, referencia, d_ves, d_usd, c_ves, c_usd, tasa) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [a.id, num(l['Línea']), texto(l['Nit']), texto(l['Centro de Costo']), texto(l['Cuenta Contable']), texto(l['Descripción']), texto(l['Fuente']), texto(l['Referencia']),
          num(l['Débito Local']), num(l['Débito Dólar']), num(l['Crédito Local']), num(l['Crédito Dólar']), l['Tipo Cambio'] === '' ? null : num(l['Tipo Cambio'])]);
      nLin++;
    }
  }
  for (const r of tabla(libro, 'LIBERADOS')) {
    const idr = texto(r['ID Registro']);
    if (!idr) continue;
    await q(`INSERT INTO apartados (empresa_id, id_registro, area, periodo, codigo, referencia, moneda, clase, tasa, total_ves, total_usd, responsable,
        estatus_factura, observaciones, estado, lib_periodo, lib_fecha, lib_por, lote)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'LIBERADO',$15,$16,$17,$18) ON CONFLICT (empresa_id, id_registro) DO NOTHING`,
      [id, idr, texto(r['Área']).toUpperCase(), per(r['Período']), texto(r['Apartado']), texto(r['Referencia']), texto(r['Moneda']).toUpperCase(), (texto(r['Clase']) || 'GASTO').toUpperCase(),
        r['Tasa'] === '' ? null : num(r['Tasa']), num(r['Total Bs']), num(r['Total $']), texto(r['Responsable']), texto(r['Estatus factura']), texto(r['Observaciones']),
        per(r['Período liberación']), aFecha(r['Fecha liberación']), texto(r['Liberado por']), texto(r['Lote liberación']) || 'IMPORTADO']);
    nLib++;
  }
  let nHist = 0;
  if (!agregar) for (const r of tabla(libro, 'HISTORICO_CARGAS')) {
    if (!texto(r['Apartado'])) continue;
    await q(`INSERT INTO historial_cargas (empresa_id, periodo, area, codigo, cc, monto, ref_manual, cuenta_manual, observaciones, id_registro, usuario, fecha)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, per(r['Período']), texto(r['Área']).toUpperCase(), texto(r['Apartado']), texto(r['Centro de Costo']), r['Monto'] === '' ? null : num(r['Monto']),
        texto(r['Referencia manual (opcional)']), texto(r['Cuenta (opcional)']), texto(r['Observaciones']), texto(r['ID Registro']), texto(r['Usuario']), aFecha(r['Fecha']) || new Date()]);
    nHist++;
  }
  Object.assign(conteo, { vigentes: nVig, lineas: nLin, liberados: nLib, historial: nHist });
  await q(`INSERT INTO bitacora (empresa_id, usuario, accion, detalle) VALUES ($1,$2,'IMPORTACION',$3)`, [id, opciones.usuario, 'Maestros y movimientos: ' + Object.entries(conteo).map(([k, v]) => k.replace('_', ' ') + ' ' + v).join(' · ')]);
  return { empresa, empresaId: id, conteo, avisos };
}

/** Lee un .xlsx (subido desde Google Sheets › Descargar › Excel) como { hoja: filas[][] }. */
export async function leerXlsx(buf: ArrayBuffer | Buffer): Promise<Libro> {
  const { leerXlsxValores } = await import('./lectorXlsx');
  return leerXlsxValores(buf);
}
