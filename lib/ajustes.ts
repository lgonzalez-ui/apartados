/**
 * Ajustes editables desde la app:
 *  - Distribuciones por centro de costo y colaboradores por CC (Contabilidad de la casa o administradores).
 *  - Parámetros de cada casa, responsables por área y administradores (solo administradores).
 */
import type { Q } from './db';
import { listaCorreos, num, esSi } from './util';
import { AREAS, bitacora, contexto, type Acceso } from './servicio';

import { PREFIJO_MIXTO, reglasMixtas, repartoMixto, type ReglaMixta } from './motor';

/* ================================================================ administradores */
import { adminsFijos, esAdministrador } from './admins';
export { adminsFijos, esAdministrador };
export async function exigirAdmin(q: Q, email: string) {
  if (!(await esAdministrador(q, email))) throw new Error('Esta sección es solo para administradores de la aplicación.');
}

export async function listaAdmins(q: Q) {
  const fijos = adminsFijos();
  const filas = await q('SELECT email, agregado_por, agregado_en FROM administradores ORDER BY email');
  return fijos.map(e => ({ email: e, fijo: true, por: 'Configuración de Vercel', fecha: '' }))
    .concat(filas.filter(f => fijos.indexOf(f.email) < 0).map(f => ({ email: f.email, fijo: false, por: f.agregado_por, fecha: new Date(f.agregado_en).toISOString().slice(0, 10) })));
}
export async function agregarAdmin(q: Q, quien: string, email: string) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(email)) throw new Error('Escriba un correo válido.');
  const dom = String(process.env.DOMINIOS_PERMITIDOS || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
  if (dom.length && dom.indexOf(email.split('@')[1]) < 0) throw new Error('Ese correo no es de un dominio permitido (' + dom.join(', ') + ').');
  await q('INSERT INTO administradores (email, agregado_por) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING', [email, quien]);
  await bitacora(q, null, quien, 'ADMINISTRADORES', 'Agregó a ' + email);
  return listaAdmins(q);
}
export async function quitarAdmin(q: Q, quien: string, email: string) {
  email = String(email || '').trim().toLowerCase();
  if (adminsFijos().indexOf(email) >= 0) throw new Error('Este administrador está fijado en Vercel (variable ADMINISTRADORES); se quita desde allí.');
  if (email === quien.toLowerCase()) throw new Error('No puede quitarse a sí mismo. Pídaselo a otro administrador.');
  await q('DELETE FROM administradores WHERE email = $1', [email]);
  await bitacora(q, null, quien, 'ADMINISTRADORES', 'Quitó a ' + email);
  return listaAdmins(q);
}

