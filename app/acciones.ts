'use server';
/**
 * Punto de entrada del navegador: ejecuta una operación sobre la base de una casa,
 * con el usuario de la sesión y sus permisos. Devuelve { ok, r } o { ok: false, error }
 * (los errores se devuelven como texto para que el usuario vea el motivo real).
 */
import { db, type Q } from '@/lib/db';
import { usuarioActual } from '@/lib/auth';
import * as S from '@/lib/servicio';
import * as A from '@/lib/ajustes';
import * as C from '@/lib/catalogo';
import * as P from '@/lib/provision';
import * as R from '@/lib/recuperacion';
import * as X from '@/lib/reexpresar';
import * as M from '@/lib/modificar';
import * as AM from '@/lib/amortizaciones';
import { exigirAdminUnidad, guardarAcceso } from '@/lib/unidades';

type Resp = { ok: true; r: any } | { ok: false; error: string };

const OPS: Record<string, { tx?: boolean; fn: (q: Q, id: number, a: S.Acceso, args: any[]) => Promise<any> }> = {
  inicio: { fn: (q, id, a) => S.inicio(q, id, a) },
  carga: { fn: (q, id, a, [area]) => S.carga(q, id, a, area) },
  bitacora: { fn: (q, id, a, [f]) => S.leerBitacora(q, id, a, f || {}) },
  guardarCarga: { tx: true, fn: (q, id, a, [area, cambios]) => S.guardarCarga(q, id, a, area, cambios) },
  vigentes: { fn: (q, id, a) => S.vigentes(q, id, a) },
  marcar: { tx: true, fn: (q, id, a, [cambios]) => S.marcar(q, id, a, cambios) },
  marcarFijos: { tx: true, fn: (q, id, a) => S.marcarFijos(q, id, a) },
  previaLiberacion: { fn: (q, id, a) => S.previaLiberacion(q, id, a) },
  liberar: { tx: true, fn: (q, id, a) => S.liberar(q, id, a) },
  liberarFletesParcial: { tx: true, fn: (q, id, a, [registro, monto]) => S.liberarFletesParcial(q, id, a, String(registro), Number(monto)) },
  previaApartado: { fn: async (q, id, a) => { S.exigirConta(a); return S.previaApartado(q, id); } },
  generarApartado: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.generarApartado(q, id, a.email); } },
  prepararMes: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.prepararMes(q, id, a.email); } },
  liberarNomina: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.liberarNomina(q, id, a.email, true); } },
  recordatorios: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.recordatorios(q, id, true, process.env.NEXTAUTH_URL || ''); } },
  recordatoriosPrueba: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.recordatorios(q, id, true, process.env.NEXTAUTH_URL || '', a.email); } },
  bandeja: { fn: async (q, id, a) => { S.exigirConta(a); return S.bandeja(q, id); } },
  reintentarCorreo: { tx: true, fn: async (q, id, a, [cid]) => { S.exigirConta(a); return S.reintentarCorreo(q, id, Number(cid)); } },
  liberacionesAutomaticas: { fn: async (q, id, a) => { S.exigirConta(a); return S.liberacionesAutomaticas(q, id); } },
  confirmarCargaERP: { tx: true, fn: async (q, id, a, [cid]) => { S.exigirConta(a); return S.confirmarCargaERP(q, id, Number(cid), a.email); } },
  guardarConfig: { tx: true, fn: (q, id, a, [v]) => S.guardarConfig(q, id, a, v) },
  asientos: { fn: (q, id, a) => S.listaAsientos(q, id, a) },
  // Distribuciones y centros de costo (Contabilidad de la casa o administradores)
  distribuciones: { fn: (q, id, a) => A.leerDistribuciones(q, id, a) },
  guardarDistribucion: { tx: true, fn: (q, id, a, [codigo, filas, anterior]) => A.guardarDistribucion(q, id, a, codigo, filas, anterior) },
  guardarDistribucionMixta: { tx: true, fn: (q,id,a,[codigo,regla,nueva]) => A.guardarDistribucionMixta(q,id,a,codigo,regla,!!nueva) },
  eliminarDistribucion: { tx: true, fn: (q, id, a, [codigo]) => A.eliminarDistribucion(q, id, a, codigo) },
  catalogo: { fn: (q, id, a) => C.leerCatalogo(q, id, a) },
  simularItem: { fn: (q, id, a, [datos]) => C.simularItem(q, id, a, datos) },
  eliminarItem: { tx: true, fn: (q, id, a, [codigo]) => C.eliminarItem(q, id, a, codigo) },
  cuentas: { fn: (q, id, a) => C.leerCuentas(q, id, a) },
  guardarCuenta: { tx: true, fn: (q, id, a, [cuenta, nombre, nueva]) => C.guardarCuenta(q, id, a, cuenta, nombre, !!nueva) },
  terceros: { fn: (q, id, a) => C.leerTerceros(q, id, a) },
  guardarTercero: { tx: true, fn: (q, id, a, [nit, nombre, nuevo]) => C.guardarTercero(q, id, a, nit, nombre, !!nuevo) },
  eliminarTercero: { tx: true, fn: (q, id, a, [nit]) => C.eliminarTercero(q, id, a, nit) },
  eliminarCuenta: { tx: true, fn: (q, id, a, [cuenta]) => C.eliminarCuenta(q, id, a, cuenta) },
  completarCentros: { tx: true, fn: (q, id, a, [area]) => S.completarCentros(q, id, a, area) },
  provision: { fn: (q, id, a, [semana]) => P.provisionSemanal(q, id, a, Number(semana) || undefined) },
  guardarEstimacionHcm: { tx: true, fn: (q, id, a, [codigo, monto]) => P.guardarEstimacionHcm(q, id, a, String(codigo), Number(monto)) },
  leerAuxiliaresCompromisos: { fn: (q, id, a) => P.leerAuxiliaresCompromisos(q, id, a) },
  guardarAuxiliarCompromiso: { tx: true, fn: (q, id, a, [dato]) => P.guardarAuxiliarCompromiso(q, id, a, dato || {}) },
  leerAuxiliarUtilidades: { fn: (q, id, a, [codigo]) => P.leerAuxiliarUtilidades(q, id, a, String(codigo || '')) },
  guardarAuxiliarUtilidades: { tx: true, fn: (q, id, a, [dato]) => P.guardarAuxiliarUtilidades(q, id, a, dato || {}) },
  guardarAuxiliarUtilidadesLote: { tx: true, fn: (q, id, a, [datos]) => P.guardarAuxiliarUtilidadesLote(q, id, a, Array.isArray(datos) ? datos : []) },
  leerAuxiliarSegurosCaracas: { fn: (q, id, a) => P.leerAuxiliarSegurosCaracas(q, id, a) },
  guardarAuxiliarSegurosCaracas: { tx: true, fn: (q, id, a, [dato]) => P.guardarAuxiliarSegurosCaracas(q, id, a, dato || {}) },
  lineasProvision: { fn: (q, id, a, [semana, montos, tasas]) => P.lineasSemana(q, id, a, Number(semana), montos, tasas) },
  registrarProvision: { tx: true, fn: (q, id, a, [semana, montos, asiento]) => P.registrarSemana(q, id, a, Number(semana), montos, asiento) },
  cargadorProvision: { tx: true, fn: (q, id, a, [semana, montos, asiento, tasas]) => P.registrarSemana(q, id, a, Number(semana), montos, asiento, true, tasas) },
  confirmarProvision: { tx: true, fn: (q, id, a, [semana, registroId]) => P.confirmarSemana(q, id, a, Number(semana), Number(registroId)) },
  anularProvision: { tx: true, fn: (q, id, a, [semana, ref, registroId]) => P.anularSemana(q, id, a, Number(semana), String(ref || ''), Number(registroId)) },
  recupDatos: { tx: true, fn: (q, id, a, [per]) => R.datos(q, id, a, per ? String(per) : undefined) },
  recupPrevia: { fn: (q, id, a, [tipo, per, filas, puntuales, ajustes, comp]) => R.previa(q, id, a, (tipo === 'EST' || tipo === 'SERV') ? tipo : 'REAL', String(per), filas || [], puntuales || [], ajustes || [], !!comp) },
  recupGenerar: { tx: true, fn: (q, id, a, [tipo, per, filas, puntuales, ajustes, comp]) => R.generar(q, id, a, (tipo === 'EST' || tipo === 'SERV') ? tipo : 'REAL', String(per), filas || [], puntuales || [], ajustes || [], !!comp) },
  anularCargador: { tx: true, fn: (q, id, a, [asientoId, ref]) => S.anularCargador(q, id, a, Number(asientoId), String(ref || '')) },
  compensar: { tx: true, fn: (q, id, a, [ids, nota]) => S.compensar(q, id, a, Array.isArray(ids) ? ids : [ids], String(nota || '')) },
  deshacerProvision: { tx: true, fn: (q, id, a, [semana, registroId]) => P.deshacerSemana(q, id, a, Number(semana), Number(registroId)) },
  correoProvision: { tx: true, fn: (q, id, a) => { if (!a.conta) throw new Error('Solo Contabilidad.'); return P.correoSemanal(q, id, process.env.NEXTAUTH_URL || '', true); } },
  compensarAlcance: { tx: true, fn: (q, id, a, [idr, real, nota]) => M.compensarConAlcance(q, id, a, String(idr), Number(real), String(nota || '')) },
  montoPrevia: { fn: (q, id, a, [idr, nuevo, adicional]) => M.previa(q, id, a, String(idr), Number(nuevo), Number(adicional || 0)) },
  montoAplicar: { tx: true, fn: (q, id, a, [idr, nuevo, adicional, modo, motivo]) => M.aplicar(q, id, a, String(idr), Number(nuevo), Number(adicional || 0), String(modo), String(motivo || '')) },
  cierrePrevia: { fn: (q, id, a) => X.previa(q, id, a) },
  cierreAplicar: { tx: true, fn: (q, id, a) => X.aplicar(q, id, a) },
  amortizarNitImportar: { tx:true, fn:(q,id,a,[filas])=>AM.importarNitAmortizacion(q,id,a,filas) },
  amortizarAsistentePrevia: { fn:(q,id,a,[input])=>AM.previaAsistenteAmortizacion(q,id,a,input) },
  amortizarAsistenteGuardar: { tx:true, fn:(q,id,a,[input,filas])=>AM.guardarAsistenteAmortizacion(q,id,a,input,filas) },
  amortizarCatalogoExportar: { fn:(q,id,a)=>AM.exportarCatalogoAsistente(q,id,a) },
  amortizarCuentasReglas: { tx:true, fn:(q,id,a)=>AM.incorporarCuentasReglasAmortizacion(q,id,a) },
  amortizarReglaGuardar: { tx:true, fn:(q,id,a,[codigo,f])=>AM.guardarReglaAmortizacion(q,id,a,codigo,f) },
  amortizarCatalogoLeer: { fn: (q,id,a) => AM.leerCatalogoAmortizacion(q,id,a) },
  amortizarCatalogoPrevia: { fn: (q,id,a,[archivo]) => AM.previaCatalogoAmortizacion(q,id,a,String(archivo||'')) },
  amortizarLeerProceso: { fn: (q,id,a,[periodo]) => AM.leerProcesoAmortizacion(q,id,a,String(periodo)) },
  amortizarRecalcular: { tx: true, fn: (q,id,a,[periodo,f]) => AM.recalcularAmortizacion(q,id,a,String(periodo),f) },
  amortizarConciliarSfl: { tx:true, fn:(q,id,a,[periodo,f])=>AM.confirmarConciliacionSfl(q,id,a,String(periodo),f) },
  amortizarCatalogoImportar: { tx: true, fn: (q,id,a,[archivo,opciones]) => AM.importarCatalogoAmortizacion(q,id,a,String(archivo||''),opciones) },
  amortizarProcesar: { tx: true, fn: (q, id, a, [datos]) => AM.procesarAmortizacion(q, id, a, datos || {}) },
  amortizarMayorCorreccionLeer: { tx:true, fn:(q,id,a,[periodo])=>AM.leerCorreccionMayorAmortizacion(q,id,a,String(periodo)) },
  amortizarMayorCorregir: { tx:true, fn:(q,id,a,[periodo,f])=>AM.corregirMayorAmortizacion(q,id,a,String(periodo),f) },
  amortizarGuardarClasificacion: { tx: true, fn: (q, id, a, [periodo, filas]) => AM.guardarClasificacionAmortizacion(q, id, a, String(periodo), filas || []) },
  amortizarHistorial: { fn: (q, id, a) => AM.leerHistorialAmortizacion(q, id, a) },
  amortizarAjusteResidualGuardar: { tx:true, fn:(q,id,a,[periodo,f])=>AM.guardarAjusteResidualBs(q,id,a,String(periodo),f) },
  amortizarMercadeoGuardar: { tx:true, fn:(q,id,a,[periodo,f])=>AM.guardarMercadeoManual(q,id,a,String(periodo),f) },
  amortizarGenerarSemana: { tx: true, fn: (q,id,a,[periodo,modo,f]) => f===undefined?AM.generarSemanaAmortizacion(q,id,a,String(periodo),String(modo||"todos")):AM.generarSemanaAmortizacionDirecta(q,id,a,String(periodo),String(modo||"todos"),f) },
  amortizarDescargarSemana: { fn: (q,id,a,[envio]) => AM.descargarSemanaAmortizacion(q,id,a,Number(envio)) },
  amortizarConfirmarSemana: { tx: true, fn: (q,id,a,[envio,accion]) => AM.confirmarSemanaAmortizacion(q,id,a,Number(envio),String(accion)) },
  amortizarExportar: { fn: (q, id, a, [periodo, soloAuxiliar]) => AM.exportarCargadorAmortizacion(q, id, a, String(periodo), !!soloAuxiliar) },
  crearSimple: { tx: true, fn: (q, id, a, [datos]) => C.crearSimple(q, id, a, datos) },
  guardarItem: { tx: true, fn: (q, id, a, [datos, anterior]) => C.guardarItem(q, id, a, datos, anterior) },
  guardarCentrosCosto: { tx: true, fn: (q, id, a, [filas]) => A.guardarCentrosCosto(q, id, a, filas) },
  // Configuración de la casa (solo administradores)
  parametros: { fn: async (q, id, a) => { await exigirAdminUnidad(q, id, a.email); return A.leerParametros(q, id); } },
  guardarParametros: { tx: true, fn: async (q, id, a, [v]) => { await exigirAdminUnidad(q, id, a.email); return A.guardarParametros(q, id, a.email, v); } },
  responsables: { fn: async (q, id, a) => { await exigirAdminUnidad(q, id, a.email); return A.leerResponsables(q, id); } },
  guardarResponsables: { tx: true, fn: async (q, id, a, [filas]) => { await exigirAdminUnidad(q, id, a.email); return A.guardarResponsables(q, id, a.email, filas); } }
};

