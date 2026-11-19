'use server';
/**
 * Punto de entrada del navegador: ejecuta una operación sobre la base de una casa,
 * con el usuario de la sesión y sus permisos. Devuelve { ok, r } o { ok: false, error }
 * (los errores se devuelven como texto para que el usuario vea el motivo real).
 */
import { db, type Q } from '@/lib/db';
import { usuarioActual } from '@/lib/auth';
import * as S from '@/lib/servicio';

type Resp = { ok: true; r: any } | { ok: false; error: string };

const OPS: Record<string, { tx?: boolean; fn: (q: Q, id: number, a: S.Acceso, args: any[]) => Promise<any> }> = {
  inicio: { fn: (q, id, a) => S.inicio(q, id, a) },
  carga: { fn: (q, id, a, [area]) => S.carga(q, id, a, area) },
  guardarCarga: { tx: true, fn: (q, id, a, [area, cambios]) => S.guardarCarga(q, id, a, area, cambios) },
  vigentes: { fn: (q, id, a) => S.vigentes(q, id, a) },
  marcar: { tx: true, fn: (q, id, a, [cambios]) => S.marcar(q, id, a, cambios) },
  marcarFijos: { tx: true, fn: (q, id, a) => S.marcarFijos(q, id, a) },
  previaLiberacion: { fn: (q, id, a) => S.previaLiberacion(q, id, a) },
  liberar: { tx: true, fn: (q, id, a) => S.liberar(q, id, a) },
  previaApartado: { fn: async (q, id, a) => { S.exigirConta(a); return S.previaApartado(q, id); } },
  generarApartado: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.generarApartado(q, id, a.email); } },
  prepararMes: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.prepararMes(q, id, a.email); } },
  liberarNomina: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.liberarNomina(q, id, a.email, true); } },
  recordatorios: { tx: true, fn: async (q, id, a) => { S.exigirConta(a); return S.recordatorios(q, id, true, process.env.NEXTAUTH_URL || ''); } },
  guardarConfig: { tx: true, fn: (q, id, a, [v]) => S.guardarConfig(q, id, a, v) },
  asientos: { fn: (q, id, a) => S.listaAsientos(q, id, a) }
};

export async function rpc(empresa: string, op: string, args: any[] = []): Promise<Resp> {
  try {
    const o = OPS[op];
    if (!o) throw new Error('Operación no permitida: ' + op);
    const email = await usuarioActual();
    const d = await db();
    const e = await S.empresaPorCodigo(d.q, empresa);
    const correr = async (q: Q) => {
      const a = await S.acceso(q, e.id, email);
      if (!a.conta && !a.areas.length) throw new Error('No tiene acceso a ' + e.codigo + '.');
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
    return { ok: true, r: { usuario: email, admin: S.esAdministrador(email), vacia: !hay.n, empresas: await S.misEmpresas(d.q, email) } };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}