/* ================================================================ parámetros de la casa */
type Tipo = 'texto' | 'mes' | 'numero' | 'sino' | 'correos' | 'texto_largo';
export const PARAMETROS: { clave: string; etiqueta: string; ayuda: string; tipo: Tipo; grupo: string }[] = [
  { clave: 'PERIODO', etiqueta: 'Mes del asiento', ayuda: 'Mes que se está cerrando.', tipo: 'mes', grupo: 'Mes en curso' },
  { clave: 'TASA_CORPORATIVA', etiqueta: 'Tasa corporativa', ayuda: 'Para apartados en bolívares.', tipo: 'numero', grupo: 'Mes en curso' },
  { clave: 'TASA_BCV_CIERRE', etiqueta: 'Tasa BCV de cierre', ayuda: 'Para apartados en dólares.', tipo: 'numero', grupo: 'Mes en curso' },
  { clave: 'SFL_ASIENTO', etiqueta: 'Próximo asiento SFL', ayuda: 'El número que sigue en SFL (ej. CG00003467). Sube solo cada vez que se genera un cargador.', tipo: 'texto', grupo: 'Mes en curso' },
  { clave: 'CORREOS_CONTABILIDAD', etiqueta: 'Correos de Contabilidad', ayuda: 'Ven y operan todas las áreas de esta casa: generan apartados y liberan cualquier apartado.', tipo: 'correos', grupo: 'Personas y correos' },
  { clave: 'CORREOS_CARGADOR', etiqueta: 'Reciben el cargador SFL', ayuda: 'Se les envía cada cargador generado (también a quien lo genera).', tipo: 'correos', grupo: 'Personas y correos' },
  { clave: 'CORREO_REMITENTES_EXTRA', etiqueta: 'Remitentes extra de avisos de pago', ayuda: 'Además de responsables y Contabilidad (ej. el correo del sistema de Tesorería).', tipo: 'correos', grupo: 'Personas y correos' },
  { clave: 'FUENTE_GASTO', etiqueta: 'Fuente de apartados de gasto', ayuda: '{PER} = mes del asiento.', tipo: 'texto', grupo: 'Textos del asiento' },
  { clave: 'FUENTE_INGRESO', etiqueta: 'Fuente de apartados de ingreso', ayuda: '{PER} = mes del asiento.', tipo: 'texto', grupo: 'Textos del asiento' },
  { clave: 'FUENTE_LIBERACION', etiqueta: 'Fuente de liberaciones', ayuda: '{PER} = mes en que se libera.', tipo: 'texto', grupo: 'Textos del asiento' },
  { clave: 'PREFIJO_REF_LIBERACION', etiqueta: 'Prefijo de referencia al liberar', ayuda: 'Opcional, ej. "LIB. ".', tipo: 'texto', grupo: 'Textos del asiento' },
  { clave: 'SFL_PAQUETE', etiqueta: 'Paquete SFL', ayuda: 'Normalmente CG.', tipo: 'texto', grupo: 'Cargador SFL' },
  { clave: 'SFL_TIPO_ASIENTO', etiqueta: 'Tipo de asiento SFL', ayuda: 'Normalmente CG.', tipo: 'texto', grupo: 'Cargador SFL' },
  { clave: 'SFL_CONTABILIDAD', etiqueta: 'Contabilidad SFL', ayuda: 'Normalmente A.', tipo: 'texto', grupo: 'Cargador SFL' },
  { clave: 'SEPARAR_INGRESOS', etiqueta: 'Cargador separado para ingresos', ayuda: 'SI = un cargador para gastos y otro para ingresos.', tipo: 'sino', grupo: 'Cargador SFL' },
  { clave: 'CC_CONTRAPARTIDA', etiqueta: 'Centro de costo de la contrapartida', ayuda: 'El de las cuentas de balance (pasivo).', tipo: 'texto', grupo: 'Cargador SFL' },
  { clave: 'DECIMALES', etiqueta: 'Decimales de los montos', ayuda: 'Normalmente 4.', tipo: 'numero', grupo: 'Cálculo' },
  { clave: 'DECIMALES_PCT_COLABORADORES', etiqueta: 'Decimales del % por colaboradores', ayuda: '0 = porcentajes enteros. Vacío = exactos.', tipo: 'texto', grupo: 'Cálculo' },
  { clave: 'DIA_LIBERACION_AUTOMATICA', etiqueta: 'Día de liberación automática (nómina)', ayuda: 'FIN = último día del mes; FIN-2 = dos días antes; 25 = día 25.', tipo: 'texto', grupo: 'Automatizaciones' },
  { clave: 'LIBERAR_AUTOMATICO_CORREO', etiqueta: 'Liberar al recibir aviso de pago', ayuda: 'SI = genera la liberación sola. NO = solo marca ☑ y avisa a Contabilidad.', tipo: 'sino', grupo: 'Automatizaciones' },
  { clave: 'EJERCICIO_INICIO', etiqueta: 'Mes de inicio del ejercicio', ayuda: 'Para los apartados que acumulan en el ejercicio (ej. auditoría). Ej. JUL', tipo: 'texto', grupo: 'Automatizaciones' },
  { clave: 'AREAS_OCULTAS', etiqueta: 'Áreas que no aplican a esta casa', ayuda: 'No se muestran en «Cargar apartados». Separadas por coma. Ej. FLETES, REBATE', tipo: 'texto', grupo: 'Automatizaciones' },
  { clave: 'CORREO_DIAS', etiqueta: 'Días de correo a revisar', ayuda: 'Hacia atrás.', tipo: 'numero', grupo: 'Automatizaciones' },
  { clave: 'RECUP_PORCENTAJES', etiqueta: 'Porcentaje de cada casa', ayuda: 'Para la recuperación de estimados. Ej. FEBECA=60;BEVAL=20;SILLACA=20', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_EXCEPCIONES', etiqueta: 'Cuentas que van 100 % a una casa', ayuda: 'Ej. 7.1.3.38=FEBECA (vigilancia).', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_TIPOS', etiqueta: 'TIPO de la data que se recupera', ayuda: 'Columna TIPO de «DATOS OF.01». Ej. E,G', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_EST_EXCLUIR', etiqueta: 'Cuentas de estimados que no se recuperan', ayuda: 'Inicio de la cuenta. Ej. 7.1.1. (personal)', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_CASAS', etiqueta: 'Casas a las que se recupera', ayuda: 'CASA|RIF|nombre en la referencia de PRISMA, separadas por ;', tipo: 'texto_largo', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_CASA_SEPARADAS', etiqueta: 'Cuentas que se separan en las casas', ayuda: 'Grupo de 4 niveles (ej. 7.1.3.41). Las demás van a la cuenta «resto».', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_CASA_RESTO', etiqueta: 'Cuenta del resto en las casas', ayuda: 'Ej. 7.1.3.37.1.900', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_PRESTADO_PCT', etiqueta: 'Servicio prestado: % de la venta en $', ayuda: 'Por casa. Ej. FEBECA=1.3;BEVAL=1.1;SILLACA=1.1', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_ADMIN_PCT', etiqueta: 'Servicio administrativo: % de la recuperación en Bs', ayuda: 'Igual para todas las casas (ej. 1.5). Los Bs se dividen por la tasa BCV de cierre.', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_CTA_PRESTADO', etiqueta: 'Cuenta del servicio prestado (casas)', ayuda: 'Ej. 7.1.3.56.1.001', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_CTA_ADMIN', etiqueta: 'Cuenta del servicio administrativo (casas)', ayuda: 'Ej. 7.1.3.56.1.900', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_CONTRA', etiqueta: 'Contrapartida de los servicios (casas)', ayuda: 'Ej. 2.1.2.09.8.900', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_CC', etiqueta: 'Centro de costo de los servicios', ayuda: 'Ej. 01.01.080.01', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_REF_SERV_PRESTADO', etiqueta: 'Referencia del servicio prestado', ayuda: '{PER} = mes. Ej. SERVICIOS PRESTADOS PRISMA {PER}', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_REF_SERV_ADMIN', etiqueta: 'Referencia del servicio administrativo', ayuda: '{PER} = mes. Ej. SERV.ADMINISTRATIVOS PRISMA {PER}', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_PRISMA_COBRAR', etiqueta: 'Servicios en PRISMA: cuenta por cobrar', ayuda: 'Ej. 1.1.4.01.3.903 (con el RIF de la casa). Vacío = no se genera el lado de PRISMA.', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_PRISMA_CTA_ADMIN', etiqueta: 'Servicios en PRISMA: ingreso administrativo', ayuda: 'Ej. 6.1.1.19.1.900', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_PRISMA_CC_ADMIN', etiqueta: 'Servicios en PRISMA: centro del administrativo', ayuda: 'Ej. 01.01.080.01', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_PRISMA_CTA_PRESTADO', etiqueta: 'Servicios en PRISMA: ingreso por servicio prestado', ayuda: 'Ej. 6.1.1.20.1.900', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_SERV_PRISMA_CC_PRESTADO', etiqueta: 'Servicios en PRISMA: centro del servicio prestado', ayuda: 'Ej. 99.01.080.01', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_REF_PRISMA_SERV', etiqueta: 'Servicios en PRISMA: referencia de la cuenta por cobrar', ayuda: '{CASA} {PER}. Ej. {CASA} SERVICIOS CONTRATO {PER}', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_REF_PRISMA_SERV_ADMIN', etiqueta: 'Servicios en PRISMA: referencia del administrativo', ayuda: 'Ej. {CASA} SERV. ADM. CONTRATO {PER}', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_REF_PRISMA_SERV_PRESTADO', etiqueta: 'Servicios en PRISMA: referencia del servicio prestado', ayuda: 'Ej. {CASA} SERV.PRESTADOS CONTRATO {PER}', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_CASA_PERSONAL', etiqueta: 'Cuenta de personal en las casas', ayuda: 'Ej. 7.1.1.09.1.900', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_CASA_CONTRA', etiqueta: 'Cuenta por pagar en las casas', ayuda: 'Ej. 2.1.2.09.4.002', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_CTA_COBRAR', etiqueta: 'Cuenta por cobrar en PRISMA', ayuda: 'Ej. 1.1.4.01.3.004', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_REF_REAL', etiqueta: 'Referencia en las casas (real)', ayuda: '{PER} = mes', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'RECUP_REF_EST', etiqueta: 'Referencia en las casas (estimados)', ayuda: '{PER} = mes', tipo: 'texto', grupo: 'Recuperación PRISMA' },
  { clave: 'CORREO_BUSQUEDA_EXTRA', etiqueta: 'Filtro extra de Gmail', ayuda: 'Opcional, ej. subject:(pago OR cancelado).', tipo: 'texto', grupo: 'Automatizaciones' }
];