export async function rpc(empresa: string, op: string, args: any[] = []): Promise<Resp> {
  try {
    const o = OPS[op];
    if (!Object.prototype.hasOwnProperty.call(OPS,op) || !o) throw new Error('Operación no permitida: ' + op);
    const email = await usuarioActual();
    const d = await db();
    const e = await S.empresaPorCodigo(d.q, empresa);
    const correr = async (q: Q) => {
      const a = await S.acceso(q, e.id, email);
      if (!a.conta && !a.areas.length) throw new Error('No tiene acceso a ' + e.codigo + '.');
      // V58.2: navegación y maestros disponibles; operaciones contables y correos siguen bloqueados.
      if (a.preparada === false && ![
        'inicio','carga','vigentes','asientos','bitacora','bandeja','liberacionesAutomaticas',
        'distribuciones','guardarDistribucion','guardarDistribucionMixta','eliminarDistribucion','guardarCentrosCosto',
        'catalogo','guardarItem','crearSimple','eliminarItem','simularItem',
        'cuentas','guardarCuenta','eliminarCuenta','terceros','guardarTercero','eliminarTercero',
        'parametros','guardarParametros','responsables','guardarResponsables','guardarConfig','provision','amortizarNitImportar','amortizarAsistentePrevia','amortizarAsistenteGuardar','amortizarCatalogoExportar','amortizarCatalogoLeer','amortizarCuentasReglas','amortizarReglaGuardar','amortizarCatalogoPrevia','amortizarLeerProceso','amortizarRecalcular','amortizarCatalogoImportar','amortizarProcesar','amortizarGuardarClasificacion','amortizarMercadeoGuardar','amortizarAjusteResidualGuardar','amortizarHistorial','amortizarExportar'
      ].includes(op)) throw new Error('Unidad en parametrización: operación contable o automática aún no habilitada.');
      if (op.startsWith('recup') && e.codigo !== 'PRISMA') throw new Error('Recuperaciones solo para PRISMA.');
      return o.fn(q, e.id, a, args || []);
    };
    const r = o.tx ? await d.tx(correr) : await correr(d.q);
    return { ok: true, r: JSON.parse(JSON.stringify(r ?? null)) };
  } catch (err: any) {
    console.error('[rpc]', op, err);
    return { ok: false, error: err?.message || String(err) };
  }
}

export async function misEmpresas(): Promise<Resp> {
  try {
    const email = await usuarioActual();
    const d = await db();
    const [hay] = await d.q('SELECT COUNT(*)::int AS n FROM empresas');
    return { ok: true, r: { usuario: email, admin: await S.esAdministrador(d.q, email), vacia: !hay.n, empresas: await S.misEmpresas(d.q, email) } };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/** Operaciones de administración que no son de una casa (lista de administradores). */
export async function adminRpc(op: string, args: any[] = []): Promise<Resp> {
  try {
    const email = await usuarioActual();
    const d = await db();
    await A.exigirAdmin(d.q, email);
    let r: any;
    if (op === 'accesos') r = await d.q('SELECT * FROM accesos_unidad ORDER BY email,unidad');
    else if (op === 'cargaAccesos') {
      const filas = args[0];
      if (!Array.isArray(filas) || !filas.length || filas.length > 2000) throw new Error('Importe entre 1 y 2000 filas.');
      const vistos = new Set<string>();
      for (const f of filas) { const k = String(f.email).trim().toLowerCase()+'|'+String(f.unidad); if(vistos.has(k)) throw new Error('Acceso duplicado: '+k); vistos.add(k); }
      r = await d.tx(async q => { for (const f of filas) await guardarAcceso(q,email,f.email,f.unidad,f.rol); return {total:filas.length}; });
    }
    else if (op === 'guardarAcceso') r = await d.tx(q => guardarAcceso(q,email,args[0],args[1],args[2]));
    else if (op === 'listar') r = await A.listaAdmins(d.q);
    else if (op === 'agregar') r = await d.tx(q => A.agregarAdmin(q, email, args[0]));
    else if (op === 'quitar') r = await d.tx(q => A.quitarAdmin(q, email, args[0]));
    else throw new Error('Operación no permitida: ' + op);
    return { ok: true, r: JSON.parse(JSON.stringify(r)) };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}