export async function leerParametros(q: Q, empresaId: number) {
  const v: Record<string, string> = {};
  (await q('SELECT clave, valor FROM config WHERE empresa_id = $1', [empresaId])).forEach(r => { v[r.clave] = r.valor; });
  const prisma = 'RECUP_CASAS' in v;
  return PARAMETROS.filter(p => prisma || p.grupo !== 'Recuperación PRISMA').map(p => ({ ...p, valor: p.tipo === 'mes' ? String(v[p.clave] || '').slice(0, 7) : (v[p.clave] ?? '') }));
}
export async function guardarParametros(q: Q, empresaId: number, quien: string, valores: Record<string, string>) {
  const cambios: string[] = [];
  const actuales: Record<string, string> = {};
  (await q('SELECT clave, valor FROM config WHERE empresa_id = $1', [empresaId])).forEach(r => { actuales[r.clave] = r.valor; });
  for (const p of PARAMETROS) {
    if (!(p.clave in valores)) continue;
    let v = String(valores[p.clave] ?? '').trim();
    if (p.tipo === 'mes') { if (v && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new Error(p.etiqueta + ': mes inválido.'); v = v ? v + '-01' : ''; }
    if (p.tipo === 'numero' && v !== '') { const n = num(v); if (isNaN(n) || n < 0) throw new Error(p.etiqueta + ': número inválido.'); v = String(n); }
    if (p.tipo === 'sino') v = esSi(v) ? 'SI' : 'NO';
    if (p.tipo === 'correos') {
      const malos = v.split(/[,;\s]+/).filter(x => x && !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(x));
      if (malos.length) throw new Error(p.etiqueta + ': correo inválido: ' + malos.join(', '));
      v = listaCorreos(v).join(', ');
    }
    if (p.clave === 'SFL_ASIENTO' && v && !/\d+$/.test(v)) throw new Error('El número de asiento debe terminar en dígitos (ej. CG00003467).');
    if ((actuales[p.clave] ?? '') === v) continue;
    await q('INSERT INTO config (empresa_id, clave, valor) VALUES ($1,$2,$3) ON CONFLICT (empresa_id, clave) DO UPDATE SET valor = EXCLUDED.valor', [empresaId, p.clave, v]);
    cambios.push(p.etiqueta);
  }
  if (cambios.length) await bitacora(q, empresaId, quien, 'CONFIGURACION', cambios.join(', '));
  return { cambios, parametros: await leerParametros(q, empresaId) };
}

/* ================================================================ responsables por área */
export async function leerResponsables(q: Q, empresaId: number) {
  const filas = await q('SELECT area, responsable, correos, usuarios, dias, enviar FROM responsables WHERE empresa_id = $1', [empresaId]);
  return AREAS.map(a => {
    const r = filas.find(f => f.area === a.area);
    return { area: a.area, responsable: r?.responsable || '', correos: r?.correos || '', usuarios: r?.usuarios || '', dias: r?.dias || '', enviar: !!r?.enviar };
  });
}
export async function guardarResponsables(q: Q, empresaId: number, quien: string, filas: { area: string; responsable: string; correos: string; usuarios: string; dias: string; enviar: boolean }[]) {
  for (const f of filas) {
    if (!AREAS.find(a => a.area === f.area)) throw new Error('Área desconocida: ' + f.area);
    for (const [k, t] of [['correos', 'Correos recordatorio'], ['usuarios', 'Usuarios del área']] as const) {
      const malos = String(f[k] || '').split(/[,;\s]+/).filter(x => x && !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(x));
      if (malos.length) throw new Error(f.area + ' · ' + t + ': correo inválido: ' + malos.join(', '));
    }
    const dias = String(f.dias || '').toUpperCase().replace(/\s+/g, '');
    if (dias && !dias.split(/[,;]/).every(x => /^FIN(-\d+)?$/.test(x) || /^\d{1,2}$/.test(x))) throw new Error(f.area + ': días inválidos. Use FIN, FIN-2 o un número (25), separados por coma.');
    await q(`INSERT INTO responsables (empresa_id, area, responsable, correos, usuarios, dias, enviar) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (empresa_id, area) DO UPDATE SET responsable = EXCLUDED.responsable, correos = EXCLUDED.correos, usuarios = EXCLUDED.usuarios, dias = EXCLUDED.dias, enviar = EXCLUDED.enviar`,
      [empresaId, f.area, String(f.responsable || '').trim(), listaCorreos(f.correos).join(', '), listaCorreos(f.usuarios).join(', '), dias, !!f.enviar]);
  }
  await bitacora(q, empresaId, quien, 'RESPONSABLES', filas.map(f => f.area).join(', '));
  return leerResponsables(q, empresaId);
}

/* ================================================================ distribuciones y centros de costo */
function exigirConta(a: Acceso) { if (!a.conta) throw new Error('Solo Contabilidad o los administradores pueden cambiar las distribuciones.'); }

export async function leerDistribuciones(q: Q, empresaId: number, a: Acceso) {
  exigirConta(a);
  const ccs = (await q('SELECT cc, descripcion, colaboradores, es_logistica, participa FROM centros_costo WHERE empresa_id = $1 ORDER BY orden, cc', [empresaId]))
    .map(c => ({ cc: c.cc, descripcion: c.descripcion, colaboradores: num(c.colaboradores), logistica: !!c.es_logistica, participa: !!c.participa }));
  const filas = await q('SELECT codigo, cc, pct FROM distribuciones WHERE empresa_id = $1 ORDER BY codigo, orden', [empresaId]);
  const cat = await q('SELECT codigo, datos FROM catalogo WHERE empresa_id = $1', [empresaId]);
  const usos: Record<string, string[]> = {};
  cat.forEach(c => {
    const d = typeof c.datos === 'string' ? JSON.parse(c.datos) : c.datos;
    const k = String(d['Código distribución'] || '').trim();
    if (k) (usos[k] = usos[k] || []).push(c.codigo);
  });
  const cods: Record<string, { cc: string; pct: number }[]> = {};
  filas.forEach(f => { (cods[f.codigo] = cods[f.codigo] || []).push({ cc: f.cc, pct: num(f.pct) }); });
  const ctx=await contexto(q,empresaId,false,true), mixtas=reglasMixtas(ctx.cfg);
  const distribuciones = [...new Set([...Object.keys(cods),...Object.keys(mixtas)])].sort().map(k => {
    if(mixtas[k]){const filas=ctx.dist[k]||[];return {codigo:k,filas:filas.map(x=>({cc:x.cc,pct:x.pct*100})),usos:usos[k]||[],mixta:mixtas[k],error:filas.length?'':Object.prototype.hasOwnProperty.call(cods,k)?'Existe un perfil fijo con el mismo código.':'Revise el centro fijo y los colaboradores participantes.'};}
    const tot = cods[k].reduce((s, x) => s + x.pct, 0);
    const escala = Math.abs(tot - 1) < 0.02 || tot < 1.5 ? 100 : 1;   // se guardan como fracción (0,25 = 25%)
    return { codigo: k, filas: cods[k].map(x => ({ cc: x.cc, pct: Math.round(x.pct * escala * 10000) / 10000 })), usos: usos[k] || [] };
  });
  return { ccs, distribuciones, sinDefinir: Object.keys(usos).filter(k => !cods[k] && !mixtas[k] && k !== 'HC_TOTAL' && k !== 'HC_SIN_LOG') };
}

export async function guardarDistribucion(q: Q, empresaId: number, a: Acceso, codigo: string, filas: { cc: string; pct: number | string }[], codigoAnterior?: string) {
  exigirConta(a);
  codigo = String(codigo || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (!/^[A-Z0-9_\-.]+$/.test(codigo)) throw new Error('El código solo puede tener letras, números y guion bajo (ej. PARSALUD).');
  if (codigo === 'HC_TOTAL' || codigo === 'HC_SIN_LOG') throw new Error('HC_TOTAL y HC_SIN_LOG se calculan con los colaboradores; edítelos en esa pestaña.');
  const validos = new Set((await q('SELECT cc FROM centros_costo WHERE empresa_id = $1', [empresaId])).map(r => r.cc));
  const limpias = (filas || []).map(f => ({ cc: String(f.cc || '').trim(), pct: num(f.pct) })).filter(f => f.cc || f.pct);
  if (!limpias.length) throw new Error('Agregue al menos un centro de costo.');
  const vistos = new Set<string>();
  for (const f of limpias) {
    if (!validos.has(f.cc)) throw new Error('El centro de costo ' + (f.cc || '(vacío)') + ' no existe.');
    if (vistos.has(f.cc)) throw new Error('El centro de costo ' + f.cc + ' está repetido.');
    if (!(f.pct > 0)) throw new Error('El centro de costo ' + f.cc + ' tiene un porcentaje en cero.');
    vistos.add(f.cc);
  }
  const tot = limpias.reduce((s, f) => s + f.pct, 0);
  if (Math.abs(tot - 100) > 0.005) throw new Error('Los porcentajes suman ' + tot.toFixed(4) + '%. Deben sumar exactamente 100%.');
  const anterior = String(codigoAnterior || codigo).trim().toUpperCase();
  if((await q('SELECT 1 FROM config WHERE empresa_id=$1 AND clave IN ($2,$3)',[empresaId,PREFIJO_MIXTO+codigo,PREFIJO_MIXTO+anterior])).length)throw new Error('El código pertenece a una distribución mixta; edítela como mixta.');
  if (anterior !== codigo && (await q('SELECT 1 FROM distribuciones WHERE empresa_id = $1 AND codigo = $2', [empresaId, codigo])).length)
    throw new Error('Ya existe una distribución llamada ' + codigo + '.');
  await q('DELETE FROM distribuciones WHERE empresa_id = $1 AND codigo = $2', [empresaId, anterior]);
  let orden = 0;
  for (const f of limpias) await q('INSERT INTO distribuciones (empresa_id, codigo, cc, pct, orden) VALUES ($1,$2,$3,$4,$5)', [empresaId, codigo, f.cc, Math.round(f.pct * 1e6) / 1e8, orden++]);
  if (anterior !== codigo) {   // renombrar: actualiza el catálogo que la usaba
    for (const c of await q('SELECT codigo, datos FROM catalogo WHERE empresa_id = $1', [empresaId])) {
      const d = typeof c.datos === 'string' ? JSON.parse(c.datos) : c.datos;
      if (String(d['Código distribución'] || '').trim().toUpperCase() === anterior) {
        d['Código distribución'] = codigo;
        await q('UPDATE catalogo SET datos = $3 WHERE empresa_id = $1 AND codigo = $2', [empresaId, c.codigo, JSON.stringify(d)]);
      }
    }
  }
  await bitacora(q, empresaId, a.email, 'DISTRIBUCION', codigo + ': ' + limpias.map(f => f.cc + ' ' + f.pct + '%').join(' · '));
  return leerDistribuciones(q, empresaId, a);
}

export async function guardarDistribucionMixta(q:Q,empresaId:number,a:Acceso,codigo:string,regla:ReglaMixta,nueva:boolean){
  exigirConta(a);
  codigo=String(codigo||'').trim().toUpperCase().replace(/\s+/g,'_');
  if(!/^[A-Z0-9_.-]{1,60}$/.test(codigo)||['HC_TOTAL','HC_SIN_LOG','__PROTO__','CONSTRUCTOR','PROTOTYPE'].includes(codigo))throw new Error('Código de distribución inválido.');
  const ctx=await contexto(q,empresaId,false,true),mixtas=reglasMixtas(ctx.cfg);
  if((nueva&&mixtas[codigo])||(!nueva&&!mixtas[codigo])||(await q('SELECT 1 FROM distribuciones WHERE empresa_id=$1 AND codigo=$2',[empresaId,codigo])).length||ctx.ccs.some(c=>c.cc===codigo))throw new Error('Código en uso o inexistente; elija un código nuevo o edite el perfil existente.');
  const r={cc:String(regla?.cc||'').trim(),pct:Number(regla?.pct)};
  repartoMixto(ctx,r);
  await q('INSERT INTO config(empresa_id,clave,valor) VALUES($1,$2,$3) ON CONFLICT(empresa_id,clave) DO UPDATE SET valor=EXCLUDED.valor',[empresaId,PREFIJO_MIXTO+codigo,JSON.stringify(r)]);
  await bitacora(q,empresaId,a.email,'DISTRIBUCION MIXTA',codigo+': '+r.pct+'% a '+r.cc+'; resto por colaboradores');
  return leerDistribuciones(q,empresaId,a);
}

export async function eliminarDistribucion(q: Q, empresaId: number, a: Acceso, codigo: string) {
  exigirConta(a);
  const d = await leerDistribuciones(q, empresaId, a);
  const it = d.distribuciones.find(x => x.codigo === codigo);
  if (!it) throw new Error('No existe la distribución ' + codigo + '.');
  if (it.usos.length) throw new Error('No se puede eliminar: la usan ' + it.usos.join(', ') + '.');
  if((await q('SELECT 1 FROM amortizaciones_documentos WHERE empresa_id=$1 AND cc=$2 LIMIT 1',[empresaId,codigo])).length)throw new Error('No se puede eliminar: la usa Amortización.');
  if((await q("SELECT 1 FROM amortizaciones_reglas WHERE empresa_id=$1 AND cambios->>'cc'=$2 AND COALESCE(cambios->>'activo','true')='true' UNION ALL SELECT 1 FROM amortizaciones_mercadeo WHERE empresa_id=$1 AND cc=$2 LIMIT 1",[empresaId,codigo])).length)throw new Error('No se puede eliminar: la usa una regla o autorización de Amortización.');
  if('mixta' in it && it.mixta)await q('DELETE FROM config WHERE empresa_id=$1 AND clave=$2',[empresaId,PREFIJO_MIXTO+codigo]);
  else await q('DELETE FROM distribuciones WHERE empresa_id = $1 AND codigo = $2', [empresaId, codigo]);
  await bitacora(q, empresaId, a.email, 'DISTRIBUCION', 'Eliminó ' + codigo);
  return leerDistribuciones(q, empresaId, a);
}

export async function guardarCentrosCosto(q: Q, empresaId: number, a: Acceso, filas: { cc: string; descripcion: string; colaboradores: number | string; logistica: boolean; participa: boolean; nuevo?: boolean }[]) {
  exigirConta(a);
  if (filas.filter(f => f.logistica).length > 1) throw new Error('Solo un centro de costo puede ser el de logística.');
  const [mx] = await q('SELECT COALESCE(MAX(orden), 0) AS m FROM centros_costo WHERE empresa_id = $1', [empresaId]);
  let orden = num(mx.m) + 1;
  for (const f of filas) {
    const cc = String(f.cc || '').trim();
    if (!/^\d{2}\.\d{2}\.\d{3}\.\d{2}$/.test(cc)) throw new Error('Centro de costo inválido: "' + cc + '" (formato 01.01.089.01).');
    const n = num(f.colaboradores);
    if (isNaN(n) || n < 0 || Math.round(n) !== n) throw new Error(cc + ': el número de colaboradores debe ser un entero.');
    await q(`INSERT INTO centros_costo (empresa_id, cc, descripcion, colaboradores, es_logistica, participa, orden) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (empresa_id, cc) DO UPDATE SET descripcion = EXCLUDED.descripcion, colaboradores = EXCLUDED.colaboradores, es_logistica = EXCLUDED.es_logistica, participa = EXCLUDED.participa`,
      [empresaId, cc, String(f.descripcion || '').trim(), n, !!f.logistica, !!f.participa, orden++]);
  }
  await bitacora(q, empresaId, a.email, 'CENTROS DE COSTO', filas.map(f => f.cc + ' ' + num(f.colaboradores)).join(' · '));
  return leerDistribuciones(q, empresaId, a);
}
